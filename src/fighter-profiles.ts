import { combatAbilities as moves } from "./abilities.ts";
import type { AbilityFighter } from "./abilities.ts";
import { rangeInTiles } from "./board.ts";

interface FighterProfile {
  role: string;
  summary: string;
  ability: string;
  detail: string;
  tip: string;
}

const scout = moves["bolt-scout"];
const mites = moves["tin-mites"];
const guard = moves["dock-guard"];
const arc = moves["arc-slinger"];
const twins = moves["spark-twins"];
const tug = moves["tug-runner"];
const repairs = moves["patch-crew"];
const cinder = moves["cinder-sprayer"];
const rail = moves["rail-sniper"];
const hound = moves["rivet-hound"];
const coil = moves["coil-striker"];
const drill = moves["drill-crawler"];
const hauler = moves["bulk-hauler"];
const breaker = moves["breaker-rig"];
const tide = moves["tide-engine"];
const storm = moves["storm-drake"];

export const profiles = {
  "bolt-scout": {
    role: "Fast melee", summary: "A quick-witted adventurer who runs the bridges with a golden blade.", ability: scout.name,
    detail: `First strike against a fighter deals +${scout.bonus} damage.`,
    tip: "Use him to pick off a fragile fighter or force a cheap response in an open lane.",
  },
  "tin-mites": {
    role: "Melee squad", summary: "Three enchanted clockwork beetles that swarm targets with cutting jaws.", ability: mites.name,
    detail: `Each mite gets one +${mites.bonus} bite if a member of its squad is within ${rangeInTiles(mites.radius)} tiles of the victim.`,
    tip: "Send them after lone targets and watch for area attacks.",
  },
  "dock-guard": {
    role: "Frontline defense", summary: "A bridge knight who holds the line with a heraldic shield.", ability: guard.name,
    detail: `Blocks ${guard.ratio * 100}% of its first incoming hit, up to ${guard.cap} damage.`,
    tip: "Send it in first to absorb a shot while ranged fighters follow.",
  },
  "arc-slinger": {
    role: "Ranged support", summary: "A violet-robed spellcaster whose ring-tipped staff throws arcs of lightning.", ability: arc.name,
    detail: `Its first shot at an enemy fighter deals +${arc.bonus} damage.`,
    tip: "Put it behind a frontliner so it can keep firing from cover.",
  },
  "spark-twins": {
    role: "Fast melee squad", summary: "Two turquoise-haired acrobats who fight in tandem with twin blades.", ability: twins.name,
    detail: `Each twin can deal +${twins.bonus} once by hitting the same fighter within ${twins.window} seconds of the other twin's strike.`,
    tip: "Deploy them where both can reach one opponent together.",
  },
  "tug-runner": {
    role: "Fast siege", summary: "A boar-shaped wooden ram with wheels built to charge across the bridges.", ability: tug.name,
    detail: `Its first structure hit deals +${tug.bonus} after a run-up of ${rangeInTiles(tug.runup)} tiles.`,
    tip: "Send it down an open lane when the opponent spends charge elsewhere.",
  },
  "patch-crew": {
    role: "Healing squad", summary: "Two field alchemists whose green potions keep their companions standing.", ability: repairs.name,
    detail: `Once per alchemist, healing one wounded ally also restores ${repairs.splash} HP to every other wounded ally in range.`,
    tip: "Deploy behind several injured fighters to get the most from the pulse.",
  },
  "cinder-sprayer": {
    role: "Ranged area damage", summary: "An ember-bearded mage who sweeps the lane with fire from a brass lantern.", ability: cinder.name,
    detail: `The first burst that hits fighters ignites every fighter it hits for ${cinder.pulses} pulses of ${cinder.damage} damage, ${cinder.interval} seconds apart. Burns do not stack.`,
    tip: "Send it against tightly packed squads.",
  },
  "rail-sniper": {
    role: "Long-range damage", summary: "A hooded sharpshooter with a crystal crossbow and an eye for a clear line.", ability: rail.name,
    detail: `Its first shot at an enemy fighter deals +${rail.bonus} damage.`,
    tip: "Keep it behind a frontliner to make the most of its long range.",
  },
  "rivet-hound": {
    role: "Fast frontline", summary: "A russet fox-hound with a gold harness and a quick bite.", ability: hound.name,
    detail: `The first bite slows an enemy fighter's movement by ${Math.round((1 - hound.speedFactor) * 100)}% for ${hound.duration} seconds.`,
    tip: "Intercept a runner while your defenders are still moving into place.",
  },
  "coil-striker": {
    role: "Heavy melee damage", summary: "A gauntlet champion whose magenta crystal fist stops foes in their tracks.", ability: coil.name,
    detail: `Its first punch against a fighter stops that fighter's movement and attacks for ${coil.duration} seconds.`,
    tip: "Use it to interrupt durable targets with hard-hitting attacks.",
  },
  "drill-crawler": {
    role: "Armored siege", summary: "A gold-plated mole construct with an auger built for fortress stone.", ability: drill.name,
    detail: `The drill stays spinning after its first structure hit and can strike again after ${drill.recovery} seconds.`,
    tip: "Pair it with a fighter that can clear defenders in the same lane.",
  },
  "bulk-hauler": {
    role: "Heavy frontline", summary: "A moss-covered stone golem that clears room with its broad fists.", ability: hauler.name,
    detail: `Its first hit against a fighter shoves the target roughly ${rangeInTiles(hauler.distance)} tiles away.`,
    tip: "Use it to knock a close attacker away from a fragile ally.",
  },
  "breaker-rig": {
    role: "Melee area damage", summary: "A plumed hammer champion who can scatter a whole squad with one swing.", ability: breaker.name,
    detail: `Its first swing that can hit multiple fighters reaches ${rangeInTiles(breaker.radius)} tiles around its main target and deals +${breaker.bonus} to each secondary fighter.`,
    tip: "Intercept clustered attackers at a bridge.",
  },
  "tide-engine": {
    role: "Heavy siege", summary: "An enchanted tortoise carrying a brass siege cannon on its shell.", ability: tide.name,
    detail: `Its first structure volley deals +${tide.bonus}. The blast deals ${tide.damage} to enemy fighters within ${rangeInTiles(tide.radius)} tiles of the structure in that lane.`,
    tip: "Build a frontline before committing seven charge. Its cannon also targets flying fighters.",
  },
  "storm-drake": {
    role: "Flying ranged fighter", summary: "A young storm dragon that flies straight across the river and spits charged embers.",
    ability: storm.name, detail: `Its first projectile against a fighter deals +${storm.bonus} damage and briefly stuns on impact.`,
    tip: "Fly over a crowded bridge. Enemy shooters, towers and Ember Comet can reach the drake.",
  },
} satisfies Record<AbilityFighter, FighterProfile>;

export type FighterId = keyof typeof profiles;
