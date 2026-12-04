// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createClimbing, GROUND_METERS } from "../src/climbing";
import { type CampusData, createCampusMap } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { type LngLat, pointInDirection } from "../src/geo";
import { heightOnStairs } from "../src/stairs";

// The door code uses map coordinates from MapLibre, which needs WebGL; this stand-in does the same math.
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

// Two square buildings side by side, about 40 m wide each: a 10 m one and an 11 m one just east of it.
function square(west: number, height: number, id: number) {
  const [south, north, east] = [40.1, 40.10036, west + 0.00047];
  return {
    type: "Feature" as const,
    properties: { id, look: "brick", height, name: `Building ${id}` },
    geometry: { type: "Polygon" as const, coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
  };
}
const smallCampus = createCampusMap({
  bounds: [40.09, -88.3, 40.11, -88.2],
  buildings: { type: "FeatureCollection", features: [square(-88.25, 10, 0), square(-88.24953, 11, 1)] },
  labels: { type: "FeatureCollection", features: [] },
  doors: [{ id: "door-0", buildingId: 0, buildingName: "Building 0", location: [-88.249765, 40.1] }],
  rooms: [],
  busStops: [],
} as CampusData);

const middleOfWest: LngLat = [-88.249765, 40.10018];
const middleOfEast: LngLat = [-88.249295, 40.10018];
const southOfWest: LngLat = [-88.249765, 40.0998];
const wallsHold = () => true;

// Walks in small steps along a route, the way the game moves the player.
function walk(climbing: ReturnType<typeof createClimbing>, route: LngLat[], hopMeters = 0): LngLat {
  let location = route[0];
  for (const next of route.slice(1)) {
    if (climbing.isStepBlocked(location, next, hopMeters)) {
      break;
    }
    location = next;
    climbing.update(location, 1 / 30);
  }
  return location;
}

function line(from: LngLat, bearing: number, meters: number, stepMeters = 0.25): LngLat[] {
  return Array.from({ length: Math.ceil(meters / stepMeters) + 1 }, (_, index) => pointInDirection(from, bearing, index * stepMeters));
}

describe("climbing", () => {
  it("on the ground, a jump doesn't get over a wall", () => {
    const climbing = createClimbing(smallCampus, wallsHold);
    expect(climbing.isStepBlocked(southOfWest, middleOfWest, 0)).toBe(true);
    expect(climbing.isStepBlocked(southOfWest, middleOfWest, 0.9)).toBe(true);
  });

  it("climbs the stairs inside a building up to its roof", () => {
    const climbing = createClimbing(smallCampus, wallsHold);
    const stairs = climbing.stairsOf(0);
    if (stairs === null) {
      throw new Error("The building has no stairs");
    }
    expect(climbing.insideBuilding(stairs.bottom)).toBe(0);
    walk(climbing, line(stairs.bottom, stairs.bearing, stairs.lengthMeters));
    expect(climbing.elevation()).toBeCloseTo(smallCampus.roofHeight(0), 0);
    // On top, the player is on the roof, not inside.
    expect(climbing.insideBuilding(stairs.top)).toBeNull();
  });

  it("from a roof, walks off the edge and drops safely to the ground", () => {
    const climbing = createClimbing(smallCampus, wallsHold);
    const stairs = climbing.stairsOf(0);
    if (stairs === null) {
      throw new Error("The building has no stairs");
    }
    const top = walk(climbing, line(stairs.bottom, stairs.bearing, stairs.lengthMeters));
    // Off the west side, away from the stairs (walking back over them would just go back down).
    const offTheEdge = walk(climbing, [top, ...line(top, 270, 40).slice(1)]);
    expect(smallCampus.buildingAt(offTheEdge)).toBeNull();
    for (let frame = 0; frame < 120; frame++) {
      climbing.update(offTheEdge, 1 / 30);
    }
    expect(climbing.elevation()).toBeLessThanOrEqual(GROUND_METERS);
  });

  it("from a roof, jumps over the wall onto a slightly taller roof, but can't just walk onto it", () => {
    const climbing = createClimbing(smallCampus, wallsHold);
    const stairs = climbing.stairsOf(0);
    if (stairs === null) {
      throw new Error("The building has no stairs");
    }
    walk(climbing, line(stairs.bottom, stairs.bearing, stairs.lengthMeters));
    const onRoof = walk(climbing, [stairs.top, middleOfWest]);
    expect(climbing.isStepBlocked(onRoof, middleOfEast, 0)).toBe(true);
    expect(climbing.isStepBlocked(onRoof, middleOfEast, 0.9)).toBe(false);
  });
});

describe("stairs on real campus buildings", () => {
  const campus = createCampusMap(campusData as CampusData);

  it("puts stairs inside the SDRP and the Illini Union, rising to the roof", () => {
    const climbing = createClimbing(campus, wallsHold);
    for (const name of ["Student Dining and Residential Programs", "Illini Union"]) {
      const building = campus.buildingNamed(name) as number;
      const stairs = climbing.stairsOf(building);
      expect(stairs).not.toBeNull();
      if (stairs !== null) {
        expect(campus.isInsideBuildingNumber(stairs.bottom, building)).toBe(true);
        expect(campus.isInsideBuildingNumber(stairs.top, building)).toBe(true);
        expect(heightOnStairs(stairs, stairs.bottom)).toBe(0);
        expect(heightOnStairs(stairs, stairs.top)).toBeCloseTo(campus.roofHeight(building), 1);
      }
    }
  });

  it("finds room for stairs in nearly every named building", () => {
    const climbing = createClimbing(campus, wallsHold);
    const named = campus.data.buildings.features.filter((building) => building.properties.name !== null);
    const withStairs = named.filter((building) => climbing.stairsOf(building.properties.id) !== null);
    expect(withStairs.length / named.length).toBeGreaterThan(0.9);
  });
});

describe("the Illini Union's second floor", () => {
  const campus = createCampusMap(campusData as CampusData);
  const union = campus.buildingNamed("Illini Union") as number;

  function climbTo(climbing: ReturnType<typeof createClimbing>, height: number): LngLat {
    const stairs = climbing.stairsOf(union);
    if (stairs === null) {
      throw new Error("The Union has no stairs");
    }
    const along = (height / stairs.topHeight) * stairs.lengthMeters;
    return walk(climbing, line(stairs.bottom, stairs.bearing, along));
  }

  // A spot off to the side of the stairs that's inside the Union.
  function besideStairs(climbing: ReturnType<typeof createClimbing>, from: LngLat): LngLat[] {
    const stairs = climbing.stairsOf(union);
    for (const side of [90, -90]) {
      const route = line(from, (stairs?.bearing ?? 0) + side, 5);
      if (route.every((point) => campus.isInsideBuildingNumber(point, union))) {
        return route;
      }
    }
    throw new Error("No room beside the stairs");
  }

  it("steps off the stairs onto the second floor and walks around up there", () => {
    const climbing = createClimbing(campus, wallsHold);
    const partway = climbTo(climbing, 5);
    const onSecondFloor = walk(climbing, besideStairs(climbing, partway));
    expect(climbing.elevation()).toBeCloseTo(5, 1);
    expect(climbing.insideBuilding(onSecondFloor)).toBe(union);
  });

  it("drops onto the second floor when stepping off higher up", () => {
    const climbing = createClimbing(campus, wallsHold);
    const higher = climbTo(climbing, 9);
    const landed = walk(climbing, besideStairs(climbing, higher));
    for (let frame = 0; frame < 90; frame++) {
      climbing.update(landed, 1 / 30);
    }
    expect(climbing.elevation()).toBeCloseTo(5, 1);
  });

  it("still goes all the way down the stairs past the second floor, and all the way up to the roof", () => {
    const climbing = createClimbing(campus, wallsHold);
    const stairs = climbing.stairsOf(union);
    if (stairs === null) {
      throw new Error("The Union has no stairs");
    }
    walk(climbing, line(stairs.bottom, stairs.bearing, stairs.lengthMeters));
    expect(climbing.elevation()).toBeCloseTo(campus.roofHeight(union), 0);
    walk(climbing, line(stairs.top, stairs.bearing + 180, stairs.lengthMeters));
    expect(climbing.elevation()).toBeLessThan(0.5);
  });
});
