// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { Scene, Vector3 } from "three";
import { createBuildingVisits } from "../src/buildingVisits";
import { createDoorFinder, doorFacing } from "../src/campusDoors";
import { counterSpot } from "../src/illiniCenter";
import { wallPiecesAroundDoors } from "../src/interior3d";
import { type CampusData, closestWallBearing, createCampusMap, isInsideRing } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { pointInDirection } from "../src/geo";
import type { World3d } from "../src/world3d";

// MapLibre needs WebGL, which tests don't have; the door code only uses its map coordinates.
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

const campus = createCampusMap(campusData as CampusData);
const MIDDLE_OF_THE_QUAD: [number, number] = [-88.2272, 40.1074];

function namedBuildingPoint(name: string): [number, number] {
  const label = campus.data.labels.features.find((feature) => feature.properties.name === name);
  if (label === undefined) {
    throw new Error(`${name} is not on the campus map`);
  }
  return label.geometry.coordinates as [number, number];
}

describe("campus buildings", () => {
  it("knows whether a point is inside a building's outline", () => {
    const square: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    expect(isInsideRing([0.5, 0.5], square)).toBe(true);
    expect(isInsideRing([1.5, 0.5], square)).toBe(false);
  });

  it("puts every building's name on that building, never on a lawn or a neighbor", () => {
    const data = campusData as unknown as CampusData;
    const ringsByName = new Map<string, number[][][]>();
    for (const building of data.buildings.features) {
      const name = building.properties.name;
      if (name !== null) {
        ringsByName.set(name, [...(ringsByName.get(name) ?? []), building.geometry.coordinates[0]]);
      }
    }
    const misplaced = data.labels.features
      .filter((label) => !(ringsByName.get(label.properties.name) ?? []).some((ring) => isInsideRing(label.geometry.coordinates as [number, number], ring as [number, number][])))
      .map((label) => label.properties.name);
    expect(misplaced).toEqual([]);
  });

  it("has real UIUC buildings, and the Quad lawn is open ground", () => {
    expect(campus.isInsideBuilding(namedBuildingPoint("Foellinger Auditorium"))).toBe(true);
    expect(campus.isInsideBuilding(MIDDLE_OF_THE_QUAD)).toBe(false);
  });

  it("stops the player at walls, but lets them walk out if they start inside", () => {
    const insideFoellinger = namedBuildingPoint("Foellinger Auditorium");
    expect(campus.isStepBlocked(MIDDLE_OF_THE_QUAD, insideFoellinger)).toBe(true);
    expect(campus.isStepBlocked(MIDDLE_OF_THE_QUAD, pointInDirection(MIDDLE_OF_THE_QUAD, 0, 5))).toBe(false);
    expect(campus.isStepBlocked(insideFoellinger, MIDDLE_OF_THE_QUAD)).toBe(false);
  });
});

describe("doors", () => {
  it("has a door on every building, named for the building or what it is", () => {
    const buildingsWithDoors = new Set(campus.doors.map((door) => door.buildingId));
    expect(buildingsWithDoors.size).toBe(campus.data.buildings.features.length);
    const names = new Set(campus.doors.map((door) => door.buildingName));
    expect(names.has("Illini Union")).toBe(true);
    expect(names.has("House")).toBe(true);
  });

  it("finds which way a building's wall runs", () => {
    const square: [number, number][] = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]];
    // Just south of the bottom wall, which runs east (90°).
    expect(closestWallBearing([0.0005, -0.00001], [square])).toBeCloseTo(90, 0);
  });

  it("turns each door to face out of its building, and skips doors between touching buildings", () => {
    const facings = campus.doors.map((door) => ({ door, facing: doorFacing(door, campus) }));
    const reachable = facings.filter(({ facing }) => facing !== null);
    expect(reachable.length).toBeGreaterThan(campus.doors.length * 0.9);
    for (const { door, facing } of reachable) {
      expect(campus.isInsideBuilding(pointInDirection(door.location, facing as number, 1))).toBe(false);
    }
  });

  it("shows an Open button at a door, opens it, and hides the button after walking away", () => {
    const unionDoor = campus.doors.find((door) => door.buildingName === "Illini Union" && doorFacing(door, campus) !== null);
    if (unionDoor === undefined) {
      throw new Error("The Illini Union has no door");
    }
    const scene = new Scene();
    const frameCallbacks: ((seconds: number) => void)[] = [];
    const world = { scene, onFrame: (callback: (seconds: number) => void) => frameCallbacks.push(callback) } as unknown as World3d;
    const doors = createDoorFinder(world, campus);
    const updateDoors = doors.update;
    const unionDoorModel = () => scene.children.find((child) => child.userData.doorId === unionDoor.id);
    const swing = () => frameCallbacks.forEach((callback) => callback(1));
    const openButton = () => document.querySelector<HTMLButtonElement>(".open-door-button");

    updateDoors(pointInDirection(unionDoor.location, 180, 60));
    expect(openButton()?.hidden).toBe(true);

    const justOutside = pointInDirection(unionDoor.location, doorFacing(unionDoor, campus) ?? 0, 1.5);
    updateDoors(justOutside);
    expect(openButton()?.hidden).toBe(false);
    expect(openButton()?.textContent).toBe("Open · Illini Union");

    expect(unionDoorModel()).toBeDefined();
    const hinge = () => unionDoorModel()?.children[2];

    openButton()?.click();
    swing();
    expect(Math.abs(hinge()?.rotation.y ?? 0)).toBeGreaterThan(1);
    expect(openButton()?.textContent).toBe("The door to Illini Union is open. Walk in!");
    expect(doors.openDoorNear(unionDoor.location, unionDoor.buildingId, 3)?.id).toBe(unionDoor.id);

    updateDoors(pointInDirection(unionDoor.location, 180, 60));
    swing();
    expect(openButton()?.hidden).toBe(true);
    expect(Math.abs(hinge()?.rotation.y ?? 0)).toBeLessThan(0.1);
  });
});

