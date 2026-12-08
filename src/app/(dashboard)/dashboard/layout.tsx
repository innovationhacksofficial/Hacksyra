import { requireNonAdminUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireNonAdminUser("/dashboard");
  return <AppShell area="participant">{children}</AppShell>;
}
