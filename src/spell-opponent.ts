import { boardDistance, CAST_ROW_COUNT, cellCenter, COLUMN_COUNT } from "./board.ts";
import type { BoardPoint, DeploymentCell, Lane } from "./board.ts";
import { cardById } from "./cards.ts";
import type { Spell } from "./cards.ts";
import { TICK_RATE } from "./match-timing.ts";
import type { Match, Unit } from "./match.ts";
import type { Difficulty } from "./opponent.ts";

const castTargets = Array.from({ length: CAST_ROW_COUNT * COLUMN_COUNT }, (_, index) => {
  const cell = { row: Math.floor(index / COLUMN_COUNT), column: index % COLUMN_COUNT };
  const [lateral, pos] = cellCenter(cell);
  return { cell, pos, lateral };
});

const spellTactics = {
  easy: { line: .73, minimumHits: 3 },
  normal: { line: .60, minimumHits: 2 },
  hard: { line: .46, minimumHits: 2 },
};

interface SpellMove {
  slot: number;
  cell: DeploymentCell;
  lane: Lane;
  score: number;
}

function intercept(unit: Unit, travelTicks: number): BoardPoint {
  const previous = { pos: unit.previousPos, lateral: unit.previousLateral };
  if (boardDistance(previous, unit) > unit.card.speed / TICK_RATE + 1e-9) return unit;
  return {
    pos: Math.min(.98, Math.max(.02, unit.pos + (unit.pos - previous.pos) * travelTicks)),
    lateral: Math.min(.98, Math.max(-.98, unit.lateral + (unit.lateral - previous.lateral) * travelTicks)),
  };
}

function hitValue(unit: Unit, spell: Spell, lands: number): number {
  const damage = Math.min(unit.hp, spell.damage) / 10;
  if (unit.hp <= spell.damage) return damage + 5;
  const newSlow = Math.max(0, spell.slow - Math.max(0, Math.max(unit.snaredUntil, unit.stunnedUntil) - lands) / TICK_RATE);
  return damage + newSlow * (1.2 + unit.card.speed * 24);
}

export function planSpellMove(
  match: Match, difficulty: Difficulty, laneDanger: readonly [number, number] = [0, 0],
): SpellMove | undefined {
  const rival = match.sides[1];
  const { line, minimumHits } = spellTactics[difficulty];
  const enemies = match.units.filter(unit => unit.team === 0 && unit.hp > 0);
  if (enemies.length < minimumHits) return;

  let best: SpellMove | undefined;
  for (const [slot, id] of rival.hand.entries()) {
    const spell = cardById[id];
    if (spell?.type !== "spell" || spell.cost > rival.charge) continue;
    const delay = Math.round(spell.delay * TICK_RATE);
    const targets = enemies.filter(unit => !unit.card.airborne || spell.hitsAir).map(unit => ({
      point: difficulty === "hard" ? intercept(unit, delay - 1) : unit,
      lane: unit.lane,
      value: hitValue(unit, spell, match.tick + delay),
    })).filter(target => target.point.pos >= line);
    if (targets.length < minimumHits) continue;

    for (const target of castTargets) {
      let hits = 0;
      const value = [0, 0];
      for (const enemy of targets) {
        const distance = boardDistance(target, enemy.point);
        if (distance > spell.radius + 1e-9) continue;
        hits++;
        value[enemy.lane] += enemy.value * (1 - .16 * distance / spell.radius);
      }
      if (hits < minimumHits) continue;
      const left = value[0] > 0 ? value[0] + laneDanger[0] * .24 : 0;
      const right = value[1] > 0 ? value[1] + laneDanger[1] * .24 : 0;
      const lane: Lane = right > left ? 1 : 0;
      const other = lane === 0 ? 1 : 0;
      let score = left + right - spell.cost * .72;
      if (!value[other] && laneDanger[other] >= 26 && rival.charge - spell.cost < 3) {
        score -= Math.min(6, laneDanger[other] * .09);
      }
      if (!best || score > best.score) best = { slot, cell: target.cell, lane, score };
    }
  }
  return best;
}
