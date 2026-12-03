export const TICK_RATE = 20;
export const CHARGE_INTERVAL_SECONDS = 1.6;
export const CHARGE_INTERVAL_TICKS = Math.round(CHARGE_INTERVAL_SECONDS * TICK_RATE);
export const REGULATION_SECONDS = 120;
export const OVERTIME_SECONDS = 30;
export const DUEL_SECONDS = REGULATION_SECONDS + OVERTIME_SECONDS * 2;
export const CHALLENGE_SECONDS = 25;
export const CHALLENGE_END_TICK = CHALLENGE_SECONDS * TICK_RATE;
export const CHALLENGE_SENTRY_MIN_HP = 600;

const regulationEnd = REGULATION_SECONDS * TICK_RATE;
const doubleEnd = (REGULATION_SECONDS + OVERTIME_SECONDS) * TICK_RATE;
const duelEnd = DUEL_SECONDS * TICK_RATE;
export const END_TICK = duelEnd;

const stages = {
  training: { phase: "training", multiplier: 1, start: 0, end: Infinity, chargeAtStart: 0 },
  challenge: { phase: "challenge", multiplier: 1, start: 0, end: CHALLENGE_END_TICK, chargeAtStart: 0 },
  regulation: { phase: "regulation", multiplier: 1, start: 0, end: regulationEnd, chargeAtStart: 0 },
  double: { phase: "double", multiplier: 2, start: regulationEnd, end: doubleEnd, chargeAtStart: regulationEnd },
  triple: { phase: "triple", multiplier: 3, start: doubleEnd, end: duelEnd,
    chargeAtStart: regulationEnd + 2 * (doubleEnd - regulationEnd) },
} as const;

export type MatchKind = "duel" | "training" | "practice" | "challenge";
export interface ChallengeRules { seconds: number; minSentryHp: number }
type TimingInput = { kind: MatchKind; tick: number; challenge?: ChallengeRules };

function stageAt({ kind, challenge }: TimingInput, tick: number) {
  if (kind === "challenge") return challenge ? { ...stages.challenge, end: challenge.seconds * TICK_RATE } : stages.challenge;
  if (kind !== "duel") return stages.training;
  if (tick < regulationEnd) return stages.regulation;
  return tick < doubleEnd ? stages.double : stages.triple;
}

export function clock(match: TimingInput) {
  const { tick } = match;
  const stage = stageAt(match, tick);
  const elapsedTicks = Math.min(tick, stage.end) - stage.start;
  return {
    phase: stage.phase,
    multiplier: stage.multiplier,
    elapsedTicks,
    remaining: stage.phase === "training" ? 0 : Math.max(0, Math.ceil((stage.end - tick) / TICK_RATE)),
  };
}

function elapsedCharge(stage: (typeof stages)[keyof typeof stages], tick: number): number {
  return stage.chargeAtStart + (Math.min(tick, stage.end) - stage.start) * stage.multiplier;
}

// Finish the boundary tick at the old rate and carry partial charge into the next stage.
export function chargeEarned(match: TimingInput): number {
  const { tick } = match;
  const stage = stageAt(match, tick - 1);
  return Math.floor(elapsedCharge(stage, tick) / CHARGE_INTERVAL_TICKS)
    - Math.floor(elapsedCharge(stage, tick - 1) / CHARGE_INTERVAL_TICKS);
}

export function chargeProgress(match: TimingInput, blend = 0): number {
  const { tick } = match;
  const stage = stageAt(match, tick);
  if (tick >= stage.end) return 0;
  const accrued = elapsedCharge(stage, tick) % CHARGE_INTERVAL_TICKS;
  return Math.min(1, (accrued + blend * stage.multiplier) / CHARGE_INTERVAL_TICKS);
}

export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
