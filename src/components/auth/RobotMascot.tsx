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
  const size = compact ? 64 : 110;
  const showSquint = mood === "happy" && privacy === "open";

  return (
    <div aria-hidden="true" className="mascot-wrap mascot-root" data-privacy={privacy}>
      <div className="mascot-shake" data-mood={mood}>
        <svg
          width={size}
          height={size}
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="block drop-shadow-[0_10px_18px_rgba(7,22,51,0.45)]"
        >
          {/* Headband & antenna */}
          <path d="M26 56C26 30 94 30 94 56" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" />
          <circle cx="60" cy="18" r="4.5" fill="#2EA8FF" />
          <rect x="58.5" y="21" width="3" height="9" rx="1.5" fill="#FFFFFF" />

          {/* Headphones */}
          <rect x="11" y="47" width="14" height="32" rx="7" fill="#0A3A8F" stroke="#2EA8FF" strokeWidth="2" />
          <rect x="95" y="47" width="14" height="32" rx="7" fill="#0A3A8F" stroke="#2EA8FF" strokeWidth="2" />
          <rect x="15" y="54" width="4" height="18" rx="2" fill="#2EA8FF" />
          <rect x="101" y="54" width="4" height="18" rx="2" fill="#2EA8FF" />

          {/* Round blue shell */}
          <rect x="21" y="29" width="78" height="68" rx="34" fill="#1065D9" stroke="#FFFFFF" strokeWidth="2.5" />

          {/* White faceplate */}
          <rect x="30" y="41" width="60" height="44" rx="22" fill="#FFFFFF" />

          {/* Tracked eyes */}
          <g className="mascot-eyes">
            {showSquint ? (
              <>
                <path d="M40 60Q46 52 52 60" stroke="#1065D9" strokeWidth="3.8" strokeLinecap="round" />
                <path d="M68 60Q74 52 80 60" stroke="#1065D9" strokeWidth="3.8" strokeLinecap="round" />
              </>
            ) : (
              <>
                <g className="mascot-blink">
                  <circle cx="46" cy="59" r="6.5" fill="#1065D9" />
                  <circle cx="44" cy="57" r="2.1" fill="#FFFFFF" />
                </g>
                <g className="mascot-blink">
                  <circle cx="74" cy="59" r="6.5" fill="#1065D9" />
                  <circle cx="72" cy="57" r="2.1" fill="#FFFFFF" />
                </g>
              </>
            )}
          </g>

          {/* Privacy eyelids */}
          <rect x="38" y="51" width="16" height="16" rx="7" fill="#0A3A8F" className="mascot-eyelid" />
          <rect x="66" y="51" width="16" height="16" rx="7" fill="#0A3A8F" className="mascot-eyelid" />

          {/* Mouth */}
          {mood === "error" ? (
            <path d="M51 77Q60 71 69 77" stroke="#1065D9" strokeWidth="3.2" strokeLinecap="round" />
          ) : (
            <path d="M49 72Q60 80 71 72" stroke="#1065D9" strokeWidth="3.4" strokeLinecap="round" />
          )}
        </svg>
      </div>
    </div>
  );
}
