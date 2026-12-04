// Every building has a second floor partway up, reached by stepping off its stairs. It sits a bit
// under halfway up the building, between a low loft (in garages) and 5 m (in big campus buildings).
// Residence halls have 4 floors.
import type { CampusMap } from "./campusMap";
import { dormUpperFloors } from "./dormLayout";

// The Illini Union's second floor is a set height, since it was the first one built.
const SET_HEIGHTS: Record<string, number> = {
  "Illini Union": 5,
};
const SHARE_OF_BUILDING_HEIGHT = 0.45;
const LOWEST_SECOND_FLOOR_METERS = 2;
const HIGHEST_SECOND_FLOOR_METERS = 5;

export function upperFloorsOf(campus: CampusMap, buildingId: number): number[] {
  // Residence halls have 4 floors.
  if (campus.isDorm(buildingId)) {
    return dormUpperFloors();
  }
  const name = campus.buildingName(buildingId);
  const setHeight = name === null ? undefined : SET_HEIGHTS[name];
  if (setHeight !== undefined) {
    return [setHeight];
  }
  const share = campus.roofHeight(buildingId) * SHARE_OF_BUILDING_HEIGHT;
  return [Math.min(HIGHEST_SECOND_FLOOR_METERS, Math.max(LOWEST_SECOND_FLOOR_METERS, share))];
}
