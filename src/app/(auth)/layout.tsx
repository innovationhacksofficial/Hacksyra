import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in | HACKSYRA",
  description: "Sign in or create your HACKSYRA account to join hackathons, form teams, and host events.",
  robots: { index: false, follow: false },
};

const CONSTELLATION_NODES = [
  { pos: "top-[8%] left-[7%]", label: "IH", tone: "from-[#1065D9]/90 to-[#0384C8]/90 text-white border-white/55", size: "w-11 h-11 text-xs" },
  { pos: "top-[18%] left-[14%]", label: "AI", tone: "from-white/85 to-[#EBF3FF]/85 text-[#1065D9] border-white/90", size: "w-8 h-8 text-[10px]" },
  { pos: "bottom-[24%] left-[6%]", label: "AK", tone: "from-[#1A7BE8]/90 to-[#1252B3]/90 text-white border-white/55", size: "w-9 h-9 text-[11px]" },
  { pos: "bottom-[10%] left-[12%]", label: "IH", tone: "from-[#0A3A8F]/90 to-[#0384C8]/90 text-white border-white/55", size: "w-10 h-10 text-xs" },
  { pos: "top-[10%] right-[10%]", label: "PR", tone: "from-[#1065D9]/90 to-[#1A7BE8]/90 text-white border-white/55", size: "w-10 h-10 text-xs" },
  { pos: "top-[24%] right-[5%]", label: "IH", tone: "from-white/85 to-[#EBF3FF]/85 text-[#1065D9] border-white/90", size: "w-8 h-8 text-[10px]" },
  { pos: "bottom-[28%] right-[8%]", label: "SK", tone: "from-[#0384C8]/90 to-[#1065D9]/90 text-white border-white/55", size: "w-9 h-9 text-[11px]" },
  { pos: "bottom-[10%] right-[14%]", label: "DEV", tone: "from-[#1252B3]/90 to-[#1A7BE8]/90 text-white border-white/55", size: "w-11 h-11 text-[10px]" },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#F8FBFF] flex flex-col justify-center items-center py-6 sm:py-10 px-4 sm:px-6 relative overflow-hidden">
      {/* Multi-layered blue-and-white mesh backdrop for glassmorphic refraction */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,_rgba(26,123,232,0.18)_0%,_transparent_42%),radial-gradient(circle_at_85%_20%,_rgba(3,132,200,0.16)_0%,_transparent_40%),radial-gradient(circle_at_75%_85%,_rgba(16,101,217,0.14)_0%,_transparent_46%),radial-gradient(circle_at_15%_82%,_rgba(3,132,200,0.10)_0%,_transparent_40%)] pointer-events-none"
      />

      {/* Static frosted glass ambient orbs */}
      <div
        aria-hidden
        className="hidden lg:block absolute -top-20 -left-16 w-80 h-80 rounded-full bg-gradient-to-br from-[#1A7BE8]/20 to-[#0384C8]/10 border border-white/70 blur-2xl pointer-events-none"
      />
      <div
        aria-hidden
        className="hidden lg:block absolute -bottom-24 -right-12 w-96 h-96 rounded-full bg-gradient-to-tl from-[#1065D9]/18 to-[#0384C8]/12 border border-white/70 blur-2xl pointer-events-none"
      />

      {/* Static lightweight SVG constellation lines */}
      <svg
        aria-hidden
        className="absolute inset-0 w-full h-full pointer-events-none opacity-40 hidden xl:block"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path d="M 90 120 Q 180 180 210 260 T 140 620" fill="none" stroke="#A4B7D5" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d="M 1220 90 Q 1340 180 1280 340 T 1360 660" fill="none" stroke="#A4B7D5" strokeWidth="1.2" strokeDasharray="4 4" />
        <circle cx="14%" cy="22%" r="3" fill="#1065D9" opacity="0.35" />
        <circle cx="88%" cy="32%" r="3" fill="#0384C8" opacity="0.35" />
        <circle cx="10%" cy="76%" r="3" fill="#1065D9" opacity="0.35" />
        <circle cx="86%" cy="78%" r="3" fill="#0384C8" opacity="0.35" />
      </svg>

      {/* Static frosted edge avatar bubbles (IH, AK, etc.) */}
      {CONSTELLATION_NODES.map((n, idx) => (
        <div
          key={idx}
          aria-hidden
          className={`hidden xl:flex items-center justify-center absolute ${n.pos} ${n.size} rounded-full bg-gradient-to-br ${n.tone} border backdrop-blur-md font-display font-bold shadow-[0_10px_24px_-6px_rgba(16,101,217,0.3)] ring-4 ring-white/80 pointer-events-none`}
        >
          {n.label}
        </div>
      ))}

      <main className="relative z-10 w-full max-w-7xl 3xl:max-w-[1440px] mx-auto my-auto">
        {children}
      </main>

      <footer className="relative z-10 mt-6 text-center text-xs text-slate-500 font-medium">
        © {new Date().getFullYear()} HACKSYRA · An Innovation Hacks Product
      </footer>
    </div>
  );
}
