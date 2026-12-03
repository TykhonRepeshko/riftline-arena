import type { FighterId } from "./fighter-profiles.ts";
import type { Fighter } from "./fighters.ts";

export interface ProjectileWeapon {
  speed: number;
  color: string;
  outline: string;
  size: number;
  arc: number;
  shape: "orb" | "bolt" | "flame" | "shell";
}

export const projectileWeapons = {
  "arc-slinger": { speed: .62, color: "#de91ff", outline: "#49287a", size: 5.2, arc: 0, shape: "orb" },
  "rail-sniper": { speed: 1.08, color: "#93e6ff", outline: "#284d79", size: 3.8, arc: 0, shape: "bolt" },
  "cinder-sprayer": { speed: .37, color: "#ff963f", outline: "#771e24", size: 6.4, arc: 7, shape: "flame" },
  "tide-engine": { speed: .39, color: "#8eeeff", outline: "#123d66", size: 7.4, arc: 23, shape: "shell" },
  "storm-drake": { speed: .55, color: "#fac665", outline: "#533e91", size: 6.4, arc: 10, shape: "flame" },
} as const satisfies Partial<Record<FighterId, ProjectileWeapon>>;

export function projectileWeapon(id: FighterId): ProjectileWeapon | undefined {
  return (projectileWeapons as Partial<Record<FighterId, ProjectileWeapon>>)[id];
}

export function canAttackFighter(attacker: Fighter, target: Fighter): boolean {
  if (attacker.type === "support") return false;
  return target.airborne ? Boolean(projectileWeapon(attacker.id)) : attacker.type !== "siege";
}
