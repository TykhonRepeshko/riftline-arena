import type { FighterId } from "./fighter-profiles.ts";

// Coordinates are fractions of the original fighter image, from its top-left corner.
export type Limb = readonly [jointX: number, jointY: number, tipX: number, tipY: number, radius: number];
export interface FighterRig {
  feet: readonly Limb[];
  hands: readonly Limb[];
  action: "slash" | "guard" | "cast" | "recoil" | "punch" | "bite" | "ram" | "drill";
  muzzle?: readonly [x: number, y: number];
  wings?: readonly Limb[];
  left?: boolean;
  wheels?: readonly Limb[];
}

export const fighterRigs: Record<FighterId, FighterRig> = {
  "bolt-scout": {
    feet: [[.45,.77,.34,.97,.155], [.73,.75,.81,.96,.15]],
    hands: [[.40,.48,.16,.34,.21], [.72,.52,.91,.61,.14]],
    action: "slash",
  },
  "tin-mites": {
    feet: [[.18,.72,.04,.93,.085], [.36,.71,.28,.89,.105], [.59,.73,.49,.96,.105], [.7,.65,.82,.94,.11], [.86,.66,.98,.88,.08]],
    hands: [[.27,.61,.14,.79,.15]],
    left: true, action: "bite",
  },
  "dock-guard": {
    feet: [[.30,.78,.23,.96,.15], [.56,.79,.62,.95,.145]],
    hands: [[.60,.36,.78,.66,.29], [.16,.41,.19,.73,.16]],
    action: "guard",
  },
  "arc-slinger": {
    feet: [[.42,.77,.37,.94,.15], [.68,.75,.69,.97,.13]],
    hands: [[.65,.49,.84,.24,.15], [.39,.47,.15,.51,.13]],
    action: "cast", muzzle: [.85, .20],
  },
  "spark-twins": {
    feet: [[.43,.68,.23,.95,.17], [.67,.71,.82,.94,.15]],
    hands: [[.49,.42,.13,.69,.16], [.66,.5,.89,.58,.16]],
    action: "slash",
  },
  "tug-runner": {
    feet: [],
    wheels: [[.24,.81,.24,.81,.12], [.60,.84,.60,.84,.13], [.87,.81,.87,.81,.115]],
    hands: [[.47,.52,.13,.63,.23]],
    left: true, action: "ram",
  },
  "patch-crew": {
    feet: [[.39,.77,.33,.96,.15], [.69,.78,.77,.96,.15]],
    hands: [[.63,.48,.87,.30,.19], [.40,.49,.42,.61,.135]],
    action: "cast",
  },
  "cinder-sprayer": {
    feet: [[.30,.79,.28,.96,.145], [.69,.79,.76,.95,.16]],
    hands: [[.68,.32,.86,.36,.22], [.40,.46,.14,.5,.17]],
    left: true, action: "cast", muzzle: [.86, .40],
  },
  "rail-sniper": {
    feet: [[.34,.70,.22,.94,.145], [.62,.73,.64,.92,.135]],
    hands: [[.41,.45,.86,.58,.19], [.35,.46,.52,.47,.14]],
    action: "recoil", muzzle: [.93, .61],
  },
  "rivet-hound": {
    feet: [[.26,.66,.10,.96,.115], [.37,.71,.43,.95,.11], [.64,.71,.62,.92,.10], [.74,.68,.88,.95,.115]],
    hands: [[.37,.48,.17,.31,.18]],
    left: true, action: "bite",
  },
  "coil-striker": {
    feet: [[.46,.67,.22,.95,.17], [.67,.73,.81,.94,.16]],
    hands: [[.51,.37,.18,.31,.24], [.77,.49,.91,.52,.14]],
    left: true, action: "punch",
  },
  "drill-crawler": {
    feet: [[.57,.72,.57,.96,.13], [.79,.67,.87,.94,.14]],
    hands: [[.56,.55,.17,.81,.225]],
    left: true, action: "drill",
  },
  "bulk-hauler": {
    feet: [[.37,.73,.25,.96,.18], [.58,.73,.65,.96,.18]],
    hands: [[.75,.51,.85,.82,.18], [.31,.47,.23,.81,.2]],
    action: "punch",
  },
  "breaker-rig": {
    feet: [[.41,.77,.23,.97,.16], [.66,.77,.73,.97,.145]],
    hands: [[.57,.53,.83,.26,.18], [.36,.52,.52,.66,.16]],
    action: "slash",
  },
  "tide-engine": {
    feet: [[.22,.75,.13,.94,.12], [.40,.75,.42,.96,.125], [.66,.73,.62,.94,.12], [.79,.74,.92,.94,.13]],
    hands: [[.51,.32,.70,.15,.165]],
    action: "recoil", muzzle: [.79, .10],
  },
  "storm-drake": {
    feet: [[.43,.65,.31,.70,.11], [.60,.60,.58,.69,.10]],
    hands: [],
    wings: [[.46,.50,.13,.20,.31], [.68,.37,.87,.17,.19]],
    muzzle: [.71,.45], action: "cast",
  },
};
