"use client";

import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { api } from "@/lib/api-client";
import { isCloudinaryClientConfigured } from "@/lib/env";
import { clientStorage, firebaseReady } from "@/lib/firebase/client";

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

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/auto/upload`);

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

export function uploadToStorage(path: string, file: File, opts: UploadOpts = {}): Promise<{ url: string; path: string }> {
  const maxMb = opts.maxMb ?? 8;
  const accept = opts.accept ?? ["image/"];

  if (file.size > maxMb * 1024 * 1024) {
    return Promise.reject(new Error(`File is too large. Max allowed size is ${maxMb} MB.`));
  }
  if (!accept.some((prefix) => file.type.startsWith(prefix))) {
    return Promise.reject(new Error("Unsupported file type."));
  }

  if (isCloudinaryClientConfigured) {
    return uploadToCloudinary(path, file, opts);
  }

  if (!firebaseReady()) {
    return Promise.reject(new Error("Storage isn't configured in this environment."));
  }

  const storageRef = ref(clientStorage(), path);
  const task = uploadBytesResumable(storageRef, file, { contentType: file.type });

  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        if (snap.totalBytes > 0) opts.onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
      },
      (err) => reject(err),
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
