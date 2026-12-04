// The inside of a residence hall: 4 floors, each with hallways down the longest open stretches of the
// building (along it, or across it in its wings) and rooms on both sides, numbered like a real hall (101
// and up on the first floor, 201 and up on the second), a boys' and a girls' bathroom, and a lounge.
import type { LngLat } from "./geo";
import { distanceFromStairs, type Staircase } from "./stairs";

export const DORM_FLOORS = 4;
export const DORM_FLOOR_HEIGHT_METERS = 3.2;
// How tall a dorm's walls are on each floor, under the floor above.
export const DORM_WALL_HEIGHT_METERS = 2.8;
// A dorm is at least this tall, so its 4 floors fit under the roof.
export const DORM_HEIGHT_METERS = DORM_FLOORS * DORM_FLOOR_HEIGHT_METERS + 0.4;
const HALLWAY_WIDTH_METERS = 2.4;
const ROOM_WIDTH_METERS = 3.6;
const ROOM_DEPTH_METERS = 4.2;
const DOORWAY_WIDTH_METERS = 1.1;
// Beds and desks stand along a bedroom's side walls, this far out from them (to their middles).
export const BED_LENGTH_METERS = 2;
const BED_FROM_WALL_METERS = 0.55;
const DESK_FROM_WALL_METERS = 0.35;
// Rooms stay this far from the stairs, so the stairs are always reachable from the hallway.
const STAIRS_CLEARANCE_METERS = 1.5;
// Rooms stay this far from the building's doors, so the way in is open.
const DOOR_CLEARANCE_METERS = 2.5;
// The most hallways one floor has.
const MOST_HALLWAYS = 4;
const METERS_PER_DEGREE_LATITUDE = 110_540;
// The walking check's grid: small enough that every doorway has open squares through it.
const GRID_METERS = 0.4;

export type RoomKind = "room" | "boys" | "girls" | "lounge";

export interface DormRoom {
  kind: RoomKind;
  // "214", "Boys' bathroom", "Girls' bathroom", or "Lounge".
  label: string;
  floor: number;
  // Corners, going around.
  corners: LngLat[];
  middle: LngLat;
  // The middle of its doorway, on the hallway.
  door: LngLat;
  // In a bedroom: two beds along the side walls, two desks by the door, a mini-fridge against the back
  // wall, and where its two roommates stand.
  furniture: RoomFurniture | null;
}

export interface RoomFurniture {
  beds: [LngLat, LngLat];
  desks: [LngLat, LngLat];
  fridge: LngLat;
  roommates: [LngLat, LngLat];
}

export interface DormWall {
  from: LngLat;
  to: LngLat;
}

export interface DormLayout {
  // The main hallway's two ends (the same on every floor), and every hallway's.
  hallway: [LngLat, LngLat];
  hallways: [LngLat, LngLat][];
  rooms: DormRoom[];
  // Every room wall, split around doorways, the same on every floor.
  walls: DormWall[];
}

// Flat meters around a spot, east (x) and north (y), for laying rooms out in straight lines.
function flatten(origin: LngLat) {
  const metersPerDegreeLongitude = METERS_PER_DEGREE_LATITUDE * Math.cos((origin[1] * Math.PI) / 180);
  return {
    toMeters: ([lng, lat]: LngLat): [number, number] => [(lng - origin[0]) * metersPerDegreeLongitude, (lat - origin[1]) * METERS_PER_DEGREE_LATITUDE],
    toLngLat: ([x, y]: [number, number]): LngLat => [origin[0] + x / metersPerDegreeLongitude, origin[1] + y / METERS_PER_DEGREE_LATITUDE],
  };
}

type Point = [number, number];

// A rectangle turned to line up with a hallway: its middle, the hallway's direction, and half its
// length along and across it.
interface Box {
  middle: Point;
  along: Point;
  halfAlong: number;
  halfAcross: number;
}

function inBox(box: Box, [x, y]: Point, margin = 0): boolean {
  const dx = x - box.middle[0];
  const dy = y - box.middle[1];
  const u = dx * box.along[0] + dy * box.along[1];
  const v = -dx * box.along[1] + dy * box.along[0];
  return Math.abs(u) < box.halfAlong + margin && Math.abs(v) < box.halfAcross + margin;
}

// A spot on a box: `u` along it and `v` across it, from its middle.
function onBox(box: Box, u: number, v: number): Point {
  return [box.middle[0] + box.along[0] * u - box.along[1] * v, box.middle[1] + box.along[1] * u + box.along[0] * v];
}

