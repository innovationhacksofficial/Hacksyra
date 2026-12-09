import { requireJudgeUser } from "@/lib/auth/server";
import { AppShell } from "@/components/layout/AppShell";

export default async function JudgeLayout({ children }: { children: React.ReactNode }) {
  await requireJudgeUser("/judge");
  return <AppShell area="judge">{children}</AppShell>;
}

