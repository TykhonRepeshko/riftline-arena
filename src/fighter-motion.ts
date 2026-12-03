import { fighterRigs } from "./fighter-rigs.ts";
import type { FighterRig, Limb } from "./fighter-rigs.ts";
import type { FighterId } from "./fighter-profiles.ts";

type Point = readonly [x: number, y: number];
type Bend = readonly [angle: number, moveX: number, moveY: number];
type Influence = { part: number; weight: number };

const rows = 11;
const columns = 10;
const textureHeight = 112;
const margin = 22;
const walkFrames = 16;
const strikeSteps = 12;
const turn = Math.PI * 2;
const strike: Record<FighterRig["action"], Bend> = {
  slash: [.56, .078, -.065],
  guard: [-.19, .105, -.055],
  cast: [-.28, .068, -.095],
  recoil: [-.21, -.106, -.025],
  punch: [.22, .146, -.036],
  bite: [.28, .098, .025],
  ram: [.085, .12, .017],
  drill: [.10, .12, -.02],
};

interface Skin {
  width: number;
  rig: FighterRig;
  parts: readonly Limb[];
  vertices: Influence[][];
  frames: Map<number, { canvas: HTMLCanvasElement; muzzle?: Point }>;
}

const skins = new WeakMap<HTMLImageElement, Skin>();

function clamp(value: number, upper = 1): number {
  return Math.max(0, Math.min(upper, value));
}

function weight(x: number, y: number, [ax, ay, bx, by, radius]: Limb): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const along = length ? clamp(((x - ax) * dx + (y - ay) * dy) / length) : 1;
  const distance = Math.hypot(x - ax - along * dx, y - ay - along * dy);
  const falloff = clamp((radius - distance) / (radius * .6));
  return falloff * falloff * (3 - 2 * falloff) * (.2 + .8 * along);
}

function prepareSkin(image: HTMLImageElement, id: FighterId): Skin {
  const rig = fighterRigs[id];
  const parts = [...rig.feet, ...rig.hands, ...(rig.wheels ?? []), ...(rig.wings ?? [])];
  const vertices: Influence[][] = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const weights = parts.flatMap((limb, part) => {
        const influence = weight(x / columns, y / rows, limb);
        return influence >= .002 ? [{ part, weight: influence }] : [];
      });
      const sum = Math.max(1, weights.reduce((total, influence) => total + influence.weight, 0));
      for (const influence of weights) influence.weight /= sum;
      vertices.push(weights);
    }
  }
  const width = Math.round(textureHeight * image.naturalWidth / image.naturalHeight);
  return { width, rig, parts, vertices, frames: new Map() };
}

function bends({ rig }: Skin, phase: number, attack: number): Bend[] {
  const direction = rig.left ? -1 : 1;
  const [angle, x, y] = strike[rig.action];
  const combat = attack !== 0;
  const legs: Bend[] = rig.feet.map((_, index) => {
    if (combat) {
      const support = index % 2 === 0 ? 1 : -.7;
      return [attack * support * -.14 * direction, attack * support * .031 * direction, -Math.abs(attack) * .011];
    }
    const cycle = phase + index * (rig.feet.length > 4 ? 2.2 : Math.PI) + Math.floor(index / 2) * .72;
    const step = Math.sin(cycle);
    return [step * .33, step * .053 * direction, -Math.max(0, Math.cos(cycle)) * .091];
  });
  const hands: Bend[] = rig.hands.map((_, index) => {
    if (combat) {
      const strength = attack * (index === 0 ? 1 : rig.action === "recoil" ? .64 : -.29);
      return [angle * direction * strength, x * direction * strength, y * strength];
    }
    const swing = Math.sin(phase + index * Math.PI + .5);
    return [swing * -.23, swing * -.037 * direction, Math.cos(phase + index * Math.PI) * .024];
  });
  const wheels: Bend[] = (rig.wheels ?? []).map((_, i) =>
    combat ? [attack * .19 * direction, attack * .022 * direction, 0]
      : [Math.sin(phase + i * .12) * .52 * direction, 0, -Math.max(0, Math.cos(phase + i * .12)) * .018]);
  const flap = combat ? Math.sin(attack * Math.PI) : Math.sin(phase);
  const wings: Bend[] = (rig.wings ?? []).map((_, index) =>
    [flap * (index ? .23 : -.31), flap * (index ? -.028 : .047), -flap * .12]);
  return [...legs, ...hands, ...wheels, ...wings];
}

function meshPoints(skin: Skin, phase: number, attack: number): Point[] {
  const transforms = bends(skin, phase, attack).map(([angle, dx, dy], i) => {
    const [rootX, rootY] = skin.parts[i];
    return { x: rootX * skin.width, y: rootY * textureHeight,
      cos: Math.cos(angle), sin: Math.sin(angle), dx: dx * skin.width, dy: dy * textureHeight };
  });
  return skin.vertices.map((influences, i) => {
    const x = (i % (columns + 1)) * skin.width / columns;
    const y = Math.floor(i / (columns + 1)) * textureHeight / rows;
    let offsetX = 0;
    let offsetY = 0;
    for (const { part, weight } of influences) {
      const bone = transforms[part];
      const fromX = x - bone.x;
      const fromY = y - bone.y;
      offsetX += weight * (bone.cos * fromX - bone.sin * fromY - fromX + bone.dx);
      offsetY += weight * (bone.sin * fromX + bone.cos * fromY - fromY + bone.dy);
    }
    return [x + offsetX + margin, y + offsetY + margin];
  });
}

