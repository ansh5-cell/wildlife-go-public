// The stairs inside each building, which lead up past its second floor to its roof. A staircase is a
// straight run of steps from the floor to roof height; walking along it raises the player, a bit at a time.
import { doorFacing } from "./campusDoors";
import type { CampusMap } from "./campusMap";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { bearingBetween } from "./animalMovement";

// Stairs are this wide where there's room; tight buildings get narrower ones, down to a ladder.
export const STAIRS_WIDTH_METERS = 1.8;
const NARROW_STAIRS_WIDTH_METERS = 1.2;
const LADDER_WIDTH_METERS = 0.8;
const LADDER_RUN_METERS = 1;
// The stairs start this far in from the door, so there's room to walk in first.
const STAIRS_START_IN_FROM_DOOR_METERS = 4;
// Stairs rise one meter for every this many meters of run: steep, so climbing is quick.
const RUN_PER_METER_OF_RISE = 1.4;
const SHORTEST_RUN_METERS = 5;
const LONGEST_RUN_METERS = 18;
// When the door spots don't work, stairs are tried from spots all over the inside, about this many.
const SEARCH_SPOTS = 60;

export interface Staircase {
  buildingId: number;
  bottom: LngLat;
  top: LngLat;
  // The compass direction you face walking up.
  bearing: number;
  lengthMeters: number;
  widthMeters: number;
  // The height of the roof the stairs lead to.
  topHeight: number;
}

interface Placement {
  bottom: LngLat;
  bearing: number;
}

// Whether a straight run of stairs fits inside the building, edges and all, without crossing any smaller
// building that sits inside this one.
function fitsInside(campus: CampusMap, buildingId: number, { bottom, bearing }: Placement, length: number, width: number): boolean {
  // Checked about every half meter, and always at the very top, so no end pokes through a wall.
  const checks = Math.max(4, Math.ceil(length / 0.5));
  for (let check = 0; check <= checks; check++) {
    const middle = pointInDirection(bottom, bearing, (check / checks) * length);
    for (const sideways of [-width / 2, 0, width / 2]) {
      if (campus.buildingAt(pointInDirection(middle, bearing + 90, sideways)) !== buildingId) {
        return false;
      }
    }
  }
  return true;
}

// Spots spread over the inside of the building, for trying stairs anywhere when the doors don't work.
function insideSpots(campus: CampusMap, buildingId: number): LngLat[] {
  const outline = campus.buildingOutline(buildingId);
  const longitudes = outline.map((corner) => corner[0]);
  const latitudes = outline.map((corner) => corner[1]);
  const [west, east, south, north] = [Math.min(...longitudes), Math.max(...longitudes), Math.min(...latitudes), Math.max(...latitudes)];
  const across = Math.ceil(Math.sqrt(SEARCH_SPOTS));
  const spots: LngLat[] = [];
  for (let column = 0; column < across; column++) {
    for (let row = 0; row < across; row++) {
      const spot: LngLat = [west + ((column + 0.5) / across) * (east - west), south + ((row + 0.5) / across) * (north - south)];
      if (campus.buildingAt(spot) === buildingId) {
        spots.push(spot);
      }
    }
  }
  // Spots nearer the middle first, since they have the most room around them.
  const middle: LngLat = [(west + east) / 2, (south + north) / 2];
  return spots.sort((first, second) => distanceInMeters(first, middle) - distanceInMeters(second, middle));
}

function staircase(buildingId: number, { bottom, bearing }: Placement, length: number, width: number, topHeight: number): Staircase {
  return {
    buildingId,
    bottom,
    top: pointInDirection(bottom, bearing, length),
    bearing: ((bearing % 360) + 360) % 360,
    lengthMeters: length,
    widthMeters: width,
    topHeight,
  };
}

