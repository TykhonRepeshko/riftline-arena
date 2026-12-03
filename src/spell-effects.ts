import { LATERAL_TO_DEPTH, project } from "./board.ts";
import { drawFireballFlight } from "./battle-effects.ts";
import { TEAM_TONES } from "./robots.ts";
import type { BoardPoint } from "./board.ts";
import type { Spell } from "./cards.ts";
import type { SpellCast } from "./match.ts";

const turn = Math.PI * 2;

function groundPoint(point: BoardPoint, radius: number, angle: number): [number, number] {
  return project(point.lateral + Math.cos(angle) * radius / LATERAL_TO_DEPTH, point.pos + Math.sin(angle) * radius);
}

function groundRing(ctx: CanvasRenderingContext2D, point: BoardPoint, radius: number, fraction = 1): void {
  const steps = Math.max(1, Math.ceil(36 * fraction));
  ctx.beginPath();
  ctx.moveTo(...groundPoint(point, radius, Math.PI / 2));
  for (let i = 1; i <= steps; i++) {
    ctx.lineTo(...groundPoint(point, radius, Math.PI / 2 + turn * fraction * i / steps));
  }
  if (fraction === 1) ctx.closePath();
}

function clipToBoard(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(...project(-1, 0));
  ctx.lineTo(...project(1, 0));
  ctx.lineTo(...project(1, 1));
  ctx.lineTo(...project(-1, 1));
  ctx.closePath();
  ctx.clip();
}

export function drawSpellArea(ctx: CanvasRenderingContext2D, point: BoardPoint, card: Spell): void {
  ctx.save();
  clipToBoard(ctx);
  groundRing(ctx, point, card.radius);
  ctx.fillStyle = card.color;
  ctx.globalAlpha = .17;
  ctx.fill();
  ctx.globalAlpha = .9;
  ctx.strokeStyle = card.color;
  ctx.lineWidth = 2.8;
  ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.restore();
}

