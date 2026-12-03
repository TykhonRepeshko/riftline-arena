import { byId } from "./fighters.ts";
import { clock, deploy, TICK_RATE } from "./match.ts";
import type { Match } from "./match.ts";
import { laneCell } from "./board.ts";
import type { Lane } from "./board.ts";
import { coversIncoming, keepsAntiAir, planHardMove } from "./hard-opponent.ts";
import { planSpellMove } from "./spell-opponent.ts";
import { canAttackFighter } from "./projectiles.ts";

const policies = {
  easy: { start: 4.5, delay: 3.65, jitter: 1.35, line: .73, threat: 100, reserve: 3, noise: 5, tempo: .12 },
  normal: { start: 3, delay: 3.25, jitter: 1.15, line: .62, threat: 93, reserve: 4, noise: 3.6, tempo: .24 },
  hard: { start: 1.85, delay: .95, jitter: .47, tempo: .38 },
} as const;

export type Difficulty = keyof typeof policies;
export const difficultyNames: Record<Difficulty, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
export const DEFAULT_DIFFICULTY: Difficulty = "normal";

const botDecks: Record<Difficulty, readonly string[]> = {
  easy: ["bolt-scout", "dock-guard", "arc-slinger", "storm-drake",
    "tin-mites", "rail-sniper", "drill-crawler", "frost-ring"],
  normal: ["bolt-scout", "dock-guard", "arc-slinger", "cinder-sprayer",
    "storm-drake", "rail-sniper", "drill-crawler", "ember-comet"],
  hard: ["dock-guard", "storm-drake", "rail-sniper", "patch-crew",
    "cinder-sprayer", "coil-striker", "ember-comet", "frost-ring"],
};

export function readDifficulty(value: unknown): Difficulty {
  return typeof value === "string" && Object.hasOwn(policies, value) ? value as Difficulty : DEFAULT_DIFFICULTY;
}

export function opponentDeck(difficulty: Difficulty): readonly string[] {
  return botDecks[difficulty];
}

export function createOpponent(random = Math.random, difficulty: Difficulty = DEFAULT_DIFFICULTY) {
  let nextMove = Math.round(policies[difficulty].start * TICK_RATE);
  let preferredLane: Lane = random() >= .5 ? 1 : 0;
  let seenAir = false;

  return function updateOpponent(match: Match): void {
    if (match.result || match.kind === "training" || match.kind === "challenge") return;
    seenAir ||= difficulty !== "easy" && match.units.some(unit => unit.team === 0 && unit.card.airborne);
    if (match.tick < nextMove) return;
    const { multiplier } = clock(match);
    const rival = match.sides[1];
    const policy = policies[difficulty];
    const pace = 1 + (multiplier - 1) * policy.tempo;
    if (difficulty === "hard") {
      const move = planHardMove(match, preferredLane, random, seenAir);
      if (move && deploy(match, 1, move.slot, move.cell)) {
        preferredLane = random() < .76 ? move.lane : move.lane === 0 ? 1 : 0;
        nextMove = match.tick + Math.round((policy.delay + random() * policy.jitter) * TICK_RATE / pace);
      } else {
        nextMove = match.tick + Math.round(.35 * TICK_RATE);
      }
      return;
    }

    const basic = policies[difficulty];
    const cast = planSpellMove(match, difficulty);
    if (cast && deploy(match, 1, cast.slot, cast.cell)) {
      nextMove = match.tick + Math.round((basic.delay + random() * basic.jitter) * TICK_RATE / pace);
      return;
    }
    const threats = [0, 0];
    for (const unit of match.units) {
      if (unit.team === 0 && unit.pos > basic.line && !unit.card.airborne) {
        threats[unit.lane] += unit.hp * unit.pos * (unit.card.type === "siege" ? 1.22 : 1);
      }
      if (unit.team === 1 && unit.pos > .45) threats[unit.lane] -= unit.hp * .32;
    }

    const airborne = match.units.filter(unit => unit.team === 0 && unit.pos > basic.line && unit.card.airborne
      && !match.units.some(ally => ally.team === 1 && ally.lane === unit.lane && coversIncoming(ally, unit)))
      .sort((a, b) => b.pos - a.pos)[0];
    const threatenedLane: Lane = airborne?.lane ?? (threats[1] > threats[0] ? 1 : 0);
    const defense = Boolean(airborne) || threats[threatenedLane] > basic.threat;
    const lane = defense ? threatenedLane : preferredLane;
    let best: number | null = null;
    let bestScore = -Infinity;
    for (const [slot, id] of rival.hand.entries()) {
      const card = byId[id];
      if (!card || card.cost > rival.charge || card.type === "support") continue;
      if (difficulty === "normal" && seenAir && !defense && !keepsAntiAir(rival, slot, card.cost, true)) continue;
      if (airborne && threats[lane] <= basic.threat && !canAttackFighter(card, airborne.card)) continue;
      let score = random() * basic.noise;
      if (difficulty === "easy") {
        score -= card.cost * .55;
      } else {
        score += card.cost * .12 + (defense ? card.type === "area" ? 2.5 : card.type === "siege" ? -5 : 0
          : card.type === "siege" ? .3 : 0);
      }
      if (!defense && card.airborne) score += 1.25;
      if (airborne && canAttackFighter(card, airborne.card)) score += 12;
      if (score > bestScore) {
        best = slot;
        bestScore = score;
      }
    }

    if (best === null || (!defense && multiplier === 1 && rival.charge < basic.reserve)) {
      nextMove = match.tick + Math.round(.45 * TICK_RATE);
      return;
    }
    if (deploy(match, 1, best, laneCell(lane))) {
      preferredLane = random() < .4 ? lane : lane === 0 ? 1 : 0;
    }
    nextMove = match.tick + Math.round((basic.delay + random() * basic.jitter) * TICK_RATE / pace);
  };
}
