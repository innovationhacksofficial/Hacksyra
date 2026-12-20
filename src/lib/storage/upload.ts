"use client";

import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { api, ApiClientError } from "@/lib/api-client";
import { isCloudinaryClientConfigured } from "@/lib/env";
import { clientAuth, clientStorage, firebaseReady } from "@/lib/firebase/client";

export type UploadOpts = {
  maxMb?: number;
  accept?: string[]; // e.g. ["image/", "application/pdf"]
  onProgress?: (pct: number) => void;
};

type CloudinarySignResponse = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  assetFolder: string;
  publicId: string;
  allowedFormats?: string;
};

async function uploadToCloudinary(path: string, file: File, opts: UploadOpts): Promise<{ url: string; path: string }> {
  opts.onProgress?.(5);
  const sig = await api<CloudinarySignResponse>("/api/uploads/cloudinary-sign", {
    method: "POST",
    body: { path },
  });

  const form = new FormData();
  form.append("file", file);
  form.append("api_key", sig.apiKey);
  form.append("timestamp", String(sig.timestamp));
  form.append("signature", sig.signature);
  form.append("asset_folder", sig.assetFolder);
  form.append("public_id", sig.publicId);
  if (sig.allowedFormats) form.append("allowed_formats", sig.allowedFormats);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(99, Math.max(5, Math.round((ev.loaded / ev.total) * 100)));
        opts.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}") as {
          secure_url?: string;
          public_id?: string;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && json.secure_url) {
          opts.onProgress?.(100);
          resolve({ url: json.secure_url, path: json.public_id ?? path });
        } else {
          reject(new Error(json.error?.message || `Cloudinary upload failed (${xhr.status}).`));
        }
      } catch {
        reject(new Error(`Cloudinary upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading to Cloudinary."));
    xhr.send(form);
  });
}

async function uploadViaLocalApi(path: string, file: File, opts: UploadOpts): Promise<{ url: string; path: string }> {
  opts.onProgress?.(20);
  const headers: Record<string, string> = {};
  if (firebaseReady()) {
    const u = clientAuth().currentUser;
    if (u) {
      try {
        headers.Authorization = `Bearer ${await u.getIdToken()}`;
      } catch {
        /* fall back to cookie */
      }
    }
  }
  const form = new FormData();
  form.append("file", file);
  form.append("path", path);

  const res = await fetch("/api/uploads/local", {
    method: "POST",
    headers,
    body: form,
    credentials: "same-origin",
  });
  const json = (await res.json().catch(() => ({}))) as {
    url?: string;
    path?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.url) {
    throw new Error(json.error?.message || `Upload failed (${res.status}).`);
  }
  opts.onProgress?.(100);
  return { url: json.url, path: json.path ?? path };
}

export async function uploadToStorage(path: string, file: File, opts: UploadOpts = {}): Promise<{ url: string; path: string }> {
  const maxMb = opts.maxMb ?? 8;
  const accept = opts.accept ?? ["image/"];

  if (file.size > maxMb * 1024 * 1024) {
    throw new Error(`File is too large. Max allowed size is ${maxMb} MB.`);
  }
  if (!accept.some((prefix) => file.type.startsWith(prefix))) {
    throw new Error("Unsupported file type.");
  }

  try {
    return await uploadToCloudinary(path, file, opts);
  } catch (err) {
    if (isCloudinaryClientConfigured || !(err instanceof ApiClientError && err.status === 503)) {
      throw err;
    }
  }

  if (!firebaseReady()) {
    return uploadViaLocalApi(path, file, opts);
  }

  const storageRef = ref(clientStorage(), path);
  const task = uploadBytesResumable(storageRef, file, { contentType: file.type });

  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        if (snap.totalBytes > 0) opts.onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
      },
      async (err) => {
        // If Firebase Storage bucket isn't provisioned (404 / storage/unknown), fall back to local API upload
        const code = err.code ?? "";
        const status = (err as unknown as { status_?: number }).status_;
        if (
          status === 404 ||
          code === "storage/unknown" ||
          code === "storage/bucket-not-found" ||
          code === "storage/retry-limit-exceeded"
        ) {
          try {
            const fallback = await uploadViaLocalApi(path, file, opts);
            resolve(fallback);
          } catch (fallbackErr) {
            reject(fallbackErr);
          }
          return;
        }
        reject(err);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({ url, path });
        } catch (e) {
          reject(e);
        }
      }
    );
  });
}
