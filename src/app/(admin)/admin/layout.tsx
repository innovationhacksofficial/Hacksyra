import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Admin Console",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <AppShell area="admin">{children}</AppShell>;
}