// Finds a spot for a building's stairs, so every building has a way up to its upper floor and roof:
// first in from a door heading inward (or along the wall); then anywhere inside, shorter and narrower if
// need be; and in the tiniest buildings, a ladder-steep stair. Null only for a building with no inside.
export function staircaseFor(campus: CampusMap, buildingId: number): Staircase | null {
  const topHeight = campus.roofHeight(buildingId);
  const length = Math.min(LONGEST_RUN_METERS, Math.max(SHORTEST_RUN_METERS, topHeight * RUN_PER_METER_OF_RISE));
  const runLengths = [length, Math.max(SHORTEST_RUN_METERS, length * 0.6), SHORTEST_RUN_METERS];

  const fromDoors: Placement[] = [];
  for (const door of campus.doors.filter((candidate) => candidate.buildingId === buildingId)) {
    const facing = doorFacing(door, campus);
    if (facing === null) {
      continue;
    }
    const inward = facing + 180;
    const bottom = pointInDirection(door.location, inward, STAIRS_START_IN_FROM_DOOR_METERS);
    fromDoors.push({ bottom, bearing: inward }, { bottom, bearing: inward + 90 }, { bottom, bearing: inward - 90 });
  }
  for (const runLength of runLengths) {
    const fit = fromDoors.find((placement) => fitsInside(campus, buildingId, placement, runLength, STAIRS_WIDTH_METERS));
    if (fit !== undefined) {
      return staircase(buildingId, fit, runLength, STAIRS_WIDTH_METERS, topHeight);
    }
  }

  const spots = insideSpots(campus, buildingId);
  const anywhere = spots.flatMap((bottom) => [0, 45, 90, 135, 180, 225, 270, 315].map((bearing) => ({ bottom, bearing })));
  for (const width of [STAIRS_WIDTH_METERS, NARROW_STAIRS_WIDTH_METERS]) {
    for (const runLength of [...runLengths, 3.5, 2.5]) {
      const fit = anywhere.find((placement) => fitsInside(campus, buildingId, placement, runLength, width));
      if (fit !== undefined) {
        return staircase(buildingId, fit, runLength, width, topHeight);
      }
    }
  }

  // The tiniest buildings: a ladder at the roomiest spot, fitting if it can.
  const ladder = anywhere.find((placement) => fitsInside(campus, buildingId, placement, LADDER_RUN_METERS, LADDER_WIDTH_METERS));
  if (ladder !== undefined) {
    return staircase(buildingId, ladder, LADDER_RUN_METERS, LADDER_WIDTH_METERS, topHeight);
  }
  const outline = campus.buildingOutline(buildingId).slice(0, -1);
  if (outline.length === 0) {
    return null;
  }
  const middle: LngLat = spots[0] ?? [
    outline.reduce((sum, corner) => sum + corner[0], 0) / outline.length,
    outline.reduce((sum, corner) => sum + corner[1], 0) / outline.length,
  ];
  return staircase(buildingId, { bottom: pointInDirection(middle, 180, LADDER_RUN_METERS / 2), bearing: 0 }, LADDER_RUN_METERS, LADDER_WIDTH_METERS, topHeight);
}

// How high the stairs are under a point, or null if the point isn't on them.
export function heightOnStairs(stairs: Staircase, point: LngLat): number | null {
  const distance = distanceInMeters(stairs.bottom, point);
  if (distance === 0) {
    return 0;
  }
  const angle = ((bearingBetween(stairs.bottom, point) - stairs.bearing) * Math.PI) / 180;
  const along = Math.cos(angle) * distance;
  const sideways = Math.sin(angle) * distance;
  // A little slack at the ends, so standing right on the top or bottom step counts as on the stairs.
  if (along < -0.1 || along > stairs.lengthMeters + 0.1 || Math.abs(sideways) > stairs.widthMeters / 2) {
    return null;
  }
  return (Math.min(Math.max(along, 0), stairs.lengthMeters) / stairs.lengthMeters) * stairs.topHeight;
}

// How far a point is from the stairs' footprint, in meters (0 if it's on them).
export function distanceFromStairs(stairs: Staircase, point: LngLat): number {
  const distance = distanceInMeters(stairs.bottom, point);
  const angle = ((bearingBetween(stairs.bottom, point) - stairs.bearing) * Math.PI) / 180;
  const along = Math.cos(angle) * distance;
  const sideways = Math.abs(Math.sin(angle) * distance);
  const pastEnds = Math.max(0, -along, along - stairs.lengthMeters);
  const pastSides = Math.max(0, sideways - stairs.widthMeters / 2);
  return Math.hypot(pastEnds, pastSides);
}

// The corners of the stairs' footprint, widened by `margin`, for cutting an opening in a floor.
export function stairsOutline(stairs: Staircase, margin: number): LngLat[] {
  const halfWidth = stairs.widthMeters / 2 + margin;
  const start = pointInDirection(stairs.bottom, stairs.bearing + 180, margin);
  const end = pointInDirection(stairs.top, stairs.bearing, margin);
  return [
    pointInDirection(start, stairs.bearing - 90, halfWidth),
    pointInDirection(end, stairs.bearing - 90, halfWidth),
    pointInDirection(end, stairs.bearing + 90, halfWidth),
    pointInDirection(start, stairs.bearing + 90, halfWidth),
  ];
}
