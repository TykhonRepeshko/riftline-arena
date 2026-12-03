import { byId } from "./fighters.ts";
import type { Fighter } from "./fighters.ts";
import { boardDistance, BRIDGE_DEPTH, ROW_COUNT, SENTRY_FRONT_ROW, cellCenter, laneCell, withinBoardRange } from "./board.ts";
import type { DeploymentCell, Lane } from "./board.ts";
import { towerHealth } from "./match.ts";
import type { Match, Unit } from "./match.ts";
import { clock } from "./match-timing.ts";
import { planSpellMove } from "./spell-opponent.ts";
import { canAttackFighter, projectileWeapon } from "./projectiles.ts";

const frontRow = ROW_COUNT - 1;
const launchRows = [0, SENTRY_FRONT_ROW, SENTRY_FRONT_ROW + 1, frontRow];

interface LaneStatus {
  lane: Lane;
  incoming: Unit[];
  allies: Unit[];
  lead: Unit | undefined;
  airThreat: Unit | undefined;
  danger: number;
}

function damageRate(card: Fighter): number {
  return card.power / card.interval;
}

export function coversIncoming(defender: Unit, attacker: Unit): boolean {
  const reach = defender.card.range + (defender.card.speed + attacker.card.speed) * 1.5;
  const target = defender.target;
  if (attacker.card.airborne && target && target !== attacker && !(
    target.kind === "unit" && target.card.airborne) && target.hp > 0 && withinBoardRange(defender, target, defender.card.range)) return false;
  return canAttackFighter(defender.card, attacker.card) && withinBoardRange(defender, attacker, reach);
}

export function keepsAntiAir(side: Match["sides"][1], slot: number, cost: number, saveCharge: boolean): boolean {
  const shooterCost = (id: string) => {
    const card = byId[id];
    return card && !card.airborne && projectileWeapon(card.id) ? card.cost : Infinity;
  };
  if (!side.hand.some(id => shooterCost(id) < Infinity)) return true;
  const after = Math.min(...side.hand.map((id, index) => shooterCost(index === slot ? side.queue[0] : id)));
  return after < Infinity && (!saveCharge || side.charge - cost >= after);
}

function laneStatus(match: Match, lane: Lane): LaneStatus {
  const tower = match.sides[1].towers[lane];
  const exposed = tower.hp === 0;
  const objective = exposed ? match.sides[1].core : tower;
  const incoming = match.units.filter(unit => unit.team === 0 && unit.lane === lane
    && unit.pos + unit.card.speed >= BRIDGE_DEPTH);
  const allies = match.units.filter(unit => unit.team === 1 && unit.lane === lane);
  let pressure = 0;
  let airPressure = 0;
  let lead: Unit | undefined;
  let airThreat: Unit | undefined;
  for (const attacker of incoming) {
    if (!lead || attacker.pos > lead.pos) lead = attacker;
    const card = attacker.card;
    const timeToStrike = Math.max(0, boardDistance(objective, attacker) - card.range) / Math.max(.01, card.speed);
    const structureThreat = card.type === "siege" ? 1.55 : card.type === "support" ? .24 : 1;
    const threat = damageRate(card) * structureThreat * (.55 + .45 * attacker.hp / attacker.maxHp)
      / (.7 + timeToStrike * .27);
    pressure += threat;
    if (card.airborne && !allies.some(unit => coversIncoming(unit, attacker))) {
      airPressure += threat;
      if (!airThreat || attacker.pos > airThreat.pos) airThreat = attacker;
    }
  }
  const blocked = lead ? allies.reduce((total, unit) => {
    if (!coversIncoming(unit, lead)) return total;
    return total + (damageRate(unit.card) * .7 + unit.hp * .075);
  }, 0) : 0;
  const vulnerability = 1 + (1 - objective.hp / objective.maxHp) * .48 + (exposed ? .48 : 0);
  return { lane, incoming, allies, lead, airThreat, danger: Math.max(airPressure * vulnerability, pressure * vulnerability - blocked) };
}

function supportPosition(card: Fighter, { lane, allies, lead }: LaneStatus): { cell: DeploymentCell; value: number } | undefined {
  let best: { cell: DeploymentCell; value: number } | undefined;
  for (const row of launchRows) {
    const cell = laneCell(lane, row);
    const [lateral, depth] = cellCenter(cell);
    const position = { pos: 1 - depth, lateral };
    if (lead && position.pos <= lead.pos + .045) continue;
    let repair = 0;
    for (const ally of allies) {
      const deficit = ally.maxHp - ally.hp;
      if (ally.card.type !== "support" && deficit >= 35 && position.pos >= ally.pos && withinBoardRange(position, ally, card.range)) {
        repair += Math.min(95, deficit);
      }
    }
    if (repair > (best?.value ?? 0)) best = { cell, value: repair };
  }
  return best;
}

