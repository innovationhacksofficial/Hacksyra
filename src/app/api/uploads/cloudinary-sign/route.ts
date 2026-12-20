import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { isAdminRole } from "@/lib/auth/roles";
import { route, Errors } from "@/lib/server/api";
import { isCloudinaryServerConfigured, serverEnv } from "@/lib/env";
import { CLOUDINARY_DEFAULT_FOLDER, parseCloudinaryPath, signCloudinaryParams } from "@/lib/storage/cloudinary-sign";

const Body = z.object({
  path: z.string().trim().min(1).max(300),
});

const ALLOWED_FORMATS = "jpg,jpeg,png,webp,gif";

/**
 * POST /api/uploads/cloudinary-sign
 * Returns a short-lived signed upload payload strictly scoped to resources the caller owns.
 */
export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 30, windowSec: 60, name: "cloudinary-sign" } },
  async ({ user, body }) => {
    if (!isCloudinaryServerConfigured()) {
      throw Errors.notConfigured("Cloudinary");
    }

    const parts = body.path
      .split("/")
      .map((s) => s.trim())
      .filter((s) => s && s !== "." && s !== "..");

    let verifiedPrefix = `users/${user!.uid}`;
    if (parts[0] === "hackathons" && parts[1]) {
      const hid = parts[1];
      const hSnap = await adminDb().collection(COLLECTIONS.HACKATHONS).doc(hid).get();
      if (!hSnap.exists) throw Errors.notFound("Hackathon not found.");
      const h = hSnap.data()!;
      const owns =
        h.organizerId === user!.uid ||
        (Array.isArray(h.coOrganizerIds) && h.coOrganizerIds.includes(user!.uid)) ||
        isAdminRole(user!.role);
      if (!owns) throw Errors.forbidden("You don't have permission to upload assets for this hackathon.");
      verifiedPrefix = `hackathons/${hid}`;
    } else if (parts[0] === "projects" && parts[1]) {
      const pid = parts[1];
      const pSnap = await adminDb().collection(COLLECTIONS.PROJECTS).doc(pid).get();
      if (!pSnap.exists) throw Errors.notFound("Project not found.");
      const p = pSnap.data()!;
      const isMember = (Array.isArray(p.memberIds) && p.memberIds.includes(user!.uid)) || isAdminRole(user!.role);
      if (!isMember) throw Errors.forbidden("You don't have permission to upload assets for this project.");
      verifiedPrefix = `projects/${pid}`;
    } else if (parts[0] === "organizations" && parts[1]) {
      const oid = parts[1];
      const oSnap = await adminDb().collection(COLLECTIONS.ORGANIZATIONS).doc(oid).get();
      if (!oSnap.exists) throw Errors.notFound("Organization not found.");
      const o = oSnap.data()!;
      if (o.ownerId !== user!.uid && !isAdminRole(user!.role)) {
        throw Errors.forbidden("You don't have permission to upload assets for this organization.");
      }
      verifiedPrefix = `organizations/${oid}`;
    } else if (parts[0] === "users" && parts[1] && parts[1] !== user!.uid && !isAdminRole(user!.role)) {
      throw Errors.forbidden("You can only upload files into your own folder.");
    } else if (parts[0] === "users" && parts[1]) {
      verifiedPrefix = `users/${parts[1]}`;
    }

    const targetFolder = process.env.CLOUDINARY_ASSET_FOLDER?.trim() || CLOUDINARY_DEFAULT_FOLDER;
    const { assetFolder, publicId } = parseCloudinaryPath(body.path, user!.uid, targetFolder, { verifiedPrefix });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      {
        allowed_formats: ALLOWED_FORMATS,
        asset_folder: assetFolder,
        public_id: publicId,
        timestamp,
      },
      serverEnv.cloudinaryApiSecret
    );

    return {
      cloudName: serverEnv.cloudinaryCloudName,
      apiKey: serverEnv.cloudinaryApiKey,
      timestamp,
      signature,
      assetFolder,
      publicId,
      allowedFormats: ALLOWED_FORMATS,
    };
  }
);
