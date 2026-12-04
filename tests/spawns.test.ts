// @vitest-environment jsdom
import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANIMALS, INDOOR_ANIMALS, OUTDOOR_ANIMALS } from "../src/animals";
import { distanceInMeters } from "../src/geo";
import { Scene, Vector3 } from "three";
import { animalUnderTap, createSpawnFinder } from "../src/nearbySpawns";
import { rarityForWorldSightings } from "../src/rarity";
import { typesOf } from "../src/battleData";
import { distanceText, showSpawnCard } from "../src/spawnCard";
import { floorAreaSquareMeters, pickAnimal, SPAWN_LIFETIME_MS, SPAWN_RADIUS_METERS, spawnsInside, spawnsNear } from "../src/spawnGenerator";
import type { World3d } from "../src/world3d";

// MapLibre needs WebGL, which tests don't have; the spawn code only uses its types and a fake map.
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
      const x = (lng + 180) / 360;
      const y = (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
      return new this(x, y);
    }
    meterInMercatorCoordinateUnits() {
      return 1 / (40075016.686 * Math.cos((40.1074 * Math.PI) / 180));
    }
  },
}));

const QUAD: [number, number] = [-88.2272, 40.1074];
const AFTERNOON = new Date(2026, 9, 17, 15, 0).getTime();

function animalNamed(name: string) {
  const animal = ANIMALS.find((candidate) => candidate.name === name);
  if (animal === undefined) {
    throw new Error(`${name} is not in the game`);
  }
  return animal;
}

afterEach(() => {
  document.querySelectorAll(".spawn-card-backdrop").forEach((leftover) => leftover.remove());
});

describe("animals in the game", () => {
  it("has a big mix of animals from around the world, and no bugs", () => {
    expect(ANIMALS.length).toBeGreaterThan(100);
    expect(ANIMALS.some((animal) => animal.name === "Ring-tailed Lemur")).toBe(true);
    expect(ANIMALS.some((animal) => animal.name === "Red Fox")).toBe(true);
    expect(ANIMALS.filter((animal) => ["Insect", "Arachnid", "Animal"].includes(animal.animalGroup))).toEqual([]);
  });

  it("rates animals by how often they are photographed worldwide", () => {
    expect(rarityForWorldSightings(976_038).name).toBe("Common");
    expect(rarityForWorldSightings(150_000).name).toBe("Common");
    expect(rarityForWorldSightings(149_999).name).toBe("Uncommon");
    expect(rarityForWorldSightings(25_000).name).toBe("Rare");
    expect(rarityForWorldSightings(4_022).name).toBe("Epic");
    expect(rarityForWorldSightings(183).name).toBe("Legendary");
    expect(animalNamed("Aye-aye").rarity.name).toBe("Legendary");
  });
});

describe("indoor animals", () => {
  // A square building about 55 m on a side.
  const building: [number, number][] = [
    [-88.2272, 40.1074],
    [-88.2265, 40.1074],
    [-88.2265, 40.1079],
    [-88.2272, 40.1079],
    [-88.2272, 40.1074],
  ];
  const isInside = ([longitude, latitude]: [number, number]) =>
    longitude > -88.2272 && longitude < -88.2265 && latitude > 40.1074 && latitude < 40.1079;

  it("keeps indoor-only animals separate from outdoor ones", () => {
    expect(INDOOR_ANIMALS.map((animal) => animal.name)).toContain("Rock Pigeon");
    expect(OUTDOOR_ANIMALS.some((animal) => animal.habitat === "indoor")).toBe(false);
    expect(INDOOR_ANIMALS.length + OUTDOOR_ANIMALS.length).toBe(ANIMALS.length);
  });

  it("puts a few indoor animals inside a building, the same for everyone", () => {
    expect(floorAreaSquareMeters(building)).toBeGreaterThan(2500);
    const spawns = spawnsInside(7, building, AFTERNOON, INDOOR_ANIMALS, isInside);
    expect(spawns.length).toBeGreaterThanOrEqual(1);
    expect(spawns.length).toBeLessThanOrEqual(4);
    expect(spawns.every((spawn) => isInside(spawn.location) && spawn.animal.habitat === "indoor")).toBe(true);
    expect(spawnsInside(7, building, AFTERNOON + 60_000, INDOOR_ANIMALS, isInside)).toEqual(spawns);
    const species = spawns.map((spawn) => spawn.animal.taxonId);
    expect(new Set(species).size).toBe(species.length);
  });
});

