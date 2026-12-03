export const combatAbilities = {
  "bolt-scout": { id: "overdrive", name: "Overdrive Slash", bonus: 22 },
  "tin-mites": { id: "three-point-bite", name: "Three-Point Bite", bonus: 7, radius: .065 },
  "dock-guard": { id: "brace", name: "Bulkhead Brace", ratio: .5, cap: 30 },
  "arc-slinger": { id: "arc-bolt", name: "Arc Bolt", bonus: 24 },
  "spark-twins": { id: "twin-cuts", name: "Twin Cuts", bonus: 13, window: .75 },
  "tug-runner": { id: "harbor-ram", name: "Harbor Ram", bonus: 32, runup: .18 },
  "patch-crew": { id: "repair-pulse", name: "Repair Pulse", splash: 10 },
  "cinder-sprayer": { id: "cinder-burst", name: "Cinder Burst", damage: 8, pulses: 2, interval: .35 },
  "rail-sniper": { id: "rail-shot", name: "Rail Shot", bonus: 46 },
  "rivet-hound": { id: "rivet-bite", name: "Rivet Bite", duration: .9, speedFactor: .55 },
  "coil-striker": { id: "coil-punch", name: "Coil Punch", duration: .4 },
  "drill-crawler": { id: "bore-through", name: "Bore Through", recovery: .45 },
  "bulk-hauler": { id: "hauler-shove", name: "Hauler Shove", distance: .02 },
  "breaker-rig": { id: "breaker-sweep", name: "Breaker Sweep", radius: .105, bonus: 12 },
  "tide-engine": { id: "tidal-volley", name: "Tidal Volley", bonus: 32, damage: 36, radius: .073 },
  "storm-drake": { id: "storm-shock", name: "Storm Shock", bonus: 26, duration: .35 },
} as const;

export type AbilityFighter = keyof typeof combatAbilities;
export type AbilityEffect = typeof combatAbilities[AbilityFighter]["id"];
