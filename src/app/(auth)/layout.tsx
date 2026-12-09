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

const FLOATING_AVATARS = [
  { pos: "top-[9%] left-[7%]", label: "IH", tone: "from-[#1065D9] to-[#2EA8FF] text-white", size: "w-11 h-11 text-xs" },
  { pos: "bottom-[22%] left-[6%]", label: "AK", tone: "from-[#1252B3] to-[#1A7BE8] text-white", size: "w-9 h-9 text-[11px]" },
  { pos: "top-[12%] right-[9%]", label: "PR", tone: "from-[#1065D9] to-[#0A3A8F] text-white", size: "w-10 h-10 text-xs" },
  { pos: "bottom-[14%] right-[11%]", label: "IH", tone: "from-[#1A7BE8] to-[#2EA8FF] text-white", size: "w-10 h-10 text-xs" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${poppins.variable} ${poppins.className} auth-page-shell min-h-screen flex flex-col justify-center items-center py-6 sm:py-10 px-4 sm:px-6 relative overflow-hidden`}
    >
      {/* Static floating edge avatar bubbles (IH, AK, etc.) */}
      {FLOATING_AVATARS.map((n, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className={`hidden xl:flex items-center justify-center absolute ${n.pos} ${n.size} rounded-full bg-gradient-to-br ${n.tone} font-bold shadow-md ring-2 ring-white/80 pointer-events-none z-10`}
        >
          {n.label}
        </div>
      ))}

      <main className="relative z-10 w-full max-w-[1040px] mx-auto my-auto">
        {children}
      </main>

      <footer className="relative z-10 mt-5 text-center text-xs text-slate-500 font-medium">
        © {new Date().getFullYear()} HACKSYRA · An Innovation Hacks Product
      </footer>
    </div>
  );
}
