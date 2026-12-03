import { clock, DEPLOY_DELAY_TICKS, IMPACT_TICKS, TICK_RATE, WRECK_TICKS } from "./match.ts";
import type { Effect, Entity, Impact, Match, Structure, Unit } from "./match.ts";
import { drawRobot, fighterAltitude, robotSize, setBoardScale, TEAM_TONES } from "./robots.ts";
import { drawAbilityEffect, strikePose } from "./ability-effects.ts";
import { drawAirWake, drawCombatEffect, drawCoreFireballImpact, drawDeployment, drawEffectsOnUnit, drawFireballFlight, drawImpact,
  drawFighterProjectile, drawFighterShotImpact, drawOvertimeRails, drawTravel, drawWreck } from "./battle-effects.ts";
import { BOARD_WIDTH as W, BOARD_HEIGHT as H, RIVER_BANK, boardDistance, cellCenter, depthScale, project, withinBoardRange } from "./board.ts";
import type { DeploymentCell } from "./board.ts";
import { deploymentPositions } from "./crowd.ts";
import type { Fighter } from "./fighters.ts";
import type { Card } from "./cards.ts";
import { drawSpellArea, drawSpellCast, drawSpellGround } from "./spell-effects.ts";
import { drawStation, drawCurrent } from "./station.ts";
import type { TerrainPalette } from "./arena-themes.ts";
import { coreMuzzle, drawStructure, sentryMuzzle, structureScale } from "./structures.ts";
import { OVERTIME_SECONDS } from "./match-timing.ts";
import { projectileWeapon } from "./projectiles.ts";

function depth(entity: Entity, blend: number): number {
  return entity.kind === "unit"
    ? entity.previousPos + (entity.pos - entity.previousPos) * blend : entity.pos;
}

function locate(entity: Entity, blend: number): [number, number] {
  const lateral = entity.kind === "unit"
    ? entity.previousLateral + (entity.lateral - entity.previousLateral) * blend : entity.lateral;
  return project(lateral, depth(entity, blend));
}

function healthBar(
  ctx: CanvasRenderingContext2D, entity: Entity, x: number, y: number, width: number, trailingDamage: number,
): void {
  if (entity.hp <= 0) return;
  const unit = entity.kind === "unit";
  const height = unit ? 5 : 7;
  // Keep bars and the structure HP label inside the canvas near the far edge.
  y = Math.max(unit ? 3 : 22, y);
  const left = x - width / 2;
  const ratio = entity.hp / entity.maxHp;
  ctx.beginPath();
  ctx.roundRect(left - 1.5, y - 1.5, width + 3, height + 3, 2);
  ctx.fillStyle = "#0a1823";
  ctx.fill();
  ctx.fillStyle = "#36525f";
  ctx.fillRect(left, y, width, height);
  const trail = Math.min(1, ratio + trailingDamage / entity.maxHp);
  if (trail > ratio) {
    ctx.fillStyle = "#ffd08a";
    ctx.fillRect(left + width * ratio, y, width * (trail - ratio), height);
  }
  ctx.fillStyle = TEAM_TONES[entity.team];
  ctx.fillRect(left, y, width * ratio, height);
  ctx.fillStyle = "#ffffff5c";
  ctx.fillRect(left, y, width * ratio, 1);
  if (unit) return;
  ctx.font = "700 18px Fredoka, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#0a1823";
  ctx.strokeText(String(entity.hp), x, y - 4);
  ctx.fillStyle = "#eff7f4";
  ctx.fillText(String(entity.hp), x, y - 4);
}

function fighterScale(card: Fighter, position: number): number {
  // Near fighters are drawn at 1.62, far ones shrink with the board's taper.
  return robotSize(card) / 15 * 1.62 * depthScale(position) * 1.2;
}

function unitScale(unit: Unit): number {
  return fighterScale(unit.card, unit.pos);
}

function firingAngle(structure: Structure, attack: Effect | undefined): number {
  if (!attack) return structure.team === 0 ? -Math.PI / 2 : Math.PI / 2;
  const [x, y] = locate(structure, 1);
  const [tx, ty] = project(attack.targetLateral, attack.targetDepth);
  return Math.atan2(ty - y, tx - x);
}

function effectProgress(effect: Effect, time: number): number {
  return Math.max(0, Math.min(1, (time - effect.start) / (effect.end - effect.start)));
}

