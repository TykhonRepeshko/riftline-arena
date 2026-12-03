import type { FighterId } from "./fighter-profiles.ts";
import type { Team } from "./match.ts";

/**
 * Hand-authored fighter art, drawn from separate parts so each part can animate.
 * Art space: the fighter faces +x, feet rest on y = 0 and a typical fighter is about 170 units tall.
 */

type Point = readonly [x: number, y: number];

export interface ArtPose {
  /** Seconds since deployment, for breathing and idle motion. */
  seconds: number;
  /** Walk cycle angle in radians. */
  cycle: number;
  moving: boolean;
  /** Attack pose: negative values pull back for the wind-up, positive values strike. */
  strike: number;
  /** Recent hit, from 1 down to 0. */
  hit: number;
}

type Painter = (ctx: CanvasRenderingContext2D, pose: ArtPose, colors: TeamColors) => Point | undefined;

interface TeamColors {
  main: string;
  dark: string;
  light: string;
}

const ART_HEIGHT = 170;
const INK = "#3a2b24";
const LINE = 3.2;

export const ART = {
  skin: ["#f2c9a4", "#dca07a"],
  hair: ["#7a4b2f", "#5a3522"],
  leather: ["#b98552", "#8d6038"],
  steel: ["#d9dcd6", "#a9ada7", "#7f847f"],
  stone: ["#d4c8ae", "#b3a68a", "#8a7e66"],
  cloth: "#f4ead3",
  gold: "#e6b450",
  glow: "#ffe7a1",
} as const;

const TEAMS: readonly TeamColors[] = [
  { main: "#5a93d6", dark: "#3b6aa8", light: "#9cc2ec" },
  { main: "#e07752", dark: "#b2523a", light: "#f3ab8c" },
];

export function teamColors(team: Team | undefined): TeamColors {
  return TEAMS[team ?? 0];
}

/** Key light from the upper left, shared by every part of the fighter being drawn. */
let light: CanvasGradient | undefined;

function createLight(ctx: CanvasRenderingContext2D): CanvasGradient {
  const gradient = ctx.createLinearGradient(-70, -190, 60, 10);
  // Two-tone cel shading: a lit side and a shaded side split by a soft terminator.
  gradient.addColorStop(0, "rgba(255, 248, 228, .36)");
  gradient.addColorStop(.46, "rgba(255, 248, 228, .1)");
  gradient.addColorStop(.5, "rgba(52, 30, 60, .24)");
  gradient.addColorStop(1, "rgba(52, 30, 60, .36)");
  return gradient;
}

function outline(ctx: CanvasRenderingContext2D, fill: string, width = LINE): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (light && width > 0) {
    ctx.fillStyle = light;
    ctx.fill();
  }
  // Width 0 means an unoutlined part; canvas ignores lineWidth 0 and would reuse the last width.
  if (width <= 0) return;
  ctx.lineWidth = width;
  ctx.strokeStyle = INK;
  ctx.lineJoin = "round";
  ctx.stroke();
}

/*
 * Per-part volume. On top of the shared cel light, each part gets its own form shading so the
 * fighter reads as a set of rounded toy pieces: spheres get a specular spot and a dark rim,
 * plates get a bevel, limbs get a highlight along their axis. Parts drawn with width 0 (glows,
 * decals) stay flat.
 */
const SHEEN = "rgba(255, 250, 235, .34)";
const SHEEN_CLEAR = "rgba(255, 250, 235, 0)";
const CORE_SHADOW = "rgba(40, 24, 52, .2)";

function shade(ctx: CanvasRenderingContext2D, gradient: CanvasGradient): void {
  ctx.fillStyle = gradient;
  ctx.fill();
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, width = LINE): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (light && width > 0) {
    const radius = Math.max(rx, ry);
    const sphere = ctx.createRadialGradient(x - rx * .38, y - ry * .42, radius * .06, x, y, radius * 1.05);
    sphere.addColorStop(0, SHEEN);
    sphere.addColorStop(.42, SHEEN_CLEAR);
    sphere.addColorStop(.78, "rgba(40, 24, 52, 0)");
    sphere.addColorStop(1, CORE_SHADOW);
    shade(ctx, sphere);
  }
  outline(ctx, "transparent", width);
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, width = LINE): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (light && width > 0) {
    const bevel = ctx.createLinearGradient(x, y, x + w * .25, y + h);
    bevel.addColorStop(0, SHEEN);
    bevel.addColorStop(.3, SHEEN_CLEAR);
    bevel.addColorStop(.72, "rgba(40, 24, 52, 0)");
    bevel.addColorStop(1, CORE_SHADOW);
    shade(ctx, bevel);
  }
  outline(ctx, "transparent", width);
}

