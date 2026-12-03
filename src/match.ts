import { defaultDeck } from "./fighters.ts";
import type { Fighter } from "./fighters.ts";
import { cardById } from "./cards.ts";
import type { Spell } from "./cards.ts";
import { boardDistance, cellCenter, laneCell, laneCenter, validCastCell, validCell, withinBoardRange, withinRange,
  COLUMN_COUNT, CORE_DEPTH, RIVER_BANK, SENTRY_DEPTH, TILE_DEPTH } from "./board.ts";
import type { BoardPoint, DeploymentCell, Lane } from "./board.ts";
import { combatAbilities } from "./abilities.ts";
import type { AbilityEffect } from "./abilities.ts";
import { useAbility } from "./battle-abilities.ts";
import { approachPosition, bridgeWaypoint, deploymentPositions, FIGHTER_SPACING, shove, walk } from "./crowd.ts";
import { canAttackFighter, projectileWeapon } from "./projectiles.ts";
import { chargeEarned, CHALLENGE_END_TICK, CHALLENGE_SENTRY_MIN_HP, END_TICK, TICK_RATE } from "./match-timing.ts";
import type { ChallengeRules, MatchKind } from "./match-timing.ts";
export { clock, TICK_RATE } from "./match-timing.ts";

export type Team = 0 | 1;

interface Body extends BoardPoint {
  team: Team;
  hp: number;
  maxHp: number;
}

interface Tower extends Body {
  kind: "tower";
  lane: Lane;
  ready: number;
  /** Id of the fighter this sentry is locked onto; it keeps firing at it until it falls or leaves the bank. */
  lockId?: number;
}

interface Core extends Body {
  kind: "core";
  ready: number;
}

export interface Unit extends Body {
  kind: "unit";
  id: number;
  lane: Lane;
  card: Fighter;
  ready: number;
  previousPos: number;
  previousLateral: number;
  startPos: number;
  startLateral: number;
  deployedAt: number;
  squad: number;
  target: Entity | null;
  approachAngle?: number;
  avoiding?: { id: number; turn: number };
  lastStrike?: { target: Entity; tick: number };
  abilityUsed: boolean;
  snaredUntil: number;
  frostUntil: number;
  stunnedUntil: number;
  burn?: { left: number; nextAt: number };
}

export type Structure = Tower | Core;
export type Entity = Structure | Unit;

interface Side {
  charge: number;
  hand: string[];
  queue: string[];
  towers: [Tower, Tower];
  core: Core;
  stats: { deployments: number; chargeSpent: number; abilities: number; structureDamage: number };
}

interface EffectTarget {
  target: Entity;
  depth: number;
  lateral: number;
}

interface Projectile {
  lands: number;
  damage: number;
}

interface AttackEffect {
  source: Entity;
  target: Entity;
  type: "shot" | "hit" | "heal";
  ability?: AbilityEffect;
  sourceDepth: number;
  sourceLateral: number;
  targetDepth: number;
  targetLateral: number;
  secondary: readonly EffectTarget[];
  start: number;
  end: number;
}

export type Effect = AttackEffect & (Projectile | { lands?: undefined });

export interface Impact {
  target: Entity;
  amount: number;
  kind: "damage" | "heal" | "burn";
  tick: number;
  depth: number;
  lateral: number;
}

export interface SpellCast extends BoardPoint {
  card: Spell;
  team: Team;
  start: number;
  lands: number;
  end: number;
}

export interface Match {
  kind: MatchKind;
  rules: 1 | 2;
  challenge?: ChallengeRules & { chargeLeftToGain: number };
  tick: number;
  sides: [Side, Side];
  units: Unit[];
  effects: Effect[];
  spellCasts: SpellCast[];
  impacts: Impact[];
  wrecks: { entity: Entity; tick: number }[];
  nextId: number;
  result: { winner: Team | null; reason: "core" | "health" | "challenge" } | null;
}

