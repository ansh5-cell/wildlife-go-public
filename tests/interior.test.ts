// @vitest-environment jsdom
import { Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { type CampusData, createCampusMap } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { createClimbing } from "../src/climbing";
import { pointInDirection } from "../src/geo";
import { behindCamera, OUTDOOR_DISTANCE_METERS, OUTDOOR_HEIGHT_METERS, roomLimits } from "../src/insideCamera";
import { createInterior } from "../src/interior3d";
import { upperFloorsOf } from "../src/upperFloors";
import type { World3d } from "../src/world3d";

// The interior uses map coordinates from MapLibre, which needs WebGL; this stand-in does the same math.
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

const campus = createCampusMap(campusData as CampusData);
const harker = campus.buildingNamed("Harker Hall") as number;

describe("the camera indoors", () => {
  it("uses the usual spot outdoors", () => {
    const camera = behindCamera(null);
    expect(camera.distance).toBe(OUTDOOR_DISTANCE_METERS);
    expect(camera.height).toBe(OUTDOOR_HEIGHT_METERS);
    expect(camera.pitch).toBeCloseTo(79, 0);
  });

  it("comes closer with a wall behind the player, and stays under a low ceiling", () => {
    const camera = behindCamera({ maxDistanceBehind: 3, headroom: 2.4 });
    expect(camera.distance).toBeLessThan(3);
    expect(camera.height).toBeLessThan(2.4);
    // Still looking ahead at the player, not at the floor or the ceiling.
    expect(camera.pitch).toBeGreaterThan(60);
    expect(camera.pitch).toBeLessThan(85);
  });

  it("measures the room behind the player and the ceiling above inside a real building", () => {
    const stairs = createClimbing(campus, () => true).stairsOf(harker);
    if (stairs === null) {
      throw new Error("Harker Hall has no stairs");
    }
    const ceilings = [...upperFloorsOf(campus, harker), campus.roofHeight(harker)];
    // At the bottom of the stairs, facing up them, on the ground floor.
    const room = roomLimits(campus, harker, stairs.bottom, stairs.bearing, 0, ceilings);
    expect(room.headroom).toBeCloseTo(upperFloorsOf(campus, harker)[0], 1);
    // Backing toward the door the stairs start near, there's a wall within a few meters.
    expect(room.maxDistanceBehind).toBeLessThan(OUTDOOR_DISTANCE_METERS);
    expect(campus.buildingAt(pointInDirection(stairs.bottom, stairs.bearing + 180, room.maxDistanceBehind))).toBe(harker);
  });
});

describe("a building's inside", () => {
  function interior() {
    const scene = new Scene();
    const world = { scene, onFrame: () => () => {} } as unknown as World3d;
    const stairs = createClimbing(campus, () => true).stairsOf(harker);
    const made = createInterior(world, campus, harker, () => 0, stairs, upperFloorsOf(campus, harker));
    const meshesAbove = (height: number) => {
      let count = 0;
      scene.traverseVisible((child) => {
        // The stairs stay in every view, so they're not counted.
        let isStairs = false;
        child.traverseAncestors((ancestor) => {
          isStairs ||= ancestor.name === "stairs";
        });
        if (!isStairs && (child as { isMesh?: boolean }).isMesh && child.getWorldPosition(child.position.clone()).y > height) {
          count += 1;
        }
      });
      return count;
    };
    return { made, meshesAbove };
  }

  it("is enclosed in Behind view: full walls up to the roof, windows, and a ceiling", () => {
    const { made, meshesAbove } = interior();
    made.setCutaway(false, 0);
    expect(meshesAbove(campus.roofHeight(harker) - 1)).toBeGreaterThan(0);
  });

  it("is cut away in Top and 360 views: nothing above the player but low walls (and the stairs)", () => {
    const { made, meshesAbove } = interior();
    made.setCutaway(true, 0);
    expect(meshesAbove(3)).toBe(0);
  });
});
