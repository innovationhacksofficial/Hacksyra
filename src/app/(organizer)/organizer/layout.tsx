import type { Metadata } from "next";
import { requireNonAdminUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Organizer Console",
  robots: { index: false, follow: false },
};

export default async function OrganizerLayout({ children }: { children: React.ReactNode }) {
  await requireNonAdminUser("/organizer");
  return <AppShell area="organizer">{children}</AppShell>;
}
