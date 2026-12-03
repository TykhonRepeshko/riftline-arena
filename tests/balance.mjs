import assert from "node:assert/strict";
import { createMatch, deploy, step, TICK_RATE, validDeck } from "../src/match.ts";
import { byId } from "../src/fighters.ts";
import { deckPresets } from "../src/decks.ts";
import { combatAbilities } from "../src/abilities.ts";
import { laneCell, ROW_COUNT, validCell } from "../src/board.ts";
import { createOpponent, opponentDeck } from "../src/opponent.ts";
import { OVERTIME_SECONDS, REGULATION_SECONDS } from "../src/match-timing.ts";

const lineups = [
  { name: "Mixed", deck: deckPresets[0] },
  { name: "Rush", deck: deckPresets[1] },
  { name: "Siege", deck: deckPresets[2] },
  { name: "Control", deck: ["cinder-sprayer", "coil-striker", "patch-crew", "breaker-rig",
    "arc-slinger", "dock-guard", "spark-twins", "tug-runner"] },
  { name: "Air", deck: ["storm-drake", "arc-slinger", "bolt-scout", "dock-guard",
    "patch-crew", "tin-mites", "rail-sniper", "tug-runner"] },
];
const placements = [0, 1].map(lane =>
  Array.from({ length: ROW_COUNT }, (_, row) => laneCell(lane, row)).filter(validCell));
const seedsPerPair = 30;

