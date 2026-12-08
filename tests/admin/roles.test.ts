import { describe, expect, it } from "vitest";
import { homeForRole, isAdminRole, resolvePostSignInPath } from "@/lib/auth/roles";

describe("role routing and admin isolation", () => {
  it("identifies admin and super_admin roles", () => {
    expect(isAdminRole("super_admin")).toBe(true);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("participant")).toBe(false);
    expect(isAdminRole("organizer")).toBe(false);
  });

  it("routes admins strictly to /admin regardless of onboarding or non-admin next paths", () => {
    expect(homeForRole("super_admin")).toBe("/admin");
    expect(resolvePostSignInPath("super_admin", null, true)).toBe("/admin");
    expect(resolvePostSignInPath("super_admin", "/dashboard", false)).toBe("/admin");
    expect(resolvePostSignInPath("admin", "/organizer/create", true)).toBe("/admin");
    expect(resolvePostSignInPath("super_admin", "/admin/users", false)).toBe("/admin/users");
  });

  it("routes regular users through onboarding on signup and preserves next paths", () => {
    expect(resolvePostSignInPath("participant", null, true)).toBe("/onboarding");
    expect(resolvePostSignInPath("participant", null, false)).toBe("/dashboard");
    expect(resolvePostSignInPath("organizer", null, false)).toBe("/organizer");
    expect(resolvePostSignInPath("participant", "/hackathons/demo", true)).toBe("/hackathons/demo");
  });
});