// The corners of a box, going around.
function boxCorners(box: Box): Point[] {
  return [onBox(box, -box.halfAlong, -box.halfAcross), onBox(box, box.halfAlong, -box.halfAcross), onBox(box, box.halfAlong, box.halfAcross), onBox(box, -box.halfAlong, box.halfAcross)];
}

interface Slot {
  box: Box;
  // The middle of its doorway, on the hallway, and which hallway that is.
  door: Point;
  hallway: number;
  // Along the hallway, for numbering in order, and which side.
  order: number;
  side: 1 | -1;
  // Its corners from the hallway side (near-from, near-to, far-to, far-from), once laid out.
  corners: Point[];
}

// Lays out a residence hall from its outline: hallways (up to 4, along the building or across it, in its
// wings), rooms on both sides of each, clear of the stairs and the doors, and only rooms that can be
// walked to from the doors (see reachableRooms), so no entrance, room, or stairway is ever walled off.
export function dormLayout(outline: LngLat[], stairs: Staircase | null = null, doors: LngLat[] = []): DormLayout | null {
  const origin = outline[0];
  const { toMeters, toLngLat } = flatten(origin);
  const ring = outline.map(toMeters);

  const isClear = (point: Point) => stairs === null || distanceFromStairs(stairs, toLngLat(point)) > STAIRS_CLEARANCE_METERS;
  const doorSpots = doors.map(toMeters);
  const nearADoor = (box: Box) => doorSpots.some((door) => inBox(box, door, DOOR_CLEARANCE_METERS));

  // The building's main direction is along its longest wall; hallways run that way or across it.
  let main: Point = [1, 0];
  let longest = 0;
  for (let index = 1; index < ring.length; index++) {
    const dx = ring[index][0] - ring[index - 1][0];
    const dy = ring[index][1] - ring[index - 1][1];
    if (Math.hypot(dx, dy) > longest) {
      longest = Math.hypot(dx, dy);
      main = [dx / longest, dy / longest];
    }
  }
  const directions: Point[] = [main, [-main[1], main[0]]];
  const half = HALLWAY_WIDTH_METERS / 2;
  // What's taken (hallways and rooms), on a grid, so checking a spot is quick.
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const [left, bottom] = [Math.min(...xs) - 1, Math.min(...ys) - 1];
  const columns = Math.ceil((Math.max(...xs) + 1 - left) / GRID_METERS) + 1;
  const rows = Math.ceil((Math.max(...ys) + 1 - bottom) / GRID_METERS) + 1;
  const takenGrid = new Uint8Array(columns * rows);
  const cellAt = ([x, y]: Point) => {
    const column = Math.floor((x - left) / GRID_METERS);
    const row = Math.floor((y - bottom) / GRID_METERS);
    return column < 0 || row < 0 || column >= columns || row >= rows ? -1 : row * columns + column;
  };
  // Which grid squares are inside the building, worked out once.
  const insideGrid = new Uint8Array(columns * rows);
  for (let cell = 0; cell < insideGrid.length; cell++) {
    insideGrid[cell] = isInsideMeters([left + ((cell % columns) + 0.5) * GRID_METERS, bottom + (Math.floor(cell / columns) + 0.5) * GRID_METERS], ring) ? 1 : 0;
  }
  const inside = (point: Point) => {
    const cell = cellAt(point);
    return cell !== -1 && insideGrid[cell] === 1;
  };
  const isFree = (point: Point) => {
    const cell = cellAt(point);
    return cell === -1 || takenGrid[cell] === 0;
  };
  const take = (box: Box) => {
    for (let u = -box.halfAlong; u <= box.halfAlong; u += GRID_METERS / 2) {
      for (let v = -box.halfAcross; v <= box.halfAcross; v += GRID_METERS / 2) {
        const cell = cellAt(onBox(box, u, v));
        if (cell !== -1) {
          takenGrid[cell] = 1;
        }
      }
    }
  };

  // Room spots along both sides of a hallway, wherever a whole room fits inside, free, clear of the
  // stairs, and out of the way of the doors.
  const slots: Slot[] = [];
  const addRooms = (hallway: Box, index: number) => {
    for (const side of [1, -1] as const) {
      for (let from = -hallway.halfAlong; from + ROOM_WIDTH_METERS <= hallway.halfAlong; from += ROOM_WIDTH_METERS) {
        const box: Box = {
          middle: onBox(hallway, from + ROOM_WIDTH_METERS / 2, side * (half + ROOM_DEPTH_METERS / 2)),
          along: hallway.along,
          halfAlong: ROOM_WIDTH_METERS / 2,
          halfAcross: ROOM_DEPTH_METERS / 2,
        };
        // Checked at its corners pulled in by more than a grid square (so rooms can share walls with
        // each other and the hallway), along its edges, and at its middle.
        const inset = { ...box, halfAlong: box.halfAlong - GRID_METERS * 1.2, halfAcross: box.halfAcross - GRID_METERS * 1.2 };
        const spots = [...boxCorners(inset), onBox(inset, 0, inset.halfAcross), onBox(inset, 0, -inset.halfAcross), box.middle];
        const fits = spots.every((spot) => inside(spot) && isClear(spot) && isFree(spot)) && boxCorners(box).every((corner) => isInsideMeters(corner, ring) && isClear(corner));
        if (fits && !nearADoor(box)) {
          take(box);
          slots.push({ box, door: onBox(hallway, from + ROOM_WIDTH_METERS / 2, side * half), hallway: index, order: from, side, corners: [] });
        }
      }
    }
  };

  // Hallways: each time, the longest free stretch where a hallway fits, either way, with its rooms.
  const hallways: Box[] = [];
  for (let count = 0; count < MOST_HALLWAYS; count++) {
    let best: Box | null = null;
    for (const along of directions) {
      const across: Point = [-along[1], along[0]];
      const us = ring.map(([x, y]) => x * along[0] + y * along[1]);
      const vs = ring.map(([x, y]) => x * across[0] + y * across[1]);
      const at = (u: number, v: number): Point => [along[0] * u + across[0] * v, along[1] * u + across[1] * v];
      for (let v = Math.min(...vs) + half; v <= Math.max(...vs) - half; v += 0.5) {
        let start: number | null = null;
        for (let u = Math.min(...us); u <= Math.max(...us) + 0.5; u += 0.5) {
          const fits = u <= Math.max(...us) && [-half, 0, half].every((offset) => inside(at(u, v + offset)) && isFree(at(u, v + offset)));
          if (fits && start === null) {
            start = u;
          } else if (!fits && start !== null) {
            const length = u - 0.5 - start;
            if (length >= ROOM_WIDTH_METERS * 2 && (best === null || length > best.halfAlong * 2)) {
              best = { middle: at((start + u - 0.5) / 2, v), along, halfAlong: length / 2, halfAcross: half };
            }
            start = null;
          }
        }
      }
    }
    if (best === null) {
      break;
    }
    take(best);
    hallways.push(best);
    addRooms(best, hallways.length - 1);
  }
  if (hallways.length === 0) {
    return null;
  }

  // Only rooms that can be walked to: rooms in the way of others (or of the stairs) are left out.
  const reachable = reachableRooms(ring, slots, doorSpots, stairs === null ? null : toMeters(stairs.bottom));
  if (reachable.length < 3) {
    return null;
  }

  // The lounge is the room spot nearest one end of the main hallway; the bathrooms are the two nearest
  // its middle.
  const onMain = reachable.filter((slot) => slot.hallway === 0);
  const pool = onMain.length >= 3 ? onMain : reachable;
  const byMiddle = [...pool].sort((first, second) => Math.abs(first.order + ROOM_WIDTH_METERS / 2) - Math.abs(second.order + ROOM_WIDTH_METERS / 2));
  const [boys, girls] = byMiddle;
  const lounge = [...pool].filter((slot) => slot !== boys && slot !== girls).sort((first, second) => first.order - second.order)[0];

  const rooms: DormRoom[] = [];
  const walls: DormWall[] = [];
  const wall = (from: Point, to: Point) => walls.push({ from: toLngLat(from), to: toLngLat(to) });
  const ordered = [...reachable].sort((first, second) => first.hallway - second.hallway || first.order - second.order || second.side - first.side);
  for (const slot of ordered) {
    const { box } = slot;
    // The room's own corners, from the hallway side: near-from, near-to, far-to, far-from.
    const towardHall: Point = [slot.door[0] - box.middle[0], slot.door[1] - box.middle[1]];
    const flip = -box.along[1] * towardHall[0] + box.along[0] * towardHall[1] < 0 ? 1 : -1;
    const corner = (u: number, v: number) => onBox(box, u, flip * v);
    const [nearFrom, nearTo, farTo, farFrom] = [corner(-box.halfAlong, -box.halfAcross), corner(box.halfAlong, -box.halfAcross), corner(box.halfAlong, box.halfAcross), corner(-box.halfAlong, box.halfAcross)];
    const doorwayFrom = corner(-DOORWAY_WIDTH_METERS / 2, -box.halfAcross);
    const doorwayTo = corner(DOORWAY_WIDTH_METERS / 2, -box.halfAcross);
    wall(nearFrom, doorwayFrom);
    wall(doorwayTo, nearTo);
    wall(nearTo, farTo);
    wall(farTo, farFrom);
    wall(farFrom, nearFrom);
    slot.corners = [nearFrom, nearTo, farTo, farFrom];
  }
  for (let floor = 1; floor <= DORM_FLOORS; floor++) {
    // Numbered in order down each hallway: 101, 102, 103… on the first floor.
    let next = 1;
    for (const slot of ordered) {
      const kind: RoomKind = slot === boys ? "boys" : slot === girls ? "girls" : slot === lounge ? "lounge" : "room";
      let label = kind === "boys" ? "Boys' bathroom" : kind === "girls" ? "Girls' bathroom" : "Lounge";
      if (kind === "room") {
        if (next > 99) {
          continue;
        }
        label = String(floor * 100 + next);
        next++;
      }
      rooms.push({
        kind,
        label,
        floor,
        corners: slot.corners.map(toLngLat),
        middle: toLngLat(slot.box.middle),
        door: toLngLat(slot.door),
        furniture: kind === "room" ? furnitureIn(slot.corners, toLngLat) : null,
      });
    }
  }
  const ends = hallways.map((hallway): [LngLat, LngLat] => [toLngLat(onBox(hallway, -hallway.halfAlong, 0)), toLngLat(onBox(hallway, hallway.halfAlong, 0))]);
  return { hallway: ends[0], hallways: ends, rooms, walls };
}

