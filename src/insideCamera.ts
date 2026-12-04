// Keeps the Behind camera inside the room when the player is indoors: it comes closer when there's a wall
// behind the player, stays under the ceiling, and tilts so the player stays framed in the lower middle.
import type { CampusMap } from "./campusMap";
import { type LngLat, pointInDirection } from "./geo";

// Outdoors, the camera sits this far behind and above the player's feet, looking slightly down.
export const OUTDOOR_DISTANCE_METERS = 7;
export const OUTDOOR_HEIGHT_METERS = 3;
// Indoors, the camera keeps at least this far from walls and ceilings, and never closer than this.
const WALL_GAP_METERS = 0.6;
const CEILING_GAP_METERS = 0.4;
const CLOSEST_METERS = 1.5;
const LOWEST_CAMERA_METERS = 1.4;
// The camera aims a bit above the player's middle, then tilts this much further up, so the player sits
// below the center of the screen with room ahead. Outdoors this gives the familiar 79° pitch.
const AIM_HEIGHT_METERS = 1;
const TILT_UP_DEGREES = 5;

export interface RoomLimits {
  // How far behind the player the camera can go before reaching a wall.
  maxDistanceBehind: number;
  // How far above the player's feet the ceiling is.
  headroom: number;
}

export interface BehindCamera {
  distance: number;
  height: number;
  pitch: number;
}

// How much room there is behind the player inside a building, and how high the ceiling is.
// ceilings are the heights of the floors above the ground floor and the roof.
export function roomLimits(
  campus: CampusMap,
  buildingId: number,
  location: LngLat,
  cameraBearing: number,
  elevation: number,
  ceilings: number[],
): RoomLimits {
  let room = 0;
  while (room < OUTDOOR_DISTANCE_METERS) {
    const next = pointInDirection(location, cameraBearing + 180, room + 0.25);
    if (campus.buildingAt(next) !== buildingId) {
      break;
    }
    room += 0.25;
  }
  // The lowest ceiling comfortably above the player's head.
  const above = ceilings.filter((ceiling) => ceiling > elevation + 1.8).sort((first, second) => first - second);
  return { maxDistanceBehind: room, headroom: (above[0] ?? elevation + OUTDOOR_HEIGHT_METERS + 1) - elevation };
}

export function behindCamera(room: RoomLimits | null): BehindCamera {
  const distance = room === null ? OUTDOOR_DISTANCE_METERS : Math.max(CLOSEST_METERS, Math.min(OUTDOOR_DISTANCE_METERS, room.maxDistanceBehind - WALL_GAP_METERS));
  const height = room === null ? OUTDOOR_HEIGHT_METERS : Math.max(LOWEST_CAMERA_METERS, Math.min(OUTDOOR_HEIGHT_METERS, room.headroom - CEILING_GAP_METERS));
  const lookDown = (Math.atan2(height - AIM_HEIGHT_METERS, distance) * 180) / Math.PI;
  return { distance, height, pitch: Math.min(85, Math.max(60, 90 - lookDown + TILT_UP_DEGREES)) };
}
