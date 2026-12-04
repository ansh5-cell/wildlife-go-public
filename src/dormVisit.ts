// Visit links: localhost:5173/?visit=Townsend%20Hall%20474 starts the player in the hallway outside that
// dorm room's door, on its floor, facing it; ?visit=Townsend%20Hall starts them outside the building's
// door, facing it.
import { doorFacing } from "./campusDoors";
import type { CampusMap } from "./campusMap";
import { DORM_FLOOR_HEIGHT_METERS } from "./dormLayout";
import { type LngLat, pointInDirection } from "./geo";
import { dormLayoutFor } from "./interior3d";
import type { Staircase } from "./stairs";

// How far out in the hallway from the doorway the player starts.
const OUTSIDE_DOOR_METERS = 1;
const METERS_PER_DEGREE_LATITUDE = 110_540;

export interface DormVisit {
  hall: string;
  room: string;
  spot: LngLat;
  height: number;
  heading: number;
}

// "Townsend Hall 474" → where to start, or null if there's no such hall or room.
export function dormVisitFrom(link: string | null, campus: CampusMap, stairsOf: (buildingId: number) => Staircase | null): DormVisit | null {
  const match = link?.trim().match(/^(.*\S)\s+(\d{3})$/);
  if (match === null || match === undefined) {
    return null;
  }
  const [, hall, room] = match;
  const buildingId = campus.buildingNamed(hall);
  if (buildingId === null || !campus.isDorm(buildingId)) {
    return null;
  }
  const layout = dormLayoutFor(campus, buildingId, stairsOf(buildingId));
  const target = layout?.rooms.find((each) => each.label === room && each.floor === Math.floor(Number(room) / 100));
  if (target === undefined) {
    return null;
  }
  // From the middle of the room out through the doorway, a step into the hallway.
  const out = [target.door[0] - target.middle[0], target.door[1] - target.middle[1]];
  const outMeters = Math.hypot(out[0] * Math.cos((target.door[1] * Math.PI) / 180), out[1]) * METERS_PER_DEGREE_LATITUDE;
  const spot: LngLat = [target.door[0] + (out[0] * OUTSIDE_DOOR_METERS) / outMeters, target.door[1] + (out[1] * OUTSIDE_DOOR_METERS) / outMeters];
  const east = -out[0] * Math.cos((spot[1] * Math.PI) / 180);
  const north = -out[1];
  return { hall, room, spot, height: (target.floor - 1) * DORM_FLOOR_HEIGHT_METERS, heading: (Math.atan2(east, north) * 180) / Math.PI };
}

// How far out from a building's door the player starts.
const OUTSIDE_BUILDING_METERS = 3;

// "Townsend Hall" → just outside its door, facing it, or null if there's no such building or door.
export function buildingVisitFrom(link: string | null, campus: CampusMap): { building: string; spot: LngLat; heading: number } | null {
  const name = link?.trim() ?? "";
  const buildingId = name === "" ? null : campus.buildingNamed(name);
  if (buildingId === null) {
    return null;
  }
  for (const door of campus.doors.filter((each) => each.buildingId === buildingId)) {
    const facing = doorFacing(door, campus);
    if (facing !== null) {
      return { building: name, spot: pointInDirection(door.location, facing, OUTSIDE_BUILDING_METERS), heading: facing + 180 };
    }
  }
  return null;
}
