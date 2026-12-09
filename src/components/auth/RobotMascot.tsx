"use client";

export type RobotMood = "neutral" | "attentive" | "error" | "happy";
export type RobotPrivacy = "open" | "closed" | "peek";

export function RobotMascot({
  mood = "neutral",
  privacy = "open",
  idle = false,
  compact = false,
}: {
  mood?: RobotMood;
  privacy?: RobotPrivacy;
  idle?: boolean;
  compact?: boolean;
}) {
  const showSquint = mood === "happy" && privacy === "open";

  return (
    <div
      aria-hidden="true"
      className="mascot-rig"
      data-mood={mood}
      data-privacy={privacy}
      data-idle={idle ? "true" : "false"}
    >
      <div className="mascot-float-wrap">
        <div className="mascot-shake-wrap">
          <svg
            width={compact ? 72 : 122}
            height={compact ? 72 : 122}
            viewBox="0 0 120 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="block drop-shadow-[0_12px_22px_rgba(10,58,143,0.45)]"
          >
            {/* Headband arc & antenna */}
            <path d="M26 56C26 30 94 30 94 56" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" opacity="0.92" />
            <circle cx="60" cy="18" r="4.5" fill="#38BDF8" />
            <rect x="58.5" y="21" width="3" height="9" rx="1.5" fill="#FFFFFF" />

            {/* Headphones */}
            <rect x="11" y="47" width="14" height="32" rx="7" fill="#0A3A8F" stroke="#1A7BE8" strokeWidth="2" />
            <rect x="95" y="47" width="14" height="32" rx="7" fill="#0A3A8F" stroke="#1A7BE8" strokeWidth="2" />
            <rect x="15" y="54" width="4" height="18" rx="2" fill="#0384C8" />
            <rect x="101" y="54" width="4" height="18" rx="2" fill="#0384C8" />

            {/* Round blue-600 shell */}
            <rect x="21" y="29" width="78" height="68" rx="34" fill="#1065D9" stroke="#FFFFFF" strokeWidth="2.5" />
            <path d="M35 37C46 31 74 31 85 37" stroke="#1A7BE8" strokeWidth="3" strokeLinecap="round" opacity="0.85" />

            {/* White face plate */}
            <rect x="30" y="41" width="60" height="44" rx="22" fill="#FFFFFF" />

            {/* Tracked cyan-accent eyes */}
            <g className="mascot-eyes-track">
              {showSquint ? (
                <>
                  <path d="M40 60Q46 52 52 60" stroke="#0384C8" strokeWidth="3.8" strokeLinecap="round" />
                  <path d="M68 60Q74 52 80 60" stroke="#0384C8" strokeWidth="3.8" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <g className="mascot-eye-blink">
                    <circle cx="46" cy="59" r="6.5" fill="#0384C8" />
                    <circle cx="44" cy="57" r="2.1" fill="#FFFFFF" />
                  </g>
                  <g className="mascot-eye-blink">
                    <circle cx="74" cy="59" r="6.5" fill="#0384C8" />
                    <circle cx="72" cy="57" r="2.1" fill="#FFFFFF" />
                  </g>
                </>
              )}
            </g>

            {/* Privacy eyelids (closed on password focus, half-open on peek) */}
            <rect x="38" y="51" width="16" height="16" rx="7" fill="#1065D9" className="mascot-lid" />
            <rect x="66" y="51" width="16" height="16" rx="7" fill="#1065D9" className="mascot-lid" />

            {/* Expression mouth: sad on validation error, cyan smile otherwise */}
            {mood === "error" ? (
              <path d="M51 77Q60 71 69 77" stroke="#0384C8" strokeWidth="3.2" strokeLinecap="round" />
            ) : (
              <path d="M49 72Q60 80 71 72" stroke="#0384C8" strokeWidth="3.4" strokeLinecap="round" />
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
