import { DuelError } from "./duel-rooms.mjs";

const root = "/api/duels";
const routePattern = /^\/api\/duels\/([a-f0-9]{24})(?:\/(join|state|move))?$/;
const routeMethods = { join: "POST", state: "GET", move: "POST" };
const bodyLimit = 4096;

export function duelResponse(value, status = 200, headers = {}) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

async function readBody(request) {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new DuelError(415, "Expected a JSON request.");
  if (Number(request.headers.get("content-length")) > bodyLimit) throw new DuelError(413, "This request is too large.");
  if (!request.body) throw new DuelError(400, "Invalid request.");
  const reader = request.body.getReader();
  const body = new Uint8Array(bodyLimit);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.byteLength > bodyLimit) {
      void reader.cancel().catch(() => {});
      throw new DuelError(413, "This request is too large.");
    }
    body.set(value, length);
    length += value.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(body.subarray(0, length)));
  } catch {
    throw new DuelError(400, "Invalid request.");
  }
}

export function createDuelApi(rooms, { inviteOrigin = "", allow = () => true } = {}) {
  return async (request, source) => {
    const { pathname, origin } = new URL(request.url);
    const route = routePattern.exec(pathname);
    const creating = request.method === "POST" && pathname === root;
    if (!creating && (!route || request.method !== (routeMethods[route[2]] ?? "DELETE"))) {
      return duelResponse({ error: "Unknown duel endpoint." }, 404);
    }
    const requestOrigin = request.headers.get("origin");
    if ((requestOrigin !== null && requestOrigin !== origin) || request.headers.get("sec-fetch-site") === "cross-site") {
      return duelResponse({ error: "Open the invite on the Riftline Arena site." }, 403);
    }
    if (!allow(source, creating)) {
      return duelResponse({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": creating ? "60" : "10" });
    }
    try {
      if (creating) return duelResponse({ ...rooms.create((await readBody(request))?.deck, source), inviteOrigin }, 201);
      const [, id, action] = route;
      if (action === "join") return duelResponse(rooms.join(id, (await readBody(request))?.deck));
      const token = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get("authorization") ?? "")?.[1];
      if (!token) throw new DuelError(401, "This tab no longer has access to the duel.");
      if (!action) {
        rooms.cancel(id, token);
        return duelResponse({ cancelled: true });
      }
      return duelResponse(action === "state" ? rooms.read(id, token) : rooms.play(id, token, await readBody(request)));
    } catch (error) {
      if (error instanceof DuelError) return duelResponse({ error: error.message }, error.status);
      console.error(error);
      return duelResponse({ error: "The duel server could not complete that request." }, 500);
    }
  };
}
