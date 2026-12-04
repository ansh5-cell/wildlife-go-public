// How high the player is, and where height lets them go:
// - On the ground, walls stop them (jumping is just a hop); they get into buildings through doors.
// - Inside a building, its stairs lead up to the roof; walking along them raises the player. Some
//   buildings have upper floors partway up, reached by stepping off the stairs.
// - Up high (on a roof), they can walk off an edge and drop safely to whatever is below, or jump over
//   walls onto roofs up to a jump's height above them. Taller walls still stop them.
import type { CampusMap } from "./campusMap";
import type { LngLat } from "./geo";
import { heightOnStairs, type Staircase, staircaseFor } from "./stairs";
import { upperFloorsOf } from "./upperFloors";

// Small rises, like a stair step or a curb, are walked up without jumping.
export const STEP_UP_METERS = 0.4;
// Below this height the player counts as on the ground (or a building's floor).
export const GROUND_METERS = 0.3;
// Within this much of the roof, the player counts as on top of the building, not inside it.
const ON_TOP_METERS = 0.5;
// How close to the stairs' height the player has to be to walk onto them, rather than under them.
const STAIRS_CATCH_METERS = 1;
const GRAVITY_METERS_PER_SECOND_SQUARED = 20;

export interface Climbing {
  elevation(): number;
  // The building the player is inside (below its roof), or null when outdoors or on a roof.
  insideBuilding(location: LngLat): number | null;
  // Whether a step is blocked, given how high a jump has them right now (0 when not jumping).
  // groundRules decides steps on the ground, where only open doors get through walls.
  isStepBlocked(from: LngLat, to: LngLat, hopMeters: number): boolean;
  // Follows stairs, lands on roofs, and falls when walking off an edge. Call every frame.
  update(location: LngLat, seconds: number): void;
  // The stairs of a building, if it has room for them.
  stairsOf(buildingId: number): Staircase | null;
  // Puts the player back on the ground, like after a bus ride.
  reset(): void;
  // Puts the player at a height, like on a dorm's upper floor for a visit link.
  placeAt(height: number): void;
}

// `insideWalls` says whether a step within a building walks through one of its inside walls (a dorm
// room's), at a height.
export function createClimbing(
  campus: CampusMap,
  groundRules: (from: LngLat, to: LngLat) => boolean,
  insideWalls: (from: LngLat, to: LngLat, elevation: number) => boolean = () => false,
): Climbing {
  let elevation = 0;
  let fallSpeed = 0;
  // Once on a staircase, the player follows it however steep it is (some small buildings only have
  // room for a ladder-steep one), until they step off its footprint.
  let isOnStairs = false;
  const stairsByBuilding = new Map<number, Staircase | null>();

  function stairsOf(buildingId: number): Staircase | null {
    if (!stairsByBuilding.has(buildingId)) {
      stairsByBuilding.set(buildingId, staircaseFor(campus, buildingId));
    }
    return stairsByBuilding.get(buildingId) ?? null;
  }

  function insideBuilding(location: LngLat): number | null {
    const building = campus.buildingAt(location);
    return building !== null && elevation < campus.roofHeight(building) - ON_TOP_METERS ? building : null;
  }

  // The height the player would stand at here: the highest of the stairs (if they're at the stairs'
  // height), an upper floor or roof they're high enough for, or the ground.
  function supportAt(location: LngLat): number {
    const building = campus.buildingAt(location);
    if (building === null) {
      return 0;
    }
    const stairs = stairsOf(building);
    const onStairs = stairs === null ? null : heightOnStairs(stairs, location);
    const surfaces = [0];
    if (onStairs !== null && (isOnStairs || Math.abs(onStairs - elevation) <= STAIRS_CATCH_METERS)) {
      surfaces.push(onStairs);
    }
    // Upper floors and the roof have an opening where the stairs come through, so they don't hold anyone
    // up there; that's how the player walks back down.
    if (onStairs === null) {
      const roof = campus.roofHeight(building);
      surfaces.push(...[...upperFloorsOf(campus, building), roof].filter((surface) => surface <= elevation + STEP_UP_METERS));
    }
    return Math.max(...surfaces);
  }

  return {
    elevation: () => elevation,
    insideBuilding,
    stairsOf,
    isStepBlocked(from, to, hopMeters) {
      const fromInside = insideBuilding(from);
      const toBuilding = campus.buildingAt(to);
      if (fromInside !== null) {
        // Inside, the building's own walls hold, except through a door on the ground floor; so do its
        // inside walls.
        if (toBuilding === fromInside) {
          return insideWalls(from, to, elevation);
        }
        return elevation > GROUND_METERS ? true : groundRules(from, to);
      }
      if (elevation <= GROUND_METERS) {
        return groundRules(from, to);
      }
      // Up high: moving around over the same building (its roof, or the top of its stairs), open air,
      // and lower roofs are fine; a wall taller than the jump stops them.
      if (toBuilding === null || toBuilding === campus.buildingAt(from)) {
        return false;
      }
      return campus.roofHeight(toBuilding) > elevation + hopMeters + STEP_UP_METERS;
    },
    update(location, seconds) {
      const support = supportAt(location);
      const building = campus.buildingAt(location);
      const stairs = building === null ? null : stairsOf(building);
      const onStairs = stairs === null ? null : heightOnStairs(stairs, location);
      isOnStairs = onStairs !== null && Math.abs(support - onStairs) < 0.01;
      if (support >= elevation - 0.01) {
        elevation = support;
        fallSpeed = 0;
        return;
      }
      // Nothing underfoot: fall until landing on whatever is below.
      fallSpeed += GRAVITY_METERS_PER_SECOND_SQUARED * seconds;
      elevation = Math.max(support, elevation - fallSpeed * seconds);
      if (elevation === support) {
        fallSpeed = 0;
      }
    },
    reset() {
      elevation = 0;
      fallSpeed = 0;
      isOnStairs = false;
    },
    placeAt(height) {
      elevation = height;
      fallSpeed = 0;
      isOnStairs = false;
    },
  };
}
