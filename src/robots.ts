import type { Fighter } from "./fighters.ts";
import type { Team } from "./match.ts";
import type { FighterId } from "./fighter-profiles.ts";
import { spriteImage } from "./sprite-images.ts";
import { fighterRigs } from "./fighter-rigs.ts";
import { paintFighter } from "./fighter-motion.ts";
import { drawFighterArt, drawFighterPortrait, hasFighterArt } from "./fighter-art.ts";
import { projectileWeapon } from "./projectiles.ts";

interface Design {
  chassis: "legs" | "tracks" | "hound";
  width: number;
  height: number;
  plate: string;
  face: string;
  size: number;
  pace: number;
  motion: number;
  accent: string;
}

const designs: Record<FighterId, Design> = {
  "bolt-scout":     { chassis: "legs",   width: 8,  height: 8,  plate: "#e8c05b", face: "#ffe29a", size: 13, pace: 17, motion: 2.3, accent: "#ffdd79" },
  "tin-mites":      { chassis: "legs",   width: 9,  height: 6,  plate: "#8da899", face: "#c7dec5", size: 10, pace: 22, motion: 1.7, accent: "#e9ffd8" },
  "dock-guard":     { chassis: "legs",   width: 10, height: 11, plate: "#4c9497", face: "#90d1c4", size: 16, pace: 10, motion: 1.1, accent: "#9af4ec" },
  "arc-slinger":    { chassis: "legs",   width: 8,  height: 10, plate: "#8067ac", face: "#c9a9dc", size: 14, pace: 11, motion: 1.4, accent: "#e0b9ff" },
  "spark-twins":    { chassis: "legs",   width: 7,  height: 8,  plate: "#4a9cba", face: "#84e6f3", size: 12, pace: 19, motion: 2.4, accent: "#93f6ff" },
  "tug-runner":     { chassis: "tracks", width: 10, height: 6,  plate: "#a96a41", face: "#e6a460", size: 15, pace: 20, motion: .85, accent: "#ffc95f" },
  "patch-crew":     { chassis: "legs",   width: 8,  height: 9,  plate: "#6ca880", face: "#c2e9a2", size: 12, pace: 13, motion: 1.3, accent: "#bfffa3" },
  "cinder-sprayer": { chassis: "tracks", width: 11, height: 8,  plate: "#b95440", face: "#f78856", size: 16, pace: 10, motion: .65, accent: "#ffad52" },
  "rail-sniper":    { chassis: "legs",   width: 7,  height: 11, plate: "#7e86a1", face: "#c0d1e6", size: 15, pace: 9,  motion: .9, accent: "#b8e9ff" },
  "rivet-hound":    { chassis: "hound",  width: 12, height: 6,  plate: "#a96445", face: "#deaa6a", size: 16, pace: 19, motion: 2.2, accent: "#ffd07f" },
  "coil-striker":   { chassis: "legs",   width: 11, height: 11, plate: "#a65d75", face: "#ecac9f", size: 17, pace: 9,  motion: 1.5, accent: "#ffabd8" },
  "drill-crawler":  { chassis: "tracks", width: 12, height: 8,  plate: "#847359", face: "#d4b98b", size: 17, pace: 12, motion: .6, accent: "#f4e5a6" },
  "bulk-hauler":    { chassis: "legs",   width: 13, height: 13, plate: "#527678", face: "#9db9b2", size: 19, pace: 7,  motion: .85, accent: "#c4f3d9" },
  "breaker-rig":    { chassis: "legs",   width: 11, height: 10, plate: "#934e62", face: "#d9899f", size: 18, pace: 8,  motion: 1.7, accent: "#ffc5d0" },
  "tide-engine":    { chassis: "tracks", width: 14, height: 11, plate: "#536593", face: "#92b1e4", size: 20, pace: 6,  motion: .55, accent: "#9bd7ff" },
  "storm-drake":    { chassis: "hound",  width: 14, height: 9,  plate: "#443c8b", face: "#7476b8", size: 17, pace: 13, motion: 2.8, accent: "#ffcd76" },
};

