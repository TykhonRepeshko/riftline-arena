import assert from "node:assert/strict";
import { test } from "node:test";
import { byId, defaultDeck, roster } from "../src/fighters.ts";
import { profiles } from "../src/fighter-profiles.ts";
import { clock, createMatch, DEPLOY_DELAY_TICKS, deploy, MAX_CHARGE, step, TICK_RATE, validDeck } from "../src/match.ts";
import { createOpponent, opponentDeck, readDifficulty } from "../src/opponent.ts";
import { COLUMN_COUNT, ROW_COUNT, BRIDGE_DEPTH, RIVER_BANK, TILE_DEPTH, boardDistance, cellCenter, laneCell,
  laneCenter, project, validCell } from "../src/board.ts";
import { combatAbilities } from "../src/abilities.ts";
import { deckPresets, placeInDeck, readDeckLibrary } from "../src/decks.ts";
import { chargeProgress, CHALLENGE_END_TICK, CHALLENGE_SECONDS, CHALLENGE_SENTRY_MIN_HP,
  CHARGE_INTERVAL_TICKS, END_TICK, OVERTIME_SECONDS, REGULATION_SECONDS } from "../src/match-timing.ts";
import { drills, isDrillTile } from "../src/training.ts";
import { challengeAttempt, challenges, createChallenge, readChallengeHistory, splitDefense } from "../src/challenges.ts";
import { loadChallengeHistory, saveChallengeAttempt } from "../src/challenge-results.ts";
import { FIGHTER_SPACING } from "../src/crowd.ts";
import { fighterHeading } from "../src/arena.ts";
import { cardById } from "../src/cards.ts";
import { canAttackFighter, projectileWeapon } from "../src/projectiles.ts";
import { decodeDuelFrame, encodeDuelFrame } from "../src/duel-frame.ts";
import { createDuelApi } from "../server/duel-api.mjs";
import { createDuelRooms } from "../server/duel-rooms.mjs";

const ticks = (match, count) => {
  for (let i = 0; i < count; i++) step(match);
};
const createSplitDefense = () => createChallenge(splitDefense);

function flyingShot(match, source) {
  const shot = match.effects.findLast(effect => effect.source === source && effect.lands > match.tick);
  assert(shot, "Expected a projectile still in flight");
  return shot;
}

function landShot(match, source) {
  const shot = flyingShot(match, source);
  ticks(match, shot.lands - match.tick);
  return shot;
}

const spellDeck = ["ember-comet", "frost-ring", ...defaultDeck.slice(0, 6)];

test("a saved spell deck enters a duel and invalid spell targets leave charge and cards intact", () => {
  const saved = readDeckLibrary(JSON.stringify({ active: 0, decks: [spellDeck] }), null);
  const match = createMatch(saved.decks[saved.active]);
  assert.deepEqual(match.sides[0].hand, spellDeck.slice(0, 4));
  assert(!deploy(match, 0, 0, { row: -1, column: 2 }));
  assert(!deploy(match, 0, 2, { row: 11, column: 2 }));
  assert.deepEqual(match.sides[0].hand, spellDeck.slice(0, 4));
  assert.equal(match.sides[0].charge, 5);
  assert.equal(match.spellCasts.length, 0);
});

test("Ember Comet casts across the river and lands once with reduced sentry damage", () => {
  for (const team of [0, 1]) {
    const foe = team === 0 ? 1 : 0;
    const match = createMatch(spellDeck, "duel", spellDeck);
    for (const side of match.sides) for (const tower of side.towers) tower.ready = Infinity;
    assert(deploy(match, foe, 2));
    assert(deploy(match, team, 3));
    const [enemy, ally] = match.units;
    const target = { row: team === 0 ? 11 : 1, column: 2 };
    const [lateral, pos] = cellCenter(target);
    Object.assign(enemy, { pos, lateral, ready: Infinity, card: { ...enemy.card, speed: 0 } });
    Object.assign(ally, { pos: pos + .04, lateral, ready: Infinity, card: { ...ally.card, speed: 0 } });
    match.sides[team].charge = 5;
    const queued = match.sides[team].queue[0];
    assert(deploy(match, team, 0, target));
    const { card, lands } = match.spellCasts[0];
    const sentry = match.sides[foe].towers[0];
    assert.equal(match.sides[team].charge, 5 - card.cost);
    assert.equal(match.sides[team].hand[0], queued);
    ticks(match, lands - 1);
    assert.equal(sentry.hp, sentry.maxHp);
    assert.equal(enemy.hp, enemy.maxHp);
    step(match);
    assert.equal(enemy.hp, enemy.maxHp - card.damage);
    assert.equal(ally.hp, ally.maxHp);
    assert.equal(sentry.hp, sentry.maxHp - card.sentryDamage);
    assert.equal(match.sides[foe].core.hp, match.sides[foe].core.maxHp);
    ticks(match, TICK_RATE);
    assert.equal(match.sides[team].stats.structureDamage, card.sentryDamage);
    assert.equal(match.spellCasts.length, 0);
  }
});

test("Frost Ring slows only enemies inside its radius when it lands", () => {
  const match = createMatch(spellDeck, "duel", spellDeck);
  for (const side of match.sides) for (const tower of side.towers) tower.ready = Infinity;
  const slot = 2;
  const target = { row: ROW_COUNT, column: 2 };
  const [lateral, pos] = cellCenter(target);
  for (const team of [0, 1, 1]) {
    match.sides[team].charge = 10;
    match.sides[team].hand[slot] = "bolt-scout";
    assert(deploy(match, team, slot));
  }
  const [ally, enemy, escaping] = match.units;
  for (const [i, unit] of [ally, enemy, escaping].entries()) {
    Object.assign(unit, { pos: pos + (i - 1) * .042, lateral, ready: Infinity, card: { ...unit.card, speed: 0 } });
  }
  assert(deploy(match, 0, 1, target));
  const { lands } = match.spellCasts[0];
  ticks(match, lands - 1);
  escaping.lateral += .4;
  step(match);
  const card = cardById["frost-ring"];
  assert.equal(enemy.hp, enemy.maxHp - card.damage);
  assert.equal(enemy.snaredUntil, match.tick + card.slow * TICK_RATE);
  assert.equal(enemy.frostUntil, enemy.snaredUntil);
  assert.equal(ally.frostUntil, 0);
  assert.equal(escaping.frostUntil, 0);
  assert.equal(ally.hp, ally.maxHp);
  assert.equal(escaping.hp, escaping.maxHp);
  assert.equal(match.sides[0].stats.structureDamage, 0);
});

test("repeated Frost Rings refresh the ice without extending it to a separate snare's expiry", () => {
  const match = createMatch(spellDeck, "duel", spellDeck);
  for (const side of match.sides) for (const tower of side.towers) tower.ready = Infinity;
  assert(deploy(match, 1, 3));
  const [enemy] = match.units;
  const target = { row: ROW_COUNT, column: 2 };
  const [lateral, pos] = cellCenter(target);
  Object.assign(enemy, { pos, lateral, ready: Infinity, card: { ...enemy.card, speed: 0 } });
  assert(deploy(match, 0, 1, target));
  ticks(match, CHARGE_INTERVAL_TICKS);
  const firstExpiry = enemy.frostUntil;
  assert(firstExpiry > match.tick);

  enemy.snaredUntil = match.tick + TICK_RATE * 4;
  match.sides[0].hand[1] = "frost-ring";
  assert(deploy(match, 0, 1, target));
  const refreshed = match.spellCasts.at(-1);
  ticks(match, refreshed.lands - match.tick);
  assert.equal(enemy.frostUntil, refreshed.lands + refreshed.card.slow * TICK_RATE);
  assert(enemy.frostUntil > firstExpiry);
  ticks(match, enemy.frostUntil - match.tick - 1);
  assert.equal(match.spellCasts.length, 0);
  assert(enemy.frostUntil > match.tick);
  step(match);
  assert.equal(enemy.frostUntil, match.tick);
  assert(enemy.snaredUntil > match.tick);
});

test("holding a bridge adds no charge beyond the normal income", () => {
  const match = createMatch();
  assert(deploy(match, 0, 1));
  const guard = match.units[0];
  guard.card = { ...guard.card, speed: 0 };
  guard.pos = .48;
  ticks(match, 3 * CHARGE_INTERVAL_TICKS - 1);
  assert.deepEqual(match.sides.map(side => side.charge), [4, 7]);
  step(match);
  assert.deepEqual(match.sides.map(side => side.charge), [5, 8]);
  assert.equal(guard.pos, .48);
});

test("training keeps the regular charge interval beyond the duel timer", () => {
  const match = createMatch(defaultDeck, "training");
  match.sides[1].core.hp = 0;
  const lateTick = (Math.ceil(END_TICK / CHARGE_INTERVAL_TICKS) + 1) * CHARGE_INTERVAL_TICKS;
  ticks(match, lateTick);
  assert.equal(match.result, null);
  assert.deepEqual(clock(match), { phase: "training", multiplier: 1, elapsedTicks: match.tick, remaining: 0 });
  assert(deploy(match, 0, 1, laneCell(0, ROW_COUNT - 1)));
  ticks(match, CHARGE_INTERVAL_TICKS - 1);
  assert.equal(match.sides[0].charge, 7);
  step(match);
  assert.equal(match.sides[0].charge, 8);
});

test("the roster has 16 fighters and a valid default deck", () => {
  assert.equal(roster.length, 16);
  assert.equal(new Set(roster.map(card => card.id)).size, roster.length);
  assert(validDeck(defaultDeck));
  assert(!validDeck([...defaultDeck.slice(0, 7), defaultDeck[0]]));
  assert(!validDeck([...defaultDeck.slice(0, 7), "constructor"]));
});

test("the guided drill highlights valid cells and each step accepts its keyboard shortcut", () => {
  const cells = Array.from({ length: ROW_COUNT * COLUMN_COUNT }, (_, tile) => ({
    row: Math.floor(tile / COLUMN_COUNT), column: tile % COLUMN_COUNT,
  }));
  assert.deepEqual(drills.map((_, index) => cells.filter(cell => isDrillTile(index, cell)).length), [10, 5]);
  const nearBridge = laneCell(0, ROW_COUNT - 1);
  const nearSentry = laneCell(1);
  assert(isDrillTile(0, nearBridge));
  assert(!isDrillTile(1, nearBridge));
  assert(isDrillTile(1, nearSentry));
  assert(!isDrillTile(0, nearSentry));
  assert(!isDrillTile(null, nearSentry));
  assert(!isDrillTile(0, { ...nearBridge, row: ROW_COUNT }));
});

test("untimed practice runs the selected bot and ends only on core destruction", () => {
  const drill = createMatch(defaultDeck, "training");
  drill.tick = END_TICK + TICK_RATE;
  createOpponent(() => .4, "hard")(drill);
  assert.equal(drill.units.length, 0);

  const practice = createMatch(deckPresets[1], "practice", opponentDeck("hard"));
  practice.tick = END_TICK;
  practice.sides[0].towers[0].hp = 1;
  const act = createOpponent(() => .4, "hard");
  ticks(practice, CHARGE_INTERVAL_TICKS);
  act(practice);
  assert.equal(practice.result, null);
  assert.equal(practice.sides[0].charge, 6);
  assert.equal(clock(practice).multiplier, 1);
  assert.equal(practice.sides[1].stats.deployments, 1);
  assert.equal(practice.sides[0].hand[0], deckPresets[1][0]);
  practice.sides[1].core.hp = 0;
  step(practice);
  assert.deepEqual(practice.result, { winner: 0, reason: "core" });
});

