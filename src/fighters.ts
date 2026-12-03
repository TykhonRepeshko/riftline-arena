import type { FighterId } from "./fighter-profiles.ts";

export type FighterType = "melee" | "ranged" | "siege" | "support" | "area";

export interface Fighter {
  id: FighterId;
  name: string;
  cost: number;
  type: FighterType;
  hp: number;
  power: number;
  range: number;
  speed: number;
  interval: number;
  note: string;
  count?: number;
  splash?: number;
  airborne?: true;
}

const fightPace = .91;
const fighterStats: readonly Fighter[] = [
  { id: "bolt-scout", name: "Bolt Scout", cost: 2, type: "melee", hp: 110, power: 34, range: .042, speed: .115, interval: .65, note: "Fast and fragile." },
  { id: "tin-mites", name: "Tin Mites", cost: 2, type: "melee", hp: 55, power: 15, range: .035, speed: .083, interval: .65, count: 3, note: "Three small melee bots." },
  { id: "dock-guard", name: "Dock Guard", cost: 3, type: "melee", hp: 310, power: 40, range: .050, speed: .064, interval: .85, note: "Holds a lane under fire." },
  { id: "arc-slinger", name: "Arc Slinger", cost: 3, type: "ranged", hp: 155, power: 42, range: .155, speed: .063, interval: .8, note: "Ranged support." },
  { id: "spark-twins", name: "Spark Twins", cost: 3, type: "melee", hp: 92, power: 30, range: .045, speed: .106, interval: .65, count: 2, note: "Two fast melee bots." },
  { id: "tug-runner", name: "Tug Runner", cost: 3, type: "siege", hp: 170, power: 64, range: .049, speed: .12, interval: .7, note: "Rushes enemy structures." },
  { id: "patch-crew", name: "Patch Crew", cost: 3, type: "support", hp: 115, power: 23, range: .126, speed: .066, interval: .9, count: 2, note: "Two bots that heal allies." },
  { id: "cinder-sprayer", name: "Cinder Sprayer", cost: 4, type: "area", hp: 225, power: 38, range: .095, speed: .062, interval: .8, splash: .062, note: "Short-range splash and burn." },
  { id: "rail-sniper", name: "Rail Sniper", cost: 4, type: "ranged", hp: 130, power: 104, range: .217, speed: .052, interval: 1.65, note: "Slow, powerful shots." },
  { id: "rivet-hound", name: "Rivet Hound", cost: 4, type: "melee", hp: 320, power: 61, range: .053, speed: .109, interval: .7, note: "Fast enough to lead a push." },
  { id: "coil-striker", name: "Coil Striker", cost: 5, type: "melee", hp: 345, power: 102, range: .058, speed: .061, interval: 1, note: "Heavy single-target hits." },
  { id: "drill-crawler", name: "Drill Crawler", cost: 5, type: "siege", hp: 445, power: 117, range: .066, speed: .052, interval: 1, note: "Armored structure breaker." },
  { id: "bulk-hauler", name: "Bulk Hauler", cost: 6, type: "melee", hp: 680, power: 49, range: .055, speed: .048, interval: .85, note: "Soaks up damage." },
  { id: "breaker-rig", name: "Breaker Rig", cost: 6, type: "area", hp: 410, power: 72, range: .067, speed: .053, interval: 1, splash: .072, note: "Heavy hit against groups." },
  { id: "tide-engine", name: "Tide Engine", cost: 7, type: "siege", hp: 600, power: 176, range: .103, speed: .042, interval: 1.2, note: "Longer-range siege cannon." },
  { id: "storm-drake", name: "Storm Drake", cost: 4, type: "ranged", airborne: true, hp: 205,
    power: 40, range: .138, speed: .096, interval: 1.12, note: "Flies over the river and spits charged embers." },
];

export const roster: readonly Fighter[] = fighterStats.map(card => ({
  ...card,
  speed: card.speed * fightPace,
  interval: card.interval / fightPace,
}));

export const defaultDeck: readonly string[] = [
  "bolt-scout", "dock-guard", "arc-slinger", "cinder-sprayer",
  "tin-mites", "rail-sniper", "drill-crawler", "bulk-hauler",
];

export const byId = Object.fromEntries(roster.map(card => [card.id, card]));