export const DEPLOY_DELAY_TICKS = TICK_RATE / 2;
export const MAX_CHARGE = 10;
export const STARTING_CHARGE = 5;
export const HAND_SIZE = 4;
const TOWER_HP = 900;
const CORE_HP = 1200;
const SENTRY_CLOSE_RANGE = .187;
const SENTRY_CLOSE_DAMAGE = 38;
const SENTRY_LONG_DAMAGE = 21;
const CORE_DEFENSE_RANGE = .195;
const CORE_DEFENSE_DAMAGE = 44;
const CORE_FLIGHT_TICKS = TICK_RATE / 2;
export const WRECK_TICKS = 12;
export const IMPACT_TICKS = 13;

export function validDeck(deck: readonly string[]): boolean {
  return Array.isArray(deck) && deck.length === 8 && new Set(deck).size === 8 &&
    deck.every(id => typeof id === "string" && Object.hasOwn(cardById, id));
}

function createSide(deck: readonly string[], team: Team, random?: () => number): Side {
  const queue = [...deck];
  const hand = random
    ? Array.from({ length: HAND_SIZE }, () => queue.splice(Math.floor(random() * queue.length), 1)[0])
    : queue.splice(0, HAND_SIZE);
  const ownPosition = (position: number) => team === 0 ? position : 1 - position;
  const tower = (lane: Lane): Tower => ({
    team, lane, kind: "tower", pos: ownPosition(SENTRY_DEPTH), lateral: laneCenter(lane), hp: TOWER_HP, maxHp: TOWER_HP, ready: 0,
  });
  const towers: [Tower, Tower] = [tower(0), tower(1)];
  const core: Core = { team, kind: "core", pos: ownPosition(CORE_DEPTH), lateral: 0, hp: CORE_HP, maxHp: CORE_HP, ready: 0 };
  return {
    charge: STARTING_CHARGE, hand, queue, towers, core,
    stats: { deployments: 0, chargeSpent: 0, abilities: 0, structureDamage: 0 },
  };
}

export function createMatch(
  deck: readonly string[] = defaultDeck, kind: Match["kind"] = "duel", rivalDeck: readonly string[] = defaultDeck,
  random?: () => number,
): Match {
  if (!validDeck(deck) || !validDeck(rivalDeck)) throw new RangeError("Choose eight different cards.");
  const drawOpening = kind === "training" || kind === "challenge" ? undefined : random;
  return {
    kind,
    rules: 2,
    tick: 0,
    sides: [createSide(deck, 0, drawOpening), createSide(rivalDeck, 1, drawOpening)],
    units: [],
    effects: [],
    spellCasts: [],
    impacts: [],
    wrecks: [],
    nextId: 0,
    result: null,
  };
}

export function deploy(match: Match, team: Team, slot: number, cell: DeploymentCell = laneCell(0)): boolean {
  const side = match.sides[team];
  if (match.result || !side || !Number.isInteger(slot) || slot < 0 || slot >= HAND_SIZE) return false;
  const card = cardById[side.hand[slot]];
  const nextCard = side.queue[0];
  if (!card || card.cost > side.charge || nextCard === undefined) return false;
  if (!(card.type === "spell" ? validCastCell(cell) : validCell(cell))) return false;
  const positions = card.type === "spell" ? [] : deploymentPositions(match.units, cell, team, card.count ?? 1, card.airborne);
  if (card.type !== "spell" && !positions.length) return false;

  side.charge -= card.cost;
  side.stats.deployments++;
  side.stats.chargeSpent += card.cost;
  side.queue.shift();
  side.queue.push(card.id);
  side.hand[slot] = nextCard;
  if (card.type === "spell") {
    const [lateral, pos] = cellCenter(cell);
    const lands = match.tick + Math.round(card.delay * TICK_RATE);
    match.spellCasts.push({ card, team, lateral, pos, start: match.tick, lands, end: lands + 16 });
    return true;
  }
  const lane = cell.column < COLUMN_COUNT / 2 ? 0 : 1;
  const squad = match.nextId;
  for (const { lateral, pos } of positions) {
    match.units.push({
      id: match.nextId++, team, lane, card, kind: "unit",
      pos, previousPos: pos, startPos: pos, lateral, previousLateral: lateral, startLateral: lateral,
      hp: card.hp, maxHp: card.hp, ready: match.tick + DEPLOY_DELAY_TICKS,
      deployedAt: match.tick, squad, target: null, abilityUsed: false, snaredUntil: 0, frostUntil: 0, stunnedUntil: 0,
    });
  }
  return true;
}

