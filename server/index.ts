// The game's server, on Cloudflare. One link serves both the game itself (the built files in dist/) and
// everything under /api/:
//   GET  /api/config  which sign-in methods are on
//   POST /api/signin  trades a Google sign-in (or a test name, while developing) for a session
//   GET  /api/save    the signed-in player's saved game (null for a new player)
//   PUT  /api/save    saves it
//   GET  /api/world   the live connection: nearby players, battle questions, and battle moves
// Saves and live players all live in one Durable Object, "campus": a single always-consistent place
// that every player's game talks to.
import { DurableObject } from "cloudflare:workers";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  areNearby,
  cleanName,
  cleanPlace,
  MAX_MESSAGE_BYTES,
  type OtherPlayer,
  type PlayerPlace,
  type ToGame,
  type ToServer,
} from "../src/onlineProtocol";
import { cleanSave, createSession, readSession } from "./accounts";

interface Env {
  ASSETS: Fetcher;
  CAMPUS: DurableObjectNamespace<Campus>;
  // From Google Cloud; not a secret (every visitor's browser sees it).
  GOOGLE_CLIENT_ID?: string;
  // Signs sessions. A secret: set with `wrangler secret put SESSION_SECRET`, or in .dev.vars locally.
  SESSION_SECRET: string;
  // "true" only on the laptop (.dev.vars): lets made-up test players sign in without Google.
  TEST_SIGN_IN?: string;
}

const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

// The account a request's session belongs to, from the Authorization header (or ?session= for the live
// connection, since browsers can't add headers to those).
async function accountOf(request: Request, env: Env): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : (new URL(request.url).searchParams.get("session") ?? "");
  const session = await readSession(token, env.SESSION_SECRET);
  return session?.accountId ?? null;
}

async function signIn(request: Request, env: Env): Promise<Response> {
  let body: { credential?: unknown; testName?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Sign-in request wasn't readable." }, 400);
  }
  if (typeof body.credential === "string" && env.GOOGLE_CLIENT_ID) {
    try {
      const { payload } = await jwtVerify(body.credential, GOOGLE_KEYS, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: env.GOOGLE_CLIENT_ID,
      });
      if (typeof payload.sub !== "string") {
        throw new Error("No account ID");
      }
      const firstName = cleanName(payload.given_name) || cleanName(payload.name) || "Explorer";
      return json({ session: await createSession(`google:${payload.sub}`, env.SESSION_SECRET), suggestedName: firstName });
    } catch {
      return json({ error: "Google sign-in didn't go through. Try again." }, 401);
    }
  }
  const testName = cleanName(body.testName);
  if (env.TEST_SIGN_IN === "true" && testName !== "") {
    return json({ session: await createSession(`test:${testName.toLowerCase()}`, env.SESSION_SECRET), suggestedName: testName });
  }
  return json({ error: "That way of signing in isn't available." }, 400);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }
    if (!env.SESSION_SECRET) {
      return json({ error: "The server isn't set up yet (no SESSION_SECRET)." }, 503);
    }
    if (url.pathname === "/api/config") {
      return json({ googleClientId: env.GOOGLE_CLIENT_ID || null, testSignIn: env.TEST_SIGN_IN === "true" });
    }
    if (url.pathname === "/api/signin" && request.method === "POST") {
      return signIn(request, env);
    }
    const accountId = await accountOf(request, env);
    if (accountId === null) {
      return json({ error: "Please sign in again." }, 401);
    }
    if (url.pathname === "/api/save" || url.pathname === "/api/world") {
      const forwarded = new Request(request);
      forwarded.headers.set("x-account-id", accountId);
      return env.CAMPUS.get(env.CAMPUS.idFromName("campus")).fetch(forwarded);
    }
    return json({ error: "Not found." }, 404);
  },
} satisfies ExportedHandler<Env>;

// What the server remembers about each connected player. Kept on the connection itself, so it survives
// when Cloudflare puts the campus to sleep between messages.
interface Attachment {
  // A random ID other players see, never the account ID.
  id: string;
  accountId: string;
  name: string;
  look: Record<string, unknown>;
  place: PlayerPlace | null;
  // Who they're battling, if anyone.
  opponentId: string | null;
}

interface LivePlayer extends Attachment {
  socket: WebSocket;
  // Players this one has said yes to battling.
  wants: Set<string>;
  // Players this one's game is currently showing.
  knows: Set<string>;
}

export class Campus extends DurableObject<Env> {
  private players = new Map<string, LivePlayer>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // After a sleep, rebuild the list of players from their connections.
    for (const socket of ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      if (attachment !== null) {
        this.players.set(attachment.id, { ...attachment, socket, wants: new Set(), knows: new Set() });
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const accountId = request.headers.get("x-account-id") ?? "";
    const path = new URL(request.url).pathname;
    if (path === "/api/save") {
      if (request.method === "GET") {
        return json({ save: (await this.ctx.storage.get(`save:${accountId}`)) ?? null });
      }
      if (request.method === "PUT") {
        const text = await request.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          return json({ error: "Save wasn't readable." }, 400);
        }
        const save = cleanSave(parsed, text.length);
        if (save === null) {
          return json({ error: "Save was too big or not in the right shape." }, 400);
        }
        await this.ctx.storage.put(`save:${accountId}`, save);
        return json({ saved: true });
      }
    }
    if (path === "/api/world" && request.headers.get("upgrade") === "websocket") {
      return this.join(accountId);
    }
    return json({ error: "Not found." }, 404);
  }