function defenseScore(card: Fighter, { incoming, lead, airThreat }: LaneStatus): number {
  const targets = incoming.filter(unit => canAttackFighter(card, unit.card));
  if (!targets.length) return -20;
  const squad = card.count ?? 1;
  let score = Math.min(8, damageRate(card) * squad * .075) + card.hp * squad * .004 - card.cost * .72;
  if (card.type === "area") {
    const radius = card.splash ?? 0;
    const cluster = Math.max(...targets.map(unit => targets.filter(other => withinBoardRange(unit, other, radius)).length));
    score += 1 + Math.min(3, cluster - 1) * 5.6;
  }
  if (targets.some(unit => unit.hp >= 265 || unit.card.type === "siege")) {
    score += card.power >= 90 ? 5.5 : squad > 1 ? 1.25 : 0;
  }
  if (airThreat && canAttackFighter(card, airThreat.card)) score += card.airborne ? 15 : 19;
  if (lead && targets.some(unit => unit.card.type === "ranged" && withinBoardRange(unit, lead, .13))) {
    if (card.type === "melee") score += card.speed * 60;
    if (card.type === "ranged") score += card.range >= .21 ? 2.5 : -.5;
  }
  if (squad > 1 && incoming.some(unit => unit.card.type === "area")) score -= 5;
  return score;
}

export function planHardMove(match: Match, preferred: Lane, random: () => number, seenAir: boolean) {
  const [player, rival] = match.sides;
  const time = clock(match);
  const defendingLead = time.phase === "triple" && towerHealth(rival) > towerHealth(player);
  const left = laneStatus(match, 0);
  const right = laneStatus(match, 1);
  const status = [left, right];
  const [first, second] = status.sort((a, b) => b.danger - a.danger);
  const defenseThreshold = defendingLead ? 18 : 26;
  const defenders = rival.hand.map(id => byId[id]).filter(Boolean);
  const threatened = status.filter(({ danger, incoming }) => danger >= defenseThreshold
    && defenders.some(card => incoming.some(unit => canAttackFighter(card, unit.card))));
  const defending = threatened.length > 0;
  let best = planSpellMove(match, "hard", [left.danger, right.danger]);
  for (const current of status) {
    const { lane, allies, danger, lead, airThreat, incoming } = current;
    if (defending && !threatened.includes(current)) continue;
    const otherDanger = lane === first.lane ? second.danger : first.danger;
    const exposed = player.towers[lane].hp === 0;
    const tower = player.towers[lane];
    const pushing = allies.some(unit => unit.pos < .66 && unit.hp > 140 && unit.card.type !== "support");
    const enemyShooters = match.units.filter(unit => unit.team === 0 && unit.lane === lane && projectileWeapon(unit.card.id)).length;
    const laneValue = defending ? danger * .24 : (1 - tower.hp / tower.maxHp) * 7 + Number(lane === preferred) * 1.4;
    for (const [slot, id] of rival.hand.entries()) {
      const card = byId[id];
      if (!card || card.cost > rival.charge) continue;
      const antiAir = airThreat && canAttackFighter(card, airThreat.card);
      if (defending && card.type !== "support" && !incoming.some(unit => canAttackFighter(card, unit.card))) continue;
      if (!defending && rival.charge < (defendingLead ? 8 : time.multiplier === 1 ? 4 : 3)) continue;
      if (!defending && defendingLead && rival.charge - card.cost < 3) continue;
      if (!antiAir && danger < 72 && !keepsAntiAir(rival, slot, card.cost, seenAir)) continue;
      const depth = (antiAir ? airThreat.pos : lead?.pos) ?? BRIDGE_DEPTH;
      const ranged = card.type === "ranged" || antiAir;
      let row = frontRow;
      if (defending && (depth > .81 || (ranged && depth > .7))) row = 0;
      else if ((defending && depth > .66) || (!defending && ranged && pushing)) row = SENTRY_FRONT_ROW;
      let cell = laneCell(lane, row);
      let score = laneValue + random() * .55;
      if (card.type === "support") {
        const support = supportPosition(card, current);
        if (!support) continue;
        cell = support.cell;
        score += 4 + support.value * .09;
      } else if (defending) {
        score += defenseScore(card, current);
      } else {
        score += card.cost * .38 + (ranged && pushing ? 3.5 : 0);
        if (card.type === "siege") score += 2.8 + (pushing ? 2 : 0) + (exposed ? 2 : 0);
        if (card.airborne) score += 2 - Math.min(7, enemyShooters * 4);
      }
      if (otherDanger >= defenseThreshold && rival.charge - card.cost < 3) {
        score -= Math.min(6, otherDanger * .09) * (first.danger > 110 ? .55 : 1);
      }
      if (!best || score > best.score) best = { slot, cell, lane, score };
    }
  }
  return best;
}
