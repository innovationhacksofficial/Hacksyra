import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In & Sign Up",
  description: "Sign in or create your HACKSYRA account to join hackathons, form teams, and host events.",
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] w-full flex flex-col overflow-x-hidden">
      <main className="w-full flex-1 flex">{children}</main>
    </div>
  );
}
