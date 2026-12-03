import { cardById } from "../src/cards.ts";
import { duelCell, encodeDuelFrame } from "../src/duel-frame.ts";
import { createMatch, deploy, step, validDeck } from "../src/match.ts";
import { TICK_RATE } from "../src/match-timing.ts";

const roomLifetime = 10 * 60 * 1000;
const randomKey = size => [...crypto.getRandomValues(new Uint8Array(size))]
  .map(byte => byte.toString(16).padStart(2, "0")).join("");

export class DuelError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createDuelRooms({ now = Date.now, random = Math.random } = {}) {
  const rooms = new Map();

  function getRoom(id) {
    const room = rooms.get(id);
    if (!room || now() >= room.expires) {
      rooms.delete(id);
      throw new DuelError(404, "This invite has expired. Ask your friend for a new link.");
    }
    return room;
  }

  function player(room, token) {
    const team = typeof token === "string" && token ? room.tokens.indexOf(token) : -1;
    if (team < 0) throw new DuelError(401, "This tab no longer has access to the duel.");
    return team;
  }

  function create(deck, source) {
    if (!validDeck(deck)) throw new DuelError(400, "Equip a valid eight-card deck first.");
    const time = now();
    let waiting = 0;
    for (const [id, room] of rooms) {
      if (time >= room.expires) rooms.delete(id);
      else if (!room.match && room.source === source) waiting++;
    }
    if (waiting >= 3) throw new DuelError(429, "Too many open invites from this network. Wait or cancel one.");
    if (rooms.size >= 24) throw new DuelError(503, "All rooms are in use. Try again shortly.");
    const room = randomKey(12);
    const token = randomKey(24);
    rooms.set(room, { source, tokens: [token], hostDeck: [...deck], expires: time + roomLifetime, revision: 0 });
    return { room, token };
  }

  function join(id, deck) {
    if (!validDeck(deck)) throw new DuelError(400, "Equip a valid eight-card deck first.");
    const room = getRoom(id);
    if (room.match) throw new DuelError(409, "This room already has two players.");
    const token = randomKey(24);
    room.match = createMatch(room.hostDeck, "duel", deck, random);
    room.tokens.push(token);
    room.started = now();
    room.expires = room.started + roomLifetime;
    room.revision++;
    return { room: id, token };
  }

  function cancel(id, token) {
    const room = getRoom(id);
    if (player(room, token) !== 0) throw new DuelError(403, "Only the host can cancel an invite.");
    if (room.match) throw new DuelError(409, "This duel has already started.");
    rooms.delete(id);
  }

  function state(room, team) {
    const { match, revision } = room;
    if (!match) return { phase: "waiting", revision };
    return { phase: "battle", revision, frame: encodeDuelFrame(match, team) };
  }

  function read(id, token) {
    const room = getRoom(id);
    const team = player(room, token);
    advance(room);
    return state(room, team);
  }

  function play(id, token, body) {
    const room = getRoom(id);
    const team = player(room, token);
    advance(room);
    const { match } = room;
    if (!match || match.result) throw new DuelError(409, "This duel is not active.");
    const { slot, card, cell } = body ?? {};
    const actual = Number.isInteger(slot) ? match.sides[team].hand[slot] : undefined;
    if (!actual || actual !== card || !cell || !Number.isInteger(cell.row) || !Number.isInteger(cell.column)
      || !deploy(match, team, slot, duelCell(cell, team, cardById[actual].type === "spell"))) {
      throw new DuelError(422, "That move is no longer available. Choose a card or tile again.");
    }
    room.revision++;
    return state(room, team);
  }

  // Both polling and moves use the same wall clock, including after a reconnect.
  function advance(room) {
    const { match } = room;
    if (!match || match.result) return;
    const target = Math.floor((now() - room.started) * TICK_RATE / 1000);
    while (match.tick < target && !match.result) {
      step(match);
      room.revision++;
    }
  }

  return { create, join, cancel, read, play };
}