export function fighterHeading(unit: Unit, attack: Effect | undefined, blend: number, walking: boolean): number {
  const [x, y] = locate(unit, blend);
  const target = unit.target;
  const closeTarget = target && target.hp > 0 && withinBoardRange(unit, target, unit.card.range);
  if (attack && attack.source !== attack.target) {
    const [sx, sy] = project(attack.sourceLateral, attack.sourceDepth);
    const [tx, ty] = project(attack.targetLateral, attack.targetDepth);
    if (sx !== tx || sy !== ty) return Math.atan2(ty - sy, tx - sx);
  }
  if (closeTarget || (target && target.hp > 0 && !walking)) {
    const [tx, ty] = locate(target, blend);
    if (tx !== x || ty !== y) return Math.atan2(ty - y, tx - x);
  }
  if (walking) {
    const [fromX, fromY] = locate(unit, 0);
    const [toX, toY] = locate(unit, 1);
    return Math.atan2(toY - fromY, toX - fromX);
  }
  return unit.team === 0 ? -Math.PI / 2 : Math.PI / 2;
}

function attackWindup(unit: Unit, attack: Effect | undefined, tick: number): number {
  const target = attack?.target ?? unit.target;
  if (attack) {
    const progress = attack.lands !== undefined
      ? Math.max(0, (tick - attack.start) / (attack.lands - attack.start)) : effectProgress(attack, tick);
    return attack.ability ? strikePose(progress, attack.ability)
      : Math.min(1, progress * 13) * Math.pow(1 - progress, attack.type === "shot" ? 3 : 1.8);
  }
  if (target && target.hp > 0 && unit.stunnedUntil <= tick && withinBoardRange(unit, target, unit.card.range)) {
    const untilStrike = unit.ready - tick;
    if (untilStrike > 0 && untilStrike < 4) return -.38 * (1 - untilStrike / 4);
  }
  return 0;
}

function latestImpacts(impacts: Impact[]): Map<Entity, Impact> {
  const latest = new Map<Entity, Impact>();
  for (const impact of impacts) {
    const previous = latest.get(impact.target);
    const combined = previous && previous.tick === impact.tick && (previous.kind === "heal") === (impact.kind === "heal");
    latest.set(impact.target, combined ? { ...impact, amount: previous.amount + impact.amount } : impact);
  }
  return latest;
}

function impactPoint(entity: Entity, lateral: number, position: number): [number, number] {
  const [x, y] = project(lateral, position);
  const scale = entity.kind === "unit" ? fighterScale(entity.card, position) : structureScale(entity);
  const height = entity.kind === "unit" ? 9 * scale + fighterAltitude(entity.card, scale) : 24 * scale;
  return [x, y - height];
}

function movingImpactPoint(entity: Entity, blend: number): [number, number] {
  const fraction = entity.hp > 0 ? blend : 1;
  const lateral = entity.kind === "unit"
    ? entity.previousLateral + (entity.lateral - entity.previousLateral) * fraction : entity.lateral;
  return impactPoint(entity, lateral, depth(entity, fraction));
}

function drawProjectile(
  ctx: CanvasRenderingContext2D, effect: Extract<Effect, { lands: number }>, muzzle: [number, number] | undefined,
  time: number, blend: number, motion: boolean,
): void {
  const { source, target, lands } = effect;
  const flying = time < lands;
  const aim = flying ? movingImpactPoint(target, blend) : impactPoint(target, effect.targetLateral, effect.targetDepth);
  const flight = (time - effect.start) / (lands - effect.start);
  const linger = effect.end - lands;
  const burst = (time - lands) / linger;
  if (source.kind === "core") {
    if (flying) drawFireballFlight(ctx, coreMuzzle(source), aim, flight, source.team, motion);
    else drawCoreFireballImpact(ctx, aim, burst, motion);
    return;
  }
  if (source.kind !== "unit") return;
  const weapon = projectileWeapon(source.card.id);
  if (!weapon) return;
  const from = muzzle ?? impactPoint(source, effect.sourceLateral, effect.sourceDepth);
  if (flying) {
    drawFighterProjectile(ctx, weapon, from, aim, flight, motion, Boolean(effect.ability));
    return;
  }
  drawFighterShotImpact(ctx, weapon, aim, burst, motion);
  if (effect.ability) {
    const secondary = effect.secondary.map(({ target, depth, lateral }) => impactPoint(target, lateral, depth));
    drawAbilityEffect(ctx, effect.ability, from, aim, burst, 1.18, secondary, true);
  }
}

