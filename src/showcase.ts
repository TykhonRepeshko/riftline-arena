import type { Fighter } from "./fighters.ts";
import { drawRobot, fighterPortrait } from "./robots.ts";
import { combatAbilities } from "./abilities.ts";
import { drawAbilityEffect, strikePose } from "./ability-effects.ts";
import type { Point } from "./ability-effects.ts";
import { spriteImage } from "./sprite-images.ts";
import { rangeInTiles, TILE_DEPTH } from "./board.ts";
import { drawFighterProjectile, drawFighterShotImpact } from "./battle-effects.ts";
import { projectileWeapon } from "./projectiles.ts";

export type PreviewMode = "move" | "attack" | "ability" | "range";

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  const light = ctx.createRadialGradient(x, y, 2, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, "#17333300");
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function floor(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number): void {
  ctx.strokeStyle = "#91cbb238";
  ctx.lineWidth = 1;
  for (let x = -width; x <= width * 2; x += 85) {
    ctx.beginPath();
    ctx.moveTo(width * .55 + (x - width * .55) * .38, horizon);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = horizon; y < height; y += 17 + (y - horizon) * .22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function practiceMarker(ctx: CanvasRenderingContext2D, [x, y]: Point, healing: boolean, impact = 0): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y + 31, 23, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#0f203cb0";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - 17, y - 17, 34, 46, 10);
  ctx.fillStyle = impact > .5 ? (healing ? "#92dd9b" : "#deaa8b") : (healing ? "#418977" : "#916078");
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = healing ? "#bbffcd" : "#ffd4ba";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const multiTargetMoves = new Set(["repair-pulse", "cinder-burst", "breaker-sweep", "tidal-volley"]);

function rangeRuler(ctx: CanvasRenderingContext2D, fighter: Fighter, width: number): void {
  const origin = width * .18;
  const tile = width * .19;
  const end = origin + fighter.range / TILE_DEPTH * tile;
  const ground = 234;
  ctx.save();
  ctx.fillStyle = "#182340";
  ctx.fillRect(origin, ground - 10, tile * 3.3, 20);
  ctx.fillStyle = fighter.type === "support" ? "#78e4b6" : "#f4bf8b";
  ctx.fillRect(origin, ground - 7, end - origin, 14);
  ctx.fillStyle = "#ebedfa";
  ctx.textAlign = "center";
  ctx.font = "600 16px Fredoka, system-ui, sans-serif";
  for (let i = 0; i <= 3; i++) {
    const x = origin + i * tile;
    ctx.fillRect(x - 1, ground - 11, 2, 22);
    ctx.fillText(String(i), x, ground + 32);
  }
  ctx.fillRect(end - 1, ground - 18, 2, 29);
  ctx.fillText(`${rangeInTiles(fighter.range)} tiles`, Math.max(origin + 40, end), ground - 26);
  practiceMarker(ctx, [end, 159], fighter.type === "support");
  drawRobot(ctx, fighter, origin, 186, 2.65, 0, false, 0, 0);
  ctx.restore();
}

export function createFighterPreview(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const background = document.createElement("canvas");
  background.width = canvas.width;
  background.height = canvas.height;
  const stage = background.getContext("2d");
  if (!ctx || !stage) throw new Error("Canvas preview is unavailable.");
  const { width, height } = canvas;
  stage.fillStyle = "#283d33";
  stage.fillRect(0, 0, width, height);
  glow(stage, width / 2, height * .57, 223, "#d2b37b");
  floor(stage, width, height, 190);
  stage.beginPath();
  stage.ellipse(width / 2, 245, 190, 39, 0, 0, Math.PI * 2);
  stage.strokeStyle = "#efd5849e";
  stage.lineWidth = 2;
  stage.stroke();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let previewId = 0;

  function stop(): void {
    cancelAnimationFrame(frame);
    previewId++;
  }

  function show(fighter: Fighter, mode: PreviewMode): void {
    stop();
    const id = previewId;
    const ability = mode === "ability";
    const action = ability || mode === "attack";
    canvas.setAttribute("aria-label", mode === "range"
      ? `${fighter.name} range: ${rangeInTiles(fighter.range)} tiles`
      : `${fighter.name} ${mode === "move" ? "movement" : mode} preview`);
    const signature = combatAbilities[fighter.id].id;
    const attackOrigin = width * .34;
    const target: Point = [attackOrigin + (ability ? width * .34 : 27 + width * .105 * fighter.range / TILE_DEPTH), 179];
    const weapon = projectileWeapon(fighter.id);
    let start: number | undefined;

    function render(now: number): void {
      if (!ctx) return;
      ctx.drawImage(background, 0, 0);
      if (mode === "range") {
        rangeRuler(ctx, fighter, width);
        return;
      }
      start ??= now;
      const elapsed = (now - start) / 1000;
      const duration = Math.max(1.7, fighter.interval + .7);
      const cycle = elapsed % duration;
      const staticPose = reducedMotion.matches;
      const progress = action && staticPose ? .29 : (cycle - .3) / .76;
      const playing = action && progress >= 0 && progress < 1;
      const count = fighter.count ?? 1;
      const walking = !action && !staticPose;
      const extras: Point[] = ability && multiTargetMoves.has(signature) ? [[width * .81, 157]] : [];
      if (action && (!ability || signature !== "brace")) {
        const impactTime = weapon ? .53 : .29;
        const flash = mode === "attack" && playing ? Math.max(0, 1 - Math.abs(progress - impactTime) * 6) : 0;
        for (const spot of [target, ...extras]) practiceMarker(ctx, spot, fighter.type === "support", flash);
      }
      const windup = playing ? strikePose(progress, ability && signature !== "brace" ? signature : undefined)
        : action && cycle > .13 && cycle < .3 ? -.36 * (cycle - .13) / .17 : 0;
      const stride = elapsed * 1.55;
      const heading = walking && Math.cos(stride) < 0 ? Math.PI : 0;
      let muzzle: Point | undefined;
      for (let i = 0; i < count; i++) {
        const offset = i - (count - 1) / 2;
        const x = (action ? attackOrigin : width * .5) + offset * (action ? 70 : 107) +
          (walking ? Math.sin(stride) * 58 : 0);
        const y = 199 + Math.abs(offset) * 15;
        muzzle = drawRobot(ctx, fighter, x, y, count === 1 ? 4 : 3.15, staticPose ? 0 : elapsed + i * .18,
          walking, windup, 0, heading);
      }
      if (playing && weapon && muzzle) {
        if (progress >= .25 && progress < .53) {
          drawFighterProjectile(ctx, weapon, muzzle, target, (progress - .25) / .28, !staticPose, ability, 1.7);
        } else if (progress >= .53) {
          const burst = (progress - .53) / .47;
          drawFighterShotImpact(ctx, weapon, target, burst, !staticPose, 1.7);
          if (ability) drawAbilityEffect(ctx, signature, muzzle, target, burst, 2.55, extras, true);
        }
      } else if (ability && playing) {
        const launch: Point = [attackOrigin, 168];
        drawAbilityEffect(ctx, signature, launch, signature === "brace" ? launch : target, progress, 2.55, extras);
      }
      if (!reducedMotion.matches) frame = requestAnimationFrame(render);
    }
    render(performance.now());
    if (reducedMotion.matches || mode === "range") {
      void spriteImage(fighterPortrait(fighter)).decode().then(() => {
        if (id === previewId) render(performance.now());
      }).catch(() => {});
    }
  }

  return { show, stop };
}
