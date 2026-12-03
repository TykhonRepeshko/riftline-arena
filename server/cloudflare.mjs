import { DurableObject } from "cloudflare:workers";
import { createDuelApi, duelResponse } from "./duel-api.mjs";
import { createDuelRooms } from "./duel-rooms.mjs";

function limitRequests() {
  const clients = new Map();
  let sweepAt = 0;
  return (ip, creating) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [ip, entry] of clients) if (now >= entry.seen + 60_000) clients.delete(ip);
      sweepAt = now + 60_000;
    }
    let client = clients.get(ip);
    if (!client) {
      if (clients.size >= 4096) return false;
      client = { seen: now, burstUntil: 0, requests: 0, inviteUntil: 0, invites: 0 };
      clients.set(ip, client);
    }
    client.seen = now;
    if (now >= client.burstUntil) {
      client.burstUntil = now + 10_000;
      client.requests = 0;
    }
    if (++client.requests > 300) return false;
    if (!creating) return true;
    if (now >= client.inviteUntil) {
      client.inviteUntil = now + 60_000;
      client.invites = 0;
    }
    return ++client.invites <= 6;
  };
}

export class DuelLobby extends DurableObject {
  #handle = createDuelApi(createDuelRooms(), { allow: limitRequests() });

  fetch(request) {
    return this.#handle(request, request.headers.get("cf-connecting-ip") ?? "local");
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/duels" || url.pathname.startsWith("/api/duels/")) {
      return env.DUELS.getByName("public-lobby").fetch(request);
    }
    return duelResponse({ error: "Unknown endpoint." }, 404);
  },
};
