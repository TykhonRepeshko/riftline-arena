import { createServer } from "node:http";
import { isIP } from "node:net";
import { Readable } from "node:stream";
import { createDuelApi } from "./duel-api.mjs";
import { createDuelRooms } from "./duel-rooms.mjs";

const handle = createDuelApi(createDuelRooms(), { inviteOrigin: process.env.RIFTLINE_INVITE_ORIGIN || "" });
const trustProxy = process.env.RIFTLINE_TRUST_PROXY === "1";

const server = createServer({ headersTimeout: 10_000, requestTimeout: 10_000 }, async (request, response) => {
  try {
    const origin = `http://${request.headers.host}`;
    const url = new URL(request.url, origin);
    const forwarded = request.headers["x-real-ip"];
    const source = trustProxy && typeof forwarded === "string" && isIP(forwarded)
      ? forwarded : request.socket.remoteAddress;
    const result = await handle(new Request(url, {
      method: request.method, headers: request.headers,
      ...(request.method === "POST" && { body: Readable.toWeb(request), duplex: "half" }),
    }), source);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(await result.text());
  } catch {
    response.writeHead(400).end();
  }
});

server.listen(3000, "0.0.0.0");
