// @vitest-environment jsdom
// A full trip through a real building, step by step, with the game's real wall and door rules:
// open a door, walk in, cross the building, open a door on the far side, and walk out.
import { Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import { createBuildingVisits } from "../src/buildingVisits";
import { createDoorFinder, doorFacing } from "../src/campusDoors";
import { type CampusData, createCampusMap, type Door } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { distanceInMeters, type LngLat, pointInDirection } from "../src/geo";
import { bearingBetween } from "../src/animalMovement";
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

const campus = createCampusMap(campusData as CampusData);
const STEP_METERS = 0.5;

function setUpGame() {
  const world = { scene: new Scene(), onFrame: () => () => {} } as unknown as World3d;
  const doors = createDoorFinder(world, campus);
  const visits = createBuildingVisits(campus, doors, () => {});
  let location: LngLat = [0, 0];
  const openButton = () => [...document.querySelectorAll<HTMLButtonElement>(".open-door-button")].at(-1);
  return {
    place(spot: LngLat) {
      location = spot;
      doors.update(location);
      visits.update(location);
    },
    // Walks in a straight line toward a spot, the way the game moves the player, until a wall stops them.
    walkTo(target: LngLat): LngLat {
      while (distanceInMeters(location, target) > STEP_METERS) {
        const next = pointInDirection(location, bearingBetween(location, target), STEP_METERS);
        if (visits.isStepBlocked(location, next)) {
          break;
        }
        location = next;
        doors.update(location);
        visits.update(location);
      }
      return location;
    },
    openButton,
    visits,
  };
}

function spotOutside(door: Door, meters: number): LngLat {
  return pointInDirection(door.location, doorFacing(door, campus) ?? 0, meters);
}

function spotInside(door: Door, meters: number): LngLat {
  return pointInDirection(door.location, (doorFacing(door, campus) ?? 0) + 180, meters);
}

// A route between two spots inside a building, a meter at a time, found by searching outward
// (breadth first) over spots inside it. Each waypoint is a step a player could take.
function routeInside(buildingId: number, from: LngLat, to: LngLat): LngLat[] {
  const metersPerDegreeLatitude = 111_320;
  const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos((from[1] * Math.PI) / 180);
  const toSpot = (x: number, y: number): LngLat => [from[0] + x / metersPerDegreeLongitude, from[1] + y / metersPerDegreeLatitude];
  const goal = [Math.round((to[0] - from[0]) * metersPerDegreeLongitude), Math.round((to[1] - from[1]) * metersPerDegreeLatitude)];
  const cameFrom = new Map<string, string | null>([["0,0", null]]);
  const queue: [number, number][] = [[0, 0]];
  while (queue.length > 0) {
    const [x, y] = queue.shift() as [number, number];
    if (Math.abs(x - goal[0]) <= 1 && Math.abs(y - goal[1]) <= 1) {
      const route: LngLat[] = [to];
      for (let key: string | null = `${x},${y}`; key !== null; key = cameFrom.get(key) ?? null) {
        const [routeX, routeY] = key.split(",").map(Number);
        route.unshift(toSpot(routeX, routeY));
      }
      return route;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`;
      if (!cameFrom.has(key) && campus.isInsideBuildingNumber(toSpot(x + dx, y + dy), buildingId)) {
        cameFrom.set(key, `${x},${y}`);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  return [];
}

describe("walking through a building", () => {
  it("goes in one door of the SDRP, across, and out a door on the other side", () => {
    const sdrp = campus.buildingNamed("Student Dining and Residential Programs");
    const sdrpDoors = campus.doors.filter((door) => door.buildingId === sdrp && doorFacing(door, campus) !== null);
    expect(sdrpDoors.length).toBeGreaterThanOrEqual(3);
    // The two doors farthest apart: one on each side of the building.
    let [entrance, exit] = [sdrpDoors[0], sdrpDoors[1]];
    for (const first of sdrpDoors) {
      for (const second of sdrpDoors) {
        if (distanceInMeters(first.location, second.location) > distanceInMeters(entrance.location, exit.location)) {
          [entrance, exit] = [first, second];
        }
      }
    }
    const game = setUpGame();

    // Outside, with the door shut, the wall stops the player.
    game.place(spotOutside(entrance, 3));
    expect(game.openButton()?.textContent).toBe("Open · Student Dining and Residential Programs");
    game.walkTo(spotInside(entrance, 3));
    expect(game.visits.current()).toBeNull();

    // Open it and walk in. The door shuts behind them.
    game.openButton()?.click();
    game.walkTo(spotInside(entrance, 3));
    expect(game.visits.current()).toBe(sdrp);

    // Walk across the building to the far door, around inside corners the way a player would.
    const route = routeInside(sdrp as number, spotInside(entrance, 3), spotInside(exit, 3));
    expect(route.length).toBeGreaterThan(0);
    let reached = spotInside(entrance, 3);
    for (const waypoint of route) {
      reached = game.walkTo(waypoint);
    }
    expect(distanceInMeters(reached, spotInside(exit, 3))).toBeLessThan(1);
    expect(game.visits.current()).toBe(sdrp);

    // From inside, the button leads out. Shut, the wall holds; opened, they walk out.
    expect(game.openButton()?.textContent).toBe("Open · Leave Student Dining and Residential Programs");
    game.walkTo(spotOutside(exit, 3));
    expect(game.visits.current()).toBe(sdrp);
    game.openButton()?.click();
    game.walkTo(spotOutside(exit, 3));
    expect(game.visits.current()).toBeNull();
  });
});

describe("doors across campus", () => {
  // Walks through every named building on campus, which is slow when every test file runs at once.
  it("lets the player cross every named building from one door to its farthest door", () => {
    const named = campus.data.buildings.features
      .filter((building) => building.properties.name !== null)
      .map((building) => building.properties.id);
    const stuck: string[] = [];
    let checked = 0;
    for (const buildingId of named) {
      const doors = campus.doors.filter((door) => door.buildingId === buildingId && doorFacing(door, campus) !== null);
      if (doors.length < 2) {
        continue;
      }
      const first = doors[0];
      const farthest = doors.reduce((best, door) =>
        distanceInMeters(first.location, door.location) > distanceInMeters(first.location, best.location) ? door : best,
      );
      const start = spotInside(first, 2);
      const end = spotInside(farthest, 2);
      if (!campus.isInsideBuildingNumber(start, buildingId) || !campus.isInsideBuildingNumber(end, buildingId)) {
        continue;
      }
      checked += 1;
      if (routeInside(buildingId, start, end).length === 0) {
        stuck.push(campus.buildingName(buildingId) ?? String(buildingId));
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(stuck).toEqual([]);
  }, 120_000);
});