export function towerHealth(side: Side): number {
  return side.towers.reduce((total, tower) => total + tower.hp, 0);
}

function conclude(match: Match): void {
  if (match.kind === "training") return;
  const [player, rival] = match.sides;
  if (match.kind === "challenge") {
    const lostSentry = player.towers.some(tower => tower.hp === 0);
    const waveCleared = !match.units.some(unit => unit.team === 1);
    const deadline = match.challenge ? match.challenge.seconds * TICK_RATE : CHALLENGE_END_TICK;
    if (lostSentry || waveCleared || match.tick >= deadline) {
      const minimum = match.challenge?.minSentryHp ?? CHALLENGE_SENTRY_MIN_HP;
      const protectedSentries = player.towers.every(tower => tower.hp >= minimum);
      match.result = { winner: waveCleared && protectedSentries ? 0 : 1, reason: "challenge" };
    }
    return;
  }
  if (player.core.hp === 0 || rival.core.hp === 0) {
    const winner = player.core.hp === rival.core.hp ? null : player.core.hp === 0 ? 1 : 0;
    match.result = { winner, reason: "core" };
  } else if (match.kind === "duel" && match.tick >= END_TICK) {
    const difference = towerHealth(player) - towerHealth(rival);
    match.result = { winner: difference === 0 ? null : difference < 0 ? 1 : 0, reason: "health" };
  }
}

function closestInRange(source: Entity, targets: Unit[], range: number): Unit | null {
  let closest: Unit | null = null;
  let distance = range;
  for (const target of targets) {
    const gap = Math.abs(source.pos - target.pos);
    if (withinRange(source.pos, target.pos, distance)) {
      distance = gap;
      closest = target;
    }
  }
  return closest;
}

function onSentryBank(team: Team, depth: number): boolean {
  const homeDepth = team === 0 ? depth : 1 - depth;
  return homeDepth < RIVER_BANK - 1e-9;
}

function closestFighter(unit: Unit, enemies: Unit[], range: number): Unit | null {
  let closest: Unit | null = null;
  for (const enemy of enemies) {
    const distance = boardDistance(unit, enemy);
    if (distance > range + 1e-9) continue;
    closest = enemy;
    range = distance;
  }
  return closest;
}

function behindFrontline(unit: Unit, goal: Entity, allies: Unit[], holding: boolean): BoardPoint | undefined {
  const forward = unit.team === 0 ? 1 : -1;
  if ((goal.pos - unit.pos) * forward < -FIGHTER_SPACING) return;
  let guard: Unit | undefined;
  for (const ally of allies) {
    if (ally === unit || ally.card.type === "support" || ally.card.range > TILE_DEPTH ||
        (ally.pos - unit.pos) * forward < (holding ? -FIGHTER_SPACING * .35 : -TILE_DEPTH) ||
        (goal.pos - ally.pos) * forward < -FIGHTER_SPACING ||
        !withinBoardRange(unit, ally, TILE_DEPTH * 3.5)) continue;
    if (!guard || (ally.pos - guard.pos) * forward > 0) guard = ally;
  }
  if (!guard) return;
  const gap = Math.min(holding ? TILE_DEPTH * .55 : TILE_DEPTH,
    Math.max(FIGHTER_SPACING * 1.15, unit.card.range - guard.card.range - .015));
  return { pos: guard.pos - forward * gap,
    lateral: guard.lateral + Math.max(-.11, Math.min(.11, unit.lateral - guard.lateral)) };
}

function retreatPosition(unit: Unit, target: Entity, rear: BoardPoint | undefined, rules: Match["rules"]): BoardPoint | undefined {
  const forward = unit.team === 0 ? 1 : -1;
  const gap = boardDistance(unit, target);
  const safeGap = rules === 1 ? unit.card.range * .62 : Math.min(unit.card.range * .37, TILE_DEPTH * .9);
  if (target.kind === "unit" && gap < safeGap && gap > 1e-9) {
    const shift = (safeGap - gap) / gap;
    const away = { pos: unit.pos + (unit.pos - target.pos) * shift, lateral: unit.lateral + (unit.lateral - target.lateral) * shift };
    if (!rear || (away.pos - rear.pos) * forward <= 0 || !withinBoardRange(rear, target, unit.card.range)) return away;
  }
  if (rear && (unit.pos - rear.pos) * forward > FIGHTER_SPACING * .28 && withinBoardRange(rear, target, unit.card.range)) return rear;
}

