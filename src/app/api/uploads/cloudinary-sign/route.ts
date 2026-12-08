import { z } from "zod";
import { route, Errors } from "@/lib/server/api";
import { isCloudinaryServerConfigured, serverEnv } from "@/lib/env";
import { CLOUDINARY_DEFAULT_FOLDER, parseCloudinaryPath, signCloudinaryParams } from "@/lib/storage/cloudinary-sign";

const Body = z.object({
  path: z.string().trim().min(1).max(300),
});

/**
 * POST /api/uploads/cloudinary-sign
 * Returns a short-lived signed upload payload so authenticated users, participants,
 * and organizers can upload directly into the Cloudinary `GIFT NOTE` folder.
 */
export const POST = route(
  { auth: "required", body: Body, rateLimit: { limit: 30, windowSec: 60, name: "cloudinary-sign" } },
  async ({ user, body }) => {
    if (!isCloudinaryServerConfigured()) {
      throw Errors.notConfigured("Cloudinary");
    }

    const targetFolder = process.env.CLOUDINARY_ASSET_FOLDER?.trim() || CLOUDINARY_DEFAULT_FOLDER;
    const { assetFolder, publicId } = parseCloudinaryPath(body.path, user!.uid, targetFolder);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      { asset_folder: assetFolder, public_id: publicId, timestamp },
      serverEnv.cloudinaryApiSecret
    );

    return {
      cloudName: serverEnv.cloudinaryCloudName,
      apiKey: serverEnv.cloudinaryApiKey,
      timestamp,
      signature,
      assetFolder,
      publicId,
    };
  }
);
