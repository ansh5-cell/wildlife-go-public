// The UIUC campus from OpenStreetMap: building outlines (so walls are solid), names, and doors.
// `npm run build:campus` refreshes public/campusMap.json.
import type { FeatureCollection, Point, Polygon } from "geojson";
import { distanceInMeters, type LngLat } from "./geo";

export interface Door {
  id: string;
  buildingId: number;
  buildingName: string;
  location: LngLat;
}

export interface BusStop {
  id: string;
  name: string;
  location: LngLat;
}

export interface Room {
  buildingId: number;
  name: string | null;
  ring: LngLat[];
}

// The shape of campusMap.json.
export interface CampusData {
  bounds: number[];
  buildings: FeatureCollection<Polygon, { id: number; look: string; height: number; name: string | null; dorm?: boolean }>;
  labels: FeatureCollection<Point, { name: string }>;
  doors: { id: string; buildingId: number; buildingName: string; location: number[] }[];
  rooms: { buildingId: number; name: string | null; ring: number[][] }[];
  busStops: { id: string; name: string; location: number[] }[];
}

export interface CampusMap {
  data: CampusData;
  doors: readonly Door[];
  isInsideBuilding(point: LngLat): boolean;
  // Walls are solid: a step from outside into a building is blocked. A player who starts inside
  // (their real location is indoors) can still walk out.
  isStepBlocked(from: LngLat, to: LngLat): boolean;
  doorsNear(point: LngLat, meters: number): Door[];
  // The compass direction of the building wall closest to a point, or null if no building is near.
  wallBearingAt(point: LngLat): number | null;
  // Which building a point is inside, or null outdoors.
  buildingAt(point: LngLat): number | null;
  isInsideBuildingNumber(point: LngLat, buildingId: number): boolean;
  buildingOutline(buildingId: number): LngLat[];
  buildingName(buildingId: number): string | null;
  buildingNamed(name: string): number | null;
  roomsIn(buildingId: number): Room[];
  // Whether a building is a residence hall, with dorm rooms inside (see dormLayout.ts).
  isDorm(buildingId: number): boolean;
  busStops: readonly BusStop[];
  // The height of a building's roof, where the player stands on top of it.
  roofHeight(buildingId: number): number;
  // The closest bus stop to a point.
  nearestBusStop(point: LngLat): BusStop | null;
}

type Ring = LngLat[];

// Each building's roof is a slab this thick on top of its walls (drawn in campusStyle).
export const ROOF_THICKNESS_METERS = 0.6;

// Buildings are grouped into small squares so a lookup only checks the few buildings nearby.
const GRID_DEGREES = 0.001;

function gridKey(cellX: number, cellY: number): string {
  return `${cellX}:${cellY}`;
}

function cellRange(values: number[]): number[] {
  const cells: number[] = [];
  for (let cell = Math.floor(Math.min(...values) / GRID_DEGREES); cell <= Math.floor(Math.max(...values) / GRID_DEGREES); cell++) {
    cells.push(cell);
  }
  return cells;
}

function buildGrid(rings: Ring[]): Map<string, Ring[]> {
  const grid = new Map<string, Ring[]>();
  for (const ring of rings) {
    for (const cellX of cellRange(ring.map((corner) => corner[0]))) {
      for (const cellY of cellRange(ring.map((corner) => corner[1]))) {
        const key = gridKey(cellX, cellY);
        grid.set(key, [...(grid.get(key) ?? []), ring]);
      }
    }
  }
  return grid;
}

// Ray casting: count how many walls a line from the point crosses; an odd count means it's inside.
export function isInsideRing(point: LngLat, ring: Ring): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    const crosses = y1 > point[1] !== y2 > point[1] && point[0] < ((x2 - x1) * (point[1] - y1)) / (y2 - y1) + x1;
    if (crosses) {
      inside = !inside;
    }
  }
  return inside;
}

// The closest wall of the given buildings to a point, as the compass direction the wall runs.
export function closestWallBearing(point: LngLat, rings: Ring[]): number | null {
  // Flat-ground meters around the point are accurate enough at the scale of one building.
  const metersPerDegreeLatitude = 111_320;
  const metersPerDegreeLongitude = metersPerDegreeLatitude * Math.cos((point[1] * Math.PI) / 180);
  const toMeters = ([longitude, latitude]: LngLat) => [
    (longitude - point[0]) * metersPerDegreeLongitude,
    (latitude - point[1]) * metersPerDegreeLatitude,
  ];
  let best: { distance: number; bearing: number } | null = null;
  for (const ring of rings) {
    for (let index = 0; index < ring.length - 1; index++) {
      const [ax, ay] = toMeters(ring[index]);
      const [bx, by] = toMeters(ring[index + 1]);
      const length = Math.hypot(bx - ax, by - ay);
      if (length === 0) {
        continue;
      }
      // Distance from the point (now at 0, 0) to the wall segment.
      const along = Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / length ** 2));
      const distance = Math.hypot(ax + along * (bx - ax), ay + along * (by - ay));
      if (best === null || distance < best.distance) {
        best = { distance, bearing: (Math.atan2(bx - ax, by - ay) * 180) / Math.PI };
      }
    }
  }
  return best === null ? null : ((best.bearing % 360) + 360) % 360;
}

