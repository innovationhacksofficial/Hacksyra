import { describe, expect, it } from "vitest";
import { homeForRole, isAdminRole, resolvePostSignInPath } from "@/lib/auth/roles";

describe("role routing and admin isolation", () => {
  it("identifies admin and super_admin roles", () => {
    expect(isAdminRole("super_admin")).toBe(true);
    expect(isAdminRole("admin")).toBe(true);
    expect(isAdminRole("participant")).toBe(false);
    expect(isAdminRole("organizer")).toBe(false);
  });

  it("isolates plain admins strictly to /admin while allowing super_admin everywhere", () => {
    expect(homeForRole("super_admin")).toBe("/admin");
    expect(homeForRole("admin")).toBe("/admin");
    expect(resolvePostSignInPath("super_admin", null, true)).toBe("/admin");
    expect(resolvePostSignInPath("super_admin", "/dashboard", false)).toBe("/dashboard");
    expect(resolvePostSignInPath("admin", "/dashboard", false)).toBe("/admin");
    expect(resolvePostSignInPath("admin", "/organizer/create", true)).toBe("/admin");
    expect(resolvePostSignInPath("admin", "/admin/users", false)).toBe("/admin/users");
    expect(resolvePostSignInPath("super_admin", "/admin/users", false)).toBe("/admin/users");
  });

  it("routes regular users to their role home and preserves safe next paths", () => {
    expect(resolvePostSignInPath("participant", null, true)).toBe("/");
    expect(resolvePostSignInPath("participant", null, false)).toBe("/");
    expect(resolvePostSignInPath("organizer", null, false)).toBe("/organizer");
    expect(resolvePostSignInPath("judge", null, false)).toBe("/judge");
    expect(resolvePostSignInPath("participant", "/hackathons/demo", true)).toBe("/hackathons/demo");
  });
});