interface Placement {
  card: Card;
  cell: DeploymentCell;
}

function drawPlacement(ctx: CanvasRenderingContext2D, { card, cell }: Placement, units: readonly Unit[]): void {
  if (card.type === "spell") {
    const [lateral, pos] = cellCenter(cell);
    drawSpellArea(ctx, { lateral, pos }, card);
    return;
  }
  for (const { lateral, pos } of deploymentPositions(units, cell, 0, card.count ?? 1, card.airborne)) {
    const [x, y] = project(lateral, pos);
    ctx.save();
    ctx.globalAlpha = .66;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 20, 9, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "#dcffee";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawRobot(ctx, card, x, y, fighterScale(card, pos), 0, false, 0, 0);
    ctx.restore();
  }
}

const MAX_DENSITY = 3;
const ABILITY_FLASH_TICKS = 12;

/** Backing-store pixels per board unit, so the arena stays sharp on scaled and high-density screens. */
function canvasDensity(canvas: HTMLCanvasElement): number {
  const shown = canvas.clientWidth || W;
  const density = shown * (window.devicePixelRatio || 1) / W;
  return Math.min(MAX_DENSITY, Math.max(1, Math.round(density * 4) / 4));
}

interface BarSlot {
  x: number;
  y: number;
  width: number;
}

/** Lift overlapping unit health bars so each one stays readable in a crowd. */
function separateBars(slots: BarSlot[]): void {
  const placed: BarSlot[] = [];
  for (const slot of [...slots].sort((a, b) => b.y - a.y)) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const blocker = placed.find(other => Math.abs(other.x - slot.x) < (other.width + slot.width) / 2 + 2 &&
        Math.abs(other.y - slot.y) < 8);
      if (!blocker) break;
      slot.y = blocker.y - 8;
    }
    placed.push(slot);
  }
}

