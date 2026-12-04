// @vitest-environment jsdom
import { Scene, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANIMALS } from "../src/animals";
import { createCatchEncounter } from "../src/catchEncounter";
import type { SpawnFinder } from "../src/nearbySpawns";
import { createSavedGame, STARTING_BALLS } from "../src/savedGame";
import type { Spawn } from "../src/spawnGenerator";
import type { World3d } from "../src/world3d";

// The 3D world uses map coordinates from MapLibre, which needs WebGL; this stand-in does the same math.
vi.mock("maplibre-gl", () => ({
  MercatorCoordinate: class {
    x: number;
    y: number;
    z = 0;
    constructor(x: number, y: number) {
      this.x = x;
      this.y = y;
    }
    static fromLngLat([lng, lat]: [number, number]) {
      return new this((lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2);
    }
    meterInMercatorCoordinateUnits() {
      return 1 / (40075016.686 * Math.cos((40.1074 * Math.PI) / 180));
    }
  },
}));

const QUAD: [number, number] = [-88.2272, 40.1074];
const fox = ANIMALS.find((animal) => animal.name === "Red Fox") ?? ANIMALS[0];
const foxSpawn: Spawn = { id: "fox-spawn", animal: fox, location: [QUAD[0], QUAD[1] + 0.00005], stage: "baby" };

function setUp() {
  const frames: ((seconds: number) => void)[] = [];
  const world = {
    scene: new Scene(),
    objectScale: () => 1,
    onFrame: (callback: (seconds: number) => void) => {
      frames.push(callback);
      return () => frames.splice(frames.indexOf(callback), 1);
    },
  } as unknown as World3d;
  const removed: string[] = [];
  const frozen: string[] = [];
  // The fox's card is in the middle of the screen, 100 pixels wide.
  const spawns: SpawnFinder = {
    update: () => {},
    nearestWithin: (_location, meters) => (meters >= 6 && !removed.includes(foxSpawn.id) ? foxSpawn : null),
    animalOnScreen: () => ({ center: { x: 200, y: 300, depth: 0.5 }, halfSize: 50, halfHeight: 50 }),
    animalCenter: () => new Vector3(0, 1.2, -6),
    groundUnder: () => new Vector3(0, 0, -6),
    setAnimalSize: () => {},
    freeze: (spawnId) => frozen.push(spawnId),
    remove: (spawnId) => removed.push(spawnId),
    setIndoorSpawns: () => {},
  };
  const game = createSavedGame();
  const update = createCatchEncounter({ world, spawns, game, cameraBearing: () => 0 });
  const runAnimations = () => {
    for (let step = 0; step < 200 && frames.length > 0; step++) {
      [...frames].forEach((frame) => frame(0.05));
    }
  };
  return { update, game, removed, frozen, runAnimations };
}

function swipe(from: { x: number; y: number }, to: { x: number; y: number }): void {
  const ball = document.querySelector<HTMLElement>(".throw-ball");
  if (ball === null) {
    throw new Error("No ball to throw");
  }
  ball.setPointerCapture = () => {};
  ball.dispatchEvent(new MouseEvent("pointerdown", { clientX: from.x, clientY: from.y, bubbles: true }));
  ball.dispatchEvent(new MouseEvent("pointermove", { clientX: to.x, clientY: to.y, bubbles: true }));
  ball.dispatchEvent(new MouseEvent("pointerup", { clientX: to.x, clientY: to.y, bubbles: true }));
}

const throwBall = () => document.querySelector<HTMLElement>(".throw-ball");
const bannerText = () => {
  const banner = document.querySelector<HTMLElement>(".status-banner");
  return banner === null || banner.hidden ? null : banner.textContent;
};

describe("catching an animal", () => {
  beforeEach(() => {
    localStorage.clear();
    // The message banner is created once and reused, so hide it rather than removing it.
    document.querySelectorAll(".ball-counter, .throw-hint, .throw-ball, .spawn-card-backdrop").forEach((leftover) => leftover.remove());
    document.querySelector(".status-banner")?.setAttribute("hidden", "");
  });

  it("shows the ball and how many are left when an animal is in reach", () => {
    const { update } = setUp();
    expect(document.querySelector(".ball-counter")?.textContent).toBe(`× ${STARTING_BALLS}`);
    expect(throwBall()?.hidden).toBe(true);

    update(QUAD);
    expect(throwBall()?.hidden).toBe(false);
    expect(document.querySelector(".throw-hint")?.textContent).toBe("Swipe up to throw at the Red Fox!");
  });

  it("always catches the animal on a hit, stopping it running, and says congrats", () => {
    const { update, game, removed, frozen, runAnimations } = setUp();
    update(QUAD);

    swipe({ x: 200, y: 700 }, { x: 200, y: 550 });
    expect(game.balls()).toBe(STARTING_BALLS - 1);
    expect(frozen).toEqual(["fox-spawn"]);
    runAnimations();

    expect(document.querySelector(".spawn-card-name")?.textContent).toBe("You caught a kid Red Fox!");
    expect(game.hasCaught("fox-spawn")).toBe(true);
    // A baby caught stays a baby until it grows up in battle.
    expect(game.growthOf(fox.taxonId)).toEqual({ stage: "baby", points: 0 });
    expect(removed).toEqual(["fox-spawn"]);
  });

  it("uses a ball on a miss and says so", () => {
    const { update, game, runAnimations } = setUp();
    update(QUAD);

    swipe({ x: 200, y: 700 }, { x: 400, y: 600 });
    runAnimations();

    expect(game.balls()).toBe(STARTING_BALLS - 1);
    expect(game.hasCaught("fox-spawn")).toBe(false);
    expect(bannerText()).toBe("Missed! Swipe straight toward the Red Fox.");
  });

  it("doesn't throw on a small drag, and says when the balls run out", () => {
    const { update, game, runAnimations } = setUp();
    update(QUAD);

    swipe({ x: 200, y: 700 }, { x: 200, y: 680 });
    expect(game.balls()).toBe(STARTING_BALLS);

    // Throw every ball wide of the fox.
    for (let throwNumber = 0; throwNumber < STARTING_BALLS; throwNumber++) {
      swipe({ x: 200, y: 700 }, { x: 400, y: 600 });
      runAnimations();
    }
    expect(game.balls()).toBe(0);
    // The bus hint takes over, pointing the way to the Illini Center.
    expect(document.querySelector<HTMLElement>(".throw-hint")?.hidden).toBe(true);
    expect(throwBall()?.classList.contains("is-empty")).toBe(true);
  });
});
