"use client";

export type RobotMood = "neutral" | "error" | "happy";
export type RobotPrivacy = "open" | "closed" | "peek";

export function RobotMascot({
  mood = "neutral",
  privacy = "open",
  compact = false,
}: {
  mood?: RobotMood;
  privacy?: RobotPrivacy;
  compact?: boolean;
}) {
  const size = compact ? 64 : 132;
  const ringSize = compact ? 76 : 160;

  return (
    <div
      aria-hidden="true"
      className="mascot-wrap mascot-root relative flex items-center justify-center"
      data-privacy={privacy}
      style={{ width: ringSize, height: ringSize }}
    >
      {/* Static luminous halo */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(46, 168, 255, 0.42) 0%, rgba(16, 101, 217, 0.16) 46%, transparent 72%)",
        }}
      />

      {/* Counter-rotating sleek orbital ring */}
      <svg
        width={ringSize}
        height={ringSize}
        viewBox="0 0 160 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="orb-ring-spin absolute inset-0 w-full h-full pointer-events-none"
      >
        <circle
          cx="80"
          cy="80"
          r="72"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.5"
          strokeDasharray="18 10 6 10"
        />
        <circle
          cx="80"
          cy="80"
          r="64"
          stroke="rgba(46,168,255,0.65)"
          strokeWidth="2"
          strokeDasharray="48 64"
          strokeLinecap="round"
        />
        <circle cx="80" cy="8" r="3.5" fill="#FFFFFF" />
        <circle cx="80" cy="152" r="3" fill="#2EA8FF" />
      </svg>

      {/* Shake / cursor parallax wrapper + spinning HACKSYRA orb */}
      <div className="mascot-shake relative z-[2]" data-mood={mood}>
        <div
          className="mascot-eyes rounded-full p-1 bg-white/15 border border-white/35 shadow-[0_14px_30px_rgba(7,22,51,0.5)]"
          style={{ width: size + 8, height: size + 8 }}
        >
          <img
            src="/logos/ih_logo.png"
            alt=""
            width={size}
            height={size}
            className={`orb-logo-spin w-full h-full rounded-full object-contain block transition-transform duration-300 ${
              mood === "happy" ? "scale-110" : privacy === "closed" ? "opacity-85 scale-95" : ""
            }`}
          />
        </div>
      </div>
    </div>
  );
}
