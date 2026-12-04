// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cleanSave, createSession, readSession, SESSION_DAYS } from "../server/accounts";
import { areNearby, cleanName, cleanPlace } from "../src/onlineProtocol";

const SECRET = "test-secret";

describe("sessions", () => {
  it("lets a signed-in player back in with their session", async () => {
    const token = await createSession("google:123", SECRET);
    expect((await readSession(token, SECRET))?.accountId).toBe("google:123");
  });

  it("refuses a session someone changed to pretend to be another account", async () => {
    const token = await createSession("google:123", SECRET);
    const [, signature] = token.split(".");
    const fakeBody = btoa(JSON.stringify({ accountId: "google:999", expiresAt: Date.now() + 1e9 })).replace(/=+$/, "");
    expect(await readSession(`${fakeBody}.${signature}`, SECRET)).toBeNull();
    expect(await readSession(token, "another-secret")).toBeNull();
    expect(await readSession("nonsense", SECRET)).toBeNull();
  });

  it("asks players to sign in again after a month", async () => {
    const signedInAt = Date.UTC(2026, 10, 1);
    const token = await createSession("google:123", SECRET, signedInAt);
    expect(await readSession(token, SECRET, signedInAt + (SESSION_DAYS - 1) * 86_400_000)).not.toBeNull();
    expect(await readSession(token, SECRET, signedInAt + (SESSION_DAYS + 1) * 86_400_000)).toBeNull();
  });
});

describe("saved games", () => {
  const save = {
    name: "Ansh",
    look: { body: "male" },
    balls: 4,
    collection: [{ spawnId: "s1", taxonId: 42, name: "Red Fox", caughtAt: "2026-11-01T12:00:00Z" }],
    battled: ["trainer:1:2:3"],
    playerAnimal: 42,
  };
  const size = (value: unknown) => JSON.stringify(value).length;

  it("keeps a new player's empty save and a real one", () => {
    const fresh = { ...save, balls: 6, collection: [], battled: [], playerAnimal: null };
    expect(cleanSave(fresh, size(fresh))?.collection).toEqual([]);
    expect(cleanSave(save, size(save))).toEqual({ ...save, progress: { growth: {}, rewards: {}, journal: {} } });
    // Growth and rewards come along.
    const grown = { ...save, progress: { growth: { 42: { stage: "kid", points: 3 } }, rewards: { apexStones: [42] }, journal: { stats: { battlesWon: 2 } } } };
    expect(cleanSave(grown, size(grown))?.progress).toEqual(grown.progress);
  });

  it("refuses broken or oversized saves", () => {
    expect(cleanSave({ ...save, balls: -1 }, 100)).toBeNull();
    expect(cleanSave({ ...save, balls: 1000 }, 100)).toBeNull();
    expect(cleanSave({ ...save, name: "   " }, 100)).toBeNull();
    expect(cleanSave({ ...save, collection: [{ taxonId: "fox" }] }, 100)).toBeNull();
    expect(cleanSave(save, 10_000_000)).toBeNull();
    expect(cleanSave("hello", 5)).toBeNull();
  });
});

describe("other players", () => {
  const quad = { lng: -88.2272, lat: 40.1074, heading: 0, motion: "walking", elevation: 0, outdoors: true };

  it("shows players to each other only within 200 m", () => {
    expect(areNearby(quad, { ...quad, lat: quad.lat + 0.001 })).toBe(true); // about 110 m
    expect(areNearby(quad, { ...quad, lat: quad.lat + 0.003 })).toBe(false); // about 330 m
  });

  it("tidies names and refuses places that make no sense", () => {
    expect(cleanName("  Ansh\n  the   Great  ")).toBe("Ansh the Great");
    expect(cleanName("x".repeat(50))).toHaveLength(20);
    expect(cleanName(42)).toBe("");
    expect(cleanPlace({ ...quad, lat: 900 })).toBeNull();
    expect(cleanPlace({ ...quad, lng: Number.NaN })).toBeNull();
    expect(cleanPlace({ ...quad, heading: -90, motion: "flying" })).toMatchObject({ heading: 270, motion: "standing" });
  });
});