export function createCampusMap(data: CampusData): CampusMap {
  const outlines = data.buildings.features.map((building) => building.geometry.coordinates[0] as Ring);
  const buildingGrid = buildGrid(outlines);
  const doors: Door[] = data.doors.map((door) => ({ ...door, location: door.location as LngLat }));
  const rooms: Room[] = data.rooms.map((room) => ({ ...room, ring: room.ring as LngLat[] }));
  const idByOutline = new Map(outlines.map((ring, buildingId) => [ring, buildingId]));
  // A building's size, for telling nested buildings apart: twice its area in square degrees (shoelace).
  const sizes = new Map(
    outlines.map((ring) => {
      let twiceArea = 0;
      for (let index = 0; index < ring.length - 1; index++) {
        twiceArea += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
      }
      return [ring, Math.abs(twiceArea)];
    }),
  );
  const sizeOf = (ring: Ring) => sizes.get(ring) ?? 0;
  const busStops: BusStop[] = data.busStops.map((stop) => ({ ...stop, location: stop.location as LngLat }));

  // Some buildings sit inside others (like the Illini Union Art Gallery inside the Union); the
  // innermost one, the smallest that contains the point, is the one the player is in.
  function buildingAt(point: LngLat): number | null {
    const nearbyBuildings = buildingGrid.get(gridKey(Math.floor(point[0] / GRID_DEGREES), Math.floor(point[1] / GRID_DEGREES)));
    const containing = nearbyBuildings?.filter((candidate) => isInsideRing(point, candidate)) ?? [];
    if (containing.length === 0) {
      return null;
    }
    const smallest = containing.reduce((best, ring) => (sizeOf(ring) < sizeOf(best) ? ring : best));
    return idByOutline.get(smallest) ?? null;
  }

  function isInsideBuilding(point: LngLat): boolean {
    return buildingAt(point) !== null;
  }

  return {
    data,
    doors,
    isInsideBuilding,
    isStepBlocked: (from, to) => isInsideBuilding(to) && !isInsideBuilding(from),
    doorsNear: (point, meters) => doors.filter((door) => distanceInMeters(point, door.location) <= meters),
    wallBearingAt(point) {
      const cellX = Math.floor(point[0] / GRID_DEGREES);
      const cellY = Math.floor(point[1] / GRID_DEGREES);
      const nearbyRings = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => buildingGrid.get(gridKey(cellX + dx, cellY + dy)) ?? []));
      return closestWallBearing(point, nearbyRings);
    },
    buildingAt,
    isInsideBuildingNumber: (point, buildingId) => outlines[buildingId] !== undefined && isInsideRing(point, outlines[buildingId]),
    buildingOutline: (buildingId) => outlines[buildingId] ?? [],
    buildingName: (buildingId) => data.buildings.features[buildingId]?.properties.name ?? null,
    buildingNamed(name) {
      const index = data.buildings.features.findIndex((building) => building.properties.name === name);
      return index === -1 ? null : index;
    },
    roomsIn: (buildingId) => rooms.filter((room) => room.buildingId === buildingId),
    busStops,
    roofHeight: (buildingId) => (data.buildings.features[buildingId]?.properties.height ?? 0) + ROOF_THICKNESS_METERS,
    isDorm: (buildingId) => data.buildings.features[buildingId]?.properties.dorm === true,
    nearestBusStop(point) {
      let nearest: BusStop | null = null;
      for (const stop of busStops) {
        if (nearest === null || distanceInMeters(point, stop.location) < distanceInMeters(point, nearest.location)) {
          nearest = stop;
        }
      }
      return nearest;
    },
  };
}

// The campus data is big, so it's downloaded as a plain data file instead of being bundled into the game's code.
export async function loadCampusMap(): Promise<CampusMap> {
  const response = await fetch(`${import.meta.env.BASE_URL}campusMap.json`);
  if (!response.ok) {
    throw new Error(`Couldn't load the campus map (${response.status})`);
  }
  return createCampusMap((await response.json()) as CampusData);
}

// Doors of unnamed buildings carry a word like these instead of a name, which wouldn't help anyone.
const GENERIC_BUILDING_NAMES = new Set(["", "building", "house"]);

// The name of the closest named building to a spot, found by its doors, or null if none has a name.
export function nearestBuildingName(campus: Pick<CampusMap, "doors">, location: LngLat): string | null {
  let nearest: string | null = null;
  let nearestMeters = Number.POSITIVE_INFINITY;
  for (const door of campus.doors) {
    if (!GENERIC_BUILDING_NAMES.has(door.buildingName.trim().toLowerCase())) {
      const meters = distanceInMeters(location, door.location);
      if (meters < nearestMeters) {
        nearest = door.buildingName;
        nearestMeters = meters;
      }
    }
  }
  return nearest;
}