function paintTriangle(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, a: Point, b: Point, c: Point,
  left: number, top: number, tileWidth: number, tileHeight: number, width: number, opposite: boolean,
): void {
  const direction = opposite ? -1 : 1;
  const sourceX = opposite ? left + tileWidth : left;
  const sourceY = opposite ? top + tileHeight : top;
  const ux = (b[0] - a[0]) / tileWidth * direction;
  const uy = (b[1] - a[1]) / tileWidth * direction;
  const vx = (c[0] - a[0]) / tileHeight * direction;
  const vy = (c[1] - a[1]) / tileHeight * direction;
  const cx = (a[0] + b[0] + c[0]) / 3;
  const cy = (a[1] + b[1] + c[1]) / 3;
  ctx.save();
  ctx.beginPath();
  // A small overlap keeps antialiasing from opening seams along the triangle edges.
  ctx.moveTo(cx + (a[0] - cx) * 1.12, cy + (a[1] - cy) * 1.12);
  ctx.lineTo(cx + (b[0] - cx) * 1.12, cy + (b[1] - cy) * 1.12);
  ctx.lineTo(cx + (c[0] - cx) * 1.12, cy + (c[1] - cy) * 1.12);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(ux, uy, vx, vy, a[0] - ux * sourceX - vx * sourceY, a[1] - uy * sourceX - vy * sourceY);
  const x = Math.max(0, left - 1.5);
  const y = Math.max(0, top - 1.5);
  const w = Math.min(width, left + tileWidth + 1.5) - x;
  const h = Math.min(textureHeight, top + tileHeight + 1.5) - y;
  const scaleX = image.naturalWidth / width;
  const scaleY = image.naturalHeight / textureHeight;
  ctx.drawImage(image, x * scaleX, y * scaleY, w * scaleX, h * scaleY, x, y, w, h);
  ctx.restore();
}

function bakeFrame(image: HTMLImageElement, skin: Skin, phase: number, attack: number): { canvas: HTMLCanvasElement; muzzle?: Point } {
  const frame = document.createElement("canvas");
  frame.width = skin.width + 2 * margin;
  frame.height = textureHeight + 2 * margin;
  const ctx = frame.getContext("2d")!;
  const mesh = meshPoints(skin, phase, attack);
  const tileWidth = skin.width / columns;
  const tileHeight = textureHeight / rows;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const topLeft = row * (columns + 1) + column;
      const bottomLeft = topLeft + columns + 1;
      paintTriangle(ctx, image, mesh[topLeft], mesh[topLeft + 1], mesh[bottomLeft],
        column * tileWidth, row * tileHeight, tileWidth, tileHeight, skin.width, false);
      paintTriangle(ctx, image, mesh[bottomLeft + 1], mesh[bottomLeft], mesh[topLeft + 1],
        column * tileWidth, row * tileHeight, tileWidth, tileHeight, skin.width, true);
    }
  }
  const muzzle = skin.rig.muzzle;
  if (!muzzle) return { canvas: frame };
  const column = Math.min(columns - 1, Math.floor(muzzle[0] * columns));
  const row = Math.min(rows - 1, Math.floor(muzzle[1] * rows));
  const u = muzzle[0] * columns - column;
  const v = muzzle[1] * rows - row;
  const first = row * (columns + 1) + column;
  const lower = first + columns + 1;
  const corners = u + v <= 1
    ? [[mesh[first], 1 - u - v], [mesh[first + 1], u], [mesh[lower], v]] as const
    : [[mesh[lower + 1], u + v - 1], [mesh[lower], 1 - u], [mesh[first + 1], 1 - v]] as const;
  const x = corners.reduce((sum, [point, weight]) => sum + point[0] * weight, 0);
  const y = corners.reduce((sum, [point, weight]) => sum + point[1] * weight, 0);
  return { canvas: frame, muzzle: [x / frame.width, y / frame.height] };
}

export function paintFighter(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement, id: FighterId,
  width: number, height: number, phase: number, walking: boolean, attack: number,
): Point | undefined {
  const strikeFrame = Math.round(Math.max(-.5, Math.min(1.12, attack)) * strikeSteps);
  if (!walking && !strikeFrame) {
    ctx.drawImage(image, -width / 2, -height, width, height);
    const muzzle = fighterRigs[id].muzzle;
    return muzzle && [(muzzle[0] - .5) * width, (muzzle[1] - 1) * height];
  }
  let skin = skins.get(image);
  if (!skin) {
    skin = prepareSkin(image, id);
    skins.set(image, skin);
  }
  const gaitFrame = Math.floor((phase % turn + turn) % turn / turn * walkFrames);
  const key = strikeFrame ? strikeFrame + 50 : gaitFrame;
  let frame = skin.frames.get(key);
  if (!frame) {
    frame = bakeFrame(image, skin, gaitFrame / walkFrames * turn, strikeFrame / strikeSteps);
    skin.frames.set(key, frame);
  }
  const padding = margin * height / textureHeight;
  const x = -width / 2 - padding;
  const y = -height - padding;
  const frameWidth = width + 2 * padding;
  const frameHeight = height + 2 * padding;
  ctx.drawImage(frame.canvas, x, y, frameWidth, frameHeight);
  return frame.muzzle && [x + frame.muzzle[0] * frameWidth, y + frame.muzzle[1] * frameHeight];
}