describe("going inside buildings", () => {
  const scene = new Scene();
  const world = { scene, onFrame: () => () => {} } as unknown as World3d;

  function unionDoorAndInside() {
    const union = campus.buildingNamed("Illini Union");
    const door = campus.doors.find((candidate) => candidate.buildingId === union && doorFacing(candidate, campus) !== null);
    if (union === null || door === undefined) {
      throw new Error("The Illini Union is missing");
    }
    const facing = doorFacing(door, campus) ?? 0;
    return { union, door, outside: pointInDirection(door.location, facing, 1.5), inside: pointInDirection(door.location, facing + 180, 1.5) };
  }

  it("only lets the player walk in through an open door, and back out the same way", () => {
    const { union, door, outside, inside } = unionDoorAndInside();
    const doors = createDoorFinder(world, campus);
    const entered: (number | null)[] = [];
    const visits = createBuildingVisits(campus, doors, (buildingId) => entered.push(buildingId));
    expect(campus.buildingAt(inside)).toBe(union);

    // Earlier tests leave their own Open buttons on the page, so use the newest one.
    const openButton = () => [...document.querySelectorAll<HTMLButtonElement>(".open-door-button")].at(-1);

    expect(visits.isStepBlocked(outside, inside)).toBe(true);
    doors.update(outside);
    expect(openButton()?.textContent).toBe("Open · Illini Union");
    openButton()?.click();
    expect(visits.isStepBlocked(outside, inside)).toBe(false);

    // Walking through: the door shuts behind, and from inside the button leads out.
    doors.update(inside);
    visits.update(inside);
    expect(visits.current()).toBe(union);
    expect(entered).toEqual([union]);
    expect(visits.isStepBlocked(inside, outside)).toBe(true);
    expect(openButton()?.textContent).toBe("Open · Leave Illini Union");

    openButton()?.click();
    expect(openButton()?.textContent).toBe("The door is open. Walk out!");
    expect(visits.isStepBlocked(inside, outside)).toBe(false);
    doors.update(outside);
    visits.update(outside);
    expect(entered).toEqual([union, null]);
    expect(visits.isStepBlocked(outside, inside)).toBe(true);
    expect(door.buildingName).toBe("Illini Union");
  });

  it("puts the Illini Center counter inside the Union", () => {
    const union = campus.buildingNamed("Illini Union") as number;
    const spot = counterSpot(campus, union);
    expect(spot).not.toBeNull();
    expect(campus.isInsideBuildingNumber(spot?.location ?? [0, 0], union)).toBe(true);
  });

  it("has real mapped rooms for some buildings, like the ARC", () => {
    const arc = campus.buildingNamed("Activities and Recreation Center") as number;
    expect(campus.roomsIn(arc).some((room) => room.name !== null)).toBe(true);
  });

  it("cuts a doorway into the wall where a door is", () => {
    const pieces = wallPiecesAroundDoors(new Vector3(0, 0, 0), new Vector3(10, 0, 0), [new Vector3(5, 0, 0.1)], 2);
    expect(pieces.map(([from, to]) => [from.x, to.x])).toEqual([
      [0, 4],
      [6, 10],
    ]);
  });
});