test("Split Defense resets both lanes and the opening hand identically and the bot sends no extra cards", () => {
  const first = createSplitDefense();
  const retry = createSplitDefense();
  assert.deepEqual(retry, first);
  assert.deepEqual(first.sides[0].hand, splitDefense.deck.slice(0, 4));
  assert.equal(first.sides[0].charge, splitDefense.charge);
  assert.equal(clock(first).remaining, CHALLENGE_SECONDS);
  assert.deepEqual(first.units.map(unit => [unit.card.id, unit.lane]),
    [["storm-drake", 0], ["dock-guard", 1], ["tug-runner", 1]]);

  const act = createOpponent(() => .4, "hard");
  while (!first.result) {
    step(first);
    act(first);
  }
  assert.equal(first.sides[1].stats.deployments, 3);
  assert.deepEqual(first.result, { winner: 1, reason: "challenge" });
  assert.equal(challengeAttempt(first).chargeSpent, 0);
  assert(challengeAttempt(first).rightHp < CHALLENGE_SENTRY_MIN_HP);
  assert.deepEqual(retry, createSplitDefense());
});

test("defending both lanes clears Split Defense and records actual charge and sentry health", () => {
  const defend = (shooter) => {
    const match = createSplitDefense();
    assert(deploy(match, 0, shooter, { row: 2, column: 1 }));
    assert(deploy(match, 0, 2, laneCell(1, 2)));
    while (!match.result) step(match);
    assert.deepEqual(match.result, { winner: 0, reason: "challenge" });
    assert(match.tick < CHALLENGE_END_TICK);
    assert.equal(match.units.filter(unit => unit.team === 1).length, 0);
    return challengeAttempt(match);
  };
  const first = defend(1);
  const retry = defend(0);
  assert(first.cleared && retry.cleared);
  assert.equal(first.chargeSpent, 7);
  assert.equal(retry.chargeSpent, 6);
  assert.equal(first.leftHp, retry.leftHp);
  assert.equal(first.rightHp, retry.rightHp);
  assert(retry.leftHp >= CHALLENGE_SENTRY_MIN_HP && retry.rightHp >= CHALLENGE_SENTRY_MIN_HP);
});

test("Split Defense ends at the deadline with a surviving attacker or immediately on a lost sentry", () => {
  const timed = createSplitDefense();
  const [enemy] = timed.units;
  timed.units = [enemy];
  Object.assign(enemy, { card: { ...enemy.card, speed: 0 }, ready: Infinity });
  for (const side of timed.sides) for (const tower of side.towers) tower.ready = Infinity;
  ticks(timed, CHALLENGE_END_TICK - 1);
  assert.equal(timed.result, null);
  assert.equal(clock(timed).phase, "challenge");
  step(timed);
  assert.deepEqual(timed.result, { winner: 1, reason: "challenge" });
  assert.equal(clock(timed).remaining, 0);
  assert.equal(chargeProgress(timed), 0);

  const lost = createSplitDefense();
  lost.sides[0].towers[0].hp = 0;
  step(lost);
  assert.deepEqual(lost.result, { winner: 1, reason: "challenge" });
  assert.equal(challengeAttempt(lost).leftHp, 0);
});

test("Split Defense saves two completed attempts and discards malformed records", () => {
  const stored = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  } });
  try {
    const first = { cleared: true, chargeSpent: 7, leftHp: 900, rightHp: 804 };
    const second = { ...first, chargeSpent: 6 };
    const third = { cleared: false, chargeSpent: 0, leftHp: 820, rightHp: 460 };
    assert.deepEqual(saveChallengeAttempt(splitDefense.id, first), { latest: first, previous: null });
    assert.deepEqual(saveChallengeAttempt(splitDefense.id, second), { latest: second, previous: first });
    saveChallengeAttempt("frost-ambush", third);
    assert.deepEqual(loadChallengeHistory("frost-ambush"), { latest: third, previous: null });
    saveChallengeAttempt(splitDefense.id, third);
    assert.deepEqual(loadChallengeHistory(splitDefense.id), { latest: third, previous: second });
    assert.deepEqual(readChallengeHistory("{"), { latest: null, previous: null });
    assert.deepEqual(readChallengeHistory(JSON.stringify({ latest: { ...first, chargeSpent: -1 }, previous: second })),
      { latest: null, previous: null });
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, "localStorage", previousStorage);
    else delete globalThis.localStorage;
  }
});

test("each new tactical challenge has a repeatable opening and a defense that meets its own goal", () => {
  for (const challenge of challenges.slice(1)) {
    const failed = createChallenge(challenge);
    const cleared = createChallenge(challenge);
    assert.deepEqual(cleared, failed);
    assert.equal(clock(cleared).remaining, challenge.rules.seconds);
    assert.equal(cleared.units.filter(unit => unit.team === 1).length >= 3, true);
    assert(deploy(cleared, 0, 1, laneCell(0, challenge.id === "break-the-siege" ? 3 : 2)));
    assert(deploy(cleared, 0, 2, laneCell(1, 2)));
    while (!failed.result) step(failed);
    while (!cleared.result) step(cleared);
    assert.equal(challengeAttempt(failed).cleared, false);
    assert.equal(challengeAttempt(cleared).cleared, true);
    assert(challengeAttempt(cleared).leftHp >= challenge.rules.minSentryHp);
    assert(challengeAttempt(cleared).rightHp >= challenge.rules.minSentryHp);
  }
});

const winningChallengeLines = {
  "split-defense": { cost: 3, moves: [[0, "arc-slinger", { row: 0, column: 6 }]] },
  "frost-ambush": { cost: 5, moves: [
    [0, "frost-ring", { row: 6, column: 2 }],
    [40, "bolt-scout", { row: 1, column: 6 }],
  ] },
  "break-the-siege": { cost: 2, moves: [[0, "tin-mites", { row: 1, column: 0 }]] },
};

for (const challenge of challenges) {
  test(`${challenge.title} clears within its charge budget with the scripted winning line`, () => {
    const { cost, moves } = winningChallengeLines[challenge.id];
    const match = createChallenge(challenge);
    const player = match.sides[0];
    assert.equal(challenge.chargeBudget, Math.max(challenge.charge, cost) + 2);
    assert.deepEqual(player.hand, challenge.deck.slice(0, 4));
    for (const [tick, card, cell] of moves) {
      ticks(match, tick - match.tick);
      assert.equal(match.tick, tick);
      assert(deploy(match, 0, player.hand.indexOf(card), cell), `Could not deploy ${card} at tick ${tick}`);
    }
    const deadline = challenge.rules.seconds * TICK_RATE;
    while (!match.result && match.tick < deadline) step(match);
    assert.deepEqual(match.result, { winner: 0, reason: "challenge" });
    assert.equal(challengeAttempt(match).chargeSpent, cost);
    assert.equal(player.charge + cost, challenge.chargeBudget);
  });
}

test("challenge regeneration counts only actual refills and stops at the player's budget", () => {
  const chargeBudget = 12;
  const match = createChallenge({ ...splitDefense, chargeBudget });
  const [player, wave] = match.sides;
  const waveStart = wave.charge;
  const totalGained = () => player.charge + player.stats.chargeSpent;
  assert.equal(totalGained(), splitDefense.charge);

  ticks(match, 4 * CHARGE_INTERVAL_TICKS);
  assert.equal(player.charge, MAX_CHARGE);
  assert.equal(match.challenge.chargeLeftToGain, chargeBudget - MAX_CHARGE);
  assert(deploy(match, 0, player.hand.indexOf("frost-ring"), laneCell(1, 0)));
  assert.equal(totalGained(), MAX_CHARGE);
  assert.equal(match.challenge.chargeLeftToGain, chargeBudget - MAX_CHARGE);

  ticks(match, CHARGE_INTERVAL_TICKS - 1);
  assert.equal(totalGained(), MAX_CHARGE);
  step(match);
  assert.equal(totalGained(), chargeBudget - 1);
  ticks(match, CHARGE_INTERVAL_TICKS);
  assert.equal(totalGained(), chargeBudget);
  assert.equal(match.challenge.chargeLeftToGain, 0);
  assert(player.charge < MAX_CHARGE);

  for (let i = 0; i < 2 * CHARGE_INTERVAL_TICKS; i++) {
    step(match);
    assert.equal(totalGained(), chargeBudget);
  }
  assert.equal(match.result, null);
  assert.equal(wave.charge, waveStart + 8);
});

test("both duel sides regenerate to the normal charge cap", () => {
  const match = createMatch(defaultDeck, "duel");
  ticks(match, 5 * CHARGE_INTERVAL_TICKS - 1);
  assert.deepEqual(match.sides.map(side => side.charge), [MAX_CHARGE - 1, MAX_CHARGE - 1]);
  step(match);
  ticks(match, CHARGE_INTERVAL_TICKS);
  assert.deepEqual(match.sides.map(side => side.charge), [MAX_CHARGE, MAX_CHARGE]);
});

test("friend duels reserve two seats and accept moves for the authenticated player only", () => {
  let time = 0;
  const rooms = createDuelRooms({ now: () => time, random: () => 0 });
  const host = rooms.create(defaultDeck);
  assert.deepEqual(rooms.read(host.room, host.token), { phase: "waiting", revision: 0 });
  assert.throws(() => rooms.read(host.room, host.room), { status: 401 });
  const guest = rooms.join(host.room, defaultDeck);
  assert.throws(() => rooms.join(host.room, defaultDeck), { status: 409 });
  const cell = laneCell(0, 3);
  const hostView = rooms.play(host.room, host.token, { slot: 0, card: "bolt-scout", cell });
  assert.equal(hostView.frame.sides[0].charge, 3);
  assert.deepEqual(hostView.frame.sides[1].hand, []);
  assert.deepEqual(hostView.frame.sides[1].queue, []);
  const guestView = rooms.play(host.room, guest.token, { slot: 1, card: "dock-guard", cell });
  assert.equal(guestView.frame.sides[0].charge, 2);
  assert.throws(() => rooms.play(host.room, guest.token, { slot: 1, card: "dock-guard", cell }), { status: 422 });
  assert.throws(() => rooms.play(host.room, guest.token, { slot: 2, card: "arc-slinger", cell }), { status: 422 });
  const [hostAttacker, guestAttacker] = decodeDuelFrame(rooms.read(host.room, guest.token).frame).units;
  assert.equal(hostAttacker.team, 1);
  assert(hostAttacker.pos > .5);
  assert.equal(guestAttacker.team, 0);
  assert(guestAttacker.pos < .5);
  time += 1000 / TICK_RATE;
  assert.equal(rooms.read(host.room, host.token).frame.tick, 1);
  assert.equal(rooms.read(host.room, guest.token).frame.tick, 1);
});

test("the server mirrors guest spells and reports the same final result to both seats", () => {
  let time = 0;
  const rooms = createDuelRooms({ now: () => time, random: () => 0 });
  const host = rooms.create(defaultDeck);
  const guest = rooms.join(host.room, spellDeck);
  const cell = laneCell(1, 0);
  const guestView = rooms.play(host.room, guest.token, { slot: 0, card: "ember-comet", cell });
  const [, localDepth] = cellCenter(cell);
  assert(Math.abs(guestView.frame.spellCasts[0].pos - localDepth) < 1e-9);
  assert.equal(guestView.frame.spellCasts[0].team, 0);
  const attack = rooms.read(host.room, host.token).frame.spellCasts[0];
  assert(Math.abs(attack.pos - (1 - localDepth)) < 1e-9);
  assert.equal(attack.team, 1);
  time += END_TICK * 1000 / TICK_RATE;
  const finishedHost = rooms.read(host.room, host.token);
  const finishedGuest = rooms.read(host.room, guest.token);
  assert.equal(finishedHost.frame.tick, END_TICK);
  assert.equal(finishedGuest.frame.result.reason, "health");
  assert.equal(finishedHost.frame.result.reason, finishedGuest.frame.result.reason);
  assert.equal("replay" in finishedHost, false);
  assert.throws(() => rooms.play(host.room, guest.token, { slot: 1, card: "frost-ring", cell }), { status: 409 });
});

