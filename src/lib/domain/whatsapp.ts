export type WhatsAppWinnerItem = {
  rank?: number | null;
  prizeName: string;
  projectTitle: string;
  teamName?: string | null;
  finalScore?: number | null;
};

export function rankMedal(rank?: number | null): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return "🏆";
}

export function buildWinnersWhatsAppText(opts: {
  hackathonName: string;
  hackathonSlug?: string;
  winners: WhatsAppWinnerItem[];
  origin?: string;
}): string {
  const baseOrigin =
    opts.origin?.replace(/\/$/, "") ||
    (typeof window !== "undefined" ? window.location.origin : "https://hacksyra.innovationhacks.in");
  const resultsUrl = opts.hackathonSlug
    ? `${baseOrigin}/hackathons/${opts.hackathonSlug}?tab=winners`
    : baseOrigin;

  const sorted = [...opts.winners].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  const lines = [
    `🏆 *OFFICIAL WINNERS ANNOUNCED — ${opts.hackathonName}!* 🎉`,
    "",
    "Congratulations to all our winning teams & builders:",
    ...sorted.map((w, idx) => {
      const rank = w.rank ?? idx + 1;
      const medal = rankMedal(rank);
      const teamLabel = w.teamName ? ` (${w.teamName})` : "";
      const scoreLabel = typeof w.finalScore === "number" && w.finalScore > 0 ? ` — Score: ${w.finalScore.toFixed(1)}` : "";
      return `${medal} *${w.prizeName || `Rank #${rank}`}*: ${w.projectTitle}${teamLabel}${scoreLabel}`;
    }),
    "",
    `🔍 View the official podium & winning projects:`,
    resultsUrl,
    "",
    "— Powered by HACKSYRA · Innovation Hacks",
  ];

  return lines.join("\n");
}

import { safeHttpUrl } from "@/lib/security";

export async function triggerWhatsAppWinnerShare(opts: {
  hackathonName: string;
  hackathonSlug?: string;
  whatsappUrl?: string;
  winners: WhatsAppWinnerItem[];
  directCompose?: boolean;
}): Promise<{ text: string; copied: boolean; openedGroup: boolean }> {
  const text = buildWinnersWhatsAppText({
    hackathonName: opts.hackathonName,
    hackathonSlug: opts.hackathonSlug,
    winners: opts.winners,
  });

  let copied = false;
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      /* clipboard permission optional */
    }
  }

  const rawGroupUrl = opts.whatsappUrl?.trim();
  const groupUrl = rawGroupUrl ? safeHttpUrl(rawGroupUrl) : undefined;
  const openedGroup = Boolean(!opts.directCompose && groupUrl);
  const targetUrl =
    !opts.directCompose && groupUrl
      ? groupUrl
      : `https://wa.me/?text=${encodeURIComponent(text)}`;

  if (typeof window !== "undefined") {
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  }

  return { text, copied, openedGroup };
}
