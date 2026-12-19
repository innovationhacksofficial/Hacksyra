import type { Metadata } from "next";
import { requireNonAdminUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Participant Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireNonAdminUser("/dashboard");
  return <AppShell area="participant">{children}</AppShell>;
}
