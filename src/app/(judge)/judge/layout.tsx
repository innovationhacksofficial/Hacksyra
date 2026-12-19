import type { Metadata } from "next";
import { requireJudgeUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Judge Portal",
  robots: { index: false, follow: false },
};

export default async function JudgeLayout({ children }: { children: React.ReactNode }) {
  await requireJudgeUser("/judge");
  return <AppShell area="judge">{children}</AppShell>;
}

