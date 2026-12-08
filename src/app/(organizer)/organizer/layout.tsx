import { requireNonAdminUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  await requireNonAdminUser("/organizer");
  return <AppShell area="organizer">{children}</AppShell>;
}
