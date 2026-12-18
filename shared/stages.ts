import type { Side, StageId } from "./types.js";

export interface StageDef {
  id: StageId;
  label: string;
  buy: string;
  sell: string;
}

export const STAGES: readonly StageDef[] = [
  { id: "brainstorm", label: "Brainstorm", buy: "Write the want, the budget, and the radius", sell: "Write the listing and set a private floor" },
  { id: "shortlist", label: "Shortlist", buy: "Keep the best, pass the rest", sell: "Share the page and collect interest" },
  { id: "screened", label: "Screened", buy: "Read the flags before you travel", sell: "DealDesk sorts lowballs and scam patterns" },
  { id: "negotiate", label: "Meetup", buy: "Inspect, then decide up to your ceiling", sell: "Show it, then decide down to your floor" },
  { id: "approval", label: "Your call", buy: "You approve the buy. DealDesk does not.", sell: "You approve the sale. DealDesk does not." },
  { id: "close", label: "Close", buy: "Title, bill of sale, pay, register", sell: "Title, bill of sale, get paid, keep the plates" },
] as const;

export function stageIndex(id: StageId): number {
  return STAGES.findIndex((s) => s.id === id);
}

export function nextStage(id: StageId): StageId {
  const i = stageIndex(id);
  return STAGES[Math.min(i + 1, STAGES.length - 1)].id;
}

export function prevStage(id: StageId): StageId {
  const i = stageIndex(id);
  return STAGES[Math.max(i - 1, 0)].id;
}

export function isStageId(v: unknown): v is StageId {
  return typeof v === "string" && STAGES.some((s) => s.id === v);
}

export function stageHint(id: StageId, side: Side): string {
  const s = STAGES[stageIndex(id)];
  return side === "buy" ? s.buy : s.sell;
}

/** 0..100, with Close at 100. */
export function progressPercent(id: StageId): number {
  return Math.round((stageIndex(id) / (STAGES.length - 1)) * 100);
}
