// @vitest-environment jsdom
import { type InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { nearestBuildingName } from "../src/campusMap";
import { bearingBetween } from "../src/animalMovement";
import { compassWord, distanceInMeters, type LngLat, pointInDirection } from "../src/geo";
import { addJournalButton } from "../src/journal";
import { createSavedGame } from "../src/savedGame";
import { createTrainerGuide } from "../src/trainerGuide";
import { nearestTrainersByType, trainersNear, trainerSpot } from "../src/trainerBots";
import type { World3d } from "../src/world3d";

const QUAD: LngLat = [-88.2272, 40.1074];
const AFTERNOON = Date.UTC(2026, 10, 6, 20, 0, 0);
const openEverywhere = () => true;

describe("finding trainers", () => {
  it("gives compass directions", () => {
    expect(Math.round(bearingBetween(QUAD, pointInDirection(QUAD, 45, 300)))).toBe(45);
    expect(compassWord(0)).toBe("north");
    expect(compassWord(46)).toBe("northeast");
    expect(compassWord(180)).toBe("south");
    expect(compassWord(350)).toBe("north");
  });

  it("finds the closest trainer of each type, skipping ones already battled, and they're really there", () => {
    const found = nearestTrainersByType(QUAD, AFTERNOON, openEverywhere, () => false);
    expect(found.size).toBeGreaterThan(10);
    const fire = found.get("Fire");
    expect(fire?.type).toBe("Fire");
    if (fire === undefined) {
      return;
    }
    // Walking there, the ordinary trainer search shows that same trainer.
    expect(trainersNear(fire.home, AFTERNOON, openEverywhere).map((trainer) => trainer.id)).toContain(fire.id);
    // No other Fire trainer is closer.
    const everyone = trainersNear(QUAD, AFTERNOON, openEverywhere, 2500).filter((trainer) => trainer.type === "Fire");
    const closest = Math.min(...everyone.map((trainer) => distanceInMeters(QUAD, trainer.home)));
    expect(distanceInMeters(QUAD, fire.home)).toBe(closest);
    // Once beaten, the next one is named instead.
    const next = nearestTrainersByType(QUAD, AFTERNOON, openEverywhere, (id) => id === fire.id).get("Fire");
    expect(next?.id).not.toBe(fire.id);
  });
});

describe("the journal's directions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function memoryStorage(): Storage {
    const items = new Map<string, string>();
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
      clear: () => items.clear(),
      key: () => null,
      get length() {
        return items.size;
      },
    };
  }

  it("says where the next trainer of each type is, and Guide me starts the guide", () => {
    const fire = nearestTrainersByType(QUAD, AFTERNOON, openEverywhere, () => false).get("Fire");
    let guided: string | null = null;
    addJournalButton(createSavedGame(memoryStorage()), {
      playerLocation: () => QUAD,
      findTrainers: () => nearestTrainersByType(QUAD, AFTERNOON, openEverywhere, () => false),
      placeNear: () => "Altgeld Hall",
      gymLeaders: () => [],
      championshipHost: () => null,
      guideTo: (trainer) => {
        guided = trainer.id;
      },
    });
    document.querySelector<HTMLButtonElement>(".journal-button")?.click();
    const row = [...document.querySelectorAll(".journal-type")].find((each) => each.querySelector(".journal-type-name")?.textContent === "Fire");
    expect(row?.textContent).toContain(fire?.name ?? "missing");
    expect(row?.textContent).toMatch(/\d+ m (north|east|south|west)/);
    expect(row?.textContent).toContain("near Altgeld Hall");
    row?.querySelector<HTMLButtonElement>(".journal-guide")?.click();
    expect(guided).toBe(fire?.id);
    // It closes the journal, so the player can walk.
    expect(document.querySelector(".journal-screen")).toBeNull();
  });
});

describe("the guide arrow", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const trainer = {
    id: "t1",
    name: "Maya",
    home: pointInDirection(QUAD, 90, 300),
    team: [ANIMALS[0]],
    look: {} as never,
    type: "Fire" as const,
    stages: [],
  };

  it("points at the trainer relative to the camera, counts down the distance, and ends on arrival", () => {
    const frames: (() => void)[] = [];
    let cameraBearing = 0;
    const guide = createTrainerGuide({ onFrame: (update) => frames.push(update), cameraBearing: () => cameraBearing, isGone: () => false, now: () => AFTERNOON });
    guide.guideTo(trainer);
    guide.setPlayerLocation(QUAD);
    frames[0]();
    const arrow = () => document.querySelector<HTMLElement>(".trainer-guide-arrow")?.style.transform ?? "";
    const text = () => document.querySelector(".trainer-guide-text")?.textContent ?? "";
    expect(text()).toContain("Fire Trainer Maya");
    expect(text()).toMatch(/30\d m|29\d m/);
    expect(arrow()).toMatch(/rotate\((89|90|91)/);
    // Turning the camera to face east, the trainer is straight ahead.
    cameraBearing = 90;
    frames[0]();
    expect(Math.abs(Number(arrow().match(/-?[\d.]+/)?.[0]))).toBeLessThan(5);
    // Close enough to battle: the guide is done.
    guide.setPlayerLocation(trainerSpot(trainer, AFTERNOON).location);
    frames[0]();
    expect(document.querySelector(".trainer-guide")).toBeNull();
  });

  it("lays a glowing trail on the ground to the trainer, shrinking as the player walks it, and clears it on arrival", () => {
    const frames: (() => void)[] = [];
    const scene = new Scene();
    const guide = createTrainerGuide({
      onFrame: (update) => frames.push(update),
      cameraBearing: () => 0,
      isGone: () => false,
      now: () => AFTERNOON,
      trail: { world: { scene, objectScale: () => 1 } as unknown as World3d, isBlocked: () => false },
    });
    guide.guideTo(trainer);
    guide.setPlayerLocation(QUAD);
    frames[0]();
    const trail = scene.children[0] as InstancedMesh;
    expect(trail).toBeDefined();
    const shownDots = () => {
      const matrix = new Matrix4();
      let shown = 0;
      for (let dot = 0; dot < trail.count; dot++) {
        trail.getMatrixAt(dot, matrix);
        shown += new Vector3().setFromMatrixScale(matrix).x > 0.01 ? 1 : 0;
      }
      return shown;
    };
    const atStart = shownDots();
    expect(atStart).toBeGreaterThan(50);
    // Halfway there, the half behind the player is gone.
    guide.setPlayerLocation(pointInDirection(QUAD, 90, 150));
    frames[0]();
    expect(shownDots()).toBeLessThan(atStart * 0.6);
    guide.setPlayerLocation(trainerSpot(trainer, AFTERNOON).location);
    frames[0]();
    expect(scene.children).toHaveLength(0);
  });
});

describe("naming a place", () => {
  it("skips doors of unnamed buildings, like ones just called Building or House", () => {
    const door = (buildingName: string, location: LngLat) => ({ id: buildingName, buildingId: 1, buildingName, location });
    const campus = { doors: [door("Building", QUAD), door("House", QUAD), door("Altgeld Hall", pointInDirection(QUAD, 0, 200)), door("Illini Union", pointInDirection(QUAD, 0, 500))] };
    expect(nearestBuildingName(campus, QUAD)).toBe("Altgeld Hall");
    expect(nearestBuildingName({ doors: [door("Building", QUAD)] }, QUAD)).toBeNull();
  });
});
