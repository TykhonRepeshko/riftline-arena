import {
  BOARD_WIDTH as W, BRIDGE_DEPTH, BRIDGE_HALF_WIDTH, RIVER_BANK,
  depthScale, laneCenter, project,
} from "./board.ts";
import type { TerrainPalette } from "./arena-themes.ts";

const BRIDGE_RAILS = [-.66, -.34, .34, .66];
const WATER_CHANNELS = [[-1, -.66], [-.34, .34], [.66, 1]];

function plate(
  ctx: CanvasRenderingContext2D, left: number, right: number, near: number, far: number,
  fill: string | CanvasGradient, line?: string,
): void {
  ctx.beginPath();
  ctx.moveTo(...project(left, near));
  ctx.lineTo(...project(right, near));
  ctx.lineTo(...project(right, far));
  ctx.lineTo(...project(left, far));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) {
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function floorLine(
  ctx: CanvasRenderingContext2D, from: [number, number], to: [number, number], color: string, width = 1,
): void {
  ctx.beginPath();
  ctx.moveTo(...project(...from));
  ctx.lineTo(...project(...to));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawHull(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  const [light, face, shade] = palette.walls;
  const [left, y] = project(-1, 0);
  const [right] = project(1, 0);
  ctx.beginPath();
  ctx.ellipse(W / 2, y + 40, W * .52, 30, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#0b1c2466";
  ctx.fill();
  const side = ctx.createLinearGradient(0, y - 3, 0, y + 48);
  side.addColorStop(0, light);
  side.addColorStop(.24, face);
  side.addColorStop(1, shade);
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.lineTo(right + 8, y + 46);
  ctx.lineTo(left - 8, y + 46);
  ctx.closePath();
  ctx.fillStyle = side;
  ctx.fill();
  // Lit bevel along the top edge and a dark base line: the slab reads as a thick block.
  ctx.fillStyle = "rgba(255, 246, 222, .35)";
  ctx.fillRect(left, y, right - left, 2.5);
  ctx.fillStyle = "rgba(14, 10, 16, .3)";
  ctx.fillRect(left - 8, y + 43, right - left + 16, 3);
  for (let x = left + 18; x < right - 24; x += 39) {
    ctx.fillStyle = shade;
    ctx.fillRect(x, y + 7, 2, 36);
    ctx.fillStyle = light;
    ctx.fillRect(x + 3, y + 5, 31, 2);
  }

  for (const direction of [-1, 1]) {
    plate(ctx, direction * 1.014, direction * 1.055, .025, .98, face, shade);
    floorLine(ctx, [direction * 1.038, .035], [direction * 1.038, .965], palette.trim, 3);
    for (let depth = .052; depth < .97; depth += .074) {
      const [x, foot] = project(direction * 1.038, depth);
      ctx.fillStyle = shade;
      ctx.fillRect(x - 5, foot - 13, 10, 15);
      ctx.fillStyle = face;
      ctx.fillRect(x - 3, foot - 12, 6, 11);
      ctx.fillStyle = depth < BRIDGE_DEPTH ? "#b8e6ff" : "#ffcf91";
      ctx.fillRect(x - 2, foot - 11, 4, 2);
    }
  }
}

/** Deterministic pseudo-random numbers, so the painted field is identical on every redraw. */
function scatter(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function region(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], fill: string | CanvasGradient, line?: string, width = 1.5): void {
  ctx.beginPath();
  for (const [index, [lateral, depth]] of points.entries()) {
    const [x, y] = project(lateral, depth);
    if (index) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) {
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.strokeStyle = line;
    ctx.stroke();
  }
}

/**
 * Press a path into the ground: inside its outline, a shadow falls along the edge facing the
 * upper-left key light and a thin highlight catches the opposite lip.
 */
function wornTrack(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
  ctx.save();
  const outline = new Path2D();
  for (const [index, [lateral, depth]] of points.entries()) {
    const [x, y] = project(lateral, depth);
    if (index) outline.lineTo(x, y); else outline.moveTo(x, y);
  }
  outline.closePath();
  ctx.clip(outline);
  ctx.lineJoin = "round";
  ctx.translate(2.5, 2);
  ctx.strokeStyle = "rgba(70, 44, 22, .2)";
  ctx.lineWidth = 7;
  ctx.stroke(outline);
  ctx.translate(-5, -4);
  ctx.strokeStyle = "rgba(255, 246, 214, .22)";
  ctx.lineWidth = 3;
  ctx.stroke(outline);
  ctx.restore();
}

// A painted meadow instead of a tile grid: soft ground, worn paths to each bridge and a few tufts.
function drawPlatforms(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  for (const team of [0, 1] as const) {
    const at = (depth: number) => team === 0 ? depth : 1 - depth;
    const [[light], [, shade]] = palette.floor[team];
    const [, top] = project(0, at(RIVER_BANK));
    const [, bottom] = project(0, at(0));
    const ground = ctx.createLinearGradient(0, Math.min(top, bottom), 0, Math.max(top, bottom));
    ground.addColorStop(team === 0 ? 0 : 1, light);
    ground.addColorStop(team === 0 ? 1 : 0, palette.floor[team][1][0]);
    region(ctx, [[-1, at(0)], [1, at(0)], [1, at(RIVER_BANK)], [-1, at(RIVER_BANK)]], ground);
    // Mown bands across the bank: they narrow with the board and give the eye a depth cue.
    const bands = 7;
    for (let band = 0; band < bands; band++) {
      if (band % 2) continue;
      plate(ctx, -1, 1, at(RIVER_BANK * band / bands), at(RIVER_BANK * (band + 1) / bands), "rgba(255, 252, 230, .055)");
    }
    // Ambient occlusion where the ground meets the raised rim on both sides.
    for (const side of [-1, 1]) {
      plate(ctx, side * .955, side, at(0), at(RIVER_BANK), "rgba(24, 16, 20, .09)");
      plate(ctx, side * .985, side, at(0), at(RIVER_BANK), "rgba(24, 16, 20, .1)");
    }

    const [path, pathEdge] = palette.bridge[0];
    for (const lane of [0, 1] as const) {
      const center = laneCenter(lane);
      const inward = -Math.sign(center) * .05;
      const trail: [number, number][] = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const depth = .02 + (RIVER_BANK - .02) * i / steps;
        const sway = Math.sin(i * .9 + lane * 2) * .012 + inward * (1 - i / steps);
        trail.push([center + sway, depth]);
      }
      const width = (depth: number) => .085 + (depth / RIVER_BANK) * .05;
      const outlinePoints = [
        ...trail.map(([lateral, depth]) => [lateral - width(depth), at(depth)] as [number, number]),
        ...[...trail].reverse().map(([lateral, depth]) => [lateral + width(depth), at(depth)] as [number, number]),
      ];
      region(ctx, outlinePoints, path, pathEdge, 2);
      wornTrack(ctx, outlinePoints);
      const random = scatter(31 + lane * 7 + team * 13);
      for (let stone = 0; stone < 9; stone++) {
        const depth = .05 + random() * (RIVER_BANK - .08);
        const [x, y] = project(center + inward * (1 - depth / RIVER_BANK) + (random() - .5) * .1, at(depth));
        ctx.beginPath();
        ctx.ellipse(x, y, 4 + random() * 3, 2 + random() * 1.2, 0, 0, Math.PI * 2);
        ctx.fillStyle = pathEdge + "80";
        ctx.fill();
      }
    }

    const random = scatter(101 + team * 57);
    for (let tuft = 0; tuft < 46; tuft++) {
      const lateral = random() * 1.9 - .95;
      const depth = .03 + random() * (RIVER_BANK - .06);
      if (Math.abs(Math.abs(lateral) - .5) < .17) continue;
      const [x, y] = project(lateral, at(depth));
      ctx.strokeStyle = shade;
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const lean of [-3, 0, 3]) {
        ctx.moveTo(x + lean * .4, y);
        ctx.lineTo(x + lean, y - 4 - random() * 3);
      }
      ctx.stroke();
      if (tuft % 7 === 0) {
        ctx.fillStyle = tuft % 2 ? "#fff3d4" : "#f2c36b";
        ctx.beginPath();
        ctx.arc(x + 4, y - 3, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // the river bank as a soft lip of earth
    floorLine(ctx, [-1, at(RIVER_BANK)], [1, at(RIVER_BANK)], palette.walls[2], 5);
    floorLine(ctx, [-1, at(RIVER_BANK - .005)], [1, at(RIVER_BANK - .005)], palette.walls[0], 2);
  }
}

function drawBridges(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  const [planks, [railLight, railShade]] = palette.bridge;
  const near = RIVER_BANK;
  const far = 1 - near;
  for (const lane of [0, 1] as const) {
    const center = laneCenter(lane);
    plate(ctx, center - .178, center + .178, near - .008, far + .008, railShade, palette.walls[2]);
    for (let row = 0; row < 8; row++) {
      const start = near + (far - near) * row / 8;
      const end = near + (far - near) * (row + 1) / 8;
      plate(ctx, center - BRIDGE_HALF_WIDTH, center + BRIDGE_HALF_WIDTH, start, end,
        planks[row % 2], railShade);
      floorLine(ctx, [center - .15, end - .002], [center + .15, end - .002], palette.trim + "91");
      for (const offset of [-.12, .12]) {
        const [x, y] = project(center + offset, (start + end) / 2);
        ctx.fillStyle = "#30393a";
        ctx.fillRect(x - 1.5, y - 1, 3, 2);
      }
    }
    for (const offset of [-.1, .1]) {
      floorLine(ctx, [center + offset, near], [center + offset, far], "#d7c49f65");
    }
  }
  for (const rail of BRIDGE_RAILS) {
    floorLine(ctx, [rail, near - .006], [rail, far + .006], railShade, 8);
    floorLine(ctx, [rail, near - .006], [rail, far + .006], railLight, 3);
    for (const depth of [near, BRIDGE_DEPTH, far]) {
      const [x, y] = project(rail, depth);
      ctx.fillStyle = railShade;
      ctx.fillRect(x - 4, y - 7, 8, 9);
      ctx.fillStyle = railLight;
      ctx.fillRect(x - 3, y - 6, 6, 2);
    }
  }
}

export function drawStation(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  drawSlabSides(ctx, palette);
  drawHull(ctx, palette);
  const [, top] = project(0, 1 - RIVER_BANK);
  const [, bottom] = project(0, RIVER_BANK);
  const channel = ctx.createLinearGradient(0, top, 0, bottom);
  channel.addColorStop(0, palette.channel[0]);
  channel.addColorStop(.48, palette.channel[1]);
  channel.addColorStop(1, palette.channel[2]);
  plate(ctx, -1, 1, RIVER_BANK, 1 - RIVER_BANK, channel, palette.channel[2]);
  drawPlatforms(ctx, palette);
  drawBankDepth(ctx, palette);
  drawProps(ctx, palette);
  drawBridges(ctx, palette);
  drawLanterns(ctx);
  drawAtmosphere(ctx);
}

const INK = "#3a2b24";

/** Scale of a prop at a given depth, so far objects shrink with the board. */
function propScale(depth: number): number {
  return depthScale(depth);
}

function inked(ctx: CanvasRenderingContext2D, fill: string, width = 1.6): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function bush(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, leaf: string, light: string, random: () => number): void {
  ctx.beginPath();
  ctx.ellipse(x + size * .3, y + size * .15, size * 1.3, size * .38, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20, 14, 18, .18)";
  ctx.fill();
  // three or four lobes of different sizes, so no two bushes are alike
  const lobes = 3 + Math.floor(random() * 2);
  for (let lobe = 0; lobe < lobes; lobe++) {
    const offset = (lobe - (lobes - 1) / 2) * size * .62;
    const radius = size * (.55 + random() * .3);
    ctx.beginPath();
    ctx.arc(x + offset, y - radius * .7 - Math.abs(offset) * -.1, radius, 0, Math.PI * 2);
    inked(ctx, leaf);
  }
  for (let lobe = 0; lobe < lobes - 1; lobe++) {
    ctx.beginPath();
    ctx.arc(x + (lobe - (lobes - 2) / 2) * size * .55 - size * .15, y - size * .95, size * .22, Math.PI * 1.1, Math.PI * 1.9);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = light;
    ctx.stroke();
  }
  if (random() > .5) {
    ctx.fillStyle = random() > .5 ? "#f2c36b" : "#f7efe0";
    for (let berry = 0; berry < 3; berry++) {
      ctx.beginPath();
      ctx.arc(x + (random() - .5) * size * 1.6, y - size * (.4 + random() * .7), 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function rock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, palette: TerrainPalette, random: () => number): void {
  const [light, face, shade] = palette.walls;
  const points: [number, number][] = [];
  const corners = 6 + Math.floor(random() * 2);
  for (let corner = 0; corner < corners; corner++) {
    const angle = Math.PI + corner / (corners - 1) * Math.PI;
    const reach = size * (.75 + random() * .35);
    points.push([x + Math.cos(angle) * reach * 1.25, y + Math.sin(angle) * reach * .9]);
  }
  ctx.beginPath();
  ctx.ellipse(x + size * .3, y + 1, size * 1.4, size * .35, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20, 14, 18, .18)";
  ctx.fill();
  ctx.beginPath();
  points.forEach(([px, py], index) => index ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
  ctx.closePath();
  inked(ctx, face);
  // a lit facet on the upper left
  ctx.beginPath();
  ctx.moveTo(points[0][0] * .6 + x * .4, points[0][1] * .6 + y * .4);
  ctx.lineTo(points[1][0], points[1][1]);
  ctx.lineTo(points[2][0], points[2][1]);
  ctx.lineTo(x - size * .1, y - size * .25);
  ctx.closePath();
  ctx.fillStyle = light;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + size * .2, y - size * .55);
  ctx.lineTo(x + size * .45, y - size * .1);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = shade;
  ctx.stroke();
}

function flowers(ctx: CanvasRenderingContext2D, x: number, y: number, random: () => number): void {
  const petals = ["#f7efe0", "#f2c36b", "#e98c7a", "#c9b6f0"];
  for (let flower = 0; flower < 4; flower++) {
    const fx = x + (random() - .5) * 22;
    const fy = y + (random() - .5) * 8;
    ctx.strokeStyle = "#5f7d45";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + (random() - .5) * 2, fy - 5);
    ctx.stroke();
    ctx.fillStyle = petals[Math.floor(random() * petals.length)];
    ctx.beginPath();
    ctx.arc(fx, fy - 6, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Hand-placed props that stay clear of the two paths, the towers and the deployment centre.
const PROPS: readonly (readonly [kind: "bush" | "rock" | "flowers", lateral: number, depth: number, size: number])[] = [
  ["bush", -.9, .07, 11], ["rock", -.8, .2, 8], ["flowers", -.86, .33, 0], ["bush", -.93, .4, 9],
  ["rock", .91, .06, 7], ["bush", .87, .23, 12], ["flowers", .82, .38, 0], ["rock", .93, .33, 6],
  ["flowers", -.2, .38, 0], ["rock", .18, .4, 5], ["bush", -.24, .14, 7],
];

/** A soft shadow on the ground, offset away from the upper-left key light. */
function contactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x + size * .22, y + size * .1);
  ctx.scale(size * 1.05, size * .38);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  shadow.addColorStop(0, "rgba(20, 14, 18, .34)");
  shadow.addColorStop(1, "rgba(20, 14, 18, 0)");
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fillStyle = shadow;
  ctx.fill();
  ctx.restore();
}

function drawProps(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  for (const team of [0, 1] as const) {
    const random = scatter(211 + team * 89);
    const leaf = palette.floor[0][1][1];
    const light = palette.floor[0][0][0];
    const ordered = [...PROPS].map(([kind, lateral, depth, size]) =>
      [kind, team === 0 ? lateral : -lateral * .97, team === 0 ? depth : 1 - depth, size] as const)
      .sort((a, b) => b[2] - a[2]);
    for (const [kind, lateral, depth, size] of ordered) {
      const [x, y] = project(lateral, depth);
      const scale = propScale(depth);
      if (kind !== "flowers") contactShadow(ctx, x, y, size * scale * (kind === "bush" ? 1.9 : 1.6));
      if (kind === "bush") bush(ctx, x, y, size * scale * 1.6, leaf, light, random);
      else if (kind === "rock") rock(ctx, x, y, size * scale * 1.7, palette, random);
      else flowers(ctx, x, y, random);
    }
  }
}

/** Lantern posts at each bridge mouth; their flames flicker in drawCurrent. */
const LANTERNS = [-.69, -.31, .31, .69].flatMap(lateral => [[lateral, RIVER_BANK - .02], [lateral, 1 - RIVER_BANK + .02]] as const);

function drawLanterns(ctx: CanvasRenderingContext2D): void {
  for (const [lateral, depth] of [...LANTERNS].sort((a, b) => b[1] - a[1])) {
    const [x, y] = project(lateral, depth);
    const scale = propScale(depth);
    contactShadow(ctx, x, y, 7 * scale);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.roundRect(-1.8, -26, 3.6, 26, 1.5);
    inked(ctx, "#6b4a32", 1.3);
    ctx.beginPath();
    ctx.roundRect(-5, -34, 10, 10, 2.5);
    inked(ctx, "#ffe2a1", 1.4);
    ctx.beginPath();
    ctx.moveTo(-6.5, -34);
    ctx.lineTo(0, -39);
    ctx.lineTo(6.5, -34);
    ctx.closePath();
    inked(ctx, "#3f2f28", 1.3);
    ctx.restore();
  }
}

/** Small living details: flickering lantern light and sun glints on the water. */
function drawAmbient(ctx: CanvasRenderingContext2D, seconds: number): void {
  ctx.save();
  for (const [index, [lateral, depth]] of LANTERNS.entries()) {
    const [x, y] = project(lateral, depth);
    const scale = propScale(depth);
    const flicker = .55 + Math.sin(seconds * 7.3 + index * 1.7) * .12 + Math.sin(seconds * 13.1 + index) * .06;
    const glow = ctx.createRadialGradient(x, y - 29 * scale, 0, x, y - 29 * scale, 16 * scale);
    glow.addColorStop(0, `rgba(255, 214, 140, ${flicker * .55})`);
    glow.addColorStop(1, "rgba(255, 214, 140, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 16 * scale, y - 45 * scale, 32 * scale, 32 * scale);
  }
  for (let glint = 0; glint < 9; glint++) {
    const phase = (seconds * .35 + glint * .37) % 1;
    const lateral = ((glint * .618) % 1) * 1.9 - .95;
    if (Math.abs(Math.abs(lateral) - .5) < .17) continue;
    const depth = RIVER_BANK + .02 + ((glint * .41) % 1) * (1 - 2 * RIVER_BANK - .04);
    const [x, y] = project(lateral, depth);
    const size = Math.sin(phase * Math.PI) * 2.6;
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.sin(phase * Math.PI) * .8})`;
    ctx.beginPath();
    ctx.moveTo(x, y - size * 1.6);
    ctx.lineTo(x + size * .6, y);
    ctx.lineTo(x, y + size * 1.6);
    ctx.lineTo(x - size * .6, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** The board is a raised slab: show its outer side faces so it reads as solid ground in space. */
function drawSlabSides(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  const [, face, shade] = palette.walls;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const [nearX, nearY] = project(side * 1.055, 0);
    const [farX, farY] = project(side * 1.055, 1);
    ctx.moveTo(nearX, nearY);
    ctx.lineTo(farX, farY);
    ctx.lineTo(farX + side * 5, farY + 18);
    ctx.lineTo(nearX + side * 8, nearY + 46);
    ctx.closePath();
    const wall = ctx.createLinearGradient(0, farY, 0, nearY + 46);
    wall.addColorStop(0, face);
    wall.addColorStop(1, shade);
    ctx.fillStyle = wall;
    ctx.fill();
    ctx.strokeStyle = "#00000033";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** Warm key light from the upper left, a soft vignette and a light haze over the far bank. */
function drawAtmosphere(ctx: CanvasRenderingContext2D): void {
  const [, farY] = project(0, 1);
  const [, midY] = project(0, .62);
  const haze = ctx.createLinearGradient(0, farY, 0, midY);
  haze.addColorStop(0, "rgba(226, 238, 242, .22)");
  haze.addColorStop(1, "rgba(226, 238, 242, 0)");
  ctx.fillStyle = haze;
  ctx.beginPath();
  ctx.moveTo(...project(-1.06, 1));
  ctx.lineTo(...project(1.06, 1));
  ctx.lineTo(...project(1.06, .62));
  ctx.lineTo(...project(-1.06, .62));
  ctx.closePath();
  ctx.fill();
  const light = ctx.createRadialGradient(W * .3, farY + 60, 20, W * .3, farY + 60, W * .95);
  light.addColorStop(0, "rgba(255, 238, 200, .16)");
  light.addColorStop(.55, "rgba(255, 238, 200, 0)");
  light.addColorStop(1, "rgba(20, 14, 30, .2)");
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.moveTo(...project(-1.06, 1));
  ctx.lineTo(...project(1.06, 1));
  ctx.lineTo(...project(1.06, 0));
  ctx.lineTo(...project(-1.06, 0));
  ctx.closePath();
  ctx.fill();
}

/** Give the river a sunken look: an earth face on the far bank and a shadow under the near one. */
function drawBankDepth(ctx: CanvasRenderingContext2D, palette: TerrainPalette): void {
  const far = 1 - RIVER_BANK;
  plate(ctx, -1, 1, far, far - .032, palette.walls[1]);
  plate(ctx, -1, 1, far - .024, far - .032, palette.walls[2]);
  const [, nearY] = project(0, RIVER_BANK);
  const shade = ctx.createLinearGradient(0, nearY - 22, 0, nearY);
  shade.addColorStop(0, "rgba(10, 20, 30, 0)");
  shade.addColorStop(1, "rgba(10, 20, 30, .42)");
  plate(ctx, -1, 1, RIVER_BANK + .036, RIVER_BANK, shade);
  // A bright foam line where the water meets each bank.
  floorLine(ctx, [-1, RIVER_BANK + .006], [1, RIVER_BANK + .006], "rgba(236, 252, 255, .32)", 2);
  floorLine(ctx, [-1, far - .036], [1, far - .036], "rgba(236, 252, 255, .26)", 1.6);
}

export function drawCurrent(ctx: CanvasRenderingContext2D, seconds: number, palette: TerrainPalette): void {
  for (const [left, right] of WATER_CHANNELS) {
    for (let band = 0; band < 5; band++) {
      const depth = RIVER_BANK + .014 + band * .022;
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const lateral = left + (right - left) * i / 16;
        const [x, y] = project(lateral, depth);
        ctx.lineTo(x, y + Math.sin(lateral * 22 - seconds * 3.1 + band) * 2);
      }
      ctx.strokeStyle = palette.ripples[band % 2];
      ctx.lineWidth = band % 2 ? 1.3 : 2;
      ctx.stroke();
    }
  }
  drawAmbient(ctx, seconds);
  if (!palette.embers) return;
  ctx.save();
  ctx.fillStyle = "#ffe0a0";
  for (const [index, lateral] of [-.89, -.75, -.18, .13, .74, .91].entries()) {
    const age = (seconds * (.46 + index % 3 * .08) + index * .23) % 1;
    const [x, y] = project(lateral, .49);
    ctx.globalAlpha = (1 - age) * .84;
    ctx.fillRect(x + age * 8, y - age * 24, 3 - age * 1.5, 3 - age * 1.5);
  }
  ctx.restore();
}
