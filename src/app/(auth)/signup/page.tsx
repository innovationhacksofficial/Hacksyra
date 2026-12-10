import { Suspense } from "react";
import { AuthFlipCard } from "@/components/auth/AuthFlipCard";
import { OrbLoader } from "@/components/ui";

export default function SignupPage() {
  return (
    <Suspense fallback={<OrbLoader fullScreen size="md" label="Loading Sign Up..." />}>
      <AuthFlipCard initialMode="signup" />
    </Suspense>
  );
}
