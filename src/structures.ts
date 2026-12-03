import type { Structure } from "./match.ts";
import { depthScale, project } from "./board.ts";
import { TEAM_TONES } from "./robots.ts";

const SENTRY_GUN_Y = -43;
const CORE_CRYSTAL_Y = -48;

export function structureScale(structure: Structure): number {
  return 1.2 * depthScale(structure.pos);
}

export function sentryMuzzle(x: number, y: number, scale: number, angle: number): [number, number] {
  return [x + (3 + Math.cos(angle) * 19) * scale, y + (SENTRY_GUN_Y + Math.sin(angle) * 10) * scale];
}

export function coreMuzzle(core: Extract<Structure, { kind: "core" }>): [number, number] {
  const [x, y] = project(core.lateral, core.pos);
  return [x, y + CORE_CRYSTAL_Y * structureScale(core)];
}

const artworks = new Map<string, string>();

/** A small icon of the structure, drawn with the same art as the arena. */
export function structureArtwork(structure: Structure): string {
  const key = `${structure.team}-${structure.kind}-${structure.hp > 0}`;
  let artwork = artworks.get(key);
  if (!artwork) {
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(48, 78);
    // Drawn at the far-bank scale; shrink so the wider core footing fits the 96 px icon.
    ctx.scale(.98, .98);
    drawStructure(ctx, { ...structure, pos: 1 } as Structure, 0, 0, 0, structure.team === 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    artwork = canvas.toDataURL("image/png");
    artworks.set(key, artwork);
  }
  return artwork;
}

const INK = "#3a2b24";
const STONE = ["#e0d5bd", "#c4b697", "#9a8c70"];
const ROOF = [["#5a93d6", "#3b6aa8"], ["#e07752", "#b2523a"]];

/** Rounded side light, so walls read as cylinders and blocks rather than flat cut-outs. */
let light: CanvasGradient | undefined;

function outlined(ctx: CanvasRenderingContext2D, fill: string, width = 1.4): void {
  ctx.fillStyle = fill;
  ctx.fill();
  if (light) {
    ctx.fillStyle = light;
    ctx.fill();
  }
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function plate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  outlined(ctx, fill);
}

function crenellations(ctx: CanvasRenderingContext2D, left: number, right: number, y: number, count: number): void {
  const step = (right - left) / count;
  for (let i = 0; i < count; i++) plate(ctx, left + i * step + .8, y - 6, step - 1.6, 8, 1.6, STONE[1]);
}

function rubble(ctx: CanvasRenderingContext2D, width: number): void {
  for (const [x, y, w, h] of [[-.5, -6, .34, 9], [-.12, -10, .3, 13], [.2, -5, .3, 8], [-.3, -2, .55, 6]] as const) {
    plate(ctx, x * width, y, w * width, h, 2.5, STONE[2]);
  }
}

/** Shadow cast on the ground by the key light from the upper left. */
function castShadow(ctx: CanvasRenderingContext2D, half: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 4, height * .7, 4 + height * .3);
  gradient.addColorStop(0, "rgba(20, 14, 18, .26)");
  gradient.addColorStop(1, "rgba(20, 14, 18, 0)");
  ctx.beginPath();
  ctx.moveTo(-half, 4);
  ctx.lineTo(half, 4);
  ctx.lineTo(half + height * .7, 4 + height * .3);
  ctx.lineTo(-half + height * .7, 4 + height * .3);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();
}

const CRACKS = [
  [[-10, -30], [-6, -24], [-9, -18], [-4, -12]],
  [[12, -6], [7, -12], [10, -18]],
  [[-2, -2], [2, -9], [-1, -15], [3, -21]],
] as const;