test("polling cannot keep an unused invite alive and expired rooms release capacity", () => {
  let time = 0;
  const rooms = createDuelRooms({ now: () => time });
  const host = rooms.create(defaultDeck, "network-0");
  for (let count = 1; count < 24; count++) rooms.create(defaultDeck, `network-${Math.floor(count / 3)}`);
  assert.throws(() => rooms.create(defaultDeck, "network-8"), { status: 503 });
  time = 9 * 60 * 1000;
  assert.equal(rooms.read(host.room, host.token).phase, "waiting");
  time += 60 * 1000;
  assert.throws(() => rooms.join(host.room, defaultDeck), { status: 404 });
  assert(rooms.create(defaultDeck, "network-0").room);
});

const duelUrl = "https://arena.example/api/duels";

function duelRequest(api, path, { method = "GET", token, body, source = "192.0.2.1" } = {}) {
  return api(new Request(`${duelUrl}${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  }), source);
}

test("the public duel API rejects cross-site requests, oversized bodies and missing seat credentials", async () => {
  const rooms = createDuelRooms();
  const api = createDuelApi(rooms);
  const create = (body, headers = {}) => api(new Request(duelUrl, {
    method: "POST", body, headers: { "Content-Type": "application/json", ...headers },
  }));
  const deck = JSON.stringify({ deck: defaultDeck });
  assert.equal((await create(deck, { Origin: "https://other.example" })).status, 403);
  assert.equal((await create("x".repeat(4100))).status, 413);
  assert.equal((await create(JSON.stringify({ deck: [{ toString: "invalid" }, ...defaultDeck.slice(1)] }))).status, 400);
  const created = await create(deck, { Origin: "https://arena.example" });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("Cache-Control"), "no-store");
  const { room, token } = await created.json();
  assert.equal((await duelRequest(api, `/${room}/state`)).status, 401);
  const state = await duelRequest(api, `/${room}/state`, { token });
  assert.equal((await state.json()).phase, "waiting");
});

test("the public duel API rejects malformed and stale moves without changing charge or hand", async t => {
  let time = 0;
  const api = createDuelApi(createDuelRooms({ now: () => time, random: () => 0 }));
  const deckRequest = { method: "POST", body: { deck: defaultDeck } };
  const created = await duelRequest(api, "", deckRequest);
  assert.equal(created.status, 201);
  const { room, token } = await created.json();
  assert.equal((await duelRequest(api, `/${room}/join`, deckRequest)).status, 200);
  const other = await duelRequest(api, "", deckRequest);
  assert.equal(other.status, 201);
  const { token: wrongToken } = await other.json();
  const cell = laneCell(0, 3);
  const move = { slot: 0, card: defaultDeck[0], cell };

  async function readPlayer(ended) {
    const response = await duelRequest(api, `/${room}/state`, { token });
    assert.equal(response.status, 200);
    const { frame } = await response.json();
    assert.equal(Boolean(frame.result), ended);
    const { charge, hand } = frame.sides[0];
    return { charge, hand };
  }

  for (const [name, body, status, seat = token] of [
    ["bad slot", { ...move, slot: 4 }, 422],
    ["bad cell", { ...move, cell: { ...cell, row: -1 } }, 422],
    ["unknown card", { ...move, card: "unknown-card" }, 422],
    ["stale card", { ...move, card: defaultDeck[1] }, 422],
    ["wrong seat token", move, 401, wrongToken],
    ["move after the match ended", move, 409],
  ]) {
    await t.test(name, async () => {
      const ended = status === 409;
      if (ended) time = END_TICK * 1000 / TICK_RATE;
      const before = await readPlayer(ended);
      const rejected = await duelRequest(api, `/${room}/move`, { method: "POST", token: seat, body });
      assert.equal(rejected.status, status);
      assert.equal(typeof (await rejected.json()).error, "string");
      assert.deepEqual(await readPlayer(ended), before);
    });
  }
});

test("the public duel API caps waiting invites per source and frees a slot when a guest joins", async () => {
  const api = createDuelApi(createDuelRooms());
  const deckRequest = { method: "POST", body: { deck: defaultDeck } };
  const first = await duelRequest(api, "", deckRequest);
  assert.equal(first.status, 201);
  const { room } = await first.json();
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);
  const fourth = await duelRequest(api, "", deckRequest);
  assert.equal(fourth.status, 429);
  assert.deepEqual(await fourth.json(), { error: "Too many open invites from this network. Wait or cancel one." });
  assert.equal((await duelRequest(api, "", { ...deckRequest, source: "192.0.2.2" })).status, 201);
  assert.equal((await duelRequest(api, `/${room}/join`, deckRequest)).status, 200);
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);
});

test("the public duel API allows only the host to cancel a waiting invite and frees capacity immediately", async () => {
  const api = createDuelApi(createDuelRooms());
  const deckRequest = { method: "POST", body: { deck: defaultDeck } };
  const first = await duelRequest(api, "", deckRequest);
  assert.equal(first.status, 201);
  const waiting = await first.json();
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);

  const secondSource = await duelRequest(api, "", { ...deckRequest, source: "192.0.2.2" });
  assert.equal(secondSource.status, 201);
  const active = await secondSource.json();
  const joined = await duelRequest(api, `/${active.room}/join`, deckRequest);
  assert.equal(joined.status, 200);
  const guest = await joined.json();
  const cancel = (room, token) => duelRequest(api, `/${room}`, { method: "DELETE", token });
  assert.equal((await cancel(waiting.room)).status, 401);
  assert.equal((await cancel(waiting.room, guest.token)).status, 401);
  assert.equal((await cancel(active.room, guest.token)).status, 403);
  assert.equal((await cancel(active.room, active.token)).status, 409);
  assert.equal((await duelRequest(api, "", deckRequest)).status, 429);

  const cancelled = await cancel(waiting.room, waiting.token);
  assert.equal(cancelled.status, 200);
  assert.deepEqual(await cancelled.json(), { cancelled: true });
  assert.equal((await duelRequest(api, `/${waiting.room}/state`, { token: waiting.token })).status, 404);
  assert.equal((await duelRequest(api, `/${waiting.room}/join`, deckRequest)).status, 404);
  assert.equal((await duelRequest(api, "", deckRequest)).status, 201);
});

test("a serialized view preserves target identity through cyclic combat references", () => {
  const match = createMatch();
  assert(deploy(match, 0, 0));
  assert(deploy(match, 1, 0));
  const [first, second] = match.units;
  first.target = second;
  second.target = first;
  const frame = JSON.parse(JSON.stringify(encodeDuelFrame(match, 1)));
  const actual = decodeDuelFrame(frame);
  assert.equal(actual.units[0].target, actual.units[1]);
  assert.equal(actual.units[1].target, actual.units[0]);
  assert.equal(actual.units[0].team, 1);
  assert.deepEqual(actual.sides[0].hand, match.sides[1].hand);
});

test("fighters stop attacking a destroyed core during an open drill", () => {
  const match = createMatch(defaultDeck, "training");
  const { core, towers } = match.sides[1];
  core.hp = towers[0].hp = 0;
  assert(deploy(match, 0, 0));
  match.units[0].pos = core.pos;
  ticks(match, DEPLOY_DELAY_TICKS + TICK_RATE);
  assert.equal(match.units[0].target, null);
  assert.equal(match.effects.length, 0);
});

test("the deck library imports old single decks and isolates all three saved slots", () => {
  assert.equal(deckPresets.length, 3);
  assert(deckPresets.every(validDeck));
  const oldDeck = [...defaultDeck].reverse();
  const imported = readDeckLibrary(null, JSON.stringify(oldDeck));
  assert.equal(imported.active, 0);
  assert.deepEqual(imported.decks[0], oldDeck);
  assert.deepEqual(imported.decks[1], deckPresets[1]);

  const encoded = JSON.stringify({ active: 2, decks: [oldDeck, ["wrong"], [...deckPresets[2]].reverse()] });
  const loaded = readDeckLibrary(encoded, null);
  assert.equal(loaded.active, 2);
  assert.deepEqual(loaded.decks[0], oldDeck);
  assert.deepEqual(loaded.decks[1], deckPresets[1]);
  assert.equal(loaded.decks[2][0], deckPresets[2].at(-1));
  loaded.decks[1].pop();
  assert.equal(deckPresets[1].length, 8);
  assert.equal(readDeckLibrary('{"active":9}', null).active, 0);
});


test("new duels and practice matches draw four unique cards per side and preserve the remaining order", () => {
  const saved = [...spellDeck];
  for (const kind of ["duel", "practice"]) {
    let draws = 0;
    const match = createMatch(saved, kind, defaultDeck, () => draws++ < 4 ? .999 : 0);
    const [player, rival] = match.sides;
    assert.equal(draws, 8);
    assert.deepEqual(player.hand, saved.slice(-4).reverse());
    assert.deepEqual(player.queue, saved.slice(0, 4));
    assert.deepEqual(rival.hand, defaultDeck.slice(0, 4));
    assert.deepEqual(rival.queue, defaultDeck.slice(4));

    const next = player.queue[0];
    const played = player.hand[3];
    assert(deploy(match, 0, 3));
    assert.equal(player.hand[3], next);
    assert.equal(player.queue.at(-1), played);
    assert.deepEqual(saved, spellDeck);

    const rematch = createMatch(saved, kind, defaultDeck, () => 0);
    assert.deepEqual(rematch.sides[0].hand, saved.slice(0, 4));
    assert.deepEqual(rematch.sides[0].queue, saved.slice(4));
  }
});

test("the guided drill retains its scripted opening hand", () => {
  const match = createMatch(defaultDeck, "training", defaultDeck, () => assert.fail("The guided drill must not draw randomly"));
  assert.deepEqual(match.sides[0].hand, defaultDeck.slice(0, 4));
  assert.deepEqual(match.sides[0].queue, defaultDeck.slice(4));
});

test("placing a fighter replaces a slot or swaps existing cards without duplicates", () => {
  const original = [...defaultDeck];
  const replaced = placeInDeck(original, "tug-runner", 0);
  assert(replaced);
  assert.equal(replaced[0], "tug-runner");
  assert.deepEqual(replaced.slice(1), original.slice(1));
  const reordered = placeInDeck(replaced, replaced[4], 0);
  assert(reordered);
  assert.equal(reordered[0], replaced[4]);
  assert.equal(reordered[4], "tug-runner");
  assert(validDeck(reordered));
  assert.deepEqual(original, defaultDeck);
});

test("placing a fighter fills the first empty slot and rejects invalid drops", () => {
  const draft = defaultDeck.slice(0, 6);
  assert.deepEqual(placeInDeck(draft, "bulk-hauler", 6), [...draft, "bulk-hauler"]);
  assert.equal(placeInDeck(draft, "bulk-hauler", 7), null);
  assert.equal(placeInDeck(draft, draft[0], 6), null);
  assert.equal(placeInDeck(draft, draft[0], 0), null);
  assert.equal(placeInDeck(draft, "constructor", 0), null);
});

test("every fighter has a distinct named ability and a guide profile", () => {
  assert.deepEqual(Object.keys(profiles).sort(), roster.map(card => card.id).sort());
  const guides = roster.map(card => profiles[card.id]);
  assert.equal(new Set(guides.map(profile => profile.ability)).size, roster.length);
  assert(guides.every(profile => profile.role && profile.summary && profile.detail && profile.tip));
});

test("a newly deployed fighter stands still and cannot attack for half a second", () => {
  const match = createMatch();
  assert(deploy(match, 0, 0, laneCell(0, ROW_COUNT - 1)));
  const scout = match.units[0];
  assert.equal(DEPLOY_DELAY_TICKS, TICK_RATE / 2);
  ticks(match, DEPLOY_DELAY_TICKS - 3);
  assert.equal(scout.pos, scout.startPos);
  const tower = match.sides[1].towers[0];
  scout.pos = tower.pos - .02;
  ticks(match, 2);
  assert.equal(tower.hp, tower.maxHp);
  step(match);
  assert.equal(tower.hp, tower.maxHp - scout.card.power);
});

test("a fighter keeps a valid target when a closer enemy arrives and changes after losing it", () => {
  const match = createMatch();
  assert(deploy(match, 0, 2));
  assert(deploy(match, 1, 1));
  assert(deploy(match, 1, 0));
  const [slinger, guard, scout] = match.units;
  slinger.abilityUsed = true;
  slinger.pos = .42;
  guard.pos = .54;
  scout.pos = .56;
  for (const enemy of [guard, scout]) {
    enemy.card = { ...enemy.card, speed: 0 };
    enemy.abilityUsed = true;
    enemy.ready = Infinity;
  }
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(slinger.target, guard);
  scout.pos = .52;
  const attackInterval = Math.round(slinger.card.interval * TICK_RATE);
  ticks(match, attackInterval);
  assert.equal(slinger.target, guard);
  assert.equal(scout.hp, scout.maxHp);
  guard.pos = .7;
  ticks(match, attackInterval);
  assert.equal(slinger.target, scout);
  assert.equal(scout.hp, scout.maxHp);
  landShot(match, slinger);
  assert.equal(scout.hp, scout.maxHp - slinger.card.power);
});

test("Overdrive Slash adds one burst against fighters and does not spend it on towers", () => {
  const match = createMatch();
  match.sides[0].towers[0].ready = Infinity;
  assert(deploy(match, 0, 0));
  const scout = match.units[0];
  const tower = match.sides[1].towers[0];
  scout.pos = tower.pos - .03;
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(tower.hp, tower.maxHp - scout.card.power);
  assert.equal(scout.abilityUsed, false);

  assert(deploy(match, 1, 1));
  const guard = match.units.at(-1);
  guard.abilityUsed = true;
  guard.ready = Infinity;
  scout.pos = .45;
  guard.pos = .47;
  ticks(match, scout.ready - match.tick);
  const overdrive = combatAbilities["bolt-scout"];
  assert.equal(guard.hp, guard.maxHp - scout.card.power - overdrive.bonus);
  assert(match.effects.some(effect => effect.source === scout && effect.ability === overdrive.id));
  ticks(match, scout.ready - match.tick);
  assert.equal(guard.hp, guard.maxHp - 2 * scout.card.power - overdrive.bonus);
});

test("Bulkhead Brace caps its absorption and only applies once per deployment", () => {
  const match = createMatch();
  match.sides[1].towers[0].ready = Infinity;
  match.sides[1].hand[0] = "rail-sniper";
  assert(deploy(match, 0, 1));
  assert(deploy(match, 1, 0));
  const [guard, sniper] = match.units;
  guard.pos = .46;
  sniper.pos = .62;
  ticks(match, DEPLOY_DELAY_TICKS);
  const brace = combatAbilities["dock-guard"];
  assert.equal(guard.hp, guard.maxHp);
  assert.equal(guard.abilityUsed, false);
  const rail = combatAbilities["rail-sniper"];
  landShot(match, sniper);
  assert.equal(guard.hp, guard.maxHp - sniper.card.power - rail.bonus + brace.cap);
  assert(match.effects.some(effect => effect.target === guard && effect.ability === brace.id));
  ticks(match, sniper.ready - match.tick);
  landShot(match, sniper);
  assert.equal(guard.hp, guard.maxHp - 2 * sniper.card.power - rail.bonus + brace.cap);
});

test("Repair Pulse waits for two injured allies and only gives extra healing once", () => {
  const deck = ["patch-crew", ...defaultDeck.slice(0, 7)];
  const match = createMatch(deck);
  match.sides[0].charge = 10;
  assert(deploy(match, 0, 0));
  assert(deploy(match, 0, 1));
  assert(deploy(match, 0, 2));
  match.sides[0].charge = 3;
  assert(deploy(match, 0, 3, laneCell(1)));
  const [repair, idleRepair, scout, guard, otherLane] = match.units;
  for (const unit of match.units) unit.pos = .4;
  idleRepair.ready = Infinity;
  scout.hp -= 80;
  otherLane.hp -= 40;
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(scout.hp, scout.maxHp - 80 + repair.card.power);
  assert.equal(repair.abilityUsed, false);

  guard.hp -= 35;
  ticks(match, repair.ready - match.tick - 1);
  for (const unit of match.units) unit.pos = .4;
  step(match);
  const pulse = combatAbilities["patch-crew"];
  assert.equal(guard.hp, guard.maxHp - 35 + pulse.splash);
  assert.equal(otherLane.hp, otherLane.maxHp - 40);
  assert(match.effects.some(effect => effect.source === repair && effect.ability === pulse.id));
  guard.hp -= 10;
  scout.hp -= 23;
  ticks(match, repair.ready - match.tick - 1);
  for (const unit of match.units) unit.pos = .4;
  step(match);
  assert.equal(guard.hp, guard.maxHp - 45 + pulse.splash);
});

function abilityArena(fighter) {
  const match = createMatch([fighter, ...defaultDeck.filter(id => id !== fighter)].slice(0, 8));
  for (const side of match.sides) {
    for (const tower of side.towers) tower.ready = Infinity;
  }
  match.sides[0].charge = 10;
  assert(deploy(match, 0, 0));
  const squad = [...match.units];
  for (const member of squad) member.pos = .45;
  function place(team, id, pos) {
    const side = match.sides[team];
    side.charge = 10;
    side.hand[0] = id;
    assert(deploy(match, team, 0));
    const unit = match.units.at(-1);
    unit.pos = pos;
    unit.ready = Infinity;
    unit.abilityUsed = true;
    unit.card = { ...unit.card, speed: 0 };
    return unit;
  }
  return { match, squad, place };
}

const abilityScenarios = {
  "tin-mites"({ match, squad, place }, move) {
    const enemy = place(1, "bulk-hauler", .47);
    const alone = squad.pop();
    alone.pos = .30;
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(enemy.hp, enemy.maxHp - 2 * (squad[0].card.power + move.bonus));
    assert(!alone.abilityUsed);
  },
  "arc-slinger"({ match, squad: [unit], place }, move) {
    const primary = place(1, "bulk-hauler", .53);
    const nearby = place(1, "bolt-scout", .59);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(primary.hp, primary.maxHp);
    const shot = landShot(match, unit);
    assert.equal(primary.hp, primary.maxHp - unit.card.power - move.bonus);
    assert.equal(nearby.hp, nearby.maxHp);
    return shot;
  },
  "spark-twins"({ match, squad, place }, move) {
    const enemy = place(1, "bulk-hauler", .47);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(enemy.hp, enemy.maxHp - 2 * squad[0].card.power - move.bonus);
    assert.equal(squad.filter(unit => unit.abilityUsed).length, 1);
  },
  "tug-runner"({ match, squad: [unit] }, move) {
    const tower = match.sides[1].towers[0];
    unit.pos = tower.pos - unit.card.range;
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(tower.hp, tower.maxHp - unit.card.power - move.bonus);
  },
  "cinder-sprayer"({ match, squad: [unit], place }, move) {
    const enemies = [place(1, "bulk-hauler", .52), place(1, "rivet-hound", .565)];
    ticks(match, DEPLOY_DELAY_TICKS);
    for (const enemy of enemies) {
      assert.equal(enemy.hp, enemy.maxHp);
      assert.equal(enemy.burn, undefined);
    }
    const effect = landShot(match, unit);
    assert.equal(effect.ability, move.id);
    for (const enemy of enemies) assert.equal(enemy.hp, enemy.maxHp - unit.card.power);
    unit.ready = Infinity;
    ticks(match, Math.round(move.interval * TICK_RATE) * move.pulses);
    for (const enemy of enemies) {
      assert.equal(enemy.hp, enemy.maxHp - unit.card.power - move.pulses * move.damage);
      assert.equal(enemy.burn, undefined);
    }
    return effect;
  },
  "rail-sniper"({ match, squad: [unit], place }, move) {
    const primary = place(1, "bulk-hauler", .61);
    const behind = place(1, "rivet-hound", .68);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(primary.hp, primary.maxHp);
    const shot = landShot(match, unit);
    assert.equal(primary.hp, primary.maxHp - unit.card.power - move.bonus);
    assert.equal(behind.hp, behind.maxHp);
    return shot;
  },
  "rivet-hound"({ match, squad: [unit], place }, move) {
    const enemy = place(1, "drill-crawler", .49);
    enemy.card = byId["drill-crawler"];
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(enemy.hp, enemy.maxHp - unit.card.power);
    assert(enemy.snaredUntil > match.tick);
    const position = { pos: enemy.pos, lateral: enemy.lateral };
    step(match);
    assert(Math.abs(boardDistance(position, enemy) - enemy.card.speed * move.speedFactor / TICK_RATE) < 1e-8);
  },
  "coil-striker"({ match, squad: [unit], place }, move) {
    const enemy = place(1, "drill-crawler", .50);
    enemy.card = byId["drill-crawler"];
    ticks(match, DEPLOY_DELAY_TICKS);
    const position = enemy.pos;
    ticks(match, Math.round(move.duration * TICK_RATE));
    assert.equal(enemy.pos, position);
    assert.equal(enemy.hp, enemy.maxHp - unit.card.power);
    step(match);
    assert(enemy.pos < position);
  },
  "drill-crawler"({ match, squad: [unit] }, move) {
    const tower = match.sides[1].towers[0];
    unit.pos = tower.pos - unit.card.range;
    ticks(match, DEPLOY_DELAY_TICKS);
    const firstHit = tower.hp;
    ticks(match, Math.round(move.recovery * TICK_RATE) - 1);
    assert.equal(tower.hp, firstHit);
    step(match);
    assert.equal(tower.hp, firstHit - unit.card.power);
  },
  "bulk-hauler"({ match, squad: [unit], place }, move) {
    const enemy = place(1, "bulk-hauler", .49);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert(Math.abs(enemy.pos - (.49 + move.distance)) < 1e-8);
    assert.equal(enemy.hp, enemy.maxHp - unit.card.power);
  },
  "breaker-rig"({ match, squad: [unit], place }, move) {
    const primary = place(1, "bulk-hauler", .50);
    const splash = place(1, "rivet-hound", .55);
    const extra = place(1, "drill-crawler", .60);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(primary.hp, primary.maxHp - unit.card.power);
    for (const enemy of [splash, extra]) assert.equal(enemy.hp, enemy.maxHp - unit.card.power - move.bonus);
  },
  "tide-engine"({ match, squad: [unit], place }, move) {
    const tower = match.sides[1].towers[0];
    unit.pos = tower.pos - unit.card.range;
    const defender = place(1, "rivet-hound", tower.pos - .04);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(tower.hp, tower.maxHp);
    assert.equal(defender.hp, defender.maxHp);
    landShot(match, unit);
    assert.equal(tower.hp, tower.maxHp - unit.card.power - move.bonus);
    assert.equal(defender.hp, defender.maxHp - move.damage);
  },
  "storm-drake"({ match, squad: [unit], place }, move) {
    const enemy = place(1, "bulk-hauler", .54);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(enemy.hp, enemy.maxHp);
    assert.equal(enemy.stunnedUntil, 0);
    landShot(match, unit);
    assert.equal(enemy.hp, enemy.maxHp - unit.card.power - move.bonus);
    assert.equal(enemy.stunnedUntil, match.tick + Math.round(move.duration * TICK_RATE));
  },
};

for (const [id, check] of Object.entries(abilityScenarios)) {
  const move = combatAbilities[id];
  test(`${move.name} changes live combat and emits its own effect`, () => {
    const arena = abilityArena(id);
    const effect = check(arena, move) ?? arena.match.effects.find(effect => effect.ability === move.id);
    assert(effect && effect.source.card.id === id);
    assert(effect.source.abilityUsed);
  });
}

test("one ranged shot damages one of two stacked enemies", async t => {
  for (const id of ["arc-slinger", "rail-sniper", "storm-drake"]) {
    await t.test(id, () => {
      const { match, squad: [shooter], place } = abilityArena(id);
      const enemies = [place(1, "bulk-hauler", .54), place(1, "bulk-hauler", .54)];
      const move = combatAbilities[id];
      ticks(match, DEPLOY_DELAY_TICKS);
      assert.deepEqual([enemies[0].pos, enemies[0].lateral], [enemies[1].pos, enemies[1].lateral]);
      const shot = landShot(match, shooter);
      assert(enemies.includes(shot.target));
      assert.equal(shot.ability, move.id);
      shooter.ready = Infinity;
      ticks(match, 2);
      const other = enemies.find(enemy => enemy !== shot.target);
      assert.equal(other.hp, other.maxHp);
      assert.equal(shot.target.hp, shot.target.maxHp - shooter.card.power - move.bonus);
    });
  }
});

for (const card of roster) {
  test(`${card.name} respects its listed range on each side`, () => {
    for (const team of [0, 1]) {
      const { match, place } = abilityArena("bolt-scout");
      match.units = [];
      const source = place(team, card.id, team === 0 ? .42 : .58);
      for (const partner of match.units.filter(unit => unit !== source)) {
        partner.ready = Infinity;
        partner.pos = team === 0 ? .08 : .92;
        partner.card = { ...partner.card, speed: 0 };
      }
      source.ready = DEPLOY_DELAY_TICKS;
      const direction = team === 0 ? 1 : -1;
      const target = card.type === "siege" ? match.sides[1 - team].towers[0]
        : place(card.type === "support" ? team : 1 - team, "dock-guard", source.pos + direction * (card.range + .001));
      if (card.type === "siege") source.pos = target.pos - direction * (card.range + .001);
      source.lateral = target.lateral;
      if (card.type === "support") target.hp -= 100;
      const hp = target.hp;
      ticks(match, DEPLOY_DELAY_TICKS);
      assert.equal(target.hp, hp);
      source.pos = target.pos - direction * card.range;
      step(match);
      if (projectileWeapon(card.id)) {
        const shot = flyingShot(match, source);
        assert.equal(shot.target, target);
        assert.equal(shot.start, match.tick);
        ticks(match, shot.lands - match.tick - 1);
        assert.equal(target.hp, hp);
        step(match);
      }
      assert.equal(target.hp, hp + (card.type === "support" ? card.power : -card.power));
    }
  });
}

test("melee fighters close a sideways gap and strike within one tile", () => {
  for (const team of [0, 1]) {
    const { match, place } = abilityArena("bolt-scout");
    match.units = [];
    const scout = place(team, "bolt-scout", .35);
    scout.ready = DEPLOY_DELAY_TICKS;
    scout.card = byId["bolt-scout"];
    scout.lateral = -.9;
    const guard = place(1 - team, "dock-guard", .35);
    const initialGap = boardDistance(scout, guard);
    assert(initialGap > TILE_DEPTH);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(guard.hp, guard.maxHp);
    assert(boardDistance(scout, guard) < initialGap);
    for (let i = 0; i < 40 && guard.hp === guard.maxHp; i++) step(match);
    assert(guard.hp < guard.maxHp);
    assert.equal(scout.pos, guard.pos);
    assert(boardDistance(scout, guard) <= scout.card.range);
  }
});

test("a ranged fighter uses its full reach and checks diagonal distance", () => {
  const { match, squad: [sniper], place } = abilityArena("rail-sniper");
  const enemy = place(1, "bulk-hauler", sniper.pos + .19);
  enemy.lateral += .36;
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(enemy.hp, enemy.maxHp);
  enemy.lateral = sniper.lateral + .18;
  const before = { pos: sniper.pos, lateral: sniper.lateral };
  assert(boardDistance(sniper, enemy) > 2 * TILE_DEPTH);
  step(match);
  assert.deepEqual({ pos: sniper.pos, lateral: sniper.lateral }, before);
  assert.equal(enemy.hp, enemy.maxHp);
  landShot(match, sniper);
  assert.equal(enemy.hp, enemy.maxHp - sniper.card.power - combatAbilities["rail-sniper"].bonus);
});

test("a launched projectile follows its original target even if the shooter falls", () => {
  const { match, squad: [shooter], place } = abilityArena("arc-slinger");
  const target = place(1, "bulk-hauler", .54);
  const other = place(1, "rivet-hound", .78);
  ticks(match, DEPLOY_DELAY_TICKS);
  const shot = flyingShot(match, shooter);
  assert.equal(shot.target, target);
  shooter.hp = 0;
  target.pos = .72;
  target.lateral -= .1;
  ticks(match, shot.lands - match.tick - 1);
  assert(!match.units.includes(shooter));
  assert.equal(target.hp, target.maxHp);
  assert.equal(other.hp, other.maxHp);
  step(match);
  assert.equal(target.hp, target.maxHp - shooter.card.power - combatAbilities["arc-slinger"].bonus);
  assert.equal(other.hp, other.maxHp);
  assert.equal(shot.targetDepth, target.pos);
  assert.equal(shot.targetLateral, target.lateral);
});

test("melee acquisition and splash ignore a nearby dragon while projectile fighters hit it", () => {
  const { match, squad: [breaker], place } = abilityArena("breaker-rig");
  const dragon = place(1, "storm-drake", .479);
  const ground = place(1, "bulk-hauler", .489);
  const extra = place(1, "rivet-hound", .55);
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(breaker.target, ground);
  assert.equal(dragon.hp, dragon.maxHp);
  assert(ground.hp < ground.maxHp && extra.hp < extra.maxHp);
  const shooters = ["arc-slinger", "rail-sniper", "cinder-sprayer", "tide-engine", "storm-drake"];
  for (const card of roster) assert.equal(canAttackFighter(card, dragon.card), shooters.includes(card.id));
  for (const team of [0, 1]) for (const id of shooters) {
    const { match, place } = abilityArena("bolt-scout");
    match.units.length = 0;
    const shooter = place(team, id, team === 0 ? .42 : .58);
    const target = place(1 - team, "storm-drake", team === 0 ? .49 : .51);
    shooter.ready = DEPLOY_DELAY_TICKS;
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.equal(shooter.target, target);
    assert.equal(target.hp, target.maxHp);
    landShot(match, shooter);
    assert.equal(target.hp, target.maxHp - shooter.card.power);
  }
});

test("a dragon can deploy over a ground fighter and cross water away from both bridges", () => {
  const match = createMatch();
  match.sides[0].charge = 10;
  match.sides[0].hand[1] = "storm-drake";
  const outsideBridge = { row: ROW_COUNT - 1, column: 0 };
  assert(deploy(match, 0, 0, outsideBridge));
  assert(deploy(match, 0, 1, outsideBridge));
  const [ground, dragon] = match.units;
  assert.deepEqual([dragon.pos, dragon.lateral], [ground.pos, ground.lateral]);
  ground.card = { ...ground.card, speed: 0 };
  for (const tower of match.sides[1].towers) tower.ready = Infinity;
  for (let i = 0; i < 80 && dragon.pos < BRIDGE_DEPTH; i++) step(match);
  assert(dragon.pos >= BRIDGE_DEPTH);
  assert(Math.abs(dragon.lateral - laneCenter(0)) > .157);
  assert(ground.pos < RIVER_BANK);
});

test("Frost Ring misses a dragon but Ember Comet and sentry fire reach it", () => {
  const match = createMatch(spellDeck, "duel", spellDeck);
  for (const side of match.sides) for (const tower of side.towers) tower.ready = Infinity;
  match.sides[1].hand[0] = "storm-drake";
  assert(deploy(match, 1, 0));
  const [dragon] = match.units;
  const cell = { row: ROW_COUNT, column: laneCell(0).column };
  const [lateral, pos] = cellCenter(cell);
  Object.assign(dragon, { pos, lateral, ready: Infinity, card: { ...dragon.card, speed: 0 } });
  assert(deploy(match, 0, 1, cell));
  ticks(match, 8);
  assert.equal(dragon.hp, dragon.maxHp);
  assert.equal(dragon.snaredUntil, 0);
  match.sides[0].charge = 10;
  assert(deploy(match, 0, 0, cell));
  ticks(match, 10);
  assert.equal(dragon.hp, dragon.maxHp - cardById["ember-comet"].damage);
  match.sides[0].towers[0].ready = 0;
  step(match);
  assert.equal(dragon.hp, dragon.maxHp - cardById["ember-comet"].damage);
  dragon.pos = RIVER_BANK - .001;
  step(match);
  assert.equal(dragon.hp, dragon.maxHp - cardById["ember-comet"].damage - 21);
});

test("Cinder Sprayer's splash catches units around the point of impact", () => {
  const { match, squad: [shooter], place } = abilityArena("cinder-sprayer");
  const target = place(1, "bulk-hauler", .52);
  const leaving = place(1, "rivet-hound", .56);
  const entering = place(1, "dock-guard", .77);
  ticks(match, DEPLOY_DELAY_TICKS);
  const shot = flyingShot(match, shooter);
  leaving.pos = .69;
  entering.pos = .56;
  ticks(match, shot.lands - match.tick);
  assert.equal(target.hp, target.maxHp - shooter.card.power);
  assert.equal(leaving.hp, leaving.maxHp);
  assert.equal(leaving.burn, undefined);
  assert.equal(entering.hp, entering.maxHp - shooter.card.power);
  assert(entering.burn && target.burn);
});

test("ranged attackers follow a friendly front line and fire from behind it", () => {
  for (const team of [0, 1]) for (const id of ["arc-slinger", "rail-sniper", "cinder-sprayer"]) {
    const { match, place } = abilityArena(id);
    match.units = [];
    const mirror = position => team === 0 ? position : 1 - position;
    const shooter = place(team, id, mirror(.263));
    const guard = place(team, "dock-guard", mirror(.3));
    const enemy = place(1 - team, "bulk-hauler", mirror(.587));
    enemy.hp = enemy.maxHp = 5000;
    for (const unit of [shooter, guard]) {
      unit.card = byId[unit.card.id];
      unit.ready = DEPLOY_DELAY_TICKS;
    }
    let shot;
    for (let tick = 0; tick < TICK_RATE * 12; tick++) {
      step(match);
      if (tick >= DEPLOY_DELAY_TICKS) assert(mirror(guard.pos) > mirror(shooter.pos), `${id} led the guard into combat`);
      shot ??= match.effects.find(effect => effect.source === shooter && effect.target === enemy);
    }
    assert(shot, `${id} never attacked from behind the guard`);
    const distance = boardDistance({ pos: shot.sourceDepth, lateral: shot.sourceLateral }, enemy);
    assert(distance <= shooter.card.range && distance > guard.card.range);
  }
});

test("a pressured shooter takes a backward step during recovery and keeps attacking", () => {
  const { match, squad: [shooter], place } = abilityArena("rail-sniper");
  shooter.pos = .3;
  const enemy = place(1, "bulk-hauler", .355);
  enemy.hp = enemy.maxHp = 2000;
  ticks(match, DEPLOY_DELAY_TICKS);
  const initialGap = boardDistance(shooter, enemy);
  landShot(match, shooter);
  assert.equal(enemy.hp, enemy.maxHp - shooter.card.power - combatAbilities["rail-sniper"].bonus);
  const firstShot = shooter.lastStrike.tick;
  ticks(match, TICK_RATE);
  assert(shooter.pos < .3 && boardDistance(shooter, enemy) > initialGap);
  assert(.3 - shooter.pos <= TILE_DEPTH * .15);
  assert(boardDistance(shooter, enemy) < shooter.card.range);
  ticks(match, TICK_RATE);
  assert(shooter.lastStrike.tick > firstShot && shooter.lastStrike.target === enemy);
});

test("a shooter with room to fire holds position between shots", () => {
  const { match, squad: [shooter], place } = abilityArena("rail-sniper");
  shooter.pos = .3;
  const enemy = place(1, "bulk-hauler", .404);
  enemy.hp = enemy.maxHp = 2000;
  ticks(match, DEPLOY_DELAY_TICKS + TICK_RATE * 2);
  assert.equal(shooter.pos, .3);
  assert.equal(shooter.lastStrike.target, enemy);
  assert(shooter.lastStrike.tick > DEPLOY_DELAY_TICKS);
});

test("fighters deployed at the edge enter and leave the river on their bridge", () => {
  for (const team of [0, 1]) {
    const match = createMatch();
    assert(deploy(match, team, 0, { row: ROW_COUNT - 1, column: 0 }));
    const scout = match.units[0];
    for (const tower of match.sides[1 - team].towers) tower.ready = Infinity;
    for (let i = 0; i < 90; i++) {
      step(match);
      if (scout.pos > RIVER_BANK && scout.pos < 1 - RIVER_BANK) {
        assert(Math.abs(scout.lateral - laneCenter(0)) <= .16);
      }
    }
    assert(team === 0 ? scout.pos > 1 - RIVER_BANK : scout.pos < RIVER_BANK);
  }
});

function assertFighterSpacing(units) {
  for (const [index, unit] of units.entries()) {
    for (const other of units.slice(index + 1)) {
      for (const fraction of [0, .25, .5, .75, 1]) {
        const point = fighter => ({ pos: fighter.previousPos + (fighter.pos - fighter.previousPos) * fraction,
          lateral: fighter.previousLateral + (fighter.lateral - fighter.previousLateral) * fraction });
        assert(boardDistance(point(unit), point(other)) >= FIGHTER_SPACING - 1e-7,
          `Fighters ${unit.id} and ${other.id} overlap between ticks`);
      }
    }
  }
}

test("squads deployed repeatedly on one tile start separated and hold for half a second", () => {
  const { match } = abilityArena("tin-mites");
  match.units = [];
  const team = match.sides[0];
  for (let index = 0; index < 3; index++) {
    team.charge = 10;
    team.hand[0] = "tin-mites";
    assert(deploy(match, 0, 0, laneCell(0, ROW_COUNT - 1)));
  }
  assert.equal(match.units.length, 9);
  assertFighterSpacing(match.units);
  ticks(match, DEPLOY_DELAY_TICKS - 1);
  assert(match.units.every(unit => unit.pos === unit.startPos && unit.lateral === unit.startLateral));
});

test("melee fighters behind one another reach different sides of the same target", () => {
  const { match, place } = abilityArena("bolt-scout");
  match.units = [];
  const target = place(1, "bulk-hauler", .37);
  target.hp = target.maxHp = 5000;
  const fighters = Array.from({ length: 4 }, (_, index) => {
    const fighter = place(0, "bolt-scout", .306 - index * .032);
    fighter.card = byId["bolt-scout"];
    fighter.ready = DEPLOY_DELAY_TICKS;
    return fighter;
  });
  for (let tick = 0; tick < TICK_RATE * 6; tick++) {
    step(match);
    if (tick >= 1) assertFighterSpacing(match.units);
  }
  assert(fighters.every(fighter => fighter.lastStrike?.target === target));
  assert(fighters.some(fighter => fighter.lateral > target.lateral + .04));
  assert(fighters.some(fighter => fighter.lateral < target.lateral - .04));
  for (const fighter of fighters) {
    const [x, y] = project(fighter.lateral, fighter.pos);
    const [targetX, targetY] = project(target.lateral, target.pos);
    assert.equal(fighterHeading(fighter, undefined, 1, false), Math.atan2(targetY - y, targetX - x));
  }
});

test("a side attack faces the target even when the fighter just moved the other way", () => {
  const { match, squad: [scout], place } = abilityArena("bolt-scout");
  const target = place(1, "bulk-hauler", scout.pos);
  target.lateral = scout.lateral - .1;
  ticks(match, DEPLOY_DELAY_TICKS);
  const strike = match.effects.find(effect => effect.source === scout);
  assert.equal(strike?.target, target);
  scout.pos += .006;
  scout.lateral += .01;
  assert(Math.cos(fighterHeading(scout, strike, 1, true)) < -.99);
  target.lateral += .22;
  assert(Math.cos(fighterHeading(scout, undefined, 1, false)) > .9);
});

test("opposing siege groups pass each other without crowding the bridge or stepping into water", () => {
  for (const lane of [0, 1]) {
    const match = createMatch(defaultDeck, "training");
    for (const side of match.sides) for (const tower of side.towers) tower.ready = Infinity;
    for (const team of [0, 1]) {
      for (let index = 0; index < 4; index++) {
        match.sides[team].charge = 10;
        match.sides[team].hand[0] = "tug-runner";
        assert(deploy(match, team, 0, laneCell(lane, ROW_COUNT - 1)));
        match.units.at(-1).abilityUsed = true;
      }
    }
    for (let tick = 0; tick < TICK_RATE * 9; tick++) {
      step(match);
      assertFighterSpacing(match.units);
      for (const unit of match.units) if (unit.pos > RIVER_BANK && unit.pos < 1 - RIVER_BANK) {
        assert(Math.abs(unit.lateral - laneCenter(lane)) < .157);
      }
    }
    assert.equal(match.units.length, 8);
    assert(match.units.every(unit => unit.team === 0 ? unit.pos > .59 : unit.pos < .41),
      `Lane ${lane} has fighters held up on the bridge`);
  }
});

test("Hauler Shove cannot push a fighter through a blocker or off the bridge approach", () => {
  for (const blockedBy of ["fighter", "river", "nothing"]) {
    const { match, place } = abilityArena("bulk-hauler");
    match.units = [];
    const source = place(0, "bulk-hauler", .395);
    const target = place(1, "dock-guard", .429);
    source.ready = DEPLOY_DELAY_TICKS;
    source.abilityUsed = false;
    source.lateral = target.lateral = blockedBy === "river" ? -.85 : laneCenter(0);
    if (blockedBy === "fighter") {
      place(1, "rivet-hound", .463).lateral = target.lateral;
    }
    ticks(match, DEPLOY_DELAY_TICKS);
    assert(source.abilityUsed);
    const limit = blockedBy === "fighter" ? .463 - FIGHTER_SPACING
      : blockedBy === "river" ? RIVER_BANK : .429 + TILE_DEPTH * .3;
    assert(target.pos > .429 && target.pos <= limit + 1e-8);
    assertFighterSpacing(match.units);
  }
});

test("all fighters can use the 56 open deployment tiles, including the tiles directly in front of each sentry", () => {
  const spawnPoints = new Set();
  for (let row = 0; row < ROW_COUNT; row++) {
    for (let column = 0; column < COLUMN_COUNT; column++) {
      const cell = { row, column };
      if (!validCell(cell)) continue;
      const [lateral, depth] = cellCenter(cell);
      spawnPoints.add(project(lateral, depth).join(","));
    }
  }
  assert.equal(spawnPoints.size, 56);
  for (const lane of [0, 1]) {
    assert(validCell(laneCell(lane)));
    assert(cellCenter(laneCell(lane))[1] > createMatch().sides[0].towers[lane].pos);
  }
  for (const card of roster) {
    const deck = [card.id, ...defaultDeck.filter(id => id !== card.id).slice(0, 7)];
    for (let row = 0; row < ROW_COUNT; row++) {
      for (let column = 0; column < COLUMN_COUNT; column++) {
        const cell = { row, column };
        const [lateral, depth] = cellCenter(cell);
        const match = createMatch(deck);
        match.sides[0].charge = 10;
        assert.equal(deploy(match, 0, 0, cell), validCell(cell));
        if (!validCell(cell)) {
          assert.equal(match.units.length, 0);
          continue;
        }
        assert.equal(match.units.length, card.count ?? 1);
        assert(match.units.every(unit =>
          unit.lane === Number(column >= COLUMN_COUNT / 2) &&
          Math.abs(unit.pos - depth) < .02 && Math.abs(unit.lateral - lateral) < .09));
        assert.equal(match.sides[0].charge, 10 - card.cost);
        assert.equal(match.sides[0].hand[0], deck[4]);
        assert.equal(match.sides[0].queue.at(-1), card.id);
      }
    }
  }
});

test("invalid or unaffordable deployments preserve charge and hand", () => {
  const match = createMatch();
  assert(deploy(match, 0, 0));
  const side = match.sides[0];
  const before = [side.charge, side.hand.slice(), side.queue.slice()];
  assert(!deploy(match, 0, 3, laneCell(1)));
  assert(!deploy(match, 0, 0, { row: ROW_COUNT, column: 2 }));
  assert(!deploy(match, 0, 0, { row: 0, column: COLUMN_COUNT }));
  assert(!deploy(match, 0, 0, laneCell(0, 1)));
  assert(!deploy(match, 0, 0, { row: 0, column: 4 }));
  assert.deepEqual([side.charge, side.hand, side.queue], before);
  assert.equal(match.units.length, 1);
});

test("a sentry shoots a nearby enemy in its lane", () => {
  const match = createMatch();
  assert(deploy(match, 0, 0, laneCell(1)));
  const unit = match.units[0];
  unit.pos = .72;
  step(match);
  assert.equal(match.sides[1].towers[1].hp, 900);
  assert.equal(unit.hp, unit.maxHp - 38);
  assert.equal(match.effects[0].source, match.sides[1].towers[1]);
});

test("a sentry stays locked on its target until that fighter falls, even when a closer enemy arrives", () => {
  const match = createMatch();
  assert(deploy(match, 0, 0, laneCell(1)));
  assert(deploy(match, 0, 1, laneCell(1)));
  const [first, second] = match.units;
  const sentry = match.sides[1].towers[1];
  for (const unit of [first, second]) unit.card = { ...unit.card, speed: 0, power: 0 };
  first.pos = .7;
  second.pos = .3;
  step(match);
  assert.equal(match.effects.at(-1).target, first);
  assert.equal(sentry.lockId, first.id);
  // The second fighter steps right in front of the sentry; the sentry keeps firing at the first one.
  second.pos = .84;
  while (first.hp > 0) {
    step(match);
    if (first.hp > 0) assert.equal(sentry.lockId, first.id);
    assert(!match.effects.some(effect => effect.source === sentry && effect.target === second));
  }
  assert.equal(second.hp, second.maxHp);
  for (let tick = 0; tick < TICK_RATE * 2; tick++) step(match);
  assert.equal(sentry.lockId, second.id);
  assert(second.hp < second.maxHp);
});

test("both teams' sentries wait for ground and flying enemies to enter the first tile on their bank", () => {
  for (const team of [0, 1]) {
    for (const id of ["bolt-scout", "storm-drake"]) {
      const match = createMatch();
      match.sides[1 - team].hand[0] = id;
      assert(deploy(match, 1 - team, 0, laneCell(1)));
      const unit = match.units[0];
      const sentry = match.sides[team].towers[1];
      const depth = position => team === 0 ? position : 1 - position;
      unit.card = { ...unit.card, speed: 0 };
      if (unit.card.airborne) unit.lateral = .91;
      for (const position of [1 - RIVER_BANK - .001, BRIDGE_DEPTH, RIVER_BANK + .001, RIVER_BANK]) {
        unit.pos = depth(position);
        step(match);
        assert.equal(unit.hp, unit.maxHp);
        assert(!match.effects.some(effect => effect.source === sentry));
      }
      unit.pos = depth(RIVER_BANK - .001);
      step(match);
      assert.equal(unit.hp, unit.maxHp - 21);
      assert.equal(match.effects.at(-1).source, sentry);
    }
  }
});

test("return fire obeys the bank boundary even when a long-range projectile from the bridge hits a sentry", () => {
  const deck = ["rail-sniper", ...defaultDeck.filter(id => id !== "rail-sniper")];
  const match = createMatch(deck);
  assert(deploy(match, 0, 0));
  const sniper = match.units[0];
  const sentry = match.sides[1].towers[0];
  sniper.card = { ...sniper.card, range: .42, speed: 0 };
  sniper.pos = BRIDGE_DEPTH;
  ticks(match, DEPLOY_DELAY_TICKS - 1);
  assert.equal(sniper.hp, sniper.maxHp);
  step(match);
  assert.equal(sentry.hp, sentry.maxHp);
  assert.equal(sniper.hp, sniper.maxHp);
  landShot(match, sniper);
  assert.equal(sentry.hp, sentry.maxHp - sniper.card.power);
  assert.equal(sniper.hp, sniper.maxHp);
  assert(!match.effects.some(effect => effect.source === sentry));

  sniper.pos = 1 - RIVER_BANK + .001;
  sniper.ready = match.tick + 1;
  sentry.ready = Infinity;
  step(match);
  const secondShot = flyingShot(match, sniper);
  ticks(match, secondShot.lands - match.tick - 1);
  sentry.ready = match.tick + 1;
  step(match);
  assert.equal(sniper.hp, sniper.maxHp - 38);
  assert(match.effects.some(effect => effect.source === sentry && effect.target === sniper));
});

test("a core fires down an exposed lane and deals damage only when the fireball lands", () => {
  for (const team of [0, 1]) {
    const match = createMatch();
    const { core, towers } = match.sides[team];
    for (const tower of towers) tower.ready = Infinity;
    assert(deploy(match, 1 - team, 0, laneCell(0)));
    assert(deploy(match, 1 - team, 1, laneCell(1)));
    const [exposed, covered] = match.units;
    const direction = team === 0 ? 1 : -1;
    exposed.pos = core.pos + .23 * direction;
    covered.pos = core.pos + .08 * direction;

    const shots = () => match.effects.filter(effect => effect.source === core);
    step(match);
    assert.equal(shots().length, 0);
    towers[0].hp = 0;
    step(match);
    assert.equal(shots().length, 0);

    exposed.pos = core.pos + .1 * direction;
    step(match);
    assert.equal(shots().length, 1);
    const [shot] = shots();
    assert.equal(shot.target, exposed);
    assert.equal(shot.lands - shot.start, TICK_RATE / 2);
    assert.equal(exposed.hp, exposed.maxHp);
    assert.equal(covered.hp, covered.maxHp);
    ticks(match, shot.lands - match.tick - 1);
    assert.equal(exposed.hp, exposed.maxHp);
    exposed.lateral += .07;
    step(match);
    assert.equal(exposed.hp, exposed.maxHp - 44);
    assert.equal(shot.targetLateral, exposed.lateral);
    assert(match.impacts.some(impact => impact.target === exposed && impact.tick === shot.lands));
    step(match);
    assert.equal(exposed.hp, exposed.maxHp - 44);
    assert.equal(covered.hp, covered.maxHp);
  }
});

test("charge switches exactly from ×1 to ×2 and then ×3, with no boundary bonus", () => {
  const match = createMatch();
  const stages = [
    { phase: "regulation", multiplier: 1, seconds: REGULATION_SECONDS },
    { phase: "double", multiplier: 2, seconds: OVERTIME_SECONDS },
    { phase: "triple", multiplier: 3, seconds: OVERTIME_SECONDS },
  ];
  let chargeAtStart = 0;
  for (const { phase, multiplier, seconds } of stages) {
    assert.deepEqual(clock(match), { phase, multiplier, elapsedTicks: 0, remaining: seconds });
    assert.equal(chargeProgress(match), (chargeAtStart % CHARGE_INTERVAL_TICKS) / CHARGE_INTERVAL_TICKS);

    const stageTicks = seconds * TICK_RATE;
    // The final tick of each stage still earns charge at that stage's rate.
    for (let elapsedTicks = 1; elapsedTicks <= stageTicks; elapsedTicks++) {
      const elapsedCharge = chargeAtStart + elapsedTicks * multiplier;
      const earned = Math.floor(elapsedCharge / CHARGE_INTERVAL_TICKS)
        - Math.floor((elapsedCharge - multiplier) / CHARGE_INTERVAL_TICKS);
      match.sides[0].charge = 3;
      match.sides[1].charge = 5;
      step(match);
      assert.deepEqual(match.sides.map(side => side.charge), [3 + earned, 5 + earned], `tick ${match.tick}`);
    }
    chargeAtStart += stageTicks * multiplier;
  }
});

test("charge preview uses the same tick remainder as the actual ×3 grants", () => {
  const match = createMatch();
  const regulationTicks = REGULATION_SECONDS * TICK_RATE;
  const overtimeTicks = OVERTIME_SECONDS * TICK_RATE;
  const tripleStart = regulationTicks + overtimeTicks;
  const chargeAtStart = regulationTicks + 2 * overtimeTicks;
  ticks(match, tripleStart);

  const player = match.sides[0];
  for (let elapsedTicks = 0; elapsedTicks < overtimeTicks; elapsedTicks++) {
    const remainder = (chargeAtStart + elapsedTicks * 3) % CHARGE_INTERVAL_TICKS;
    const nextCharge = remainder + 3;
    assert.equal(chargeProgress(match), remainder / CHARGE_INTERVAL_TICKS, `tick ${match.tick}`);
    assert.equal(chargeProgress(match, 1), Math.min(1, nextCharge / CHARGE_INTERVAL_TICKS), `tick ${match.tick}`);
    player.charge = 0;
    step(match);
    assert.equal(player.charge, Math.floor(nextCharge / CHARGE_INTERVAL_TICKS), `tick ${match.tick}`);
  }
  assert.equal(chargeProgress(match), 0);
  assert.equal(clock(match).remaining, 0);
  step(match);
  assert.equal(match.tick, END_TICK);
});

test("timeout compares total health of side towers and allows a draw", () => {
  const match = createMatch();
  match.sides[0].towers[0].hp = 0;
  match.sides[0].core.hp = 1;
  match.sides[1].towers[0].hp = 300;
  match.sides[1].towers[1].hp = 300;
  ticks(match, END_TICK - 1);
  assert.equal(match.result, null);
  assert.equal(clock(match).phase, "triple");
  step(match);
  assert.deepEqual(match.result, { winner: 0, reason: "health" });

  const tie = createMatch();
  ticks(tie, END_TICK);
  assert.deepEqual(tie.result, { winner: null, reason: "health" });
});

test("core destruction ends all three stages, including the final tick", () => {
  const strikeCore = (match, target, lane) => {
    const side = match.sides[target];
    side.towers[lane].hp = 0;
    side.core.hp = 1;
    deploy(match, 1 - target, 0, laneCell(lane));
    Object.assign(match.units.at(-1), { pos: side.core.pos, lateral: side.core.lateral });
  };
  const double = REGULATION_SECONDS * TICK_RATE;
  const triple = (REGULATION_SECONDS + OVERTIME_SECONDS) * TICK_RATE;
  for (const elapsed of [0, double + 10, triple + 10, END_TICK - DEPLOY_DELAY_TICKS]) {
    const match = createMatch();
    ticks(match, elapsed);
    strikeCore(match, 1, 0);
    ticks(match, DEPLOY_DELAY_TICKS);
    assert.deepEqual(match.result, { winner: 0, reason: "core" });
    assert(!deploy(match, 0, 0));
  }
  const tie = createMatch();
  strikeCore(tie, 0, 0);
  strikeCore(tie, 1, 1);
  ticks(tie, DEPLOY_DELAY_TICKS);
  assert.deepEqual(tie.result, { winner: null, reason: "core" });
});

test("the existing opponent deploys and can finish a match", () => {
  const match = createMatch();
  const updateOpponent = createOpponent(() => .4);
  while (!match.result) {
    step(match);
    updateOpponent(match);
  }
  assert(match.nextId > 0);
  assert.deepEqual(match.result, { winner: 1, reason: "core" });
});

test("difficulty selection accepts only supported values and all bots use legal decks", () => {
  assert.equal(readDifficulty("easy"), "easy");
  assert.equal(readDifficulty("hard"), "hard");
  assert.equal(readDifficulty(null), "normal");
  assert.equal(readDifficulty("constructor"), "normal");
  for (const difficulty of ["easy", "normal", "hard"]) {
    const deck = opponentDeck(difficulty);
    assert(validDeck(deck));
    assert(deck.includes("storm-drake"));
    assert(deck.filter(id => byId[id] && !byId[id].airborne && projectileWeapon(byId[id].id)).length >= 2);
  }
  assert(opponentDeck("hard").includes("patch-crew"));
});

test("the three bots enter the fight at different times under equal rules", () => {
  const firstDeployments = ["easy", "normal", "hard"].map(difficulty => {
    const match = createMatch(defaultDeck, "duel", opponentDeck(difficulty));
    const act = createOpponent(() => .4, difficulty);
    while (!match.sides[1].stats.deployments && match.tick < 6 * TICK_RATE) {
      step(match);
      act(match);
    }
    assert.equal(match.sides[1].stats.deployments, 1);
    assert(match.sides[1].charge < match.sides[0].charge);
    return match.tick;
  });
  assert(firstDeployments[0] > firstDeployments[1] && firstDeployments[1] > firstDeployments[2]);
});

test("each bot cycles to its own dragon and it fires a moving projectile", () => {
  for (const difficulty of ["easy", "normal", "hard"]) {
    const match = createMatch(defaultDeck, "duel", opponentDeck(difficulty));
    const act = createOpponent(() => .4, difficulty);
    let dragon;
    while (!match.result && match.tick < 35 * TICK_RATE) {
      step(match);
      act(match);
      dragon ??= match.units.find(unit => unit.team === 1 && unit.card.airborne);
      if (dragon && match.effects.some(effect => effect.source === dragon && effect.lands > match.tick)) break;
    }
    assert(dragon, `${difficulty} deploys Storm Drake`);
    assert(dragon.pos < dragon.startPos);
    assert(flyingShot(match, dragon).lands > match.tick);
  }
});

test("Hard sends its dragon toward the safer lane and holds a shooter to intercept the player's dragon", () => {
  const airDeck = ["storm-drake", "rail-sniper", ...defaultDeck.filter(id => id !== "rail-sniper")].slice(0, 8);
  const match = createMatch(airDeck, "duel", opponentDeck("hard"));
  const [player, rival] = match.sides;
  [rival.queue[0], rival.queue[1]] = [rival.queue[1], rival.queue[0]];
  player.charge = 10;
  assert(deploy(match, 0, 1, laneCell(0, 0)));
  rival.charge = 8;
  match.tick = 2 * TICK_RATE;
  const act = createOpponent(() => .4, "hard");
  act(match);
  const botDragon = match.units.at(-1);
  assert.equal(botDragon.card.id, "storm-drake");
  assert.equal(botDragon.lane, 1);
  assert(rival.hand.includes("rail-sniper"));

  assert(deploy(match, 0, 0, laneCell(0)));
  const playerDragon = match.units.at(-1);
  while (match.tick < 9 * TICK_RATE && !match.effects.some(effect =>
    effect.target === playerDragon && effect.source.kind === "unit" && effect.source.team === 1 && effect.lands > match.tick)) {
    step(match);
    act(match);
  }
  const shot = match.effects.find(effect => effect.target === playerDragon && effect.source.kind === "unit" && effect.source.team === 1);
  assert(shot, "A ground shooter launched at the dragon in the other lane");
  assert.equal(shot.source.card.id, "rail-sniper");
  assert.equal(shot.source.lane, playerDragon.lane);
  const hp = playerDragon.hp;
  ticks(match, shot.lands - match.tick);
  assert(playerDragon.hp < hp);
});

test("Hard rebuilds the charge reserve for its last shooter after seeing the player's dragon", () => {
  const match = createMatch(["storm-drake", ...defaultDeck.slice(0, 7)], "duel", opponentDeck("hard"));
  const rival = match.sides[1];
  const act = createOpponent(() => .4, "hard");
  assert(deploy(match, 0, 0, laneCell(0)));
  act(match);
  match.units.length = 0;
  rival.charge = 5;
  match.tick = 2 * TICK_RATE;
  act(match);
  assert.equal(rival.stats.deployments, 0);
  assert(rival.hand.includes("rail-sniper"));

  rival.charge = 8;
  ticks(match, TICK_RATE);
  act(match);
  assert.equal(rival.stats.deployments, 1);
  assert(rival.hand.some(id => id === "rail-sniper" || id === "cinder-sprayer"));
  assert(rival.charge >= 4);
});

test("Hard counters a squad in its lane and plays a healer next to a wounded ally", () => {
  const match = createMatch();
  match.sides[0].hand[0] = "tin-mites";
  assert(deploy(match, 0, 0, laneCell(1)));
  for (const unit of match.units) unit.pos = .72;
  match.tick = 2 * TICK_RATE;
  createOpponent(() => .4, "hard")(match);
  assert.equal(match.units.at(-1).card.id, "cinder-sprayer");
  assert.equal(match.units.at(-1).lane, 1);

  const support = createMatch(defaultDeck, "duel", opponentDeck("hard"));
  assert(deploy(support, 1, 0, laneCell(0)));
  const guard = support.units[0];
  guard.hp -= 80;
  support.tick = 2 * TICK_RATE;
  support.sides[1].charge = 4;
  createOpponent(() => .4, "hard")(support);
  assert.equal(support.units.at(-1).card.id, "patch-crew");
  assert.equal(support.units.at(-1).lane, guard.lane);
});

test("Hard uses a fast melee squad to close on a sniper and heavy damage against a tank", () => {
  for (const [threat, expected] of [["rail-sniper", "spark-twins"], ["bulk-hauler", "coil-striker"]]) {
    const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
    match.tick = 2 * TICK_RATE;
    match.sides[0].charge = 10;
    match.sides[0].hand[0] = threat;
    match.sides[1].hand = ["dock-guard", "spark-twins", "rail-sniper", "coil-striker"];
    assert(deploy(match, 0, 0, laneCell(0)));
    match.units[0].pos = .68;
    createOpponent(() => .4, "hard")(match);
    assert.equal(match.units.at(-1).card.id, expected);
    assert.equal(match.units.at(-1).lane, 0);
  }
});

test("Hard sends a shooter for flying attackers instead of relying on nearby melee or Frost Ring", () => {
  const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
  const [player, rival] = match.sides;
  player.charge = rival.charge = 10;
  player.hand[0] = player.hand[1] = "storm-drake";
  assert(deploy(match, 1, 0, laneCell(1)));
  rival.hand = ["dock-guard", "rail-sniper", "frost-ring", "coil-striker"];
  assert(deploy(match, 0, 0, laneCell(1)));
  assert(deploy(match, 0, 1, laneCell(1)));
  const [guard, first, second] = match.units;
  guard.pos = .84;
  first.pos = .84;
  second.pos = .88;
  match.tick = 2 * TICK_RATE;
  createOpponent(() => .4, "hard")(match);
  assert.equal(match.units.at(-1).card.id, "rail-sniper");
  assert.equal(match.units.at(-1).lane, 1);
  assert.equal(match.spellCasts.length, 0);
});

test("Hard reassesses both lanes after the first defender covers one of two pushes", () => {
  const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
  match.sides[0].charge = match.sides[1].charge = 10;
  match.sides[0].hand[0] = match.sides[0].hand[1] = "tug-runner";
  assert(deploy(match, 0, 0, laneCell(0)));
  assert(deploy(match, 0, 1, laneCell(1)));
  match.units[0].pos = .67;
  match.units[1].pos = .71;
  match.tick = 2 * TICK_RATE;
  const act = createOpponent(() => .4, "hard");
  act(match);
  assert.equal(match.units.at(-1).lane, 1);
  match.tick += 2 * TICK_RATE;
  act(match);
  assert.equal(match.sides[1].stats.deployments, 2);
  assert.equal(match.units.at(-1).lane, 0);
  assert(match.sides[1].charge >= 0);
});

test("Hard prioritizes a threatened exposed core over an intact tower", () => {
  const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
  match.sides[0].charge = 10;
  match.sides[0].hand[0] = "drill-crawler";
  match.sides[0].hand[1] = "tug-runner";
  assert(deploy(match, 0, 0, laneCell(0)));
  assert(deploy(match, 0, 1, laneCell(1)));
  match.units[0].pos = .66;
  match.units[1].pos = .86;
  match.sides[1].towers[1].hp = 0;
  match.sides[1].core.hp = 180;
  match.tick = 2 * TICK_RATE;
  createOpponent(() => .4, "hard")(match);
  const defender = match.units.at(-1);
  assert.equal(defender.team, 1);
  assert.equal(defender.lane, 1);
  assert(defender.startPos > .9);
});

test("Hard lands Ember Comet on the exposed lane and slows a second push with Frost Ring", () => {
  const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
  const [player, rival] = match.sides;
  player.charge = rival.charge = 10;
  player.hand[0] = "tin-mites";
  player.hand[1] = "spark-twins";
  rival.hand = ["ember-comet", "frost-ring", "coil-striker", "patch-crew"];
  assert(deploy(match, 0, 0, laneCell(1)));
  assert(deploy(match, 0, 1, laneCell(0)));
  for (const side of match.sides) {
    for (const tower of side.towers) tower.ready = Infinity;
    side.core.ready = Infinity;
  }
  rival.towers[1].hp = 0;
  rival.core.hp = 180;
  for (const unit of match.units) {
    const pos = (unit.lane === 1 ? .91 : .69) + .022 * (unit.id % 3);
    Object.assign(unit, { pos, lateral: laneCenter(unit.lane) * .8, ready: Infinity, card: { ...unit.card, speed: 0 } });
  }
  const firstReplacement = rival.queue[0];
  match.tick = 2 * TICK_RATE;
  const act = createOpponent(() => .4, "hard");
  act(match);
  const [comet] = match.spellCasts;
  assert.equal(comet.card.id, "ember-comet");
  assert.equal(comet.team, 1);
  assert(comet.lateral > 0);
  assert.equal(rival.charge, 6);
  assert.equal(rival.hand[0], firstReplacement);
  ticks(match, comet.lands - match.tick);
  assert.equal(match.units.length, 2);
  assert(match.units.every(unit => unit.lane === 0 && unit.hp === unit.maxHp));

  ticks(match, TICK_RATE);
  act(match);
  const frost = match.spellCasts.at(-1);
  assert.equal(frost.card.id, "frost-ring");
  assert(frost.lateral < 0);
  ticks(match, frost.lands - match.tick);
  assert(match.units.every(unit => unit.hp === unit.maxHp - frost.card.damage && unit.snaredUntil > match.tick));
  assert.equal(rival.stats.chargeSpent, 7);
});

test("Hard leads a moving squad and saves a spell when only one fighter would be hit", () => {
  for (const count of [1, 2]) {
    const match = createMatch(defaultDeck, "duel", opponentDeck("hard"));
    match.sides[0].hand[0] = "spark-twins";
    match.sides[1].hand[0] = "ember-comet";
    assert(deploy(match, 0, 0, laneCell(0)));
    match.units.length = count;
    for (const [index, unit] of match.units.entries()) {
      const pos = .54 + index * .005;
      const lateral = laneCenter(0) + index * .05;
      Object.assign(unit, { pos, previousPos: pos - .0046, lateral, previousLateral: lateral });
    }
    match.tick = 2 * TICK_RATE;
    createOpponent(() => .4, "hard")(match);
    if (count === 1) {
      assert.equal(match.spellCasts.length, 0);
      continue;
    }
    const [cast] = match.spellCasts;
    assert.equal(cast.card.id, "ember-comet");
    assert(cast.pos > .56 && cast.lateral < 0);
  }
});

test("Easy and Normal both cast their own spell on a cluster near a sentry", () => {
  for (const [difficulty, spell] of [["easy", "frost-ring"], ["normal", "ember-comet"]]) {
    const match = createMatch(defaultDeck, "duel", opponentDeck(difficulty));
    match.sides[0].hand[0] = "tin-mites";
    match.sides[1].hand[0] = spell;
    assert(deploy(match, 0, 0, laneCell(1)));
    for (const unit of match.units) unit.pos = .76;
    match.tick = 5 * TICK_RATE;
    createOpponent(() => .4, difficulty)(match);
    const [cast] = match.spellCasts;
    assert.equal(cast.card.id, spell);
    assert.equal(cast.team, 1);
    assert(cast.lateral > 0);
  }
});

test("match statistics count successful cards, their charge cost, and actual structure damage", () => {
  const match = createMatch();
  match.sides[1].towers[0].hp = 0;
  match.sides[1].core.hp = 7;
  assert(deploy(match, 0, 0));
  const scout = match.units[0];
  scout.pos = match.sides[1].core.pos;
  scout.lateral = match.sides[1].core.lateral;
  ticks(match, DEPLOY_DELAY_TICKS);
  assert.equal(match.result.winner, 0);
  assert(!deploy(match, 0, 1));
  assert.deepEqual(match.sides[0].stats, { deployments: 1, chargeSpent: 2, abilities: 0, structureDamage: 7 });
  assert.deepEqual(match.sides[1].stats, { deployments: 0, chargeSpent: 0, abilities: 0, structureDamage: 0 });
});

test("effect and damage anchors retain their positions when fighters move after the hit", () => {
  const { match, squad: [shooter], place } = abilityArena("cinder-sprayer");
  const primary = place(1, "dock-guard", .53);
  const secondary = place(1, "rivet-hound", .58);
  ticks(match, DEPLOY_DELAY_TICKS);
  const shot = landShot(match, shooter);
  const impact = match.impacts.find(hit => hit.target === primary);
  shooter.pos = .38;
  primary.pos = .73;
  secondary.pos = .76;
  shooter.lateral = -.7;
  primary.lateral = -.3;
  secondary.lateral = -.9;
  assert.equal(shot.sourceDepth, .45);
  assert.equal(shot.targetDepth, .53);
  assert.equal(shot.secondary[0].depth, .58);
  assert.equal(impact.depth, .53);
  assert.equal(shot.sourceLateral, laneCenter(0));
  assert.equal(shot.targetLateral, laneCenter(0));
  assert.equal(shot.secondary[0].lateral, laneCenter(0));
  assert.equal(impact.lateral, laneCenter(0));
  assert.equal(match.sides[0].stats.abilities, 1);
});
