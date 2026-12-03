import type { AbilityEffect } from "./abilities.ts";

export type Point = [number, number];

function ellipse(
  ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, flatten = .55, end = Math.PI * 2,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * flatten, 0, 0, end);
  ctx.stroke();
}

function ray(ctx: CanvasRenderingContext2D, [x, y]: Point, [tx, ty]: Point, progress: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + (tx - x) * progress, y + (ty - y) * progress);
  ctx.stroke();
}

function bolt(ctx: CanvasRenderingContext2D, [x, y]: Point, [tx, ty]: Point, phase: number): void {
  const dx = tx - x;
  const dy = ty - y;
  const length = Math.hypot(dx, dy) || 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i < 7; i++) {
    const ripple = i === 6 ? 0 : Math.sin(i * 2.8 + phase * 25) * 7;
    ctx.lineTo(x + dx * i / 6 + dy / length * ripple, y + dy * i / 6 - dx / length * ripple);
  }
  ctx.stroke();
}

function rays(ctx: CanvasRenderingContext2D, [x, y]: Point, progress: number, count = 8): void {
  for (let index = 0; index < count; index++) {
    const angle = index / count * Math.PI * 2 + progress * .32;
    const distance = 9 + progress * (22 + index % 3 * 6);
    const tip: Point = [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance * .76];
    const start: Point = [x + (tip[0] - x) * .63, y + (tip[1] - y) * .63];
    ray(ctx, start, tip, 1);
  }
}

function slash(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-size, size * .25);
  ctx.quadraticCurveTo(size * .4, size * .17, size, -size * .42);
  ctx.quadraticCurveTo(size * .24, size * .66, -size, size * .25);
  ctx.fill();
  ctx.restore();
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.fillRect(x - size / 3, y - size, size * 2 / 3, size * 2);
  ctx.fillRect(x - size, y - size / 3, size * 2, size * 2 / 3);
}

const colors: Record<AbilityEffect, string> = {
  overdrive: "#ffe36e", "three-point-bite": "#b8f882", brace: "#81efff",
  "arc-bolt": "#da94ff", "twin-cuts": "#76f6ff", "harbor-ram": "#ffbb65",
  "repair-pulse": "#afff99", "cinder-burst": "#ff8c4c", "rail-shot": "#e1f5ff",
  "rivet-bite": "#ff9e7f", "coil-punch": "#fc8bdc", "bore-through": "#faca74",
  "hauler-shove": "#9cc7ff", "breaker-sweep": "#ff97b6", "tidal-volley": "#a8e7ff", "storm-shock": "#ffda79",
};

export function strikePose(progress: number, ability?: AbilityEffect): number {
  if (ability === "brace") return 0;
  if (ability === "twin-cuts") return Math.abs(Math.sin(progress * Math.PI * 2)) * (1 - progress) * 1.3;
  if (ability === "bore-through") return Math.sin(progress * Math.PI) * (.83 + Math.sin(progress * 40) * .15);
  return Math.sin(Math.PI * Math.min(1, progress * 1.42)) * (ability ? 1.1 : 1);
}

