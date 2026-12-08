import type { JudgingCriterion } from "@/types";

export function rubricTotal(criteria: Pick<JudgingCriterion, "weight">[]): number {
  return criteria.reduce((s, c) => s + (Number.isFinite(c.weight) ? c.weight : 0), 0);
}

export function validateRubric(criteria: Pick<JudgingCriterion, "name" | "weight" | "maxScore">[]): string[] {
  const errors: string[] = [];
  if (!criteria.length) errors.push("Add at least one judging criterion.");
  criteria.forEach((c, i) => {
    if (!c.name?.trim()) errors.push(`Criterion ${i + 1} needs a name.`);
    if (!Number.isInteger(c.weight) || c.weight <= 0) errors.push(`Criterion ${i + 1} weight must be a positive whole number.`);
    if (!Number.isInteger(c.maxScore) || c.maxScore < 1 || c.maxScore > 100) errors.push(`Criterion ${i + 1} max score must be 1–100.`);
  });
  const total = rubricTotal(criteria);
  if (criteria.length && total !== 100) errors.push(`Weights must total 100 (currently ${total}).`);
  return errors;
}

/** Weighted score out of 100 for one evaluation. */
export function weightedScore(
  criteria: Pick<JudgingCriterion, "id" | "weight" | "maxScore">[],
  scores: { criterionId: string; score: number }[]
): number {
  let total = 0;
  for (const c of criteria) {
    const s = scores.find((x) => x.criterionId === c.id)?.score ?? 0;
    const clamped = Math.min(Math.max(s, 0), c.maxScore);
    total += (clamped / c.maxScore) * c.weight;
  }
  return Math.round(total * 100) / 100;
}

/** Average of judges' weighted scores, ignoring conflicted evaluations. */
export function aggregateScores(evals: { totalScore: number; hasConflict?: boolean; isDraft?: boolean }[]): number | null {
  const valid = evals.filter((e) => !e.hasConflict && !e.isDraft);
  if (!valid.length) return null;
  return Math.round((valid.reduce((s, e) => s + e.totalScore, 0) / valid.length) * 100) / 100;
}

/** Default Devpost-style 5 criteria summing to 100%. */
export const DEFAULT_JUDGING_CRITERIA: JudgingCriterion[] = [
  {
    id: "c1",
    name: "Innovation & Creativity",
    description: "Evaluate the originality, creativity, and uniqueness of the proposed solution and its approach to solving real-world challenges.",
    weight: 20,
    maxScore: 10,
  },
  {
    id: "c2",
    name: "Technical Implementation",
    description: "Evaluate the technical architecture, code quality, AI agent capabilities, reasoning, automation, and effective integration of technologies.",
    weight: 20,
    maxScore: 10,
  },
  {
    id: "c3",
    name: "Real-World Impact",
    description: "Assess the practical value, scalability, feasibility, and potential impact of the solution on users, businesses, or society.",
    weight: 20,
    maxScore: 10,
  },
  {
    id: "c4",
    name: "Functionality & Usability",
    description: "Evaluate the working prototype, reliability, user experience, interface design, and overall effectiveness of the solution.",
    weight: 20,
    maxScore: 10,
  },
  {
    id: "c5",
    name: "Presentation & Documentation",
    description: "Assess the clarity of the project presentation, demonstration video, technical documentation, and explanation of the proposed solution.",
    weight: 20,
    maxScore: 10,
  },
];

/**
 * Evenly distributes whole-number percentage weights across criteria so their sum
 * is always exactly 100 when criteria are added or removed.
 */
export function rebalanceCriteriaWeights(criteria: JudgingCriterion[]): JudgingCriterion[] {
  if (!criteria.length) return [];
  const base = Math.floor(100 / criteria.length);
  const rem = 100 % criteria.length;
  return criteria.map((c, idx) => ({
    ...c,
    weight: idx < rem ? base + 1 : base,
    maxScore: Number.isInteger(c.maxScore) && c.maxScore >= 1 ? c.maxScore : 10,
  }));
}


