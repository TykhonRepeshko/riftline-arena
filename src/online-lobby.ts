import type { DeploymentCell } from "./board.ts";
import type { DuelFrame } from "./duel-frame.ts";
import { element } from "./game-dom.ts";

export interface OnlineBattle { phase: "battle"; revision: number; frame: DuelFrame }
export type OnlineMove = (slot: number, card: string, cell: DeploymentCell) => Promise<void>;
type RoomState = OnlineBattle | { phase: "waiting"; revision: number };
type Session = { room: string; token: string; inviteOrigin?: string; waitingHost?: boolean };

const sessionKey = "riftline-arena.guest-duel.v1";
const roomId = /^[a-f0-9]{24}$/;
const playerKey = /^[a-f0-9]{48}$/;
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);

class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function requestedDuel(): string | null {
  return new URLSearchParams(location.search).get("duel");
}

function readSession(): Session | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null") as Session | null;
    if (saved && roomId.test(saved.room) && playerKey.test(saved.token)) return saved;
  } catch { /* An active connection can still run when browser storage is unavailable. */ }
}

function storeSession(session?: Session): void {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch { /* Refresh recovery depends on session storage. */ }
}

async function request<T>(path: string, body?: unknown, session?: Session): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/duels${path}`, {
      method: body === undefined ? "GET" : "POST", cache: "no-store", signal: AbortSignal.timeout(5000),
      headers: { ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(session && { Authorization: `Bearer ${session.token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, "Could not reach the duel server.");
  }
  const data = await response.json().catch(() => undefined);
  if (!response.ok || !data) throw new RequestError(response.status, data?.error ?? "The duel server is unavailable.");
  return data as T;
}

function inviteUrl(session: Session): URL {
  const url = new URL(location.href);
  const share = loopback.has(url.hostname) && session.inviteOrigin ? new URL(session.inviteOrigin) : url;
  share.search = "";
  share.hash = "";
  share.searchParams.set("duel", session.room);
  return share;
}

export function connectOnlineLobby(callbacks: {
  deck: () => readonly string[];
  start: (state: OnlineBattle, move: OnlineMove) => void;
  update: (state: OnlineBattle) => void;
  connection: (message: string) => void;
}) {
  const create = element<HTMLButtonElement>("create-invite");
  const join = element<HTMLButtonElement>("join-duel");
  const share = element("invite-share");
  const link = element<HTMLInputElement>("invite-link");
  const status = element("online-room-status");
  const picker = element<HTMLFieldSetElement>("online-deck-picker");
  // Each player picks a deck before entering the room; once seated, the choice is locked.
  function lockDeck(locked: boolean): void {
    picker.hidden = locked;
  }
  let session = readSession();
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stop(): void {
    generation++;
    clearTimeout(timer);
  }

  function leave(): void {
    stop();
    if (session?.waitingHost) {
      void fetch(`/api/duels/${session.room}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    session = undefined;
    storeSession();
    if (requestedDuel() !== null) {
      const url = new URL(location.href);
      url.searchParams.delete("duel");
      history.replaceState(null, "", url);
    }
  }

  function controls(): void {
    const invite = requestedDuel();
    create.hidden = invite !== null;
    join.hidden = invite === null || !roomId.test(invite);
    create.disabled = join.disabled = false;
    share.hidden = true;
    element("online-intro").textContent = invite === null
      ? "Create a private duel and send the link to your friend."
      : "You’ve been invited to a 1v1 duel.";
    element("online-deck-note").textContent = invite === null
      ? "Your friend picks their own deck when they open the invite."
      : "Your friend has already picked theirs.";
    lockDeck(false);
    picker.disabled = false;
    status.textContent = invite !== null && !roomId.test(invite) ? "This invite link is invalid." : "";
  }

  function listen(current: Session): void {
    const id = ++generation;
    let revision = -1;
    let started = false;
    let finished = false;
    const path = `/${current.room}`;

    function receive(state: RoomState): void {
      if (id !== generation || finished || state.revision <= revision) return;
      revision = state.revision;
      // Only a host can receive a waiting state because joining starts the battle.
      const waitingHost = state.phase === "waiting";
      if (waitingHost !== Boolean(current.waitingHost)) {
        current.waitingHost = waitingHost;
        storeSession(current);
      }
      if (state.phase === "waiting") {
        const url = inviteUrl(current);
        link.value = url.href;
        element("invite-network-note").hidden = !loopback.has(url.hostname);
        share.hidden = false;
        status.textContent = "Waiting for your friend to join…";
        return;
      }
      finished = Boolean(state.frame.result);
      if (finished) clearTimeout(timer);
      if (!started) {
        started = true;
        callbacks.start(state, async (slot, card, cell) => {
          const result = await request<RoomState>(`${path}/move`, { slot, card, cell }, current);
          receive(result);
        });
      } else callbacks.update(state);
    }

    async function poll(): Promise<void> {
      let delay = started ? 95 : 300;
      try {
        const state = await request<RoomState>(`${path}/state`, undefined, current);
        if (id !== generation) return;
        if (started) callbacks.connection("");
        receive(state);
      } catch (error) {
        if (id !== generation) return;
        if (error instanceof RequestError && (error.status === 401 || error.status === 404)) {
          session = undefined;
          storeSession();
          if (started) callbacks.connection(error.message);
          else {
            controls();
            status.textContent = error.message;
          }
          return;
        }
        delay = 800;
        if (started) callbacks.connection("Reconnecting…");
        else status.textContent = "Reconnecting to the duel server…";
      }
      if (!finished && id === generation) timer = setTimeout(poll, delay);
    }

    void poll();
  }

  function open(): void {
    stop();
    controls();
    const invite = requestedDuel();
    if (session && (!invite || session.room === invite)) {
      create.hidden = join.hidden = true;
      lockDeck(true);
      status.textContent = "Connecting to your room…";
      listen(session);
    }
  }

  async function connect(path: string): Promise<void> {
    const id = ++generation;
    create.disabled = join.disabled = true;
    picker.disabled = true;
    status.textContent = "Connecting…";
    try {
      const next = await request<Session>(path, { deck: callbacks.deck() });
      if (id !== generation) return;
      session = next;
      if (path === "") next.waitingHost = true;
      storeSession(next);
      create.hidden = join.hidden = true;
      lockDeck(true);
      listen(next);
    } catch (error) {
      if (id !== generation) return;
      status.textContent = error instanceof Error ? error.message : "Could not connect.";
      create.disabled = join.disabled = false;
      picker.disabled = false;
    }
  }

  create.addEventListener("click", () => { void connect(""); });
  join.addEventListener("click", () => {
    const invite = requestedDuel();
    if (invite && roomId.test(invite)) void connect(`/${invite}/join`);
  });
  element("copy-invite").addEventListener("click", async () => {
    link.focus();
    link.select();
    try {
      await navigator.clipboard.writeText(link.value);
      status.textContent = "Invite copied. Waiting for your friend to join…";
    } catch {
      status.textContent = "The link is selected. Press Ctrl+C to copy it.";
    }
  });
  return { open, stop, leave };
}