export function drawAbilityEffect(
  ctx: CanvasRenderingContext2D, ability: AbilityEffect, source: Point, target: Point,
  progress: number, scale = 1, secondary: readonly Point[] = [], projectileImpact = false,
): void {
  if (progress >= 1) return;
  const fade = 1 - progress;
  const [tx, ty] = target;
  const local = ([x, y]: Point): Point => [(x - tx) / scale, (y - ty) / scale];
  const from = local(source);
  const others = secondary.map(local);
  const origin: Point = [0, 0];
  const angle = Math.atan2(-from[1], -from[0]);
  ctx.save();
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.min(1, fade * 1.45);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = colors[ability];
  ctx.shadowBlur = 10 * scale;
  ctx.lineWidth = 2.5 + fade;

  switch (ability) {
    case "overdrive":
      for (const offset of [-8, 0, 8]) slash(ctx, offset, -offset * .35, 22 + 10 * progress, -.65 + offset * .02);
      break;
    case "three-point-bite":
      for (let tooth = 0; tooth < 3; tooth++) {
        const point = tooth * Math.PI * 2 / 3 + progress * 1.3;
        ctx.save();
        ctx.rotate(point);
        ctx.beginPath();
        const distance = 16 - Math.sin(progress * Math.PI) * 10;
        ctx.moveTo(-6, distance + 9);
        ctx.lineTo(6, distance + 9);
        ctx.lineTo(0, distance - 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    case "brace": {
      const size = 21 + progress * 6;
      ctx.beginPath();
      for (let corner = 0; corner < 6; corner++) {
        const edge = -Math.PI / 2 + corner * Math.PI / 3;
        ctx.lineTo(Math.cos(edge) * size, Math.sin(edge) * size);
      }
      ctx.closePath();
      ctx.fillStyle = "#88edff38";
      ctx.fill();
      ctx.stroke();
      rays(ctx, origin, progress, 6);
      break;
    }
    case "arc-bolt":
      if (!projectileImpact) bolt(ctx, from, origin, progress);
      ellipse(ctx, origin, 7 + 12 * progress, .85);
      break;
    case "twin-cuts":
      slash(ctx, -5, 0, 18 + 10 * progress, -.81);
      slash(ctx, 5, 0, 18 + 10 * progress, .81);
      ctx.fillStyle = "#f0ffff";
      slash(ctx, -2, -2, 11 + 5 * progress, -.85);
      slash(ctx, 2, -2, 11 + 5 * progress, .85);
      break;
    case "harbor-ram":
      ctx.rotate(angle);
      for (let index = 0; index < 3; index++) {
        const x = -18 + index * 10 + progress * 23;
        ctx.beginPath();
        ctx.moveTo(x - 7, -11);
        ctx.lineTo(x + 4, 0);
        ctx.lineTo(x - 7, 11);
        ctx.stroke();
      }
      break;
    case "repair-pulse":
      for (const point of [origin, ...others]) {
        bolt(ctx, from, point, progress * .3);
        ellipse(ctx, point, 8 + 16 * progress);
        cross(ctx, point[0], point[1] - 6 - progress * 18, 5);
      }
      break;
    case "cinder-burst":
      for (const point of [origin, ...others]) {
        for (let spark = 0; spark < 5; spark++) {
          const spread = (spark - 2) * (5 + progress * 7);
          ctx.beginPath();
          ctx.ellipse(point[0] + spread, point[1] - progress * (10 + spark * 3), 3.5 + fade * 3, 4 + fade * 7, spread * .025, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case "rail-shot":
      rays(ctx, origin, progress, 6);
      break;
    case "rivet-bite":
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sign * (13 - Math.sin(progress * Math.PI) * 8), 0, 11, -1.1 + Math.PI * (sign === 1 ? 0 : 1), 1.1 + Math.PI * (sign === 1 ? 0 : 1));
        ctx.stroke();
      }
      rays(ctx, origin, progress, 4);
      break;
    case "coil-punch":
      rays(ctx, origin, progress, 10);
      bolt(ctx, from, origin, progress);
      ellipse(ctx, origin, 7 + 32 * progress, .83);
      cross(ctx, 1, -15, 6 + progress * 4);
      break;
    case "bore-through":
      ctx.rotate(angle);
      for (let turn = 0; turn < 4; turn++) {
        const shift = (turn * 9 + progress * 37) % 36 - 24;
        ellipse(ctx, [shift, 0], 13 - turn * 2, .74);
      }
      rays(ctx, origin, progress, 5);
      break;
    case "hauler-shove":
      ctx.rotate(angle);
      for (const offset of [0, 9, 18]) {
        const x = offset + progress * 20;
        ray(ctx, [x - 10, -10], [x, 0], 1);
        ray(ctx, [x, 0], [x - 10, 10], 1);
      }
      break;
    case "breaker-sweep": {
      ctx.rotate(angle);
      const radius = 13 + progress * 40;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * .65, 0, -1.5 + progress, .9 + progress);
      ctx.stroke();
      slash(ctx, 2, 1, radius * .7, progress * .65);
      break;
    }
    case "tidal-volley":
      if (!projectileImpact) {
        for (const side of [-1, 1]) {
          const launch: Point = [from[0] + side * 8, from[1] - 3];
          const destination: Point = [side * 4, 0];
          ray(ctx, launch, destination, Math.min(1, progress * 4));
        }
      }
      if (projectileImpact || progress > .22) {
        ellipse(ctx, origin, 7 + progress * 42);
        ellipse(ctx, origin, 4 + progress * 29, .36);
        for (const point of others) rays(ctx, point, progress, 5);
      }
      break;
    case "storm-shock":
      ellipse(ctx, origin, 9 + 24 * progress, .89);
      bolt(ctx, [-9, -34 * fade - 8], origin, progress);
      rays(ctx, origin, progress, 7);
      break;
  }
  ctx.restore();
}