describe("spawning", () => {
  it("scatters plenty of animals around the player, all within reach", () => {
    const spawns = spawnsNear(QUAD, AFTERNOON, ANIMALS);
    expect(spawns.length).toBeGreaterThan(30);
    for (const spawn of spawns) {
      expect(distanceInMeters(QUAD, spawn.location)).toBeLessThanOrEqual(SPAWN_RADIUS_METERS);
    }
  });

  it("shows two players in the same place the same animals", () => {
    const mine = spawnsNear(QUAD, AFTERNOON, ANIMALS);
    const friendsNearby = spawnsNear([QUAD[0] + 0.0002, QUAD[1]], AFTERNOON + 60_000, ANIMALS);
    const friendsIds = new Set(friendsNearby.map((spawn) => spawn.id));
    const shared = mine.filter((spawn) => friendsIds.has(spawn.id));
    expect(shared.length).toBeGreaterThan(mine.length / 2);
    const friendsSpawn = friendsNearby.find((spawn) => spawn.id === shared[0].id);
    expect(friendsSpawn?.animal.name).toBe(shared[0].animal.name);
  });

  it("keeps animals out of places the player can't reach", () => {
    const north = (location: [number, number]) => location[1] > QUAD[1];
    const spawns = spawnsNear(QUAD, AFTERNOON, ANIMALS, north);
    expect(spawns.length).toBeGreaterThan(0);
    expect(spawns.every((spawn) => north(spawn.location))).toBe(true);
  });

  it("replaces the animals after a while", () => {
    const now = spawnsNear(QUAD, AFTERNOON, ANIMALS).map((spawn) => spawn.id);
    const later = new Set(spawnsNear(QUAD, AFTERNOON + SPAWN_LIFETIME_MS, ANIMALS).map((spawn) => spawn.id));
    expect(now.some((id) => later.has(id))).toBe(false);
  });

  it("spawns common animals more often than legendary ones", () => {
    const counts = new Map<string, number>();
    for (let step = 0; step < 2000; step++) {
      const tier = pickAnimal(ANIMALS, step / 2000).rarity.name;
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
    }
    expect(counts.get("Common") ?? 0).toBeGreaterThan(counts.get("Legendary") ?? 0);
    expect(counts.get("Legendary") ?? 0).toBeGreaterThan(0);
  });
});