// Where a bedroom's furniture and roommates go, from its corners (near-from, near-to, far-to,
// far-from): `across` meters along the hallway wall and `back` meters in from it.
function furnitureIn([nearFrom, nearTo, , farFrom]: Point[], toLngLat: (point: Point) => LngLat): RoomFurniture {
  const width = Math.hypot(nearTo[0] - nearFrom[0], nearTo[1] - nearFrom[1]);
  const depth = Math.hypot(farFrom[0] - nearFrom[0], farFrom[1] - nearFrom[1]);
  const spot = (across: number, back: number): LngLat =>
    toLngLat([
      nearFrom[0] + ((nearTo[0] - nearFrom[0]) * across) / width + ((farFrom[0] - nearFrom[0]) * back) / depth,
      nearFrom[1] + ((nearTo[1] - nearFrom[1]) * across) / width + ((farFrom[1] - nearFrom[1]) * back) / depth,
    ]);
  return {
    beds: [spot(BED_FROM_WALL_METERS, depth - BED_LENGTH_METERS / 2 - 0.15), spot(width - BED_FROM_WALL_METERS, depth - BED_LENGTH_METERS / 2 - 0.15)],
    desks: [spot(DESK_FROM_WALL_METERS, 1.1), spot(width - DESK_FROM_WALL_METERS, 1.1)],
    fridge: spot(width / 2, depth - 0.35),
    roommates: [spot(width / 2 - 0.45, depth * 0.42), spot(width / 2 + 0.4, depth * 0.62)],
  };
}