export function drawSpellGround(ctx: CanvasRenderingContext2D, cast: SpellCast, time: number, motion: boolean): void {
  if (time < cast.start || time >= cast.end) return;
  const pending = time < cast.lands;
  const enemy = cast.team === 1;
  const frost = cast.card.id === "frost-ring";
  const { radius, color } = cast.card;
  ctx.save();
  clipToBoard(ctx);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  groundRing(ctx, cast, radius);
  if (pending) {
    const remaining = (cast.lands - time) / (cast.lands - cast.start);
    ctx.fillStyle = enemy ? "#d92e47" : color;
    ctx.globalAlpha = enemy ? .31 : .21;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = enemy ? "#431422" : "#18263c";
    ctx.lineWidth = enemy ? 9 : 6;
    ctx.stroke();
    ctx.strokeStyle = enemy ? "#ff6075" : color;
    ctx.lineWidth = enemy ? 5 : 3.5;
    ctx.stroke();
    groundRing(ctx, cast, radius, motion ? remaining : 1);
    ctx.strokeStyle = enemy ? "#fff3df" : "#f4feff";
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    const progress = (time - cast.lands) / (cast.end - cast.lands);
    const fade = 1 - progress;
    ctx.globalAlpha = fade * .56;
    ctx.fillStyle = frost ? "#77d9fb" : "#5c231e";
    ctx.fill();
    const spread = motion ? 1 - fade ** (frost ? 2 : 4) : 1;
    groundRing(ctx, cast, radius * Math.max(.18, spread));
    ctx.globalAlpha = fade * .92;
    ctx.strokeStyle = frost ? "#d6faff" : "#ffbc58";
    ctx.lineWidth = (frost ? 5 : 8) * fade + 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawTargetMark(ctx: CanvasRenderingContext2D, frost: boolean, enemy: boolean, color: string): void {
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, turn);
  ctx.fillStyle = enemy ? "#421b31" : "#132538";
  ctx.fill();
  ctx.strokeStyle = enemy ? "#ff7d8d" : color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = frost ? "#c1f7ff" : "#ffe294";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (frost) {
    for (let i = 0; i < 6; i++) {
      const angle = i * turn / 6;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      ctx.moveTo(0, 0);
      ctx.lineTo(x * 9, y * 9);
      ctx.moveTo(x * 7 - y * 2.4, y * 7 + x * 2.4);
      ctx.lineTo(x * 5, y * 5);
      ctx.lineTo(x * 7 + y * 2.4, y * 7 - x * 2.4);
    }
    ctx.stroke();
  } else {
    ctx.moveTo(7, -9);
    ctx.quadraticCurveTo(8, -3, 5, 3);
    ctx.quadraticCurveTo(0, 12, -6, 6);
    ctx.quadraticCurveTo(-11, 0, -2, -4);
    ctx.lineTo(-2, -1);
    ctx.quadraticCurveTo(3, -3, 7, -9);
    ctx.fill();
  }
}

/** Stable per-index noise in [0, 1), so debris and smoke look scattered but never flicker between frames. */
function noise(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function puff(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string, alpha: number): void {
  if (alpha <= 0 || radius <= 0) return;
  const gradient = ctx.createRadialGradient(x - radius * .25, y - radius * .3, radius * .1, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, "rgba(40, 32, 30, 0)");
  ctx.globalAlpha = alpha;
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, turn);
  ctx.fill();
}

/**
 * The comet is lobbed high from the core: a white-hot head inside an orange flame that streams back along its path,
 * a smoke trail that swells and thins behind it, and a shadow on the ground that grows as it falls.
 */
function drawCometFlight(
  ctx: CanvasRenderingContext2D, [x, y]: [number, number], [tx, ty]: [number, number], cast: SpellCast, flight: number,
): void {
  const rise = Math.min(118, Math.hypot(tx - x, ty - y) * .48, Math.max(0, Math.min(y, ty) - 14));
  const at = (t: number): [number, number] => [x + (tx - x) * t, y + (ty - y) * t - Math.sin(Math.PI * t) * rise];
  const [px, py] = at(flight);
  const [bx, by] = at(Math.max(0, flight - .04));
  const heading = Math.atan2(py - by, px - bx);

  // Shadow on the target: small and faint high up, wide and dark just before impact.
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(1, .42);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 10 + flight * 18);
  shadow.addColorStop(0, `rgba(30, 10, 8, ${.12 + flight * .38})`);
  shadow.addColorStop(1, "rgba(30, 10, 8, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(0, 0, 10 + flight * 18, 0, turn);
  ctx.fill();
  ctx.restore();

  // Smoke trail: older puffs are larger, higher and fainter.
  for (let i = 9; i >= 1; i--) {
    const t = flight - i * .045;
    if (t <= 0) continue;
    const [sx, sy] = at(t);
    const age = i / 9;
    puff(ctx, sx + (noise(i) - .5) * 6 * age, sy - age * 10, 5 + age * 13, "rgba(96, 80, 74, .9)", (1 - age) * .5);
  }
  // Glowing streak right behind the head.
  for (let i = 5; i >= 0; i--) {
    const t = Math.max(0, flight - i * .022);
    const [sx, sy] = at(t);
    puff(ctx, sx, sy, 13 - i * 1.6, i < 2 ? "rgba(255, 214, 120, 1)" : "rgba(255, 128, 52, 1)", .32 - i * .04);
  }
  // Sparks shed from the flame.
  ctx.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const t = flight - (i + 1) * .03;
    if (t <= 0) continue;
    const [sx, sy] = at(t);
    const drift = (i + 1) * 1.6;
    ctx.globalAlpha = .9 - i * .11;
    ctx.fillStyle = i % 2 ? "#ffd27a" : "#ff9a48";
    ctx.beginPath();
    ctx.arc(sx + (noise(i + 20) - .5) * 14, sy + drift + (noise(i + 40) - .5) * 8, 1.8 - i * .15, 0, turn);
    ctx.fill();
  }

  // Head: outer glow, a flame tongue pointing back along the path, then the white-hot core.
  ctx.globalAlpha = 1;
  const glow = ctx.createRadialGradient(px, py, 0, px, py, 36);
  glow.addColorStop(0, "rgba(255, 210, 120, .75)");
  glow.addColorStop(1, "rgba(255, 110, 40, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(px, py, 36, 0, turn);
  ctx.fill();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(heading);
  ctx.scale(1.2, 1.2);
  const flicker = 1 + Math.sin(flight * 40) * .08;
  const flame = ctx.createLinearGradient(-30 * flicker, 0, 10, 0);
  flame.addColorStop(0, "rgba(255, 90, 40, 0)");
  flame.addColorStop(.55, "rgba(255, 130, 50, .9)");
  flame.addColorStop(1, "rgba(255, 220, 140, 1)");
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.quadraticCurveTo(4, -11, -30 * flicker, -2);
  ctx.quadraticCurveTo(-22, 0, -30 * flicker, 2);
  ctx.quadraticCurveTo(4, 11, 10, 0);
  ctx.fill();
  ctx.restore();
  const core = ctx.createRadialGradient(px - 2.5, py - 2.5, 1, px, py, 11.5);
  core.addColorStop(0, "#fffdf0");
  core.addColorStop(.45, "#ffe28a");
  core.addColorStop(.8, "#ff9c3c");
  core.addColorStop(1, "#c2441f");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(px, py, 11.5, 0, turn);
  ctx.fill();
  ctx.globalAlpha = .55;
  ctx.strokeStyle = TEAM_TONES[cast.team];
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * Impact: a white flash, a fireball that rises and darkens into smoke, rock debris thrown on ballistic arcs
 * and a few embers. Everything is placed on the ground in board perspective and stays inside the spell radius.
 */
function drawEmberBurst(ctx: CanvasRenderingContext2D, cast: SpellCast, progress: number): void {
  const [x, y] = project(cast.lateral, cast.pos);
  const [edgeX] = groundPoint(cast, cast.card.radius, 0);
  const reach = Math.abs(edgeX - x);

  // Flash: brightest in the first few frames.
  const flash = Math.max(0, 1 - progress / .18);
  if (flash > 0) puff(ctx, x, y - 6, reach * (.7 + (1 - flash) * .4), "rgba(255, 252, 230, 1)", flash * .85);

  const swell = 1 - (1 - progress) ** 3;
  const lift = swell * 26;
  const heat = 1 - progress;

  // Debris first, so the fireball glows over it: chunks thrown outward on ballistic arcs, landing inside the radius.
  for (let i = 0; i < 12; i++) {
    const angle = i * turn / 12 + noise(i) * .4;
    const distance = cast.card.radius * (.35 + noise(i + 5) * .6) * swell;
    const [gx, gy] = groundPoint(cast, distance, angle);
    const height = Math.max(0, (1 - (2 * progress - 1) ** 2) * (16 + noise(i + 9) * 22));
    const size = 1.6 + noise(i + 13) * 2.2;
    ctx.globalAlpha = Math.min(1, heat * 2);
    ctx.beginPath();
    ctx.arc(gx, gy - height, size, 0, turn);
    ctx.fillStyle = i % 3 ? "#3d2a24" : "#ffb35a";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 150, 70, .8)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Fireball: grows, lifts and cools from yellow to deep red.
  const fire = ctx.createRadialGradient(x, y - lift, 0, x, y - lift, reach * (.45 + swell * .5));
  fire.addColorStop(0, `rgba(255, ${Math.round(200 + heat * 50)}, ${Math.round(120 * heat)}, 1)`);
  fire.addColorStop(.5, `rgba(255, ${Math.round(110 + heat * 60)}, 40, .85)`);
  fire.addColorStop(1, "rgba(160, 40, 20, 0)");
  ctx.globalAlpha = Math.min(1, heat * 1.6);
  ctx.fillStyle = fire;
  ctx.beginPath();
  ctx.arc(x, y - lift, reach * (.45 + swell * .5), 0, turn);
  ctx.fill();

  // Smoke: rises after the fire and spreads, fading out last.
  for (let i = 0; i < 6; i++) {
    const delay = .12 + i * .05;
    const age = Math.max(0, (progress - delay) / (1 - delay));
    if (!age) continue;
    const angle = noise(i + 60) * turn;
    const drift = reach * .35 * noise(i + 70);
    puff(ctx, x + Math.cos(angle) * drift, y - 14 - age * (34 + i * 4), reach * (.22 + age * .28),
      "rgba(62, 46, 44, .95)", (1 - age) * .5);
  }

  ctx.globalAlpha = 1;
}

function drawFrostCrystals(ctx: CanvasRenderingContext2D, cast: SpellCast, progress: number, motion: boolean): void {
  for (let i = 0; i < 10; i++) {
    const growth = motion ? Math.min(1, Math.max(0, progress * 5 - i % 3 * .19)) : 1;
    if (!growth) continue;
    const angle = i * turn / 10 + .18;
    const [x, y] = groundPoint(cast, cast.card.radius * (.42 + i % 3 * .24), angle);
    const height = (18 + i % 4 * 7) * growth;
    const tilt = Math.cos(angle) * height * .38;
    const width = 4 + height * .16;
    ctx.globalAlpha = (1 - progress) ** .68;
    ctx.fillStyle = "#399bc2";
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.lineTo(x + tilt, y - height);
    ctx.lineTo(x + width, y - height * .28);
    ctx.lineTo(x + width * .44, y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#c8f6ff";
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.lineTo(x + tilt, y - height);
    ctx.lineTo(x + width * .1, y - 1);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawSpellCast(
  ctx: CanvasRenderingContext2D, cast: SpellCast, muzzle: [number, number], time: number, motion: boolean,
): void {
  if (time < cast.start || time >= cast.end) return;
  const frost = cast.card.id === "frost-ring";
  ctx.save();
  ctx.lineCap = "round";
  if (time < cast.lands) {
    const aim = project(cast.lateral, cast.pos);
    if (!frost) {
      const progress = (time - cast.start) / (cast.lands - cast.start);
      // Reduced motion keeps the simpler shared fireball.
      if (motion) drawCometFlight(ctx, muzzle, aim, cast, progress);
      else drawFireballFlight(ctx, muzzle, aim, progress, cast.team, motion, 1.22);
    }
    ctx.translate(...aim);
    drawTargetMark(ctx, frost, cast.team === 1, cast.card.color);
  } else {
    const progress = (time - cast.lands) / (cast.end - cast.lands);
    if (frost) drawFrostCrystals(ctx, cast, progress, motion);
    else if (motion) drawEmberBurst(ctx, cast, progress);
  }
  ctx.restore();
}