  private join(accountId: string): Response {
    // The same account opened in a second tab or phone: the newest one wins.
    for (const player of [...this.players.values()]) {
      if (player.accountId === accountId) {
        player.socket.close(4000, "Opened somewhere else");
        this.leave(player);
      }
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const player: LivePlayer = {
      id: crypto.randomUUID(),
      accountId,
      name: "Explorer",
      look: {},
      place: null,
      opponentId: null,
      socket: server,
      wants: new Set(),
      knows: new Set(),
    };
    this.players.set(player.id, player);
    this.remember(player);
    this.send(player, { type: "welcome", id: player.id });
    return new Response(null, { status: 101, webSocket: client });
  }

  private remember(player: LivePlayer): void {
    const { id, accountId, name, look, place, opponentId } = player;
    player.socket.serializeAttachment({ id, accountId, name, look, place, opponentId } satisfies Attachment);
  }

  private send(player: LivePlayer, message: ToGame): void {
    try {
      player.socket.send(JSON.stringify(message));
    } catch {
      // The connection is closing; webSocketClose cleans up.
    }
  }

  private seenAs(player: LivePlayer & { place: PlayerPlace }): OtherPlayer {
    return { ...player.place, id: player.id, name: player.name, look: player.look, battling: player.opponentId !== null };
  }

  // Shows each pair of nearby players to each other, and hides players who have moved apart.
  private share(player: LivePlayer, everyone = false): void {
    if (player.place === null) {
      return;
    }
    const mover = player as LivePlayer & { place: PlayerPlace };
    for (const other of this.players.values()) {
      if (other === player || other.place === null) {
        continue;
      }
      const near = areNearby(mover.place, other.place);
      if (near) {
        this.send(other, { type: "player", player: this.seenAs(mover) });
        other.knows.add(player.id);
        if (everyone || !player.knows.has(other.id)) {
          this.send(player, { type: "player", player: this.seenAs(other as LivePlayer & { place: PlayerPlace }) });
          player.knows.add(other.id);
        }
      } else {
        if (other.knows.delete(player.id)) {
          this.send(other, { type: "gone", id: player.id });
        }
        if (player.knows.delete(other.id)) {
          this.send(player, { type: "gone", id: other.id });
        }
      }
    }
  }

  private startBattle(first: LivePlayer, second: LivePlayer): void {
    if (first.place === null || second.place === null) {
      return;
    }
    first.wants.clear();
    second.wants.clear();
    first.opponentId = second.id;
    second.opponentId = first.id;
    this.remember(first);
    this.remember(second);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.send(first, { type: "battleStart", opponent: this.seenAs(second as LivePlayer & { place: PlayerPlace }), isFirst: true, seed });
    this.send(second, { type: "battleStart", opponent: this.seenAs(first as LivePlayer & { place: PlayerPlace }), isFirst: false, seed });
    this.share(first);
    this.share(second);
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const player = [...this.players.values()].find((candidate) => candidate.socket === socket);
    if (player === undefined || typeof raw !== "string" || raw.length > MAX_MESSAGE_BYTES) {
      return;
    }
    let message: ToServer;
    try {
      message = JSON.parse(raw) as ToServer;
    } catch {
      return;
    }
    switch (message.type) {
      case "hello": {
        player.name = cleanName(message.name) || "Explorer";
        player.look = typeof message.look === "object" && message.look !== null ? (message.look as Record<string, unknown>) : {};
        this.remember(player);
        this.share(player, true);
        break;
      }
      case "place": {
        const place = cleanPlace(message as unknown as Record<string, unknown>);
        if (place !== null) {
          player.place = place;
          this.remember(player);
          this.share(player);
        }
        break;
      }
      case "answer": {
        const other = this.players.get(String(message.to));
        if (other === undefined || other === player) {
          break;
        }
        if (message.yes !== true) {
          player.wants.delete(other.id);
          this.send(other, { type: "answer", from: player.id, yes: false });
        } else if (other.wants.has(player.id) && other.opponentId === null && player.opponentId === null) {
          // Both said yes; whoever said yes first picks the battle size and arena.
          this.startBattle(other, player);
        } else {
          player.wants.add(other.id);
          this.send(other, { type: "answer", from: player.id, yes: true });
        }
        break;
      }
      case "battle": {
        const opponent = player.opponentId === null ? undefined : this.players.get(player.opponentId);
        if (opponent !== undefined && opponent.opponentId === player.id) {
          this.send(opponent, { type: "battle", message: message.message });
        }
        break;
      }
      case "battleDone": {
        player.opponentId = null;
        this.remember(player);
        this.share(player);
        break;
      }
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    const player = [...this.players.values()].find((candidate) => candidate.socket === socket);
    if (player !== undefined) {
      this.leave(player);
    }
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket);
  }

  // A player closed their game: everyone showing them stops, and their battle (if any) ends.
  private leave(player: LivePlayer): void {
    this.players.delete(player.id);
    for (const other of this.players.values()) {
      other.wants.delete(player.id);
      if (other.knows.delete(player.id)) {
        this.send(other, { type: "gone", id: player.id });
      }
      if (other.opponentId === player.id) {
        other.opponentId = null;
        this.remember(other);
        this.send(other, { type: "opponentLeft" });
      }
    }
  }
}
