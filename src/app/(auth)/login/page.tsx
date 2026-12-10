import { Suspense } from "react";
import { AuthFlipCard } from "@/components/auth/AuthFlipCard";
import { OrbLoader } from "@/components/ui";

export default function LoginPage() {
  return (
    <Suspense fallback={<OrbLoader fullScreen size="md" label="Loading Sign In..." />}>
      <AuthFlipCard initialMode="login" />
    </Suspense>
  );
}
