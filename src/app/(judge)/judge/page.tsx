import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui";
import { JudgePortalClient } from "@/components/judge/JudgePortalClient";

export default function JudgePortalPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <JudgePortalClient filter="all" />
    </Suspense>
  );
}
