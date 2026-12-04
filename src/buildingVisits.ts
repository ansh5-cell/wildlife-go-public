// Walking into and out of buildings. Walls are solid except right at an open door: open a building's
// door and walk through it to go in, and open it from inside to come back out.
import type { CampusMap, Door } from "./campusMap";
import type { LngLat } from "./geo";

// How close to an open door the player has to be to pass through the wall there. Generous, since lining
// up exactly with a door using the arrows is fiddly.
export const DOORWAY_METERS = 6;

export interface OpenDoors {
  openDoorNear(point: LngLat, buildingId: number, meters: number): Door | null;
}

export interface BuildingVisits {
  isStepBlocked(from: LngLat, to: LngLat): boolean;
  // Call with each new player location; notices walking in or out.
  update(playerLocation: LngLat): void;
  // The building the player is inside, or null outdoors.
  current(): number | null;
}

// insideAt says which building the player is inside; by default whichever one they stand in, but with
// height, standing on a roof counts as outside.
export function createBuildingVisits(
  campus: CampusMap,
  doors: OpenDoors,
  onChange: (insideBuildingId: number | null) => void,
  insideAt: (location: LngLat) => number | null = (location) => campus.buildingAt(location),
): BuildingVisits {
  let inside: number | null = null;

  const isAtOpenDoor = (from: LngLat, to: LngLat, buildingId: number) =>
    doors.openDoorNear(from, buildingId, DOORWAY_METERS) !== null || doors.openDoorNear(to, buildingId, DOORWAY_METERS) !== null;

  return {
    isStepBlocked(from, to) {
      const fromBuilding = campus.buildingAt(from);
      const toBuilding = campus.buildingAt(to);
      if (fromBuilding === toBuilding) {
        return false;
      }
      // Crossing a wall: going in needs that building's open door, and so does coming out.
      const canEnter = toBuilding === null || isAtOpenDoor(from, to, toBuilding);
      const canLeave = fromBuilding === null || isAtOpenDoor(from, to, fromBuilding);
      return !(canEnter && canLeave);
    },
    update(playerLocation) {
      const now = insideAt(playerLocation);
      if (now !== inside) {
        inside = now;
        onChange(inside);
      }
    },
    current: () => inside,
  };
}