type Expression = "eager" | "calm" | "stern" | "focused" | "cheeky" | "sleepy";
type Helmet = "dome" | "crest" | "visor" | "scope" | "hood";
const faces: Record<FighterId, [Helmet, Expression, number]> = {
  "bolt-scout": ["crest", "eager", 5.8],
  "tin-mites": ["dome", "cheeky", 4.5],
  "dock-guard": ["visor", "stern", 6.5],
  "arc-slinger": ["hood", "focused", 5.6],
  "spark-twins": ["crest", "cheeky", 5.3],
  "tug-runner": ["visor", "eager", 5.1],
  "patch-crew": ["dome", "calm", 6.4],
  "cinder-sprayer": ["hood", "stern", 5.3],
  "rail-sniper": ["scope", "focused", 5.2],
  "rivet-hound": ["dome", "eager", 5.4],
  "coil-striker": ["visor", "stern", 6.2],
  "drill-crawler": ["scope", "sleepy", 5.6],
  "bulk-hauler": ["dome", "sleepy", 6.8],
  "breaker-rig": ["hood", "cheeky", 6.3],
  "tide-engine": ["scope", "stern", 6.3],
  "storm-drake": ["crest", "eager", 6.1],
};

export const TEAM_TONES = ["#83e0ff", "#ffab88"] as const;
const TEAM_BASES = ["#3fb8ec59", "#ff6f4a59"] as const;

export function robotSize(fighter: Fighter): number {
  return designs[fighter.id].size;
}

export function fighterAltitude(fighter: Fighter, scale: number): number {
  return fighter.airborne ? Math.min(37, 17 * scale) : 0;
}