/** Cracks appear in the masonry as a structure loses health. */
function cracks(ctx: CanvasRenderingContext2D, ratio: number, width: number): void {
  const count = ratio < .33 ? 3 : ratio < .66 ? 2 : ratio < .9 ? 1 : 0;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#4a3a30";
  ctx.lineWidth = 1.3;
  for (const crack of CRACKS.slice(0, count)) {
    ctx.beginPath();
    for (const [index, [x, y]] of crack.entries()) {
      if (index) ctx.lineTo(x * width, y);
      else ctx.moveTo(x * width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function paintStructure(
  ctx: CanvasRenderingContext2D, structure: Structure, x: number, y: number, seconds: number,
  angle: number, fire: number,
): void {
  const team = structure.team;
  const [roof, roofDark] = ROOF[team];
  const core = structure.kind === "core";
  const alive = structure.hp > 0;
  const scale = structureScale(structure);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.save();
  ctx.translate(7, 9);
  ctx.scale(core ? 56 : 42, 15);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "rgba(20, 14, 18, .42)");
  shadow.addColorStop(1, "rgba(20, 14, 18, 0)");
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.restore();
  const half = core ? 46 : 24;
  light = ctx.createLinearGradient(-half, -60, half, 10);
  light.addColorStop(0, "rgba(255, 250, 232, .38)");
  light.addColorStop(.4, "rgba(255, 250, 232, 0)");
  light.addColorStop(.65, "rgba(40, 24, 48, 0)");
  light.addColorStop(1, "rgba(40, 24, 48, .32)");
  if (alive) castShadow(ctx, core ? 40 : 20, core ? 60 : 46);
  const health = structure.hp / structure.maxHp;
  // stone footing
  plate(ctx, core ? -44 : -34, -2, core ? 88 : 68, 14, 6, STONE[2]);
  if (!alive) {
    rubble(ctx, core ? 70 : 52);
    ctx.restore();
    return;
  }

  if (core) {
    // keep with two corner turrets and a floating crystal
    for (const side of [-1, 1]) {
      plate(ctx, side * 30 - 9, -38, 18, 40, 4, STONE[0]);
      ctx.beginPath();
      ctx.moveTo(side * 30 - 12, -38);
      ctx.lineTo(side * 30, -54);
      ctx.lineTo(side * 30 + 12, -38);
      ctx.closePath();
      outlined(ctx, roof);
    }
    plate(ctx, -24, -30, 48, 32, 5, STONE[0]);
    crenellations(ctx, -24, 24, -30, 5);
    ctx.beginPath();
    ctx.roundRect(-8, -14, 16, 16, [8, 8, 0, 0]);
    outlined(ctx, roofDark);
    plate(ctx, -24, -6, 48, 4, 1.5, roof);
    cracks(ctx, health, 1.7);
    const bob = Math.sin(seconds * 2.2) * 2;
    const pulse = .22 + Math.sin(seconds * 3) * .08 + fire * .5;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = TEAM_TONES[team];
    ctx.beginPath();
    ctx.arc(0, CORE_CRYSTAL_Y + bob, 16 + fire * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(0, CORE_CRYSTAL_Y - 13 + bob);
    ctx.lineTo(9, CORE_CRYSTAL_Y + bob);
    ctx.lineTo(0, CORE_CRYSTAL_Y + 13 + bob);
    ctx.lineTo(-9, CORE_CRYSTAL_Y + bob);
    ctx.closePath();
    outlined(ctx, TEAM_TONES[team]);
    ctx.beginPath();
    ctx.moveTo(0, CORE_CRYSTAL_Y - 13 + bob);
    ctx.lineTo(3, CORE_CRYSTAL_Y + bob);
    ctx.lineTo(0, CORE_CRYSTAL_Y + 13 + bob);
    ctx.closePath();
    ctx.fillStyle = "#ffffffb0";
    ctx.fill();
    if (fire > 0) {
      ctx.globalAlpha = fire * .85;
      ctx.strokeStyle = TEAM_TONES[team];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, CORE_CRYSTAL_Y, 9 + (1 - fire) * 22, 5 + (1 - fire) * 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    return;
  }

  // round sentry tower with a team banner and a crossbow on top
  ctx.beginPath();
  ctx.moveTo(-20, 2);
  ctx.lineTo(-17, -34);
  ctx.lineTo(17, -34);
  ctx.lineTo(20, 2);
  ctx.closePath();
  outlined(ctx, STONE[0]);
  ctx.strokeStyle = STONE[2];
  ctx.lineWidth = 1;
  for (const row of [-24, -12]) {
    ctx.beginPath();
    ctx.moveTo(-18, row);
    ctx.lineTo(18, row);
    ctx.stroke();
  }
  cracks(ctx, health, 1);
  ctx.beginPath();
  ctx.moveTo(-7, -28);
  ctx.lineTo(7, -28);
  ctx.lineTo(7, -8);
  ctx.lineTo(0, -12);
  ctx.lineTo(-7, -8);
  ctx.closePath();
  outlined(ctx, roof);
  ctx.beginPath();
  ctx.arc(0, -21, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = "#e6b450";
  ctx.fill();
  plate(ctx, -22, -38, 44, 6, 2, STONE[1]);
  crenellations(ctx, -22, 22, -38, 4);
  drawGun(ctx, roof, roofDark, angle, fire);
  ctx.restore();
}

export function drawStructure(
  ctx: CanvasRenderingContext2D, structure: Structure, x: number, y: number, seconds: number,
  angle: number, fire: number,
): void {
  paintStructure(ctx, structure, x, y, seconds, angle, fire);
  light = undefined;
}

function drawGun(ctx: CanvasRenderingContext2D, wood: string, dark: string, angle: number, fire: number): void {
  ctx.beginPath();
  ctx.ellipse(3, SENTRY_GUN_Y + 1, 10, 5.5, 0, 0, Math.PI * 2);
  outlined(ctx, dark);
  ctx.translate(3, SENTRY_GUN_Y);
  ctx.scale(1, .55);
  ctx.rotate(angle);
  ctx.translate(-6 * fire, 0);
  ctx.beginPath();
  ctx.roundRect(-5, -4, 24, 8, 3);
  outlined(ctx, "#b98552");
  ctx.beginPath();
  ctx.moveTo(14, -12);
  ctx.quadraticCurveTo(19, 0, 14, 12);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = wood;
  ctx.stroke();
}
