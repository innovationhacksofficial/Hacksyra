"use client";

import { useId } from "react";

const SIZE_MAP = {
  xs: { stage: 26, orb: 18, ringWidth: 2 },
  sm: { stage: 56, orb: 38, ringWidth: 3 },
  md: { stage: 88, orb: 60, ringWidth: 4 },
  lg: { stage: 120, orb: 82, ringWidth: 4.5 },
} as const;

/**
 * Speed-spinning HACKSYRA 3D orb + comet orbital ring loader matching the login page orb.
 */
export function OrbLoader({
  size = "md",
  fullScreen = false,
  label,
  className = "",
}: {
  size?: keyof typeof SIZE_MAP;
  fullScreen?: boolean;
  label?: string;
  className?: string;
}) {
  const gradId = useId();
  const { stage, orb, ringWidth } = SIZE_MAP[size];

  const spinner = (
    <div className={`inline-flex flex-col items-center justify-center gap-3 select-none ${className}`}>
      <div
        aria-hidden="true"
        className="relative flex items-center justify-center"
        style={{ width: stage, height: stage }}
      >
        {/* Ambient blue glow */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            background:
              "radial-gradient(circle, rgba(46, 168, 255, 0.34) 0%, rgba(16, 101, 217, 0.14) 48%, transparent 74%)",
          }}
        />

        {/* Outer high-speed comet orbital ring */}
        <svg
          width={stage}
          height={stage}
          viewBox="0 0 168 168"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="orb-loader-fast absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1565D8" stopOpacity="1" />
              <stop offset="50%" stopColor="#2EA8FF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#2EA8FF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle cx="84" cy="84" r="78" stroke="rgba(21,101,216,0.16)" strokeWidth="2" />
          <path
            d="M 84 6 A 78 78 0 0 1 162 84"
            stroke={`url(#${gradId})`}
            strokeWidth={ringWidth}
            strokeLinecap="round"
          />
          <path
            d="M 84 162 A 78 78 0 0 1 6 84"
            stroke={`url(#${gradId})`}
            strokeWidth={ringWidth - 0.5}
            strokeLinecap="round"
            opacity="0.85"
          />
          <circle cx="84" cy="6" r="4.5" fill="#1565D8" />
          <circle cx="84" cy="162" r="4" fill="#2EA8FF" />
        </svg>

        {/* Counter-rotating dashed energy ring */}
        <svg
          width={stage}
          height={stage}
          viewBox="0 0 168 168"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="orb-loader-rev absolute inset-0 w-full h-full pointer-events-none"
        >
          <circle
            cx="84"
            cy="84"
            r="68"
            stroke="rgba(46, 168, 255, 0.5)"
            strokeWidth="1.8"
            strokeDasharray="10 12"
          />
        </svg>

        {/* Fast-spinning HACKSYRA 3D Orb Logo */}
        <div
          className="relative z-[2] rounded-full shadow-[0_8px_24px_rgba(21,101,216,0.3)] ring-2 ring-white overflow-hidden"
          style={{ width: orb, height: orb }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logos/ih_logo.png"
            alt="HACKSYRA Loading"
            width={orb}
            height={orb}
            className="orb-loader-core w-full h-full rounded-full object-cover block"
          />
        </div>
      </div>
      {label && <p className="text-xs font-bold tracking-wide text-[#1565D8] animate-pulse">{label}</p>}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6" role="status" aria-live="polite">
        {spinner}
      </div>
    );
  }

  return spinner;
}