export function step(match: Match): void {
  if (match.result) return;
  match.tick++;
  const earned = chargeEarned(match);
  if (earned) {
    const [player, rival] = match.sides;
    const challenge = match.kind === "challenge" ? match.challenge : undefined;
    const refill = Math.min(earned, MAX_CHARGE - player.charge, challenge?.chargeLeftToGain ?? earned);
    player.charge += refill;
    if (challenge) challenge.chargeLeftToGain -= refill;
    rival.charge = Math.min(MAX_CHARGE, rival.charge + earned);
  }

  const lanes: [[Unit[], Unit[]], [Unit[], Unit[]]] = [[[], []], [[], []]];
  const hits: [Entity, number, "burn"?][] = [];
  const healing: [Entity, number][] = [];
  const movement: { unit: Unit; waypoint: BoardPoint; distance: number }[] = [];
  const flanks = [new Map<Entity, BoardPoint[]>(), new Map<Entity, BoardPoint[]>()] as const;
  const shoves: [Unit, number][] = [];
  const reactions: (() => void)[] = [];
  const attackers = new Map<Tower, Unit[]>();
  function registerAttacker(source: Unit, target: Tower): void {
    if (!onSentryBank(target.team, source.pos)) return;
    const threats = attackers.get(target) ?? [];
    threats.push(source);
    attackers.set(target, threats);
  }
  for (const effect of match.effects) {
    if (effect.lands === match.tick && effect.source.kind === "unit" && effect.source.hp > 0 && effect.target.kind === "tower") {
      registerAttacker(effect.source, effect.target);
    }
  }
  for (const unit of match.units) {
    unit.previousPos = unit.pos;
    unit.previousLateral = unit.lateral;
    lanes[unit.team][unit.lane].push(unit);
    if (unit.burn && match.tick >= unit.burn.nextAt) {
      const flame = combatAbilities["cinder-sprayer"];
      hits.push([unit, flame.damage, "burn"]);
      unit.burn.left--;
      unit.burn.nextAt += Math.round(flame.interval * TICK_RATE);
      if (!unit.burn.left) unit.burn = undefined;
    }
  }

  for (const cast of match.spellCasts) {
    if (cast.lands !== match.tick) continue;
    const { card, team } = cast;
    for (const unit of match.units) {
      if (unit.team === team || (unit.card.airborne && !card.hitsAir) || !withinBoardRange(cast, unit, card.radius)) continue;
      hits.push([unit, card.damage]);
      if (card.slow) {
        unit.frostUntil = Math.max(unit.frostUntil, match.tick + Math.round(card.slow * TICK_RATE));
        unit.snaredUntil = Math.max(unit.snaredUntil, unit.frostUntil);
      }
    }
    if (!card.sentryDamage) continue;
    for (const tower of match.sides[1 - team].towers) {
      if (tower.hp > 0 && withinBoardRange(cast, tower, card.radius)) hits.push([tower, card.sentryDamage]);
    }
  }

  function recordEffect(
    source: Entity, target: Entity, type: Effect["type"], ability?: AbilityEffect,
    secondary: Entity[] = [], projectile?: Projectile,
  ): void {
    if (ability) match.sides[source.team].stats.abilities++;
    const effect: AttackEffect = {
      source, target, type, ability, sourceDepth: source.pos, sourceLateral: source.lateral,
      targetDepth: target.pos, targetLateral: target.lateral,
      secondary: secondary.map(recipient => ({ target: recipient, depth: recipient.pos, lateral: recipient.lateral })),
      start: match.tick, end: projectile ? projectile.lands + 8 : match.tick + (ability ? 14 : 9),
    };
    match.effects.push(projectile ? { ...effect, ...projectile } : effect);
  }

  function act(
    source: Entity, target: Entity, interval: number,
    type: Effect["type"], targets: Entity[], amount: number,
  ): void {
    if (source.ready > match.tick) return;
    let recovery = interval;
    if (source.kind === "unit" && target.kind === "tower" && type === "hit") registerAttacker(source, target);
    let ability: AbilityEffect | undefined;
    let extra: { target: Unit; amount: number }[] | undefined;
    if (source.kind === "unit" && !source.abilityUsed) {
      const opponents = lanes[1 - source.team][source.lane];
      const bonus = useAbility({
        source, target, recipients: targets, allies: lanes[source.team][source.lane],
        enemies: type === "hit" ? opponents.filter(unit => canAttackFighter(source.card, unit.card)) : opponents,
        tick: match.tick, tickRate: TICK_RATE, rules: match.rules,
      });
      if (bonus) {
        ability = combatAbilities[source.card.id].id;
        source.abilityUsed = true;
        amount += bonus.amount ?? 0;
        recovery = bonus.recovery ?? recovery;
        if (bonus.apply) reactions.push(bonus.apply);
        if (bonus.shove && target.kind === "unit") shoves.push([target, bonus.shove]);
        extra = bonus.changes;
      }
    }
    source.ready = match.tick + Math.round(recovery * TICK_RATE);
    if (source.kind === "unit") source.lastStrike = { target, tick: match.tick };
    const weapon = type === "shot" && source.kind === "unit" ? projectileWeapon(source.card.id) : undefined;
    if (weapon) {
      const duration = Math.max(4, Math.min(8, Math.round(boardDistance(source, target) / weapon.speed * TICK_RATE)));
      const lands = match.tick + duration;
      recordEffect(source, target, type, ability, [], { lands, damage: amount });
      return;
    }
    const totals = new Map(targets.map(recipient => [recipient, amount]));
    for (const change of extra ?? []) {
      totals.set(change.target, (totals.get(change.target) ?? 0) + change.amount);
    }
    for (const [recipient, power] of totals) {
      (type === "heal" ? healing : hits).push([recipient, power]);
    }
    recordEffect(source, target, type, ability, [...totals.keys()].filter(recipient => recipient !== target));
  }

  function moveTowards(unit: Unit, waypoint: BoardPoint, stopDistance = 0, pace = 1): void {
    const distance = boardDistance(unit, waypoint) - stopDistance;
    const slowed = match.tick < unit.snaredUntil ? combatAbilities["rivet-hound"].speedFactor : 1;
    const stride = unit.card.speed * slowed * pace / TICK_RATE;
    if (distance > 1e-9 && stride > 0) movement.push({ unit, waypoint, distance: Math.min(distance, stride) });
  }

  for (const unit of match.units) {
    if (match.tick < Math.max(unit.deployedAt + DEPLOY_DELAY_TICKS, unit.stunnedUntil)) continue;
    const card = unit.card;
    const opponent = match.sides[1 - unit.team];
    const tower = opponent.towers[unit.lane];
    const structure = tower.hp > 0 ? tower : opponent.core;
    const enemies = lanes[1 - unit.team][unit.lane].filter(other => canAttackFighter(card, other.card));
    const allies = lanes[unit.team][unit.lane];
    const backliner = !card.airborne && (card.type === "ranged" || card.id === "cinder-sprayer");
    const locked = unit.target;
    const validLock = locked && (locked.kind !== "unit" || card.type === "support" || canAttackFighter(card, locked.card));
    let target: Entity | null = validLock && locked.hp > 0 && withinBoardRange(unit, locked, card.range)
      ? locked : null;

    if (card.type === "support") {
      if (!target || target.hp === target.maxHp) {
        target = null;
        let missing = 0;
        for (const ally of allies) {
          const deficit = ally.maxHp - ally.hp;
          if (ally !== unit && deficit > missing && withinBoardRange(ally, unit, card.range)) {
            target = ally;
            missing = deficit;
          }
        }
      }
    } else {
      if (!target) target = closestFighter(unit, enemies, card.range);
      if (!target && structure.hp > 0 && withinBoardRange(unit, structure, card.range)) target = structure;
    }
    unit.target = target;
    if (target) {
      if (card.type === "support") {
        act(unit, target, card.interval, "heal", [target], card.power);
      } else if (backliner && unit.ready > match.tick) {
        const rear = behindFrontline(unit, target, allies, match.rules !== 1);
        const retreat = retreatPosition(unit, target, rear, match.rules);
        if (retreat) moveTowards(unit, bridgeWaypoint(unit, retreat), 0, match.rules === 1 ? .72 : .42);
      } else {
        const projectile = projectileWeapon(card.id);
        const splash = !projectile && card.splash;
        const targets = target.kind === "unit" && splash
          ? enemies.filter(other => withinBoardRange(other, target, splash)) : [target];
        act(unit, target, card.interval, projectile ? "shot" : "hit", targets, card.power);
      }
      continue;
    }

    const searchRange = card.range + TILE_DEPTH * 1.5;
    const pursuit = card.type === "support" ? null
      : validLock && locked.kind === "unit" && locked.hp > 0 && withinBoardRange(unit, locked, searchRange) ? locked
        : closestFighter(unit, enemies, searchRange);
    if (pursuit) unit.target = pursuit;
    const goal = pursuit ?? structure;
    if (goal.hp === 0) continue;
    const rear = backliner ? behindFrontline(unit, goal, allies, match.rules !== 1) : undefined;
    if (rear) {
      const waypoint = bridgeWaypoint(unit, rear);
      moveTowards(unit, waypoint, waypoint === rear ? FIGHTER_SPACING * .1 : 0);
      continue;
    }
    let waypoint = bridgeWaypoint(unit, goal);
    let stopDistance = waypoint === goal ? card.range * .9 : 0;
    if (waypoint === goal && (goal.kind !== "unit" || card.range <= TILE_DEPTH) && withinBoardRange(unit, goal, searchRange)) {
      const layer = flanks[unit.card.airborne ? 1 : 0];
      const reserved = layer.get(goal) ?? [];
      const nearbyUnits = match.units.filter(other => other !== unit && other.card.airborne === unit.card.airborne &&
        withinBoardRange(goal, other, card.range + TILE_DEPTH));
      const spot = approachPosition(unit, goal, nearbyUnits, reserved, goal === locked ? unit.approachAngle : undefined);
      unit.approachAngle = spot?.angle;
      if (spot) {
        reserved.push(spot.point);
        layer.set(goal, reserved);
        waypoint = bridgeWaypoint(unit, spot.point);
        stopDistance = 0;
      }
    } else unit.approachAngle = undefined;
    moveTowards(unit, waypoint, stopDistance);
  }

  for (const side of match.sides) {
    for (const tower of side.towers) {
      if (tower.hp === 0) continue;
      const threats = attackers.get(tower) ?? [];
      const inReach = lanes[1 - tower.team][tower.lane].filter(unit => unit.hp > 0 && onSentryBank(tower.team, unit.pos));
      // A sentry keeps its target until that fighter falls or leaves the bank, then picks a new one.
      const locked = tower.lockId === undefined ? undefined : inReach.find(unit => unit.id === tower.lockId);
      const target = locked ?? closestInRange(tower, threats, Infinity) ?? closestInRange(tower, inReach, Infinity);
      tower.lockId = target?.id;
      if (target) {
        const close = Math.abs(tower.pos - target.pos) <= SENTRY_CLOSE_RANGE;
        act(tower, target, .85, "shot", [target], threats.includes(target) || close ? SENTRY_CLOSE_DAMAGE : SENTRY_LONG_DAMAGE);
      }
    }
    const { core } = side;
    if (core.hp > 0 && core.ready <= match.tick) {
      let target: Unit | null = null;
      let range = CORE_DEFENSE_RANGE;
      for (const tower of side.towers) {
        if (tower.hp > 0) continue;
        const exposed = closestInRange(core, lanes[1 - core.team][tower.lane], range);
        if (exposed) {
          target = exposed;
          range = Math.abs(core.pos - exposed.pos);
        }
      }
      if (target) {
        core.ready = match.tick + Math.round(.85 * TICK_RATE);
        recordEffect(core, target, "shot", undefined, [], { lands: match.tick + CORE_FLIGHT_TICKS, damage: CORE_DEFENSE_DAMAGE });
      }
    }
  }

  for (const [unit, distance] of shoves) shove(unit, distance, match.units);
  const progress = (unit: Unit) => unit.team === 0 ? unit.previousPos : 1 - unit.previousPos;
  movement.sort((a, b) => progress(b.unit) - progress(a.unit));
  for (const { unit, waypoint, distance } of movement) {
    if (unit.pos === unit.previousPos) walk(unit, waypoint, distance, match.units);
  }
  for (const react of reactions) react();
  for (const effect of match.effects) {
    if (effect.lands !== match.tick) continue;
    const { target } = effect;
    effect.targetDepth = target.pos;
    effect.targetLateral = target.lateral;
    if (target.hp > 0) hits.push([target, effect.damage]);
    if (effect.source.kind !== "unit") continue;
    const { source, ability } = effect;
    if (ability === "storm-shock" && target.kind === "unit" && target.hp > 0) {
      const shock = combatAbilities["storm-drake"];
      target.stunnedUntil = Math.max(target.stunnedUntil, match.tick + Math.round(shock.duration * TICK_RATE));
    }
    const nearby = lanes[1 - source.team][source.lane].filter(unit => unit !== target);
    const splash = source.card.splash;
    const secondary: [Unit, number][] = [];
    if (splash && target.kind === "unit") {
      for (const unit of nearby) {
        if (withinBoardRange(unit, target, splash)) secondary.push([unit, source.card.power]);
      }
    }
    if (ability === "tidal-volley") {
      const volley = combatAbilities["tide-engine"];
      for (const unit of nearby) {
        if (withinBoardRange(unit, target, volley.radius)) secondary.push([unit, volley.damage]);
      }
    }
    if (ability === "cinder-burst") {
      const flame = combatAbilities["cinder-sprayer"];
      const victims = [...secondary.map(([unit]) => unit), ...(target.kind === "unit" && target.hp > 0 ? [target] : [])];
      for (const unit of victims) {
        unit.burn ??= { left: flame.pulses, nextAt: match.tick + Math.round(flame.interval * TICK_RATE) };
      }
    }
    hits.push(...secondary);
    effect.secondary = secondary.map(([unit]) => ({ target: unit, depth: unit.pos, lateral: unit.lateral }));
  }
  for (const [target, amount] of healing) {
    const healed = Math.min(target.maxHp - target.hp, amount);
    target.hp += healed;
    if (healed) match.impacts.push({ target, amount: healed, kind: "heal", tick: match.tick, depth: target.pos, lateral: target.lateral });
  }
  for (const [target, amount, kind = "damage"] of hits) {
    const wasAlive = target.hp > 0;
    let damage = amount;
    if (target.kind === "unit" && target.card.id === "dock-guard" && target.hp > 0 && !target.abilityUsed) {
      const brace = combatAbilities["dock-guard"];
      damage -= Math.min(brace.cap, Math.floor(amount * brace.ratio));
      target.abilityUsed = true;
      recordEffect(target, target, "hit", brace.id);
    }
    const dealt = Math.min(target.hp, damage);
    target.hp -= dealt;
    if (dealt) {
      match.impacts.push({ target, amount: dealt, kind, tick: match.tick, depth: target.pos, lateral: target.lateral });
      if (target.kind !== "unit") match.sides[1 - target.team].stats.structureDamage += dealt;
    }
    if (wasAlive && target.hp === 0) match.wrecks.push({ entity: target, tick: match.tick });
  }
  match.units = match.units.filter(unit => unit.hp > 0);
  match.wrecks = match.wrecks.filter(wreck => match.tick - wreck.tick < WRECK_TICKS);
  match.impacts = match.impacts.filter(impact => match.tick - impact.tick < IMPACT_TICKS);
  match.effects = match.effects.filter(effect => effect.end > match.tick);
  if (match.spellCasts.length) match.spellCasts = match.spellCasts.filter(cast => cast.end > match.tick);
  conclude(match);
}

