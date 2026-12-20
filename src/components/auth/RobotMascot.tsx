"use client";

import { memo, useId } from "react";

export type RobotMood = "neutral" | "error" | "happy";
export type RobotPrivacy = "open" | "closed" | "peek";

export const RobotMascot = memo(function RobotMascot({
  mood = "neutral",
  privacy = "open",
  compact = false,
}: {
  mood?: RobotMood;
  privacy?: RobotPrivacy;
  compact?: boolean;
}) {
  const gradId = useId();
  const orbSize = compact ? 60 : 128;
  const stageSize = compact ? 80 : 168;

  return (
    <div
      aria-hidden="true"
      className="mascot-wrap mascot-root relative flex items-center justify-center"
      data-privacy={privacy}
      style={{ width: stageSize, height: stageSize }}
    >
      {/* Static ambient cyan/blue aura behind orb */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(46, 168, 255, 0.5) 0%, rgba(16, 101, 217, 0.22) 45%, transparent 72%)",
        }}
      />

      {/* Outer high-contrast comet spinner ring (1.8s continuous sweep) */}
      <svg
        width={stageSize}
        height={stageSize}
        viewBox="0 0 168 168"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="orb-spinner-fast absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="45%" stopColor="#2EA8FF" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#2EA8FF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle cx="84" cy="84" r="78" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
        <path
          d="M 84 6 A 78 78 0 0 1 162 84"
          stroke={`url(#${gradId})`}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M 84 162 A 78 78 0 0 1 6 84"
          stroke={`url(#${gradId})`}
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.75"
        />
        <circle cx="84" cy="6" r="4" fill="#FFFFFF" />
        <circle cx="84" cy="162" r="3.5" fill="#2EA8FF" />
      </svg>

      {/* Counter-rotating dashed energy ring */}
      <svg
        width={stageSize}
        height={stageSize}
        viewBox="0 0 168 168"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="orb-ring-spin absolute inset-0 w-full h-full pointer-events-none"
      >
        <circle
          cx="84"
          cy="84"
          r="70"
          stroke="rgba(186, 230, 253, 0.55)"
          strokeWidth="1.5"
          strokeDasharray="10 12"
        />
      </svg>

      {/* Spinning HACKSYRA 3D Orb Logo */}
      <div className="mascot-shake relative z-[2]" data-mood={mood}>
        <div
          className="mascot-eyes relative rounded-full ring-2 ring-white/40 overflow-hidden"
          style={{ width: orbSize, height: orbSize }}
        >
          <div
            className={`w-full h-full transition-[transform,opacity] duration-300 ${
              mood === "happy" ? "scale-110" : privacy === "closed" ? "opacity-85 scale-95" : ""
            }`}
          >
            <img
              src="/logos/ih_logo.png"
              alt="HACKSYRA Logo"
              width={orbSize}
              height={orbSize}
              decoding="async"
              className="orb-logo-spin w-full h-full rounded-full object-cover block"
            />
          </div>
        </div>
      </div>
    </div>
  );
});
