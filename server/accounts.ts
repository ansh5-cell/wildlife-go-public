// Accounts on the server: sign-in sessions and saved games.
//
// After someone signs in with Google, the server hands their game a session: their account ID and an
// expiry, signed with a secret only the server knows, so a game can't pretend to be someone else. The
// game keeps it and sends it with every request, so players sign in once a month, not every visit.
import { cleanName } from "../src/onlineProtocol";

export const SESSION_DAYS = 30;
const MAX_SAVE_BYTES = 200 * 1024;
const MAX_LIST_LENGTH = 5000;

export interface Session {
  // "google:<id>" for Google accounts, "test:<name>" for test players while developing.
  accountId: string;
  expiresAt: number;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let text = "";
  bytes.forEach((byte) => (text += String.fromCharCode(byte)));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function signingKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSession(accountId: string, secret: string, now = Date.now()): Promise<string> {
  const session: Session = { accountId, expiresAt: now + SESSION_DAYS * 24 * 60 * 60 * 1000 };
  const body = toBase64Url(encoder.encode(JSON.stringify(session)));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

// The session's account, or null if the token was changed, signed with another secret, or has expired.
export async function readSession(token: string, secret: string, now = Date.now()): Promise<Session | null> {
  const [body, signature, extra] = token.split(".");
  if (body === undefined || signature === undefined || extra !== undefined) {
    return null;
  }
  try {
    const isGenuine = await crypto.subtle.verify("HMAC", await signingKey(secret), fromBase64Url(signature), encoder.encode(body));
    if (!isGenuine) {
      return null;
    }
    const session = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Session;
    return typeof session.accountId === "string" && typeof session.expiresAt === "number" && session.expiresAt > now ? session : null;
  } catch {
    return null;
  }
}

// A player's saved game: who they are, how they look, and their progress.
export interface CloudSave {
  name: string;
  look: Record<string, unknown>;
  balls: number;
  collection: { spawnId: string; taxonId: number; name: string; caughtAt: string; stage?: string }[];
  battled: string[];
  // The caught animal they last played as, if any.
  playerAnimal: number | null;
  // How grown up each animal is, and stones, crystals, and type trainer wins (checked again by the game
  // when it loads them).
  progress: { growth: Record<string, unknown>; rewards: Record<string, unknown>; journal: Record<string, unknown> };
}

const plainObject = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const progressOf = (save: Record<string, unknown>) => plainObject(save.progress);

const isShortString = (value: unknown, limit: number): value is string => typeof value === "string" && value.length <= limit;

// A save sent by a game, checked piece by piece, or null if it's too big or anything is the wrong shape.
export function cleanSave(input: unknown, rawBytes: number): CloudSave | null {
  if (rawBytes > MAX_SAVE_BYTES || typeof input !== "object" || input === null) {
    return null;
  }
  const save = input as Record<string, unknown>;
  const name = cleanName(save.name);
  const { look, balls, collection, battled, playerAnimal } = save;
  if (name === "" || typeof look !== "object" || look === null || Array.isArray(look)) {
    return null;
  }
  if (typeof balls !== "number" || !Number.isInteger(balls) || balls < 0 || balls > 99) {
    return null;
  }
  if (!Array.isArray(collection) || collection.length > MAX_LIST_LENGTH || !Array.isArray(battled) || battled.length > MAX_LIST_LENGTH) {
    return null;
  }
  const caughtOk = collection.every(
    (animal: Record<string, unknown>) =>
      typeof animal === "object" &&
      animal !== null &&
      isShortString(animal.spawnId, 100) &&
      Number.isInteger(animal.taxonId) &&
      isShortString(animal.name, 100) &&
      isShortString(animal.caughtAt, 40),
  );
  if (!caughtOk || !battled.every((trainerId) => isShortString(trainerId, 100))) {
    return null;
  }
  if (playerAnimal !== null && playerAnimal !== undefined && !Number.isInteger(playerAnimal)) {
    return null;
  }
  return {
    name,
    look: look as Record<string, unknown>,
    balls,
    collection: collection.map(({ spawnId, taxonId, name: animalName, caughtAt, stage }) => ({
      spawnId,
      taxonId,
      name: animalName,
      caughtAt,
      ...(stage === "baby" || stage === "kid" || stage === "adult" ? { stage } : {}),
    })),
    battled,
    playerAnimal: (playerAnimal as number | undefined) ?? null,
    progress: { growth: plainObject(progressOf(save).growth), rewards: plainObject(progressOf(save).rewards), journal: plainObject(progressOf(save).journal) },
  };
}