// The rooms that can be walked to from the building's doors, on a grid over the floor: a room's own
// walls block, except at its doorway. A room that can't be reached (or that walls off the stairs) is
// taken out, which opens the way, until everything left can be reached.
function isInsideMeters(point: Point, ring: Point[]): boolean {
  let isIn = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    if (y1 > point[1] !== y2 > point[1] && point[0] < ((x2 - x1) * (point[1] - y1)) / (y2 - y1) + x1) {
      isIn = !isIn;
    }
  }
  return isIn;
}

function reachableRooms(ring: Point[], slots: Slot[], doors: Point[], stairsBottom: Point | null): Slot[] {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  const [left, bottom] = [Math.min(...xs), Math.min(...ys)];
  const columns = Math.ceil((Math.max(...xs) - left) / GRID_METERS) + 1;
  const rows = Math.ceil((Math.max(...ys) - bottom) / GRID_METERS) + 1;
  const cellOf = ([x, y]: Point) => Math.round((y - bottom) / GRID_METERS) * columns + Math.round((x - left) / GRID_METERS);
  const pointOf = (cell: number): Point => [left + (cell % columns) * GRID_METERS, bottom + Math.floor(cell / columns) * GRID_METERS];
  const insideRing = (point: Point) => isInsideMeters(point, ring);
  const open = new Uint8Array(columns * rows);
  for (let cell = 0; cell < open.length; cell++) {
    open[cell] = insideRing(pointOf(cell)) ? 1 : 0;
  }
  let remaining = [...slots];
  for (let tries = 0; tries < slots.length + 1; tries++) {
    // Walls: every cell a room's walls pass through is blocked, except its doorway.
    const blocked = new Uint8Array(open.length);
    for (const slot of remaining) {
      const corners = boxCorners(slot.box);
      for (let side = 0; side < 4; side++) {
        const [from, to] = [corners[side], corners[(side + 1) % 4]];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        for (let step = 0; step <= length / 0.1; step++) {
          const point: Point = [from[0] + ((to[0] - from[0]) * step * 0.1) / length, from[1] + ((to[1] - from[1]) * step * 0.1) / length];
          if (Math.hypot(point[0] - slot.door[0], point[1] - slot.door[1]) > DOORWAY_WIDTH_METERS / 2 - 0.05) {
            blocked[cellOf(point)] = 1;
          }
        }
      }
    }
    // Walk from every door, a cell at a time.
    const seen = new Uint8Array(open.length);
    const queue: number[] = [];
    for (const door of doors) {
      // Just inside the door, wherever the grid is open.
      for (let reach = 0; reach < 6; reach++) {
        const around = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => cellOf([door[0] + dx * reach * GRID_METERS * 0.5, door[1] + dy * reach * GRID_METERS * 0.5])));
        const start = around.find((cell) => cell >= 0 && cell < open.length && open[cell] === 1 && blocked[cell] === 0);
        if (start !== undefined) {
          seen[start] = 1;
          queue.push(start);
          break;
        }
      }
    }
    while (queue.length > 0) {
      const cell = queue.pop() as number;
      const column = cell % columns;
      for (const next of [column > 0 ? cell - 1 : -1, column < columns - 1 ? cell + 1 : -1, cell - columns, cell + columns]) {
        if (next >= 0 && next < open.length && seen[next] === 0 && open[next] === 1 && blocked[next] === 0) {
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    const canReach = (point: Point) => {
      const cell = cellOf(point);
      return cell >= 0 && cell < open.length && seen[cell] === 1;
    };
    // A room is reached if the spot just outside its doorway is.
    const stuck = remaining.filter((slot) => {
      const outward: Point = [slot.door[0] + (slot.door[0] - slot.box.middle[0]) * 0.25, slot.door[1] + (slot.door[1] - slot.box.middle[1]) * 0.25];
      return !canReach(outward) || !canReach(slot.box.middle);
    });
    const stairsStuck = stairsBottom !== null && !canReach(stairsBottom);
    if (stuck.length === 0 && !stairsStuck) {
      return remaining;
    }
    // Take out the stuck rooms nearest the way in (a few at a time, closest first), or the room nearest the
    // stairs if the stairs are walled off, opening the way for those behind.
    const distanceTo = (slot: Slot, target: Point) => Math.hypot(slot.box.middle[0] - target[0], slot.box.middle[1] - target[1]);
    const nearestDoor = (slot: Slot) => Math.min(...(doors.length > 0 ? doors : [ring[0]]).map((door) => distanceTo(slot, door)));
    const takeOut =
      stairsStuck && stairsBottom !== null
        ? [...remaining].sort((first, second) => distanceTo(first, stairsBottom) - distanceTo(second, stairsBottom)).slice(0, 1)
        : [...stuck].sort((first, second) => nearestDoor(first) - nearestDoor(second)).slice(0, Math.max(1, Math.ceil(stuck.length / 4)));
    remaining = remaining.filter((slot) => !takeOut.includes(slot));
  }
  return remaining;
}

// The floor (1 to 4) a height is on.
export function dormFloorAt(elevation: number): number {
  return Math.min(DORM_FLOORS, Math.max(1, Math.floor((elevation + 0.5) / DORM_FLOOR_HEIGHT_METERS) + 1));
}

// The heights of a dorm's upper floors.
export function dormUpperFloors(): number[] {
  return Array.from({ length: DORM_FLOORS - 1 }, (_, index) => Math.round((index + 1) * DORM_FLOOR_HEIGHT_METERS * 100) / 100);
}

function crosses(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const turn = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

// Whether a step from one spot to another would walk through a room wall.
export function stepHitsDormWall(layout: DormLayout, from: LngLat, to: LngLat): boolean {
  const { toMeters } = flatten(from);
  const [a, b] = [toMeters(from), toMeters(to)];
  return layout.walls.some((piece) => crosses(a, b, toMeters(piece.from), toMeters(piece.to)));
}
