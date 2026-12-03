import type { Effect, Entity, Impact, Unit } from "./match.ts";
import { TEAM_TONES } from "./robots.ts";
import { project } from "./board.ts";
import type { ProjectileWeapon } from "./projectiles.ts";

type Point = [number, number];

export function drawOvertimeRails(ctx: CanvasRenderingContext2D, seconds: number, multiplier: number): void {
  if (multiplier < 2) return;
  ctx.save();
  ctx.strokeStyle = multiplier === 2 ? "#ffd692" : "#ff9e8d";
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const depth = .04 + (seconds * (.17 + multiplier * .075) + i / 5) % .92;
      ctx.globalAlpha = (.33 + .28 * Math.sin(depth * Math.PI)) * (multiplier === 3 ? 1 : .65);
      ctx.beginPath();
      ctx.moveTo(...project(side * .992, depth));
      ctx.lineTo(...project(side * .992, Math.min(.98, depth + .033)));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function sparks(
  ctx: CanvasRenderingContext2D, x: number, y: number, color: string, progress: number, size: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.3 * (1 - progress) + .4;
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4 + x * .01;
    const distance = (5 + i % 3 * 4 + 22 * progress) * size;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance * .69 + progress ** 2 * 10;
    ctx.beginPath();
    ctx.moveTo(x + dx * .6, y + dy * .6);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
}

export function drawDeployment(
  ctx: CanvasRenderingContext2D, [x, y]: Point, color: string, progress: number, reducedMotion: boolean,
): void {
  ctx.save();
  if (progress >= 1) {
    const burst = (progress - 1) / .5;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = (1 - burst) * .75;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 24 + 14 * burst, 12 + 7 * burst, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.strokeStyle = "#294258ae";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 24, 12, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 24, 12, 0, 0, Math.PI * 2 * progress);
  ctx.stroke();
  ctx.globalAlpha = reducedMotion ? 0 : .65 * (1 - progress);
  const beam = ctx.createLinearGradient(0, y - 45, 0, y + 5);
  beam.addColorStop(0, "#9ca9dc00");
  beam.addColorStop(1, color);
  ctx.fillStyle = beam;
  ctx.fillRect(x - 9, y - 45, 18, 50);
  ctx.restore();
}

export function drawWreck(ctx: CanvasRenderingContext2D, [x, y]: Point, entity: Entity, progress: number): void {
  if (progress >= 1) return;
  const size = entity.kind === "unit" ? 1 : 1.75;
  ctx.save();
  ctx.globalAlpha = 1 - progress;
  const color = TEAM_TONES[entity.team];
  ctx.strokeStyle = color;
  ctx.lineWidth = 3 * (1 - progress) + 1;
  ctx.beginPath();
  ctx.ellipse(x, y + 4, (14 + progress * 31) * size, (6 + progress * 12) * size, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (entity.kind === "unit") {
    // A fallen fighter leaves a soft puff of dust rather than metal debris.
    for (let puff = 0; puff < 5; puff++) {
      const angle = puff / 5 * Math.PI * 2 + .4;
      ctx.beginPath();
      ctx.arc(x + Math.cos(angle) * (6 + progress * 18), y + 2 + Math.sin(angle) * (2 + progress * 6) - progress * 6,
        3 + progress * 5, 0, Math.PI * 2);
      ctx.fillStyle = "#efe4cc";
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  sparks(ctx, x, y - 8 * size, color, progress, size);
  for (let piece = 0; piece < 5; piece++) {
    const direction = piece - 2;
    ctx.save();
    ctx.translate(x + direction * (5 + 12 * progress) * size, y - (14 + piece * 2) * Math.sin(Math.PI * progress) * size);
    ctx.scale(size, size);
    ctx.rotate(direction * progress * 1.5 + piece);
    ctx.fillStyle = piece % 2 ? "#2b4655" : "#809b9b";
    ctx.fillRect(-3, -2, 7, 5);
    ctx.restore();
  }
  ctx.restore();
}

export function drawTravel(ctx: CanvasRenderingContext2D, [x, y]: Point, unit: Unit, time: number, water: boolean): void {
  const interval = unit.card.type === "siege" ? 6 : 4;
  const phase = (time + unit.id * 2.3) % interval / interval;
  const trailSide = unit.team === 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = (1 - phase) * .78;
  ctx.beginPath();
  ctx.ellipse(x - 3, y + 7 + trailSide * (3 + phase * 12),
    4 + phase * 8, 1.8 + phase * 3, .13, 0, Math.PI * 2);
  if (water) {
    ctx.strokeStyle = "#d5fff8";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ctx.fillStyle = unit.team === 0 ? "#e1f9ba" : "#ffdfae";
    ctx.fill();
  }
  ctx.restore();
}

export function drawAirWake(
  ctx: CanvasRenderingContext2D, [x, y]: Point, heading: number, unit: Unit, time: number, scale: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  ctx.lineWidth = 1.15;
  ctx.lineCap = "round";
  ctx.strokeStyle = TEAM_TONES[unit.team];
  for (const side of [-1, 1]) {
    const phase = ((time + unit.id * 2.3 + side * 1.4) % 8) / 8;
    const back = 7 + phase * 14;
    ctx.globalAlpha = (1 - phase) * .68;
    ctx.beginPath();
    ctx.moveTo(-back, side * 5);
    ctx.quadraticCurveTo(-back - 8, side * 5, -back - 15, side * (7 + phase * 5));
    ctx.stroke();
  }
  ctx.restore();
}

function drawFrostOnUnit(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  ctx.save();
  ctx.translate(x, y + 3);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#316d9aae";
  ctx.strokeStyle = "#8eeeff";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 1, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const [offset, tip, height] of [[-9, -3, 10], [-4, -1, 6], [6, 2, 8], [11, 3, 13]]) {
    ctx.fillStyle = "#3686b5";
    ctx.beginPath();
    ctx.moveTo(offset - 3, 2);
    ctx.lineTo(offset + tip, -height);
    ctx.lineTo(offset + 3.5, -2);
    ctx.lineTo(offset + 1.8, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#bff5ff";
    ctx.beginPath();
    ctx.moveTo(offset - 3, 2);
    ctx.lineTo(offset + tip, -height);
    ctx.lineTo(offset + .9, 1.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawEffectsOnUnit(
  ctx: CanvasRenderingContext2D, [x, y]: Point, unit: Unit, time: number, tick: number, scale: number,
): void {
  ctx.save();
  if (unit.frostUntil > tick) {
    drawFrostOnUnit(ctx, x, y, scale);
  } else if (unit.snaredUntil > tick) {
    ctx.strokeStyle = "#ffb378";
    ctx.setLineDash([3, 3]);
    ctx.lineDashOffset = -time;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 16, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (unit.stunnedUntil > tick) {
    ctx.fillStyle = "#ffd28c";
    for (let i = 0; i < 3; i++) {
      const direction = time * .38 + i * Math.PI * 2 / 3;
      const px = x + Math.cos(direction) * 13;
      const py = y - 21 + Math.sin(direction) * 5;
      ctx.fillRect(px - 3, py - 1, 6, 2);
      ctx.fillRect(px - 1, py - 3, 2, 6);
    }
  }
  if (unit.burn) {
    for (let i = 0; i < 3; i++) {
      const rise = (time + i * 3) % 9 / 9;
      ctx.globalAlpha = 1 - rise;
      ctx.fillStyle = i % 2 ? "#ffe18a" : "#ff854a";
      ctx.beginPath();
      ctx.arc(x + (i - 1) * 8, y - 8 - rise * 25, 2 + 2 * rise, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawImpact(ctx: CanvasRenderingContext2D, [x, y]: Point, impact: Impact, progress: number): void {
  if (progress >= 1) return;
  // Hits read through the flash and the health bar; per-hit numbers are not shown.
  if (progress >= .2) return;
  const color = impact.kind === "heal" ? "#b6ffba" : impact.kind === "burn" ? "#ffb16d" : "#fff0c4";
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = (1 - progress * 5) * .35;
  ctx.beginPath();
  ctx.ellipse(x, y - 9, 14 + progress * 30, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFireballFlight(
  ctx: CanvasRenderingContext2D, [x, y]: Point, [tx, ty]: Point, flight: number,
  team: Entity["team"], motion: boolean, size = 1,
): void {
  const rise = motion ? Math.min(62, Math.hypot(tx - x, ty - y) * .28, Math.max(0, Math.min(y, ty) - 13)) : 0;
  const position = (progress: number): Point => [
    x + (tx - x) * progress,
    y + (ty - y) * progress - Math.sin(Math.PI * progress) * rise,
  ];
  const [px, py] = position(flight);
  const radius = 11 * size;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (motion && flight > 0) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 1; i <= 12; i++) ctx.lineTo(...position(flight * i / 12));
    ctx.strokeStyle = "#5120309c";
    ctx.lineWidth = 6 * size;
    ctx.stroke();
    ctx.strokeStyle = "#ffb15e90";
    ctx.lineWidth = 2.6 * size;
    ctx.stroke();

    for (let i = 3; i >= 0; i--) {
      const start = Math.max(0, flight - (i + 1) * .09);
      const end = Math.max(0, flight - i * .09);
      if (start === end) continue;
      ctx.beginPath();
      ctx.moveTo(...position(start));
      ctx.lineTo(...position((start + end) / 2));
      ctx.lineTo(...position(end));
      ctx.strokeStyle = i < 2 ? "#ff8c43" : "#df5d39bb";
      ctx.lineWidth = (10 - i * 2.2) * size;
      ctx.stroke();
      if (i < 2) {
        ctx.strokeStyle = "#ffd891";
        ctx.lineWidth = (4 - i * 1.5) * size;
        ctx.stroke();
      }
    }
  }

  ctx.globalAlpha = .92 - flight * .55;
  ctx.strokeStyle = TEAM_TONES[team];
  ctx.lineWidth = 3 * size;
  ctx.fillStyle = "#fff1bd";
  const flash = (8 + flight * 7) * size;
  ctx.beginPath();
  ctx.arc(x, y, flash, 0, Math.PI * 2);
  if (flight < .2) ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (motion && flight < .38) sparks(ctx, x, y, "#ffe0a2", flight / .38, size * .85);

  const glow = ctx.createRadialGradient(px, py, radius * .4, px, py, radius * 2.25);
  glow.addColorStop(0, "#ff962e99");
  glow.addColorStop(1, "#ff662000");
  ctx.fillStyle = glow;
  ctx.fillRect(px - radius * 2.25, py - radius * 2.25, radius * 4.5, radius * 4.5);
  ctx.fillStyle = "#fff1ae";
  ctx.strokeStyle = "#702b22";
  ctx.lineWidth = 2.7 * size;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ff9d47";
  ctx.beginPath();
  ctx.arc(px, py, radius * .75, .1, Math.PI * .96);
  ctx.fill();
  ctx.fillStyle = "#fffef0";
  ctx.beginPath();
  ctx.arc(px - radius * .22, py - radius * .25, radius * .45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawCoreFireballImpact(ctx: CanvasRenderingContext2D, [x, y]: Point, burst: number, motion: boolean): void {
  ctx.save();
  const radius = 10 + (motion ? burst * 33 : 7);
  ctx.globalAlpha = 1 - burst;
  ctx.strokeStyle = "#ffb963";
  ctx.lineWidth = 1 + (1 - burst) * 5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
  if (burst < .27) {
    ctx.fillStyle = "#fff2bc";
    ctx.beginPath();
    ctx.arc(x, y, 11 * (1 - burst / .27), 0, Math.PI * 2);
    ctx.fill();
  }
  if (motion) sparks(ctx, x, y, "#ffdc86", burst, 1.35);
  ctx.restore();
}

export function drawFighterProjectile(
  ctx: CanvasRenderingContext2D, weapon: ProjectileWeapon, [x, y]: Point, [tx, ty]: Point,
  flight: number, motion: boolean, powered = false, scale = 1,
): void {
  const { color, outline, shape } = weapon;
  const size = weapon.size * scale * (powered ? 1.27 : 1);
  const lift = motion ? Math.min(weapon.arc * scale, Math.hypot(tx - x, ty - y) * .3) : 0;
  const position = (progress: number): Point => [
    x + (tx - x) * progress,
    y + (ty - y) * progress - Math.sin(Math.PI * progress) * lift,
  ];
  const [px, py] = position(flight);
  ctx.save();
  ctx.lineCap = "round";
  if (motion && flight > 0) {
    const tail = Math.max(0, flight - (shape === "bolt" ? .48 : .34));
    ctx.beginPath();
    ctx.moveTo(...position(tail));
    ctx.lineTo(...position((tail + flight) / 2));
    ctx.lineTo(px, py);
    ctx.strokeStyle = outline;
    ctx.lineWidth = size * 1.26;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = size * .72;
    ctx.stroke();
  }
  if (flight < .40) {
    ctx.globalAlpha = 1 - flight / .40;
    ctx.beginPath();
    ctx.arc(x, y, size * 1.44, 0, Math.PI * 2);
    ctx.fillStyle = "#fff8de";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4 * scale;
    ctx.stroke();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  const [pastX, pastY] = position(Math.max(0, flight - .05));
  const angle = flight ? Math.atan2(py - pastY, px - pastX) : Math.atan2(ty - y, tx - x);
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1.8 * scale;
  ctx.beginPath();
  if (shape === "bolt") {
    ctx.moveTo(-size * 1.7, -size * .40);
    ctx.lineTo(size * 1.7, 0);
    ctx.lineTo(-size * 1.7, size * .40);
    ctx.closePath();
  } else {
    ctx.ellipse(0, 0, size * (shape === "flame" ? 1.28 : 1), size * .83, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fffdf2";
  ctx.beginPath();
  ctx.ellipse(size * .20, -size * .14, size * .51, size * (shape === "bolt" ? .14 : .36), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFighterShotImpact(
  ctx: CanvasRenderingContext2D, weapon: ProjectileWeapon, [x, y]: Point, progress: number, motion: boolean, scale = 1,
): void {
  if (progress >= 1) return;
  ctx.save();
  const size = weapon.size * scale;
  ctx.globalAlpha = (1 - progress) ** 2;
  ctx.beginPath();
  ctx.arc(x, y, size + progress * 18 * scale, 0, Math.PI * 2);
  ctx.strokeStyle = weapon.color;
  ctx.lineWidth = 2.4 * scale;
  ctx.stroke();
  if (progress < .28) {
    ctx.fillStyle = "#fff8d9";
    ctx.beginPath();
    ctx.arc(x, y, size * (1 - progress / .28), 0, Math.PI * 2);
    ctx.fill();
  }
  if (motion) sparks(ctx, x, y, weapon.color, progress, size / 6);
  ctx.restore();
}

export function drawCombatEffect(
  ctx: CanvasRenderingContext2D, effect: Effect, [x, y]: Point, [tx, ty]: Point, progress: number, motion: boolean,
): void {
  const card = effect.source.kind === "unit" ? effect.source.card : undefined;
  const color = effect.source.kind !== "unit" ? TEAM_TONES[effect.source.team]
    : card?.id === "arc-slinger" ? "#dda9ff" : card?.id === "rail-sniper" ? "#a7edff" : "#ffe2ae";
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalAlpha = Math.max(0, 1 - progress);

  if (effect.type === "shot") {
    const flight = .43;
    const shot = Math.min(1, progress / flight);
    const trail = Math.max(0, shot - .27);
    const headX = x + (tx - x) * shot;
    const headY = y + (ty - y) * shot;
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
    if (shot < 1) {
      const size = effect.source.kind === "tower" ? 4.2 : 3.2;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(x + (tx - x) * trail, y + (ty - y) * trail);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      ctx.fillStyle = "#fff8e7";
      ctx.beginPath();
      ctx.ellipse(headX, headY, size * 1.45, size * .65, Math.atan2(ty - y, tx - x), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (motion && progress < .22) sparks(ctx, x, y, "#fff0bc", progress * 4, .55);
    if (motion && shot === 1) sparks(ctx, tx, ty, color, (progress - flight) / (1 - flight), 1);
  } else if (effect.type === "heal") {
    ctx.strokeStyle = "#bafdba";
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = -28 * progress;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo((x + tx) / 2, Math.min(y, ty) - 22, tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    const height = ty - 9 - progress * 16;
    ctx.fillStyle = "#bafdba";
    ctx.fillRect(tx - 2, height - 5, 4, 10);
    ctx.fillRect(tx - 5, height - 2, 10, 4);
  } else {
    const area = card?.type === "area";
    const heavy = card?.type === "siege" || (card?.power ?? 0) >= 65;
    ctx.strokeStyle = card?.id === "cinder-sprayer" ? "#ff9252" : color;
    ctx.lineWidth = 1.5 + (1 - progress) * (area || heavy ? 6 : 4);
    ctx.beginPath();
    if (area) {
      const radius = 13 + progress * 37;
      ctx.ellipse(tx, ty + 9, radius, radius * .5, 0, 0, Math.PI * 2);
    } else {
      const angle = Math.atan2(ty - y, tx - x);
      const sweep = Math.min(1, progress * 2.3);
      ctx.ellipse(tx, ty, (heavy ? 15 : 11) + progress * 10, 9 + progress * 9, angle,
        -1.35 + sweep * .6, -.5 + sweep * 2.25);
    }
    ctx.stroke();
    if (motion) sparks(ctx, tx, ty, area ? "#ffad73" : color, progress, area || heavy ? 1.25 : .75);
  }
  ctx.restore();
}