describe("animal card", () => {
  it("describes how far away an animal is", () => {
    expect(distanceText(123)).toBe("120 m away");
    expect(distanceText(1460)).toBe("1.5 km away");
  });

  it("shows the animal's photo, rarity, types, where it's from, and a fun fact, and closes", () => {
    const lemur = animalNamed("Ring-tailed Lemur");
    showSpawnCard({ id: "test", animal: lemur, location: [QUAD[0] + 0.001, QUAD[1]], stage: "adult" }, QUAD);

    const card = document.querySelector(".spawn-card");
    expect(card?.querySelector(".spawn-card-name")?.textContent).toBe("Ring-tailed Lemur");
    expect(card?.querySelector(".rarity-badge")?.textContent).toBe(lemur.rarity.name);
    expect([...(card?.querySelectorAll(".type-badge") ?? [])].map((badge) => badge.textContent)).toEqual(typesOf(lemur));
    expect(card?.querySelector("img")?.getAttribute("src")).toBe(lemur.photoUrl);
    expect(card?.textContent).toContain("Native to Madagascar");
    expect(card?.querySelector(".spawn-card-fun-fact")?.textContent).toBe(lemur.fact);
    // The 3D model's maker is credited.
    expect(card?.querySelector(".spawn-card-credit")?.textContent).toMatch(/3D model: .+ by .+ \(CC/);

    card?.querySelector<HTMLButtonElement>("button")?.click();
    expect(document.querySelector(".spawn-card")).toBeNull();
  });
});

describe("spawn finder", () => {
  it("puts an animal on the ground for every spawn, and tapping one opens its details", () => {
    const scene = new Scene();
    const canvas = document.createElement("canvas");
    let onClick: ((event: MapMouseEvent) => void) | null = null;
    const map = {
      getBearing: () => 0,
      getPitch: () => 70,
      on: (_type: string, listener: (event: MapMouseEvent) => void) => {
        onClick = listener;
      },
      getCanvas: () => canvas,
    };
    // Pretend every card is in the middle of the screen, about 100 pixels wide.
    const world: World3d = {
      scene,
      onFrame: () => () => {},
      objectScale: () => 1,
      setObjectScale: () => {},
      screenPosition: (point: Vector3) => ({ x: 200 + point.x * 80, y: 200, depth: 0.5 }),
    };
    const finder = createSpawnFinder(map as unknown as MapLibreMap, world, { now: () => AFTERNOON });
    finder.update(QUAD);
    expect(scene.children.length).toBe(spawnsNear(QUAD, AFTERNOON, ANIMALS).length);

    // Aim right at one animal, using the same pretend screen position as above.
    const aimX = 200 + scene.children[0].position.x * 80;
    const tap = () => (onClick as unknown as (event: { point: { x: number; y: number } }) => void)({ point: { x: aimX, y: 200 } });
    // Dragging on an animal spins just that animal, and the end of the drag doesn't open its card.
    const angles = () => scene.children.map((root) => root.children[2].rotation.y);
    const before = angles();
    canvas.dispatchEvent(new MouseEvent("pointerdown", { clientX: aimX, clientY: 200 }));
    canvas.dispatchEvent(new MouseEvent("pointermove", { clientX: aimX + 60, clientY: 200 }));
    canvas.dispatchEvent(new MouseEvent("pointerup", { clientX: aimX + 60, clientY: 200 }));
    expect(angles().filter((angle, index) => angle !== before[index])).toHaveLength(1);
    tap();
    expect(document.querySelector(".spawn-card")).toBeNull();
    // A plain tap still opens it.
    tap();
    expect(document.querySelector(".spawn-card-name")?.textContent).toBeTruthy();

    // A caught animal is taken off the map.
    const nearest = finder.nearestWithin(QUAD, 1000);
    expect(nearest).not.toBeNull();
    finder.remove(nearest?.id ?? "");
    expect(scene.children.length).toBe(spawnsNear(QUAD, AFTERNOON, ANIMALS).length - 1);
  });

  it("keeps animals still until the player comes close, then they run off, unless frozen by a hit", () => {
    const scene = new Scene();
    const frames: ((seconds: number) => void)[] = [];
    const map = { getBearing: () => 0, getPitch: () => 70, on: () => {}, getCanvas: () => document.createElement("canvas") };
    const world = {
      scene,
      onFrame: (callback: (seconds: number) => void) => {
        frames.push(callback);
        return () => {};
      },
      objectScale: () => 1,
      setObjectScale: () => {},
      screenPosition: () => null,
    } as unknown as World3d;
    const finder = createSpawnFinder(map as unknown as MapLibreMap, world, { now: () => AFTERNOON });
    const runFrames = (count: number) => {
      for (let frame = 0; frame < count; frame++) {
        frames.forEach((callback) => callback(1 / 30));
      }
    };

    finder.update(QUAD);
    const animal = finder.nearestWithin(QUAD, 1000);
    if (animal === null) {
      throw new Error("No animals near the Quad");
    }
    const start = animal.location;
    runFrames(30);
    expect(finder.nearestWithin(animal.location, 0.01)?.location).toEqual(start);

    // Walk right up to it.
    finder.update(start);
    runFrames(30);
    const ranTo = finder.nearestWithin(start, 50)?.location;
    expect(distanceInMeters(start, ranTo ?? start)).toBeGreaterThan(0.5);

    finder.freeze(animal.id);
    runFrames(30);
    expect(finder.nearestWithin(start, 50)?.location).toEqual(ranTo);
  });

  it("doesn't bring back animals the player already caught", () => {
    const scene = new Scene();
    const map = { getBearing: () => 0, getPitch: () => 70, on: () => {}, getCanvas: () => document.createElement("canvas") };
    const world = { scene, onFrame: () => () => {}, objectScale: () => 1, setObjectScale: () => {}, screenPosition: () => null } as unknown as World3d;
    const firstSpawn = spawnsNear(QUAD, AFTERNOON, ANIMALS)[0];
    createSpawnFinder(map as unknown as MapLibreMap, world, { now: () => AFTERNOON, isCaught: (id) => id === firstSpawn.id }).update(QUAD);
    expect(scene.children.length).toBe(spawnsNear(QUAD, AFTERNOON, ANIMALS).length - 1);
  });

  it("picks the closest animal under a tap, and ignores taps beside the animals", () => {
    const far = { center: { x: 100, y: 200, depth: 0.9 }, halfSize: 50, halfHeight: 40 };
    const near = { center: { x: 120, y: 200, depth: 0.4 }, halfSize: 80, halfHeight: 60 };
    expect(animalUnderTap({ x: 110, y: 200 }, [far, near])).toBe(1);
    expect(animalUnderTap({ x: 500, y: 200 }, [far, near])).toBeNull();
    // Above a short animal's back is not on it.
    expect(animalUnderTap({ x: 100, y: 130 }, [far])).toBeNull();
    expect(animalUnderTap({ x: 110, y: 200 }, [{ center: null, halfSize: 0, halfHeight: 0 }])).toBeNull();
  });
});