function shape(ctx: CanvasRenderingContext2D, points: readonly number[], fill: string, width = LINE): void {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  let left = points[0], top = points[1], right = left, bottom = top;
  for (let i = 2; i < points.length; i += 2) {
    ctx.lineTo(points[i], points[i + 1]);
    left = Math.min(left, points[i]); right = Math.max(right, points[i]);
    top = Math.min(top, points[i + 1]); bottom = Math.max(bottom, points[i + 1]);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (light && width > 0 && right - left > 6 && bottom - top > 6) {
    const facet = ctx.createLinearGradient(left, top, right, bottom);
    facet.addColorStop(0, SHEEN);
    facet.addColorStop(.38, SHEEN_CLEAR);
    facet.addColorStop(.7, "rgba(40, 24, 52, 0)");
    facet.addColorStop(1, CORE_SHADOW);
    shade(ctx, facet);
  }
  outline(ctx, "transparent", width);
}

function limb(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, thickness: number, fill: string): void {
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = thickness + LINE * 2;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = thickness;
  ctx.stroke();
  if (light && thickness > 5) {
    // A narrow highlight on the lit side of the limb turns the flat stroke into a tube.
    const offset = thickness * .2;
    ctx.beginPath();
    ctx.moveTo(x1 - offset, y1 - offset);
    ctx.lineTo(x2 - offset, y2 - offset);
    ctx.strokeStyle = "rgba(255, 250, 235, .26)";
    ctx.lineWidth = thickness * .32;
    ctx.stroke();
  }
}

function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, blink: boolean): void {
  const sides = gap > 0 ? [-1, 1] : [1];
  // Rosy cheeks on faces give the characters warmth.
  if (gap > 0) {
    ctx.fillStyle = "rgba(232, 120, 110, .32)";
    for (const side of sides) {
      ctx.beginPath();
      ctx.ellipse(x + side * (gap + 5), y + 8, 5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const side of sides) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(x + side * gap, y, 3.4, blink ? .9 : 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (blink) continue;
    // a catchlight makes the eyes read as alive
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(x + side * gap - 1.1, y - 1.6, 1.25, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Shared body timing, so every fighter breathes, steps and blinks with the same rhythm. */
function body(pose: ArtPose, stride: number) {
  const step = pose.moving ? Math.sin(pose.cycle) : 0;
  return {
    step: step * stride,
    bob: pose.moving ? Math.abs(Math.sin(pose.cycle)) * 4 : 0,
    breathe: Math.sin(pose.seconds * 2.6) * 1.4,
    blink: pose.seconds % 3.7 > 3.55,
    lean: pose.strike * .08 - pose.hit * .12,
  };
}

const boltScout: Painter = (ctx, pose, team) => {
  const b = body(pose, 14);
  const swing = pose.strike;
  ctx.rotate(b.lean);
  ctx.translate(0, -b.bob);
  // legs
  limb(ctx, -10, -40, -12 - b.step, -7, 11, team.dark);
  limb(ctx, 10, -40, 12 + b.step, -7, 11, team.dark);
  oval(ctx, -14 - b.step, -5, 12, 6.5, ART.leather[1]);
  oval(ctx, 15 + b.step, -5, 12, 6.5, ART.leather[1]);
  // scarf trails behind
  const flutter = Math.sin(pose.seconds * 9) * 3 + b.step * .4;
  shape(ctx, [-12, -88, -46, -96 + flutter, -40, -80 + flutter * .5, -10, -76], ART.gold);
  // back arm
  limb(ctx, -16, -74 + b.breathe, -28, -50 - b.step * .4, 9, ART.skin[1]);
  // tunic
  box(ctx, -22, -90 + b.breathe, 44, 54, 16, team.main);
  box(ctx, -22, -62 + b.breathe, 44, 9, 4, ART.leather[0]);
  // sword arm swings from shoulder
  ctx.save();
  ctx.translate(16, -76 + b.breathe);
  ctx.rotate(-.5 + swing * 1.35);
  limb(ctx, 0, 0, 24, 8, 9, ART.skin[0]);
  shape(ctx, [26, 2, 78, -10, 84, -3, 30, 16], ART.steel[0]);
  box(ctx, 21, -4, 10, 24, 4, ART.gold);
  ctx.restore();
  // head
  const head = -114 + b.breathe;
  oval(ctx, 2, head, 26, 25, ART.skin[0]);
  ctx.beginPath();
  ctx.ellipse(0, head - 8, 28, 18, 0, Math.PI, 0);
  ctx.lineTo(26, head - 3);
  ctx.quadraticCurveTo(10, head - 12, -26, head - 2);
  ctx.closePath();
  outline(ctx, ART.hair[0]);
  eyes(ctx, 10, head + 2, 7, b.blink);
  return undefined;
};

const dockGuard: Painter = (ctx, pose, team) => {
  const b = body(pose, 9);
  const swing = pose.strike;
  ctx.rotate(b.lean * .6);
  ctx.translate(0, -b.bob * .6);
  limb(ctx, -16, -44, -18 - b.step, -7, 16, ART.steel[2]);
  limb(ctx, 16, -44, 18 + b.step, -7, 16, ART.steel[2]);
  oval(ctx, -19 - b.step, -5, 14, 7, ART.leather[1]);
  oval(ctx, 20 + b.step, -5, 14, 7, ART.leather[1]);
  // hammer behind the body
  ctx.save();
  ctx.translate(26, -88 + b.breathe);
  ctx.rotate(-1.05 + swing * 1.7);
  limb(ctx, 0, 0, 0, -58, 7, ART.leather[1]);
  box(ctx, -24, -82, 48, 28, 8, ART.steel[1]);
  ctx.restore();
  // armoured torso
  box(ctx, -38, -104 + b.breathe, 76, 66, 22, ART.steel[1]);
  box(ctx, -28, -96 + b.breathe, 56, 46, 14, team.main);
  // head with rounded helm
  const head = -128 + b.breathe;
  oval(ctx, 0, head, 28, 26, ART.skin[1]);
  ctx.beginPath();
  ctx.ellipse(0, head - 4, 32, 25, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, ART.steel[0]);
  box(ctx, -5, head - 42, 10, 15, 4, team.main);
  eyes(ctx, 4, head + 4, 8, b.blink);
  // tower shield in front, braced forward during the swing
  ctx.save();
  ctx.translate(-30 + Math.max(0, swing) * 8, -70 + b.breathe);
  shape(ctx, [-22, -44, 22, -44, 22, 18, 0, 40, -22, 18], ART.cloth, LINE * 1.2);
  shape(ctx, [-12, -32, 12, -32, 12, 12, 0, 26, -12, 12], team.main);
  oval(ctx, 0, -5, 7, 7, ART.gold);
  ctx.restore();
  return undefined;
};

const arcSlinger: Painter = (ctx, pose, team) => {
  const b = body(pose, 8);
  const swing = pose.strike;
  // The staff charges during the wind-up and flares at release.
  const charge = swing < 0 ? Math.min(1, -swing / .38) : Math.max(0, 1 - swing);
  ctx.rotate(b.lean * .5);
  ctx.translate(0, -b.bob * .8);
  // robe hides the legs; the hem sways while walking
  shape(ctx, [-28 + b.step * .3, -3, 28 + b.step * .3, -3, 18, -90 + b.breathe, -18, -90 + b.breathe], team.dark);
  shape(ctx, [-19 + b.step * .3, -3, 19 + b.step * .3, -3, 12, -84 + b.breathe, -12, -84 + b.breathe], team.main);
  box(ctx, -22, -54 + b.breathe, 44, 9, 4, ART.gold);
  // staff arm
  let muzzle: Point | undefined;
  ctx.save();
  ctx.translate(18, -78 + b.breathe);
  ctx.rotate(-.15 - swing * .45);
  limb(ctx, 0, 0, 20, -12, 8, ART.skin[0]);
  limb(ctx, 22, 38, 22, -68, 6, ART.leather[1]);
  ctx.fillStyle = `rgba(255, 231, 161, ${.18 + charge * .45})`;
  ctx.beginPath();
  ctx.arc(22, -78, 14 + charge * 14, 0, Math.PI * 2);
  ctx.fill();
  oval(ctx, 22, -78, 10, 10, ART.glow);
  const orb = ctx.getTransform().transformPoint(new DOMPoint(22, -78));
  muzzle = [orb.x, orb.y];
  ctx.restore();
  // head and pointed hood
  const head = -110 + b.breathe;
  oval(ctx, 2, head, 24, 24, ART.skin[0]);
  shape(ctx, [-28, head + 4, 4, head - 58, 30, head + 4, 20, head - 10, -18, head - 10], team.main);
  eyes(ctx, 9, head + 4, 7, b.blink);
  return muzzle;
};

function muzzleAt(ctx: CanvasRenderingContext2D, x: number, y: number): Point {
  const point = ctx.getTransform().transformPoint(new DOMPoint(x, y));
  return [point.x, point.y];
}

function legs(ctx: CanvasRenderingContext2D, b: ReturnType<typeof body>, spread: number, hip: number, thick: number, cloth: string): void {
  limb(ctx, -spread, hip, -spread - 2 - b.step, -7, thick, cloth);
  limb(ctx, spread, hip, spread + 2 + b.step, -7, thick, cloth);
  oval(ctx, -spread - 4 - b.step, -5, thick * .5 + 6, 6.5, ART.leather[1]);
  oval(ctx, spread + 5 + b.step, -5, thick * .5 + 6, 6.5, ART.leather[1]);
  // boot cuffs
  box(ctx, -spread - 3 - b.step - thick * .5, -16, thick + 4, 6, 2.5, ART.leather[0], 2.2);
  box(ctx, spread + 3 + b.step - thick * .5, -16, thick + 4, 6, 2.5, ART.leather[0], 2.2);
}

function glowOrb(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, charge: number, core: string): void {
  ctx.fillStyle = `rgba(255, 231, 161, ${.16 + charge * .44})`;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.4 + charge * radius * 1.4, 0, Math.PI * 2);
  ctx.fill();
  oval(ctx, x, y, radius, radius, core);
}

/** 0 at rest, rising to 1 through the wind-up and falling back after release. */
function chargeOf(strike: number): number {
  return strike < 0 ? Math.min(1, -strike / .38) : Math.max(0, 1 - strike * 1.4);
}

const tinMite: Painter = (ctx, pose, team) => {
  const scuttle = pose.moving ? Math.sin(pose.cycle) : 0;
  const bite = Math.max(0, pose.strike);
  ctx.rotate(-pose.hit * .15);
  ctx.translate(bite * 10, -Math.abs(scuttle) * 2);
  for (const [x, phase] of [[-22, 0], [0, 2], [20, 4]] as const) {
    const lift = Math.sin(pose.cycle + phase) * (pose.moving ? 6 : 0);
    limb(ctx, x, -18, x - 10 + lift, -2, 4, INK);
    limb(ctx, x, -18, x + 10 - lift, -2, 4, INK);
  }
  // round shell with a seam, small head in front
  ctx.beginPath();
  ctx.ellipse(-2, -32, 40, 30, 0, Math.PI, 0);
  ctx.lineTo(38, -18);
  ctx.quadraticCurveTo(-2, -8, -42, -18);
  ctx.closePath();
  outline(ctx, team.main);
  ctx.beginPath();
  ctx.moveTo(-2, -60);
  ctx.lineTo(-2, -14);
  ctx.lineWidth = LINE;
  ctx.strokeStyle = INK;
  ctx.stroke();
  oval(ctx, -18, -42, 7, 5, team.light, 0);
  oval(ctx, 44, -26, 15, 13, ART.steel[2]);
  // pincers open during the wind-up and snap shut on the bite
  const open = .5 + chargeOf(pose.strike) * .4 - bite * .5;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(56, -26);
    ctx.rotate(side * open);
    shape(ctx, [0, -3, 18, side * 2, 16, side * 7, 0, 3], ART.steel[1], 2.4);
    ctx.restore();
  }
  ctx.fillStyle = ART.glow;
  ctx.beginPath();
  ctx.arc(50, -30, 3, 0, Math.PI * 2);
  ctx.fill();
  return undefined;
};

const sparkTwin: Painter = (ctx, pose, team) => {
  const b = body(pose, 15);
  const swing = pose.strike;
  ctx.rotate(b.lean * 1.2);
  ctx.translate(0, -b.bob);
  legs(ctx, b, 9, -40, 10, team.dark);
  // off-hand dagger, held low behind
  ctx.save();
  ctx.translate(-14, -74 + b.breathe);
  ctx.rotate(.5 - swing * .8);
  limb(ctx, 0, 0, -6, 24, 8, ART.skin[1]);
  shape(ctx, [-8, 24, -6, 50, -2, 50, -2, 24], ART.steel[0], 2.4);
  ctx.restore();
  box(ctx, -20, -88 + b.breathe, 40, 50, 14, team.main);
  shape(ctx, [-20, -66 + b.breathe, 20, -76 + b.breathe, 20, -66 + b.breathe, -20, -56 + b.breathe], team.light, 2.4);
  // main dagger slashes across
  ctx.save();
  ctx.translate(14, -74 + b.breathe);
  ctx.rotate(-.9 + swing * 1.8);
  limb(ctx, 0, 0, 22, 4, 8, ART.skin[0]);
  shape(ctx, [24, -2, 56, -8, 58, -2, 26, 8], ART.steel[0], 2.4);
  ctx.restore();
  const head = -110 + b.breathe;
  oval(ctx, 2, head, 24, 23, ART.skin[0]);
  // spiky hair that crackles with sparks
  shape(ctx, [-24, head - 2, -18, head - 34, -6, head - 22, 4, head - 40, 12, head - 22, 26, head - 30, 24, head - 4, 4, head - 14], ART.gold);
  if (Math.sin(pose.seconds * 13) > .6) {
    ctx.strokeStyle = ART.glow;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(6, head - 44);
    ctx.lineTo(12, head - 54);
    ctx.lineTo(8, head - 56);
    ctx.lineTo(16, head - 66);
    ctx.stroke();
  }
  eyes(ctx, 10, head + 3, 7, b.blink);
  return undefined;
};

const tugRunner: Painter = (ctx, pose, team) => {
  const roll = pose.moving ? pose.cycle : 0;
  const ram = pose.strike;
  ctx.rotate(-pose.hit * .08);
  ctx.translate(ram * 12, pose.moving ? -Math.abs(Math.sin(roll * .5)) * 2 : 0);
  // cart bed
  box(ctx, -54, -52, 104, 30, 8, ART.leather[0]);
  for (const x of [-38, -14, 10, 34]) {
    ctx.beginPath();
    ctx.moveTo(x, -50);
    ctx.lineTo(x, -24);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = ART.leather[1];
    ctx.stroke();
  }
  // battering log with an iron cap
  box(ctx, -40, -76, 104, 22, 11, ART.leather[1]);
  box(ctx, 52, -80, 22, 30, 7, ART.steel[1]);
  // driver
  const head = -110;
  box(ctx, -42, -98, 36, 44, 12, team.main);
  oval(ctx, -24, head, 20, 19, ART.skin[0]);
  ctx.beginPath();
  ctx.ellipse(-24, head - 4, 23, 17, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, ART.steel[0]);
  eyes(ctx, -17, head + 3, 6, pose.seconds % 4 > 3.85);
  limb(ctx, -12, -84, 14, -70, 8, ART.skin[0]);
  // wheels turn with travel
  for (const x of [-34, 30]) {
    oval(ctx, x, -16, 16, 16, ART.leather[1]);
    oval(ctx, x, -16, 5, 5, ART.steel[1], 2.4);
    for (let spoke = 0; spoke < 3; spoke++) {
      const angle = roll + spoke * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * 6, -16 + Math.sin(angle) * 6);
      ctx.lineTo(x + Math.cos(angle) * 14, -16 + Math.sin(angle) * 14);
      ctx.moveTo(x - Math.cos(angle) * 6, -16 - Math.sin(angle) * 6);
      ctx.lineTo(x - Math.cos(angle) * 14, -16 - Math.sin(angle) * 14);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }
  return undefined;
};

const patchCrew: Painter = (ctx, pose, team) => {
  const b = body(pose, 9);
  const charge = chargeOf(pose.strike);
  ctx.rotate(b.lean * .4);
  ctx.translate(0, -b.bob * .8);
  legs(ctx, b, 10, -38, 11, ART.leather[1]);
  // satchel on the back
  box(ctx, -36, -82 + b.breathe, 22, 30, 7, ART.leather[0]);
  box(ctx, -22, -90 + b.breathe, 44, 54, 16, ART.cloth);
  box(ctx, -22, -66 + b.breathe, 44, 10, 4, team.main);
  // leaf emblem of the healers
  ctx.beginPath();
  ctx.ellipse(2, -78 + b.breathe, 6, 10, .6, 0, Math.PI * 2);
  outline(ctx, "#7fb36a", 2.2);
  // raised lantern of healing light
  ctx.save();
  ctx.translate(16, -76 + b.breathe);
  ctx.rotate(-.3 - charge * .5);
  limb(ctx, 0, 0, 22, -16, 8, ART.skin[0]);
  box(ctx, 16, -36, 14, 20, 5, ART.gold);
  ctx.restore();
  glowOrb(ctx, 34, -102 + b.breathe, 5, charge, "#d6f5b8");
  const head = -114 + b.breathe;
  oval(ctx, 2, head, 25, 24, ART.skin[0]);
  ctx.beginPath();
  ctx.ellipse(2, head - 8, 27, 16, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, team.main);
  eyes(ctx, 10, head + 3, 7, b.blink);
  // a soft smile
  ctx.beginPath();
  ctx.arc(10, head + 9, 5, .2, Math.PI - .2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  return undefined;
};

const cinderSprayer: Painter = (ctx, pose, team) => {
  const b = body(pose, 7);
  const recoil = Math.max(0, pose.strike);
  const charge = chargeOf(pose.strike);
  ctx.rotate(b.lean * .4 - recoil * .06);
  ctx.translate(-recoil * 4, -b.bob * .5);
  legs(ctx, b, 15, -40, 15, ART.leather[1]);
  // fuel tank on the back
  box(ctx, -48, -112 + b.breathe, 28, 62, 12, ART.steel[2]);
  box(ctx, -44, -104 + b.breathe, 20, 14, 5, team.main);
  box(ctx, -32, -100 + b.breathe, 64, 64, 22, team.dark);
  box(ctx, -24, -92 + b.breathe, 48, 22, 8, ART.leather[0]);
  // nozzle held at the hip
  ctx.save();
  ctx.translate(14, -68 + b.breathe);
  ctx.rotate(-.12 - charge * .1);
  limb(ctx, 0, 0, 22, 2, 10, ART.skin[1]);
  box(ctx, 14, -8, 46, 14, 6, ART.steel[1]);
  box(ctx, 56, -11, 12, 20, 4, ART.gold);
  const muzzle = muzzleAt(ctx, 70, -1);
  if (charge > .1) {
    ctx.fillStyle = `rgba(255, 168, 82, ${charge * .7})`;
    ctx.beginPath();
    ctx.arc(72, -1, 6 + charge * 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  const head = -118 + b.breathe;
  oval(ctx, 4, head, 26, 25, ART.skin[1]);
  // soot goggles under a hood
  ctx.beginPath();
  ctx.ellipse(4, head - 4, 30, 26, 0, Math.PI * 1.05, -.05);
  ctx.closePath();
  outline(ctx, team.main);
  oval(ctx, 12, head + 2, 7, 6, ART.gold, 2.4);
  oval(ctx, -2, head + 2, 7, 6, ART.gold, 2.4);
  return muzzle;
};

const railSniper: Painter = (ctx, pose, team) => {
  const b = body(pose, 8);
  const kick = Math.max(0, pose.strike);
  const aim = chargeOf(pose.strike);
  ctx.rotate(b.lean * .3);
  ctx.translate(-kick * 6, -b.bob * .7);
  legs(ctx, b, 10, -42, 10, team.dark);
  // long cloak
  shape(ctx, [-24, -92 + b.breathe, 18, -92 + b.breathe, 22, -36, -32, -30], team.main);
  box(ctx, -18, -88 + b.breathe, 36, 46, 12, ART.leather[0]);
  // heavy crossbow at the shoulder, raised to aim during the wind-up
  ctx.save();
  ctx.translate(6, -84 + b.breathe);
  ctx.rotate(-.05 - aim * .08 + kick * .18);
  box(ctx, -14, -6, 82, 12, 4, ART.leather[1]);
  ctx.beginPath();
  ctx.moveTo(60, -24);
  ctx.quadraticCurveTo(72, 0, 60, 24);
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = ART.steel[1];
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(60, -24);
  ctx.lineTo(34 - aim * 8, 0);
  ctx.lineTo(60, 24);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (kick < .2) shape(ctx, [30, -2, 80, -2, 86, 0, 80, 2, 30, 2], ART.steel[0], 1.6);
  const muzzle = muzzleAt(ctx, 84, 0);
  limb(ctx, 0, 6, 18, 2, 8, ART.skin[0]);
  ctx.restore();
  const head = -112 + b.breathe;
  oval(ctx, 0, head, 24, 24, ART.skin[0]);
  ctx.beginPath();
  ctx.ellipse(-2, head - 2, 28, 27, 0, Math.PI * .95, .05);
  ctx.lineTo(24, head + 6);
  ctx.lineTo(20, head - 6);
  ctx.closePath();
  outline(ctx, team.dark);
  // one eye narrowed while aiming
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(10, head + 4, 3.4, aim > .3 ? 1 : 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  return muzzle;
};

const rivetHound: Painter = (ctx, pose, team) => {
  const run = pose.moving ? pose.cycle : 0;
  const lunge = Math.max(0, pose.strike);
  const gallop = pose.moving ? Math.sin(run) : 0;
  ctx.rotate(-gallop * .05 - pose.hit * .1 + chargeOf(pose.strike) * .08);
  ctx.translate(lunge * 16, -Math.abs(gallop) * 5);
  // far legs, short and sturdy, in a bounding gait
  limb(ctx, -34, -40, -40 - gallop * 12, -7, 17, ART.leather[1]);
  limb(ctx, 28, -40, 34 + gallop * 12, -7, 17, ART.leather[1]);
  // stubby wagging tail
  const wag = Math.sin(pose.seconds * (pose.moving ? 12 : 5)) * 6;
  ctx.beginPath();
  ctx.moveTo(-50, -62);
  ctx.quadraticCurveTo(-66, -70, -68 + wag, -90);
  ctx.lineCap = "round";
  ctx.lineWidth = 16;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.strokeStyle = ART.leather[0];
  ctx.stroke();
  // barrel-shaped body
  oval(ctx, -4, -56, 54, 32, ART.leather[0]);
  oval(ctx, 0, -44, 34, 16, "#e2c29a", 0);
  // armour saddle in team colours
  ctx.beginPath();
  ctx.ellipse(-8, -66, 40, 22, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, team.main);
  for (const x of [-32, -8, 16]) oval(ctx, x, -72, 3.5, 3.5, ART.gold, 1.6);
  // near legs
  limb(ctx, -24, -38, -18 + gallop * 12, -7, 17, "#a57446");
  limb(ctx, 20, -38, 14 - gallop * 12, -7, 17, "#a57446");
  // head and jaw that opens for the bite
  ctx.save();
  ctx.translate(48, -82);
  ctx.rotate(-.1 + lunge * .25);
  // floppy ear behind
  ctx.beginPath();
  ctx.ellipse(-14, -10, 10, 18, .5, 0, Math.PI * 2);
  outline(ctx, ART.leather[1]);
  oval(ctx, 0, 0, 28, 25, ART.leather[0]);
  const jaw = .08 + chargeOf(pose.strike) * .4;
  ctx.save();
  ctx.translate(14, 12);
  ctx.rotate(jaw);
  box(ctx, 0, -4, 30, 12, 5, "#e2c29a", 2.4);
  ctx.restore();
  box(ctx, 12, -8, 32, 18, 9, "#e2c29a");
  oval(ctx, 42, -4, 6, 5, INK, 0);
  eyes(ctx, 8, -8, 0, pose.seconds % 3.1 > 2.95);
  box(ctx, -24, 14, 30, 9, 4, team.main, 2.4);
  ctx.restore();
  return undefined;
};

const coilStriker: Painter = (ctx, pose, team) => {
  const b = body(pose, 9);
  const punch = Math.max(0, pose.strike);
  const pull = Math.max(0, -pose.strike);
  ctx.rotate(b.lean);
  ctx.translate(0, -b.bob * .7);
  legs(ctx, b, 15, -44, 15, ART.leather[1]);
  // rear fist
  limb(ctx, -24, -90 + b.breathe, -30 + pull * 6, -70, 12, ART.skin[1]);
  oval(ctx, -30 + pull * 6, -66, 12, 11, ART.gold);
  box(ctx, -34, -110 + b.breathe, 68, 70, 24, team.main);
  shape(ctx, [-34, -86 + b.breathe, 34, -100 + b.breathe, 34, -86 + b.breathe, -34, -72 + b.breathe], team.dark, 2.4);
  const head = -126 + b.breathe;
  oval(ctx, 4, head, 25, 24, ART.skin[1]);
  shape(ctx, [-20, head - 12, 4, head - 30, 28, head - 12, 22, head - 2, -14, head - 2], ART.steel[1]);
  box(ctx, -6, head - 44, 20, 14, 5, team.light);
  eyes(ctx, 12, head + 4, 7, b.blink);
  // big coiled gauntlet, pulled back then thrown forward
  const reach = punch * 30 - pull * 18;
  limb(ctx, 22, -90 + b.breathe, 40 + reach, -80, 13, ART.skin[0]);
  oval(ctx, 46 + reach, -80, 18, 17, ART.gold);
  for (const ring of [-6, 2, 10]) {
    ctx.beginPath();
    ctx.moveTo(46 + reach + ring, -94);
    ctx.lineTo(46 + reach + ring, -66);
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  if (punch > .3) {
    ctx.strokeStyle = ART.glow;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(46 + reach, -80, 26 + punch * 10, -.9, .9);
    ctx.stroke();
  }
  return undefined;
};

const drillCrawler: Painter = (ctx, pose, team) => {
  const b = body(pose, 7);
  const thrust = Math.max(0, pose.strike);
  const spin = pose.seconds * (pose.strike !== 0 ? 30 : 6);
  ctx.rotate(b.lean * .3);
  ctx.translate(0, -b.bob * .4);
  legs(ctx, b, 16, -40, 16, ART.steel[2]);
  box(ctx, -40, -104 + b.breathe, 74, 68, 20, ART.steel[1]);
  box(ctx, -30, -96 + b.breathe, 54, 22, 8, team.main);
  for (const x of [-22, -6, 10]) oval(ctx, x, -60 + b.breathe, 4, 4, ART.gold, 1.6);
  const head = -120 + b.breathe;
  oval(ctx, 0, head, 26, 22, ART.skin[1]);
  // big beard and a brass helmet with a lamp
  shape(ctx, [-20, head + 4, 22, head + 4, 14, head + 34, 0, head + 40, -14, head + 30], "#d9d2c4");
  ctx.beginPath();
  ctx.ellipse(0, head - 4, 30, 22, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, ART.gold);
  oval(ctx, 14, head - 20, 6, 6, ART.glow, 2.4);
  eyes(ctx, 8, head - 1, 7, b.blink);
  // auger lance with a turning thread
  ctx.save();
  ctx.translate(20 + thrust * 14, -74 + b.breathe);
  limb(ctx, -6, -6, 8, 0, 10, ART.skin[0]);
  box(ctx, 4, -12, 18, 24, 6, ART.leather[1]);
  shape(ctx, [22, -14, 74, 0, 22, 14], ART.steel[0]);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = ART.steel[2];
  for (let i = 0; i < 4; i++) {
    const x = 26 + ((i * 12 + spin * 4) % 48);
    const half = 14 * (1 - (x - 22) / 52);
    ctx.beginPath();
    ctx.moveTo(x, -half);
    ctx.lineTo(x + 6, half);
    ctx.stroke();
  }
  ctx.restore();
  return undefined;
};

const bulkHauler: Painter = (ctx, pose, team) => {
  const b = body(pose, 8);
  const shove = Math.max(0, pose.strike);
  ctx.rotate(b.lean * .6);
  ctx.translate(shove * 8, -b.bob * .5);
  legs(ctx, b, 20, -46, 20, ART.leather[1]);
  // crate on the back
  box(ctx, -68, -150 + b.breathe, 50, 56, 6, ART.leather[0]);
  ctx.beginPath();
  ctx.moveTo(-68, -150 + b.breathe);
  ctx.lineTo(-18, -94 + b.breathe);
  ctx.moveTo(-18, -150 + b.breathe);
  ctx.lineTo(-68, -94 + b.breathe);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = ART.leather[1];
  ctx.stroke();
  // round heavy body
  ctx.beginPath();
  ctx.ellipse(0, -84 + b.breathe, 48, 48, 0, 0, Math.PI * 2);
  outline(ctx, "#9fae8c");
  ctx.beginPath();
  ctx.ellipse(4, -70 + b.breathe, 34, 28, 0, 0, Math.PI * 2);
  outline(ctx, "#c8d0b2", 2.4);
  box(ctx, -46, -96 + b.breathe, 92, 14, 6, team.main);
  const head = -138 + b.breathe;
  oval(ctx, 10, head, 22, 20, "#9fae8c");
  shape(ctx, [-6, head - 16, -2, head - 30, 6, head - 18], "#c8d0b2", 2.4);
  eyes(ctx, 16, head - 1, 6, b.blink);
  box(ctx, 8, head + 7, 18, 5, 2, "#c8d0b2", 1.6);
  // arms brace forward to shove
  limb(ctx, 34, -100 + b.breathe, 52 + shove * 18, -72, 18, "#9fae8c");
  oval(ctx, 56 + shove * 18, -68, 14, 13, "#8c9b7a");
  return undefined;
};

const breakerRig: Painter = (ctx, pose, team) => {
  const b = body(pose, 8);
  const swing = pose.strike;
  ctx.rotate(b.lean * .8);
  ctx.translate(0, -b.bob * .6);
  legs(ctx, b, 18, -46, 18, team.dark);
  // two-handed maul raised overhead, then slammed down in front
  ctx.save();
  ctx.translate(6, -110 + b.breathe);
  ctx.rotate(-2.1 + Math.max(-.4, swing) * 2.4);
  limb(ctx, 0, 0, 0, 92, 8, ART.leather[1]);
  box(ctx, -26, 80, 52, 36, 9, ART.stone[2]);
  box(ctx, -18, 86, 36, 8, 3, team.main, 2);
  ctx.restore();
  box(ctx, -40, -116 + b.breathe, 80, 76, 26, team.main);
  box(ctx, -40, -82 + b.breathe, 80, 12, 5, ART.leather[0]);
  limb(ctx, 26, -100 + b.breathe, 16, -126 + b.breathe + Math.max(0, swing) * 30, 14, ART.skin[1]);
  const head = -134 + b.breathe;
  oval(ctx, 0, head, 28, 25, ART.skin[1]);
  ctx.beginPath();
  ctx.ellipse(0, head - 6, 31, 22, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, ART.steel[1]);
  shape(ctx, [-28, head - 8, -40, head - 28, -22, head - 20], ART.cloth, 2.4);
  shape(ctx, [28, head - 8, 40, head - 28, 22, head - 20], ART.cloth, 2.4);
  eyes(ctx, 8, head + 5, 8, b.blink);
  if (swing > .45) {
    ctx.strokeStyle = ART.glow;
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(78 + side * 10, -6);
      ctx.lineTo(78 + side * 30, -20);
      ctx.stroke();
    }
  }
  return undefined;
};

const tideEngine: Painter = (ctx, pose, team) => {
  const kick = Math.max(0, pose.strike);
  const charge = chargeOf(pose.strike);
  const roll = pose.moving ? pose.cycle : 0;
  ctx.rotate(-kick * .05 - pose.hit * .05);
  ctx.translate(-kick * 8, 0);
  // gunner standing behind the cannon
  const head = -112;
  box(ctx, -70, -98, 34, 50, 12, team.main);
  oval(ctx, -53, head, 19, 18, ART.skin[0]);
  ctx.beginPath();
  ctx.ellipse(-53, head - 5, 22, 13, 0, Math.PI, 0);
  ctx.closePath();
  outline(ctx, team.dark);
  eyes(ctx, -46, head + 3, 6, pose.seconds % 4.2 > 4.05);
  limb(ctx, -40, -80, -20, -68, 7, ART.skin[0]);
  // carriage and barrel
  box(ctx, -40, -58, 90, 26, 8, ART.leather[0]);
  ctx.save();
  ctx.translate(-6, -66);
  ctx.rotate(-.22 - charge * .06);
  box(ctx, -18, -17, 96, 34, 16, ART.steel[2]);
  box(ctx, 68, -21, 20, 42, 8, ART.steel[1]);
  box(ctx, 8, -19, 12, 38, 4, team.main, 2.4);
  const muzzle = muzzleAt(ctx, 90, 0);
  if (charge > .1) {
    ctx.fillStyle = `rgba(160, 236, 255, ${charge * .6})`;
    ctx.beginPath();
    ctx.arc(90, 0, 8 + charge * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  for (const x of [-22, 34]) {
    oval(ctx, x, -24, 22, 22, ART.leather[1]);
    oval(ctx, x, -24, 7, 7, ART.steel[1], 2.4);
    ctx.beginPath();
    for (let spoke = 0; spoke < 4; spoke++) {
      const angle = roll + spoke * Math.PI / 4;
      ctx.moveTo(x - Math.cos(angle) * 20, -24 - Math.sin(angle) * 20);
      ctx.lineTo(x + Math.cos(angle) * 20, -24 + Math.sin(angle) * 20);
    }
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  return muzzle;
};

const stormDrake: Painter = (ctx, pose, team) => {
  const flap = Math.sin(pose.cycle * .9);
  const breath = chargeOf(pose.strike);
  const hover = Math.sin(pose.seconds * 3) * 4;
  ctx.rotate(-pose.hit * .12);
  ctx.translate(0, -30 + hover);
  // far wing
  ctx.save();
  ctx.translate(-6, -74);
  ctx.rotate(-.4 - flap * .5);
  shape(ctx, [0, 0, -30, -70, -6, -58, 10, -78, 18, -40], team.dark);
  ctx.restore();
  // tail
  ctx.beginPath();
  ctx.moveTo(-34, -56);
  ctx.quadraticCurveTo(-72, -40 + flap * 4, -92, -64);
  ctx.lineWidth = 16;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#6f78c8";
  ctx.stroke();
  shape(ctx, [-92, -64, -106, -78, -100, -56], ART.gold, 2.4);
  oval(ctx, -4, -60, 40, 26, "#6f78c8");
  oval(ctx, 2, -52, 28, 14, "#c3c9f2", 2.4);
  // neck and head
  ctx.save();
  ctx.translate(30, -76);
  ctx.rotate(-.35 + breath * .25);
  limb(ctx, -4, 6, 18, -18, 18, "#6f78c8");
  ctx.translate(24, -24);
  oval(ctx, 0, 0, 20, 16, "#6f78c8");
  shape(ctx, [-10, -12, -22, -34, -2, -16], ART.gold, 2.4);
  box(ctx, 8, -6, 26, 14, 7, "#6f78c8");
  const muzzle = muzzleAt(ctx, 34, 2);
  eyes(ctx, 6, -4, 0, pose.seconds % 3.3 > 3.15);
  if (breath > .1) {
    ctx.fillStyle = `rgba(255, 196, 96, ${breath * .75})`;
    ctx.beginPath();
    ctx.arc(36, 2, 5 + breath * 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // team collar and near wing
  box(ctx, 14, -80, 16, 22, 6, team.main, 2.4);
  ctx.save();
  ctx.translate(-2, -70);
  ctx.rotate(-.2 - flap * .7);
  shape(ctx, [0, 0, -40, -82, -10, -66, 8, -92, 26, -46], team.main);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-10, -66);
  ctx.moveTo(0, 0);
  ctx.lineTo(8, -92);
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
  // claws tucked under
  limb(ctx, -14, -38, -10, -24, 7, "#5a62ad");
  limb(ctx, 12, -38, 16, -24, 7, "#5a62ad");
  return muzzle;
};

const painters: Partial<Record<FighterId, Painter>> = {
  "bolt-scout": boltScout,
  "tin-mites": tinMite,
  "dock-guard": dockGuard,
  "arc-slinger": arcSlinger,
  "spark-twins": sparkTwin,
  "tug-runner": tugRunner,
  "patch-crew": patchCrew,
  "cinder-sprayer": cinderSprayer,
  "rail-sniper": railSniper,
  "rivet-hound": rivetHound,
  "coil-striker": coilStriker,
  "drill-crawler": drillCrawler,
  "bulk-hauler": bulkHauler,
  "breaker-rig": breakerRig,
  "tide-engine": tideEngine,
  "storm-drake": stormDrake,
};

/** Approximate art-space bounds: top, left and right edges, with the feet at y = 0. */
const bounds: Record<FighterId, readonly [top: number, left: number, right: number]> = {
  "bolt-scout": [-142, -48, 88], "tin-mites": [-66, -46, 82], "dock-guard": [-175, -55, 60],
  "arc-slinger": [-172, -32, 52], "spark-twins": [-152, -30, 62], "tug-runner": [-136, -56, 78],
  "patch-crew": [-142, -38, 48], "cinder-sprayer": [-146, -50, 80], "rail-sniper": [-142, -34, 92],
  "rivet-hound": [-112, -78, 96], "coil-striker": [-172, -52, 78], "drill-crawler": [-146, -42, 110],
  "bulk-hauler": [-160, -70, 76], "breaker-rig": [-206, -50, 124], "tide-engine": [-136, -74, 98],
  "storm-drake": [-200, -108, 72],
};

/** Portrait zoom: upper-body crops for people, whole silhouettes for beasts and machines. */
const portraitZoom: Partial<Record<FighterId, number>> = {
  "tin-mites": 1, "tug-runner": 1, "rivet-hound": 1, "tide-engine": 1, "storm-drake": 1.05, "breaker-rig": 1.1,
};

/** Small or wide fighters are drawn a little larger on the arena so they read at the same weight. */
const arenaScale: Partial<Record<FighterId, number>> = {
  "tin-mites": 1.6, "tug-runner": 1.15, "rivet-hound": 1.1, "tide-engine": 1.1,
};

export function hasFighterArt(id: FighterId): boolean {
  return id in painters;
}

/** Draws a card portrait that frames the fighter's upper body inside a square canvas. */
export function drawFighterPortrait(ctx: CanvasRenderingContext2D, id: FighterId, size: number): void {
  const painter = painters[id];
  if (!painter) return;
  const [top, left, right] = bounds[id];
  const height = -top;
  const fit = Math.min(size * .92 / (right - left), size * .92 / height) * (portraitZoom[id] ?? 1.28);
  ctx.save();
  ctx.translate(size / 2 - (left + right) / 2 * fit, size * .06 - top * fit);
  ctx.scale(fit, fit);
  light = createLight(ctx);
  painter(ctx, { seconds: 0, cycle: 0, moving: false, strike: 0, hit: 0 }, teamColors(0));
  light = undefined;
  ctx.restore();
}

/**
 * Draws a fighter with its feet at the current origin, `height` board units tall.
 * Returns the projectile muzzle in canvas pixels, when the fighter has one.
 */
export function drawFighterArt(
  ctx: CanvasRenderingContext2D, id: FighterId, height: number, pose: ArtPose, team: Team | undefined,
): Point | undefined {
  const painter = painters[id];
  if (!painter) return;
  const scale = height / ART_HEIGHT * (arenaScale[id] ?? 1);
  ctx.save();
  ctx.scale(scale, scale);
  light = createLight(ctx);
  const muzzle = painter(ctx, pose, teamColors(team));
  light = undefined;
  ctx.restore();
  return muzzle;
}