function randomStream(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function play(seed, first, second, mirrored, abilities) {
  const match = createMatch(first.deck, "duel", second.deck, randomStream(seed * 15823 + Number(mirrored)));
  const random = [randomStream(seed * 31991), randomStream(seed * 70117 + 9)];
  if (mirrored) random.reverse();
  const next = [0, 0];
  const savingFor = [null, null];
  const activations = new Map();

  while (!match.result) {
    for (const team of [0, 1]) {
      if (match.tick < next[team]) continue;
      const side = match.sides[team];
      const roll = random[team];
      const lane = roll() < .5 ? 0 : 1;
      let slot = savingFor[team] ?? Math.floor(roll() * side.hand.length);
      if (byId[side.hand[slot]].cost > side.charge) {
        if (savingFor[team] !== null || roll() < .65) {
          savingFor[team] = slot;
          next[team] = match.tick + 7;
          continue;
        }
        const options = side.hand.flatMap((id, index) => byId[id].cost <= side.charge ? [index] : []);
        if (!options.length) {
          next[team] = match.tick + 5;
          continue;
        }
        slot = options[Math.floor(roll() * options.length)];
      }
      const firstUnit = match.units.length;
      const cells = placements[lane];
      assert(deploy(match, team, slot, cells[Math.floor(roll() * cells.length)]));
      savingFor[team] = null;
      if (!abilities) for (const unit of match.units.slice(firstUnit)) unit.abilityUsed = true;
      next[team] = match.tick + Math.round((1.3 + roll() * 1.2) * TICK_RATE);
    }
    step(match);
    for (const effect of match.effects) {
      if (effect.start !== match.tick || !effect.ability) continue;
      activations.set(effect.ability, (activations.get(effect.ability) ?? 0) + 1);
    }
  }
  const winner = match.result.winner;
  return { winner: winner === null ? null : [first.name, second.name][winner],
    ticks: match.tick, reason: match.result.reason,
    spent: match.sides.reduce((total, side) => total + side.stats.chargeSpent, 0), activations };
}

const baseline = { mode: "Abilities off", games: 0, double: 0, triple: 0, cores: 0, seconds: 0, meanSpent: 0 };
const live = { mode: "Abilities on", games: 0, double: 0, triple: 0, cores: 0, seconds: 0, meanSpent: 0 };
const scores = new Map(lineups.map(({ name }) => [name, { deck: name, wins: 0, losses: 0, draws: 0 }]));
const abilityCounts = new Map(Object.values(combatAbilities).map(ability => [ability.id, 0]));
assert(lineups.every(({ deck }) => validDeck(deck)));

for (const [index, first] of lineups.entries()) {
  for (const second of lineups.slice(index + 1)) {
    for (let seed = 1; seed <= seedsPerPair; seed++) {
      for (const mirrored of [false, true]) {
        const decks = mirrored ? [second, first] : [first, second];
        for (const stats of [baseline, live]) {
          const result = play(seed, ...decks, mirrored, stats === live);
          stats.games++;
          stats.seconds += result.ticks / TICK_RATE;
          stats.double += Number(result.ticks > REGULATION_SECONDS * TICK_RATE);
          stats.triple += Number(result.ticks > (REGULATION_SECONDS + OVERTIME_SECONDS) * TICK_RATE);
          stats.cores += Number(result.reason === "core");
          stats.meanSpent += result.spent;
          if (stats === baseline) continue;
          for (const deck of decks) {
            const score = scores.get(deck.name);
            score[result.winner === null ? "draws" : result.winner === deck.name ? "wins" : "losses"]++;
          }
          for (const [ability, count] of result.activations) abilityCounts.set(ability, abilityCounts.get(ability) + count);
        }
      }
    }
  }
}

console.table([baseline, live].map(stats => ({
  mode: stats.mode, games: stats.games, doubleOvertime: stats.double, tripleOvertime: stats.triple, coreFinishes: stats.cores,
  averageSeconds: (stats.seconds / stats.games).toFixed(1),
  averageChargeSpent: (stats.meanSpent / stats.games / 2).toFixed(1),
})));
console.table([...scores.values()]);
console.table(Object.values(combatAbilities).map(ability => ({
  ability: ability.name, activations: abilityCounts.get(ability.id),
})));
assert([...abilityCounts.values()].every(count => count > 0), "Every ability should trigger in the seeded duels.");

const botTrials = 120;
const botDifficulties = ["easy", "normal", "hard"];
const byDeck = lineups.map(({ name }) => ({ deck: name, easy: 0, normal: 0, hard: 0 }));
const airTactics = [];
const botLadder = botDifficulties.map(difficulty => {
  const score = { difficulty, playerWins: 0, draws: 0, botWins: 0, botCards: 0, emberCasts: 0, frostCasts: 0, seconds: 0 };
  const air = { difficulty, dragonGames: 0, dragonDeployments: 0, firstDragonSeconds: 0, groundShotsAtDragon: 0 };
  for (let seed = 1; seed <= botTrials; seed++) {
    const roll = randomStream(seed * 43121);
    const lineup = seed % lineups.length;
    const match = createMatch(lineups[lineup].deck, "duel", opponentDeck(difficulty), randomStream(seed * 15823));
    const act = createOpponent(randomStream(seed * 8053), difficulty);
    let nextMove = 0;
    let firstDragon;
    while (!match.result) {
      if (match.tick >= nextMove) {
        const player = match.sides[0];
        const options = player.hand.flatMap((id, slot) => byId[id].cost <= player.charge ? [slot] : []);
        if (options.length) {
          const slot = options[Math.floor(roll() * options.length)];
          const lane = roll() < .5 ? 0 : 1;
          deploy(match, 0, slot, laneCell(lane, roll() < .6 ? ROW_COUNT - 1 : 2));
        }
        nextMove = match.tick + Math.round((2.25 + roll() * 1.75) * TICK_RATE);
      }
      step(match);
      act(match);
      if (match.units.some(unit => unit.team === 1 && unit.card.airborne && unit.deployedAt === match.tick)) {
        firstDragon ??= match.tick / TICK_RATE;
        air.dragonDeployments++;
      }
      air.groundShotsAtDragon += match.effects.filter(({ source, target, start, lands }) => start === match.tick && lands
        && source.team === 1 && source.kind === "unit" && !source.card.airborne && target.kind === "unit" && target.card.airborne).length;
      const cast = match.spellCasts.at(-1);
      if (cast?.team === 1 && cast.start === match.tick) {
        score[cast.card.id === "ember-comet" ? "emberCasts" : "frostCasts"]++;
      }
    }
    const winner = match.result.winner;
    if (firstDragon !== undefined) {
      air.dragonGames++;
      air.firstDragonSeconds += firstDragon;
    }
    score[winner === null ? "draws" : winner === 0 ? "playerWins" : "botWins"]++;
    if (winner === 1) byDeck[lineup][difficulty]++;
    score.botCards += match.sides[1].stats.deployments;
    score.seconds += match.tick / TICK_RATE;
  }
  assert(air.dragonGames && air.groundShotsAtDragon, `${difficulty} deploys Storm Drake and shoots enemy dragons.`);
  airTactics.push({ ...air, firstDragonSeconds: (air.firstDragonSeconds / air.dragonGames).toFixed(1) });
  return { ...score, botCards: (score.botCards / botTrials).toFixed(1), seconds: (score.seconds / botTrials).toFixed(1) };
});
console.table(botLadder);
console.log(`Air tactics, over ${botTrials} games per difficulty`);
console.table(airTactics);
console.log(`Bot wins per deck, out of ${botTrials / lineups.length} games per difficulty`);
console.table(byDeck);
