// @vitest-environment jsdom
import { Scene, Vector3 } from "three";
import { beforeEach, describe, expect, it } from "vitest";
import { bearingBetween, CATCH_RANGE_METERS, isAlert, stepFleeing } from "../src/animalMovement";
import { distanceInMeters } from "../src/geo";
import { RARITY_TIERS } from "../src/rarity";
import { restockButtonText } from "../src/illiniCenter";
import { createSavedGame, STARTING_BALLS } from "../src/savedGame";
import { playThrow, throwTimeline } from "../src/throwAnimation";
import { isThrow, missDistance, throwHits } from "../src/throwAim";
import type { World3d } from "../src/world3d";

const tier = (name: string) => RARITY_TIERS.find((rarity) => rarity.name === name) ?? RARITY_TIERS[0];

describe("Illini Balls", () => {
  beforeEach(() => localStorage.clear());

  it("starts with 6 balls and uses one per throw until they run out", () => {
    const game = createSavedGame();
    expect(game.balls()).toBe(STARTING_BALLS);
    for (let throwNumber = 0; throwNumber < STARTING_BALLS; throwNumber++) {
      expect(game.useBall()).toBe(true);
    }
    expect(game.balls()).toBe(0);
    expect(game.useBall()).toBe(false);
  });

  it("restocks back to 6 at the Illini Center, but only once every ball is used", () => {
    const game = createSavedGame();
    game.useBall();
    expect(game.restock()).toBe(false);
    expect(game.balls()).toBe(STARTING_BALLS - 1);
    expect(restockButtonText(game.balls())).toBe("Come back when you're out of balls (5 left)");

    while (game.useBall()) {
      // Throw them all.
    }
    expect(restockButtonText(game.balls())).toBe("Restock Illini Balls");
    expect(game.restock()).toBe(true);
    expect(game.balls()).toBe(STARTING_BALLS);
  });

  it("keeps balls and caught animals after a reload", () => {
    const game = createSavedGame();
    game.useBall();
    game.addCaught({ spawnId: "a:b:1", taxonId: 42069, name: "Red Fox", caughtAt: "2026-10-17T15:00:00Z" });

    const reloaded = createSavedGame();
    expect(reloaded.balls()).toBe(STARTING_BALLS - 1);
    expect(reloaded.hasCaught("a:b:1")).toBe(true);
    expect(reloaded.collection().map((animal) => animal.name)).toEqual(["Red Fox"]);
  });

  it("still plays when the browser won't save", () => {
    const game = createSavedGame(null);
    expect(game.useBall()).toBe(true);
    expect(game.balls()).toBe(STARTING_BALLS - 1);
  });
});

describe("animals running away", () => {
  const QUAD: [number, number] = [-88.2272, 40.1074];
  const nearby: [number, number] = [QUAD[0], QUAD[1] + 0.0001]; // about 11 m north
  const farAway: [number, number] = [QUAD[0], QUAD[1] + 0.001]; // about 111 m north
  const anywhere = () => true;

  it("only notices the player within throwing range", () => {
    expect(isAlert(nearby, QUAD)).toBe(true);
    expect(isAlert(farAway, QUAD)).toBe(false);
    expect(distanceInMeters(nearby, QUAD)).toBeLessThan(CATCH_RANGE_METERS);
  });

  it("runs away from the player", () => {
    let fox = nearby;
    for (let frame = 0; frame < 60; frame++) {
      fox = stepFleeing(fox, QUAD, tier("Common"), frame / 60, 1 / 60, anywhere);
    }
    expect(distanceInMeters(fox, QUAD)).toBeGreaterThan(distanceInMeters(nearby, QUAD));
    // Mostly away from the player (north), even while zigzagging.
    expect(Math.abs(bearingBetween(QUAD, fox) - 0)).toBeLessThan(60);
  });

  it("runs faster the rarer it is", () => {
    const common = stepFleeing(nearby, QUAD, tier("Common"), 0, 1, anywhere);
    const legendary = stepFleeing(nearby, QUAD, tier("Legendary"), 0, 1, anywhere);
    expect(distanceInMeters(nearby, legendary)).toBeGreaterThan(distanceInMeters(nearby, common));
  });

  it("goes around walls, and stays put when boxed in", () => {
    const wallStraightAhead = (location: [number, number]) => location[0] !== nearby[0] || location[1] < nearby[1] + 0.00001;
    const dodged = stepFleeing(nearby, QUAD, tier("Common"), 0, 1, (location) => Math.abs(location[0] - nearby[0]) > 0.000001 && wallStraightAhead(location));
    expect(dodged).not.toEqual(nearby);
    expect(stepFleeing(nearby, QUAD, tier("Common"), 0, 1, () => false)).toEqual(nearby);
  });
});

describe("aiming a throw", () => {
  const ball = { x: 200, y: 700 };
  const fox = { x: 200, y: 300 };

  it("only counts upward swipes as throws", () => {
    expect(isThrow({ start: ball, end: { x: 200, y: 600 } })).toBe(true);
    expect(isThrow({ start: ball, end: { x: 200, y: 680 } })).toBe(false);
    expect(isThrow({ start: ball, end: { x: 200, y: 800 } })).toBe(false);
  });

  it("hits when the swipe heads toward the animal, even if a little off", () => {
    expect(throwHits({ start: ball, end: { x: 200, y: 550 } }, fox, 40)).toBe(true);
    expect(throwHits({ start: ball, end: { x: 215, y: 550 } }, fox, 40)).toBe(true);
  });

  it("misses when the swipe goes well to the side", () => {
    expect(throwHits({ start: ball, end: { x: 320, y: 550 } }, fox, 40)).toBe(false);
    expect(missDistance({ start: ball, end: { x: 320, y: 550 } }, fox)).toBeLessThan(0);
  });
});

describe("throw animation", () => {
  it("on a hit, flies, takes the animal into the ball, wobbles, and clicks shut", () => {
    const stages = throwTimeline(true).map(({ stage }) => stage);
    expect(stages).toEqual(["flying", "absorbing", "dropping", "wobbling", "caught"]);
  });

  it("just flies and lands on a miss", () => {
    expect(throwTimeline(false).map(({ stage }) => stage)).toEqual(["flying", "missed"]);
  });

  it("plays in the world, shrinks the animal into the ball, and cleans up when done", () => {
    const scene = new Scene();
    let frame: ((seconds: number) => void) | null = null;
    const world = {
      scene,
      onFrame: (callback: (seconds: number) => void) => {
        frame = callback;
        return () => {
          frame = null;
        };
      },
    } as unknown as World3d;
    const cardSizes: number[] = [];
    let isDone = false;
    playThrow(world, {
      from: new Vector3(0, 1.5, 0),
      to: new Vector3(0, 1, -10),
      ground: new Vector3(0, 0, -10),
      isHit: true,
      scale: 1,
      setAnimalSize: (size) => cardSizes.push(size),
      onDone: () => {
        isDone = true;
      },
    });
    expect(scene.children.length).toBe(1);
    while (frame !== null) {
      (frame as (seconds: number) => void)(0.05);
    }
    expect(isDone).toBe(true);
    expect(Math.min(...cardSizes)).toBeCloseTo(0, 2);
    expect(scene.children.length).toBe(0);
  });
});
