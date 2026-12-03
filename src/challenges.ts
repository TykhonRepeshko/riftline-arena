import { COLUMN_COUNT, laneCell, ROW_COUNT } from "./board.ts";
import type { DeploymentCell } from "./board.ts";
import { defaultDeck } from "./fighters.ts";
import type { FighterId } from "./fighter-profiles.ts";
import { createMatch, deploy, MAX_CHARGE } from "./match.ts";
import type { Match } from "./match.ts";
import { CHALLENGE_SECONDS, CHALLENGE_SENTRY_MIN_HP } from "./match-timing.ts";
import type { ChallengeRules } from "./match-timing.ts";
import type { Difficulty } from "./opponent.ts";

const front = ROW_COUNT - 1;

interface ChallengeSetup {
  id: string;
  title: string;
  arena: Difficulty;
  charge: number;
  chargeBudget: number;
  deck: readonly string[];
  tip: string;
  rules: ChallengeRules;
  wave: readonly (readonly [FighterId, DeploymentCell])[];
}

export const splitDefense = {
  id: "split-defense",
  title: "Split Defense",
  arena: "normal",
  charge: 7,
  chargeBudget: 9,
  tip: "Cover the dragon with a shooter and intercept the ground push in the other lane.",
  rules: { seconds: CHALLENGE_SECONDS, minSentryHp: CHALLENGE_SENTRY_MIN_HP },
  deck: ["arc-slinger", "rail-sniper", "dock-guard", "frost-ring",
    "bolt-scout", "ember-comet", "cinder-sprayer", "spark-twins"],
  wave: [["storm-drake", { row: front, column: 1 }], ["dock-guard", laneCell(1, front)],
    ["tug-runner", { row: front - 1, column: COLUMN_COUNT - 2 }]],
} as const satisfies ChallengeSetup;

export const challenges = [splitDefense, {
  id: "frost-ambush",
  title: "Frost Ambush",
  arena: "easy",
  charge: 7,
  chargeBudget: 9,
  tip: "Let the squads bunch up to get more out of your area attacks.",
  rules: { seconds: 27, minSentryHp: 660 },
  deck: ["frost-ring", "cinder-sprayer", "dock-guard", "ember-comet",
    "bolt-scout", "breaker-rig", "patch-crew", "arc-slinger"],
  wave: [["tin-mites", laneCell(0, front)], ["spark-twins", laneCell(0, front - 1)],
    ["rivet-hound", laneCell(1, front)]],
}, {
  id: "break-the-siege",
  title: "Break the Siege",
  arena: "hard",
  charge: 8,
  chargeBudget: 10,
  tip: "Separate the fast raider from the siege engine and commit your heavy hitter on the right target.",
  rules: { seconds: 30, minSentryHp: 630 },
  deck: ["coil-striker", "rail-sniper", "dock-guard", "tin-mites",
    "ember-comet", "rivet-hound", "arc-slinger", "bolt-scout"],
  wave: [["drill-crawler", laneCell(0, front)], ["bolt-scout", laneCell(0, front - 1)],
    ["tug-runner", laneCell(1, front)]],
}] as const satisfies readonly ChallengeSetup[];

export type Challenge = typeof challenges[number];
export type ChallengeId = Challenge["id"];

export function challengeById(id: string): Challenge | undefined {
  return challenges.find(challenge => challenge.id === id);
}

export function challengeGoal({ rules }: Challenge): string {
  return `Clear the wave in ${rules.seconds} seconds and finish with at least ${rules.minSentryHp} HP on each sentry.`;
}

export function createChallenge(challenge: Challenge): Match {
  const wave = challenge.wave.map(([id]) => id);
  const waveDeck = [...new Set<string>([...wave, ...defaultDeck])].slice(0, 8);
  const match = createMatch(challenge.deck, "challenge", waveDeck);
  match.challenge = { ...challenge.rules, chargeLeftToGain: challenge.chargeBudget - challenge.charge };
  match.sides[0].charge = challenge.charge;
  match.sides[1].charge = MAX_CHARGE;
  for (const [slot, [, cell]] of challenge.wave.entries()) {
    if (!deploy(match, 1, slot, cell)) throw new Error(`Invalid opening deployment for ${challenge.title}.`);
  }
  return match;
}

export interface ChallengeAttempt {
  cleared: boolean;
  chargeSpent: number;
  leftHp: number;
  rightHp: number;
}

export interface ChallengeHistory {
  latest: ChallengeAttempt | null;
  previous: ChallengeAttempt | null;
}

export function challengeAttempt(match: Match): ChallengeAttempt {
  const player = match.sides[0];
  return { cleared: match.result?.winner === 0, chargeSpent: player.stats.chargeSpent,
    leftHp: player.towers[0].hp, rightHp: player.towers[1].hp };
}

function readAttempt(value: unknown): ChallengeAttempt | null {
  if (!value || typeof value !== "object") return null;
  const attempt = value as Partial<ChallengeAttempt>;
  const { cleared, chargeSpent, leftHp, rightHp } = attempt;
  return typeof cleared === "boolean" && typeof chargeSpent === "number" && typeof leftHp === "number"
    && typeof rightHp === "number" && [chargeSpent, leftHp, rightHp].every(n => Number.isSafeInteger(n) && n >= 0)
    ? { cleared, chargeSpent, leftHp, rightHp } : null;
}

export function readChallengeHistory(saved: string | null): ChallengeHistory {
  try {
    const record = JSON.parse(saved ?? "null") as Partial<ChallengeHistory> | null;
    const latest = readAttempt(record?.latest);
    return { latest, previous: latest ? readAttempt(record?.previous) : null };
  } catch {
    return { latest: null, previous: null };
  }
}