function drawAbilityFlash(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number, color: string): void {
  const fade = 1 - progress;
  ctx.save();
  ctx.globalAlpha = fade * .9;
  ctx.strokeStyle = "#ffe3a3";
  ctx.lineWidth = 3 * fade + 1;
  ctx.beginPath();
  ctx.arc(x, y, 8 + progress * 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (let ray = 0; ray < 8; ray++) {
    const angle = ray * Math.PI / 4 + .2;
    const inner = 10 + progress * 14;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    ctx.lineTo(x + Math.cos(angle) * (inner + 7 * fade), y + Math.sin(angle) * (inner + 7 * fade));
    ctx.stroke();
  }
  ctx.restore();
}

export function attach(canvas: HTMLCanvasElement, palette: TerrainPalette) {
  const ctx = canvas.getContext("2d");
  const station = document.createElement("canvas");
  const background = station.getContext("2d");
  if (!ctx || !background) throw new Error("Canvas rendering is unavailable.");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const shotOrigins = new WeakMap<Effect, [number, number]>();
  let density = 0;

  function fit(): void {
    const next = canvasDensity(canvas);
    if (next === density && station.width === Math.round(W * next)) return;
    density = next;
    for (const surface of [canvas, station]) {
      surface.width = Math.round(W * density);
      surface.height = Math.round(H * density);
    }
    background!.setTransform(density, 0, 0, density, 0, 0);
    drawStation(background!, palette);
    setBoardScale(ctx!, density);
  }

  return function renderArena(match: Match, blend = 1, tail = 0, placement?: Placement): void {
    fit();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(station, 0, 0);
    ctx.setTransform(density, 0, 0, density, 0, 0);
    const time = match.tick + blend + tail;
    const spellTime = match.tick + (tail || Math.min(blend, .999));
    const spellCasts = match.result ? match.spellCasts.filter(cast => cast.lands <= match.tick) : match.spellCasts;
    const seconds = time / TICK_RATE;
    const stage = clock(match);
    const pace = stage.multiplier === 3 ? OVERTIME_SECONDS * .24 + stage.elapsedTicks / TICK_RATE * .48
      : stage.multiplier === 2 ? stage.elapsedTicks / TICK_RATE * .24 : 0;
    const active = new Map(match.effects.filter(effect => effect.ability !== "brace" && time < effect.end
      && (effect.source.kind !== "unit" || effect.lands === undefined || time < effect.lands))
      .map(effect => [effect.source, effect]));
    const latestImpact = latestImpacts(match.impacts);
    const structures = match.sides.flatMap(side => [...side.towers, side.core]);
    const actors = [...structures, ...match.units].sort((a, b) => depth(b, blend) - depth(a, blend));
    drawCurrent(ctx, reducedMotion.matches ? 0 : seconds + pace, palette);
    drawOvertimeRails(ctx, reducedMotion.matches ? 0 : seconds, stage.multiplier);
    for (const cast of spellCasts) drawSpellGround(ctx, cast, spellTime, !reducedMotion.matches);

    for (const actor of actors) {
      const [x, y] = locate(actor, blend);
      const attack = active.get(actor);
      const impact = latestImpact.get(actor);
      const hitKick = impact && impact.kind !== "heal" && !reducedMotion.matches
        ? Math.max(0, 1 - (time - impact.tick) / 4) : 0;
      if (actor.kind !== "unit") {
        const idleTurn = !attack && !reducedMotion.matches ? Math.sin(seconds * 1.9 + x * .015) * .21 : 0;
        const aim = firingAngle(actor, attack) + idleTurn;
        const recoil = attack ? Math.max(0, 1 - effectProgress(attack, time) * 3) : 0;
        drawStructure(ctx, actor, x + hitKick * Math.sin(time * 3.1) * 3, y, reducedMotion.matches ? 0 : seconds, aim, recoil);
        continue;
      }
      const deployment = (time - actor.deployedAt) / DEPLOY_DELAY_TICKS;
      if (deployment < (reducedMotion.matches ? 1 : 1.5) && !tail) {
        drawDeployment(ctx, project(actor.startLateral, actor.startPos), TEAM_TONES[actor.team], deployment, reducedMotion.matches);
      }
      const travel = boardDistance(actor, { pos: actor.previousPos, lateral: actor.previousLateral });
      const moving = travel > .00001 && travel <= actor.card.speed / TICK_RATE + 1e-9 && !tail;
      const heading = fighterHeading(actor, attack, blend, moving);
      const windup = reducedMotion.matches ? 0 : attackWindup(actor, attack, time);
      const poseTime = deployment < 1 || reducedMotion.matches ? 0 : seconds + actor.id * .13;
      const landing = time - actor.deployedAt - DEPLOY_DELAY_TICKS;
      const lift = !reducedMotion.matches && landing > 0 && landing < 4 ? Math.sin(landing / 4 * Math.PI) * 5 : 0;
      const scale = unitScale(actor);
      const altitude = fighterAltitude(actor.card, scale);
      if (moving && !reducedMotion.matches) {
        if (actor.card.airborne) {
          const [fromX, fromY] = locate(actor, 0);
          const [toX, toY] = locate(actor, 1);
          drawAirWake(ctx, [x, y - altitude - 8 * scale], Math.atan2(toY - fromY, toX - fromX), actor, time, scale);
        } else {
          drawTravel(ctx, [x, y], actor, time, actor.pos > RIVER_BANK && actor.pos < 1 - RIVER_BANK);
        }
      }
      const muzzle = drawRobot(ctx, actor.card, x, y - lift, scale, poseTime,
        moving && !reducedMotion.matches, windup, actor.team, heading, hitKick);
      if (muzzle && attack?.lands !== undefined && !shotOrigins.has(attack)) {
        const [launchX, launchY] = project(attack.sourceLateral, attack.sourceDepth);
        shotOrigins.set(attack, [muzzle[0] + launchX - x, muzzle[1] + launchY - y]);
      }
      drawEffectsOnUnit(ctx, [x, y - altitude], actor, time, match.tick, scale);
    }

    for (const { entity, tick } of match.wrecks) {
      const [x, y] = locate(entity, 1);
      const progress = (time - tick) / WRECK_TICKS;
      const altitude = !reducedMotion.matches && entity.kind === "unit" ? fighterAltitude(entity.card, unitScale(entity)) : 0;
      if (entity.kind === "unit" && progress < 1 && !reducedMotion.matches) {
        // The fighter topples away from the fight and fades out.
        const fall = Math.min(1, progress * 1.6);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - progress * progress);
        ctx.translate(x, y - altitude * (1 - fall));
        ctx.rotate((entity.team === 0 ? -1 : 1) * fall * fall * 1.35);
        ctx.translate(-x, -y);
        drawRobot(ctx, entity.card, x, y, unitScale(entity), 0, false, 0, undefined);
        ctx.restore();
      }
      drawWreck(ctx, [x, y - altitude * Math.max(0, 1 - progress ** 2)], entity, progress);
    }
    for (const effect of match.effects) {
      if (effect.lands !== undefined) {
        if ((match.result && effect.lands > match.tick) || spellTime >= effect.end) continue;
        drawProjectile(ctx, effect, shotOrigins.get(effect), spellTime, blend, !reducedMotion.matches);
        continue;
      }
      const progress = effectProgress(effect, time);
      if (progress >= 1) continue;
      if (effect.ability) {
        drawAbilityEffect(ctx, effect.ability, impactPoint(effect.source, effect.sourceLateral, effect.sourceDepth),
          impactPoint(effect.target, effect.targetLateral, effect.targetDepth), progress, 1.18,
          effect.secondary.map(({ target, depth, lateral }) => impactPoint(target, lateral, depth)));
        continue;
      }
      const [x, y] = project(effect.sourceLateral, effect.sourceDepth);
      const source: [number, number] = effect.source.kind === "tower"
        ? sentryMuzzle(x, y, structureScale(effect.source), firingAngle(effect.source, effect))
        : effect.source.kind === "unit" ? [x, y - 9 * fighterScale(effect.source.card, effect.sourceDepth)]
          : [x, y];
      drawCombatEffect(ctx, effect, source, impactPoint(effect.target, effect.targetLateral, effect.targetDepth), progress, !reducedMotion.matches);
    }

    for (const cast of spellCasts) {
      drawSpellCast(ctx, cast, coreMuzzle(match.sides[cast.team].core), spellTime, !reducedMotion.matches);
    }

    if (!reducedMotion.matches) {
      for (const effect of match.effects) {
        const progress = (time - effect.start) / ABILITY_FLASH_TICKS;
        if (!effect.ability || effect.ability === "brace" || effect.source.kind !== "unit" || progress < 0 || progress >= 1) continue;
        const [x, y] = impactPoint(effect.source, effect.sourceLateral, effect.sourceDepth);
        drawAbilityFlash(ctx, x, y, progress, TEAM_TONES[effect.source.team]);
      }
    }

    const unitBars = new Map<Unit, BarSlot>();
    for (const actor of actors) {
      if (actor.kind !== "unit" || actor.hp <= 0) continue;
      const [x, y] = locate(actor, blend);
      const scale = unitScale(actor);
      unitBars.set(actor, { x, y: y - 37 * scale - fighterAltitude(actor.card, scale), width: 23 * scale });
    }
    separateBars([...unitBars.values()]);

    for (const actor of actors) {
      const [x, y] = locate(actor, blend);
      const impact = latestImpact.get(actor);
      const trailing = impact && impact.kind !== "heal" ? impact.amount * Math.max(0, 1 - (time - impact.tick) / 7) : 0;
      if (actor.kind === "unit") {
        const slot = unitBars.get(actor);
        if (!slot) continue;
        const scale = unitScale(actor);
        const bar = slot.y;
        healthBar(ctx, actor, slot.x, bar, slot.width, trailing);
        if (!actor.abilityUsed && match.tick >= actor.deployedAt + DEPLOY_DELAY_TICKS) {
          const diamond = x + 12 * scale + 5;
          ctx.fillStyle = "#372c42";
          ctx.beginPath();
          ctx.moveTo(diamond, bar - 2);
          ctx.lineTo(diamond + 4, bar + 2);
          ctx.lineTo(diamond, bar + 6);
          ctx.lineTo(diamond - 4, bar + 2);
          ctx.fill();
          ctx.fillStyle = "#ffcf82";
          ctx.fillRect(diamond - 1, bar + 1, 2, 2);
        }
      } else {
        const scale = structureScale(actor);
        healthBar(ctx, actor, x, y - (actor.kind === "core" ? 75 : 62) * scale, 57 * scale, trailing);
      }
    }
    for (const impact of latestImpact.values()) {
      drawImpact(ctx, impactPoint(impact.target, impact.lateral, impact.depth), impact, (time - impact.tick) / IMPACT_TICKS);
    }
    if (placement) drawPlacement(ctx, placement, match.units);
  };
}