function polygon(ctx: CanvasRenderingContext2D, color: string | CanvasGradient, points: number[]): void {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number, points: number[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

function inset(
  ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
  radius: number, fill: string | CanvasGradient,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function box(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  w: number, h: number, plate: string, top: string, depth = 3,
): void {
  ctx.fillStyle = "#142526";
  ctx.fillRect(x - 1.5, y - 1, w + 2.5, h + 2.5);
  ctx.fillStyle = plate;
  ctx.fillRect(x, y, w, h);
  polygon(ctx, "#203235", [x + w, y, x + w + depth, y - depth, x + w + depth, y + h - depth, x + w, y + h]);
  polygon(ctx, top, [x, y, x + depth, y - depth, x + w + depth, y - depth, x + w, y]);
}

function helmet(
  ctx: CanvasRenderingContext2D, fighter: Fighter, design: Design, seconds: number,
  windup: number, detailed: boolean,
): void {
  const [shape, expression, radius] = faces[fighter.id];
  const eyeColor = design.accent;
  const eyeHeight = expression === "sleepy" ? 1.8 : expression === "eager" ? 3.5 : 2.8;
  const blink = seconds > .5 && (seconds + radius * .19) % 3.1 < .13;
  const eye = blink ? .55 : eyeHeight;
  const look = Math.sin(seconds * 2.1 + radius) * .68 + windup * .8;
  const top = -design.height - (design.chassis === "tracks" ? 4.2 : 5.8);
  ctx.save();
  ctx.translate(.2, top);
  if (shape === "crest") {
    polygon(ctx, "#172932", [-radius - 2, -2, -radius + 1, -8.5, 2, -5, radius + 3, -2, radius + 1, 1, -radius, 1]);
    polygon(ctx, design.face, [-radius + .5, -2.6, -radius + 2, -7, 1.5, -4.3, radius + 1, -2.7]);
  }
  const corner = shape === "visor" ? 1.5 : 3.7;
  inset(ctx, -radius - 1.8, -3.9, radius * 2 + 4.1, 10.4, corner, "#14232c");
  inset(ctx, -radius - .9, -3.4, radius * 2 + 3.2, 9.3, corner, design.plate);
  inset(ctx, -radius - .25, -2.85, radius * 2 + 2.25, 3.85, 1.55, design.face);
  inset(ctx, -radius + .05, -.85, radius * 2 + 1.1, 6.1, 2, "#122735");
  if (shape === "hood") {
    polygon(ctx, design.face, [-radius - 1, -2.5, -radius + .5, -6.4, radius + .7, -5.25, radius + 1.8, -2.1, -radius + 1, -1]);
  }
  if (shape === "scope") {
    dot(ctx, 2.4 + look, 2.1, 3, "#314759");
    dot(ctx, 2.4 + look, 2.1, blink ? .65 : 1.95, eyeColor);
    if (detailed) dot(ctx, 2 + look, 1.45, .65, "#fff8df");
  } else {
    const tilt = expression === "stern" ? .6 : expression === "cheeky" ? -.45 : 0;
    for (const side of [-1, 1]) {
      const x = look + (side === -1 ? -radius * .48 : radius * .5);
      inset(ctx, x - 1.15, 1.6 - eye * .32 + side * tilt, 2.3, eye, .9, eyeColor);
      if (detailed && !blink) dot(ctx, x + .43, 1.45 + side * tilt, .55, "#faffef");
    }
    if (detailed && expression !== "stern" && expression !== "focused") {
      stroke(ctx, "#87b4b8", .56, [.2, 4.45, 1.4, 4.85, 2.4, 4.35]);
    }
  }
  if (detailed) {
    stroke(ctx, "#eefdfa78", .52, [-radius + .5, -2.95, -.9, -3.15, radius - 1, -2.85]);
    stroke(ctx, "#edf6cd83", .46, [-radius + .4, -.45, -radius + .4, 2.1]);
    dot(ctx, radius + 1.3, 4.6, .65, "#152431");
  }
  ctx.restore();
}

function armor(
  ctx: CanvasRenderingContext2D, design: Design, detailed: boolean, team?: Team,
): void {
  const { width, height, plate, face } = design;
  const top = -height + 2;
  polygon(ctx, "#14252c", [-width - 2, top + 1, -width + 2, top - 3, width - 1, top - 3,
    width + 4, top + 2, width + 1, 4.5, -width + 2, 5, -width - 2, 2]);
  const gradient = detailed ? ctx.createLinearGradient(0, top - 2, 0, 5) : null;
  if (gradient) {
    gradient.addColorStop(0, face);
    gradient.addColorStop(.34, plate);
    gradient.addColorStop(1, "#30434a");
  }
  inset(ctx, -width, top, width * 2 + 1, height + 1, 2.4, gradient ?? plate);
  polygon(ctx, face, [-width + 1, top, -width + 3, top - 2, width - 1, top - 2, width + 1.5, top]);
  polygon(ctx, "#13273088", [width - 2.5, top + .9, width + .8, top + .2, width + .8, 2.8, width - 3, 4]);
  if (detailed) {
    stroke(ctx, "#f3f4d679", .56, [-width + 2, top + .9, -width + 5, top + .9, -width + 6.5, top + 2]);
    stroke(ctx, "#203740", .66, [-width + 2, 2.5, -width + 6, 2.5, -width + 9, .5, 0, .5]);
    for (const side of [-1, 1]) {
      dot(ctx, side * (width - 2), 2.3, .7, "#132632");
      dot(ctx, side * (width - 2) - .2, 2.1, .29, "#b6cbc5");
    }
    stroke(ctx, "#eef4e168", .55, [-2, top + 2, 2, top + 1.7, 5, top + 2]);
    stroke(ctx, "#152b37ad", .64, [-4, top + 5, -.5, top + 4.1, .5, top + 4.6]);
  }
  const tag = team === undefined ? design.accent : TEAM_TONES[team];
  polygon(ctx, tag, [-width + .6, .2, -width + 3.6, .2, -width + 4.9, 2.1, -width + 1.8, 2.9]);
}

function gear(
  ctx: CanvasRenderingContext2D, fighter: Fighter, accent: string,
  cycle: number, windup: number,
): void {
  const steel = "#719298";
  const dark = "#30434a";
  const metal = "#e5eee0";
  ctx.save();
  ctx.translate(0, -windup * 2);
  switch (fighter.id) {
    case "bolt-scout":
      stroke(ctx, "#597984", 1.3, [-4, -18, -7, -24, -8, -25]);
      dot(ctx, -8, -25, 1.35, accent);
      polygon(ctx, "#d56f43", [-7, -8, -12, -5, -17, -5 + Math.sin(cycle) * 2, -12, -2, -7, -5]);
      polygon(ctx, "#523f38", [4, 2, 7, -1, 14, 2, 9, 7]);
      polygon(ctx, metal, [7, 1, 17 + windup * 4, -6, 13, 1, 9, 5]);
      stroke(ctx, accent, .72, [10, 2, 15 + windup * 3, -3]);
      break;
    case "tin-mites":
      box(ctx, 4, -1.7, 8, 4, steel, metal, 1.4);
      stroke(ctx, "#b4cfc3", .9, [-6, -12, -9, -15, -11, -12]);
      dot(ctx, -11, -12, 1, accent);
      dot(ctx, 10, 1, 1.5, accent);
      break;
    case "dock-guard":
      polygon(ctx, "#142d34", [4, -10, 13, -12, 17, -8, 15, 4, 10, 8, 4, 4]);
      polygon(ctx, "#528b92", [6, -8, 13, -10, 15, -7, 13, 3, 10, 6, 6, 3]);
      polygon(ctx, accent, [9, -5, 12, -7, 13, -3, 10, 1]);
      stroke(ctx, "#d3e6cd", .78, [6.6, -6, 7.6, -7.2, 12.6, -8.4]);
      dot(ctx, 8, 3, .65, "#28414c");
      break;
    case "arc-slinger":
      box(ctx, 5, -4, 11, 4, dark, steel);
      dot(ctx, 15, -3, 4 + windup * 2, "#6a4b9a");
      dot(ctx, 15, -3, 2 + windup, accent);
      stroke(ctx, "#aa8a9b", 1.1, [-6, -3, -9, 0, -7, 5, 3, 4, 7, .6]);
      break;
    case "spark-twins":
      polygon(ctx, "#3b6578", [3, 0, 17, -8 - windup * 4, 13, -1, 4, 5]);
      polygon(ctx, accent, [7, 4, 17, 0, 14, 5, 7, 7]);
      stroke(ctx, "#e6ffff", .7, [8, 1, 13, -3, 16, -7]);
      break;
    case "tug-runner":
      polygon(ctx, "#332c29", [4, -6, 14, -5, 19, 1, 15, 6, 6, 5]);
      polygon(ctx, "#c17e49", [6, -5, 14, -4, 18, 1, 14, 2, 6, 1]);
      box(ctx, -10, -12, 3, 6, dark, accent, 1.6);
      stroke(ctx, "#f0c680", .8, [7, -3.5, 13, -2.8, 16, -.4]);
      for (const x of [9, 12, 15]) dot(ctx, x, 3, .7, "#593729");
      break;
    case "patch-crew":
      box(ctx, -13, -5, 7, 10, "#49725b", "#a9cc95", 2);
      ctx.fillStyle = accent;
      ctx.fillRect(-12, -2, 5, 2);
      ctx.fillRect(-10.5, -3.5, 2, 5);
      box(ctx, 5, 2, 6, 3, steel, metal, 1.5);
      dot(ctx, 12, 3, 1.7 + windup * 2, accent);
      stroke(ctx, "#3d5c4c", .9, [-9, 4, -8, 6, 4, 6, 8, 5]);
      break;
    case "cinder-sprayer":
      box(ctx, -15, -11, 7, 13, "#884a31", "#f99959");
      box(ctx, 5, -3, 13, 5, "#55453c", "#ded09a");
      dot(ctx, 17, -.5, 2.3 + windup * 2, accent);
      stroke(ctx, "#d8a278", 1.25, [-12, -8, -14, -4, -11, 1, 3, 3, 9, 2]);
      stroke(ctx, "#544036", .8, [10, -2.6, 10, 1.2]);
      break;
    case "rail-sniper":
      box(ctx, 2, -3, 18, 3, dark, metal);
      box(ctx, 8, -7, 6, 3, "#566a81", steel, 1.5);
      dot(ctx, 19, -2, 1.6 + windup * 2, accent);
      stroke(ctx, accent, .67, [8, -1, 15, -1, 17, -.3]);
      break;
    case "rivet-hound":
      stroke(ctx, "#472f2c", 2.4, [-11, -2, -17, -5, -19, -9 + Math.sin(cycle) * 2.1]);
      stroke(ctx, "#d18358", 1.1, [-12, -3, -17, -5.5, -19, -9 + Math.sin(cycle) * 2.1]);
      polygon(ctx, "#713d2f", [1, -4, 9, -8, 16, -5, 18, 0, 12, 4, 5, 2]);
      polygon(ctx, "#d5a467", [6, -8, 7, -15, 12, -10, 14, -13, 16, -7, 11, -5, 5, -6]);
      polygon(ctx, metal, [12, 1, 16, .5, 14, 3.7]);
      dot(ctx, 13, -4, 1.55, accent);
      dot(ctx, 17.6, -1, .8, "#1b2428");
      break;
    case "coil-striker":
      box(ctx, 4, -3, 12, 10, "#773d66", "#d188af");
      ctx.fillStyle = accent;
      for (let x = 6; x < 15; x += 3) ctx.fillRect(x, -2 - windup, 1.5, 7 + windup);
      stroke(ctx, "#6b3b56", 1.4, [-9, -6, -12, -5, -13, -1, -11, 3]);
      break;
    case "drill-crawler":
      box(ctx, 1, -4, 9, 9, dark, steel);
      polygon(ctx, "#cfb78a", [9, -6, 20 + windup * 4, 1, 9, 7]);
      ctx.fillStyle = "#645849";
      for (let offset = 0; offset < 3; offset++) {
        const notch = offset * 3 + (cycle * 2 % 3 + 3) % 3;
        ctx.fillRect(10 + notch, -3 + notch * .3, 1.7, 6 - notch * .4);
      }
      stroke(ctx, "#fff1c5", .72, [11, -4, 17 + windup * 3, -.4]);
      break;
    case "bulk-hauler":
      box(ctx, -16, -8, 8, 14, "#345963", "#8ab3aa");
      box(ctx, 7, -8, 8, 14, "#345963", "#8ab3aa");
      stroke(ctx, "#bed4aa", .75, [-14, -6, -10, -2, -9, 3]);
      for (const x of [8, 11, 14]) dot(ctx, x, 3.6, .68, "#dcb578");
      break;
    case "breaker-rig":
      ctx.translate(7, 2);
      ctx.rotate(.2 - windup * .94);
      box(ctx, -1, -11, 3, 15, dark, steel);
      box(ctx, -4, -14, 11, 6, "#753a50", "#e5a4a6");
      dot(ctx, 3, -11, 2, accent);
      stroke(ctx, "#f1c2ad", .75, [-3, -12, -1, -13, 4, -13]);
      break;
    case "tide-engine":
      box(ctx, -14, -12, 8, 12, "#394765", "#799cda");
      box(ctx, 1, -10, 17, 6, "#465d88", "#b0c8ee");
      box(ctx, 6, -3, 15, 6, "#345478", "#91b9e1");
      dot(ctx, 19, 0, 2.5 + windup * 2, accent);
      stroke(ctx, "#b8d8ee", 1, [-10, -12, -12, -16, -14, -17]);
      dot(ctx, -14, -17, 1, accent);
      break;
  }
  ctx.restore();
}

const fallbackMuzzles: Partial<Record<FighterId, readonly [number, number]>> = {
  "arc-slinger": [15, -3], "rail-sniper": [21, -3], "cinder-sprayer": [18, -.5], "tide-engine": [19, 0], "storm-drake": [14, -4],
};

const boardScales = new WeakMap<CanvasRenderingContext2D, number>();

/** Records the pixel density a canvas applies before drawing in board coordinates. */
export function setBoardScale(ctx: CanvasRenderingContext2D, scale: number): void {
  boardScales.set(ctx, scale);
}

function screenPoint(ctx: CanvasRenderingContext2D, point: readonly [number, number] | undefined): [number, number] | undefined {
  if (!point) return;
  const [x, y] = point;
  const { a, b, c, d, e, f } = ctx.getTransform();
  const density = boardScales.get(ctx) ?? 1;
  return [(a * x + c * y + e) / density, (b * x + d * y + f) / density];
}

export function drawRobot(
  ctx: CanvasRenderingContext2D, fighter: Fighter, x: number, y: number, scale: number,
  seconds: number, moving: boolean, windup: number, team?: Team, heading = team === 1 ? Math.PI : 0, hitKick = 0,
): [number, number] | undefined {
  const design = designs[fighter.id];
  const { width, accent } = design;
  const detailed = scale >= 1.05;
  const cycle = seconds * design.pace;
  const flapping = fighter.airborne === true && seconds > 0;
  const stride = moving ? Math.sin(cycle) * design.motion : 0;
  const bob = moving ? Math.abs(Math.sin(cycle)) * design.motion : Math.sin(seconds * 4) * .55;
  const firing = projectileWeapon(fighter.id);
  const heavy = !firing && (fighter.type === "siege" || fighter.power >= 65);
  const forward = windup * (firing ? -1.7 : design.chassis === "hound" ? 7 : heavy ? 6.5 : 5.2);
  const tilt = windup * (firing ? .14 : heavy ? -.28 : -.19);
  const across = Math.cos(heading);
  const depth = Math.sin(heading);
  const facing = Math.abs(across) > .05 ? Math.sign(across) : team === 1 ? -1 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Soft contact shadow, offset away from the upper-left key light.
  ctx.save();
  ctx.translate(8, 10);
  ctx.rotate(.16);
  ctx.scale(width + 13, 7);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "rgba(20, 14, 18, .5)");
  shadow.addColorStop(.6, "rgba(20, 14, 18, .26)");
  shadow.addColorStop(1, "rgba(20, 14, 18, 0)");
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.restore();
  if (team !== undefined) {
    // A solid team base reads at a glance in crowds, without relying on the small health bar.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 8, width + 5, 5.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_BASES[team];
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = TEAM_TONES[team];
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 8, width + 5, 5.4, 0, .15, Math.PI - .15);
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }
  ctx.translate(0, -fighterAltitude(fighter, scale) / scale);

  if (hasFighterArt(fighter.id)) {
    const lunge = forward * .7 - hitKick * 1.15;
    ctx.translate(across * lunge, depth * lunge);
    ctx.transform(facing * (.82 + .18 * Math.abs(across)), depth * .23, 0, 1, 0, 0);
    ctx.translate(0, 8);
    const pose = { seconds, cycle, moving: moving || flapping, strike: windup, hit: hitKick };
    const muzzle = drawFighterArt(ctx, fighter.id, design.chassis === "legs" ? 40 : 34, pose, team);
    ctx.restore();
    const density = boardScales.get(ctx) ?? 1;
    return muzzle && [muzzle[0] / density, muzzle[1] / density];
  }

  const artwork = spriteImage(fighterPortrait(fighter));
  const travel = forward * (artwork.complete && artwork.naturalWidth > 0 ? .7 : 1) - hitKick * 1.15;
  ctx.translate(across * travel, depth * travel);
  // Keep the sprite upright while its profile and footwork turn into the depth of the arena.
  ctx.transform(facing * (.82 + .18 * Math.abs(across)), depth * .23, 0, 1, 0, 0);
  if (artwork.complete && artwork.naturalWidth > 0) {
    const height = design.chassis === "legs" ? 40 : 33;
    const width = height * artwork.naturalWidth / artwork.naturalHeight;
    const tracked = design.chassis === "tracks";
    const bounding = design.chassis === "hound";
    const lift = flapping ? Math.sin(cycle) * 2.15
      : moving ? bounding ? Math.max(0, Math.sin(cycle)) ** 2 * 2.5 : tracked ? bob * .45 : bob * .62 : bob;
    const sway = moving ? stride * (tracked ? .14 : .48) : Math.sin(seconds * 2.2) * .3;
    const pitch = tracked ? stride * .018 : stride * (bounding ? .05 : .032);
    const spring = lift * (bounding ? .035 : .018);
    ctx.translate(sway, 7.8 - lift - windup * (heavy ? 2.3 : 1.35));
    ctx.rotate(pitch + tilt * .58 + hitKick * .08);
    ctx.scale(1 + spring + hitKick * .09, 1 - spring + windup * .082 - hitKick * .06);
    if (fighterRigs[fighter.id].left) ctx.scale(-1, 1);
    const muzzle = screenPoint(ctx, paintFighter(ctx, artwork, fighter.id, width, height, cycle, moving || flapping, windup));
    ctx.restore();
    return muzzle;
  }

  if (design.chassis === "tracks") {
    inset(ctx, -width - 3, 1.8, width * 2 + 6, 8.3, 3.6, "#14242c");
    inset(ctx, -width - 2, 2.8, width * 2 + 4, 5.8, 2.8, "#53666a");
    for (let i = -width + 1; i < width; i += 5) {
      dot(ctx, i, 6, 1.75, "#172a32");
      const highlight = moving ? Math.sin(cycle + i * .68) * .84 : 0;
      dot(ctx, i + highlight, 5.7, .8, "#adb5a1");
    }
  } else {
    for (const leg of [-1, 1]) {
      const offset = leg * stride;
      const hip = leg * width * .65;
      const knee = hip + offset * .7;
      const shoe = knee + offset * .5;
      const shoeY = 8.5 - Math.max(0, offset);
      stroke(ctx, "#1b3037", 4, [hip, 0, knee, 4.3, shoe, shoeY]);
      stroke(ctx, "#789497", 1.5, [hip, 1.1, knee, 4.3]);
      dot(ctx, knee, 4.3, .9, "#b6cfbf");
      inset(ctx, shoe - 2.6, shoeY - .4, 5.7, 2.6, .8, "#36525b");
      if (design.chassis === "hound") {
        stroke(ctx, "#364450", 2.6, [leg * width, 1, leg * width - offset * .7, 7 + Math.min(0, offset)]);
      }
    }
  }
  ctx.translate(0, -bob - windup * (heavy ? 3 : 1.8));
  if (design.chassis !== "tracks") {
    ctx.rotate(stride * .03 + tilt + hitKick * .18);
    ctx.scale(1 + bob * .018, 1 - bob * .023 + windup * .055);
  }
  armor(ctx, design, detailed, team);
  if (fighter.id !== "rivet-hound") helmet(ctx, fighter, design, seconds, windup, detailed);
  gear(ctx, fighter, accent, cycle, windup);
  if (windup > .35) {
    ctx.globalAlpha = Math.min(1, windup);
    const flareX = fighter.type === "support" ? 11 : width + 5;
    dot(ctx, flareX, -2, 2.4 + windup * 1.6, accent);
    ctx.globalAlpha = 1;
  }
  const muzzle = screenPoint(ctx, fallbackMuzzles[fighter.id]);
  ctx.restore();
  return muzzle;
}

const portraits = new Map<FighterId, string>();

export function fighterPortrait(fighter: Fighter): string {
  let portrait = portraits.get(fighter.id);
  if (!portrait) {
    // Card portraits come from the same drawing as the arena fighter.
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 240;
    drawFighterPortrait(canvas.getContext("2d")!, fighter.id, canvas.width);
    portrait = canvas.toDataURL("image/png");
    portraits.set(fighter.id, portrait);
  }
  return portrait;
}
