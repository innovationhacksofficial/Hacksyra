import "server-only";

/**
 * Automatic winner announcement is disabled:
 * official winners are announced exclusively by the hackathon organizer
 * from the Organizer Console (`/organizer/judging`).
 */
export async function autoAnnounceWinnersIfReady(
  _hackathonId: string,
  _now: number = Date.now()
): Promise<{ announced: boolean; count: number; reason?: string }> {
  return { announced: false, count: 0, reason: "manual_announcement_only" };
}
