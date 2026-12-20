import { describe, expect, it } from "vitest";
import { CLOUDINARY_DEFAULT_FOLDER, parseCloudinaryPath, signCloudinaryParams } from "@/lib/storage/cloudinary-sign";

describe("cloudinary upload signing and path normalization", () => {
  it("routes all uploads into the GIFT NOTE asset folder and strips extensions", () => {
    expect(parseCloudinaryPath("users/u123/avatar-17000.png", "u123")).toEqual({
      assetFolder: CLOUDINARY_DEFAULT_FOLDER,
      publicId: "users_u123_avatar-17000",
    });

    expect(parseCloudinaryPath("../bad/../cover.webp", "u 45")).toEqual({
      assetFolder: CLOUDINARY_DEFAULT_FOLDER,
      publicId: "users_u_45_cover",
    });

    expect(parseCloudinaryPath("avatar.jpg", "u_9")).toEqual({
      assetFolder: CLOUDINARY_DEFAULT_FOLDER,
      publicId: "users_u_9_avatar",
    });
  });

  it("computes standard Cloudinary SHA-1 signature with sorted params", () => {
    const sig = signCloudinaryParams(
      { timestamp: 1700000000, asset_folder: "GIFT NOTE", public_id: "users_u1_avatar", empty: "" },
      "my_secret"
    );
    const sigReordered = signCloudinaryParams(
      { public_id: "users_u1_avatar", asset_folder: "GIFT NOTE", timestamp: 1700000000 },
      "my_secret"
    );
    expect(sig).toMatch(/^[a-f0-9]{40}$/);
    expect(sig).toBe(sigReordered);
  });
});
