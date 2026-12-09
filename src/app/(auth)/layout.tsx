import type { Metadata } from "next";
import { Poppins } from "next/font/google";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Sign in | HACKSYRA",
  description: "Sign in or create your HACKSYRA account to join hackathons, form teams, and host events.",
  robots: { index: false, follow: false },
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${poppins.variable} ${poppins.className} min-h-[100dvh] w-full flex flex-col overflow-x-hidden`}>
      <main className="w-full flex-1 flex">{children}</main>
    </div>
  );
}
