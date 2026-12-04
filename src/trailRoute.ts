// The walking route for the trail to a trainer: around buildings rather than through them. The area
// between the player and the trainer is split into small squares; squares touching a building are
// blocked, the shortest walk through the open ones is found (A* search), and then it's straightened
// into a few long legs wherever the way is clear.
import { distanceInMeters, type LngLat } from "./geo";

const CELL_METERS = 5;
// How far outside the straight line the route may swing to get around buildings.
const MARGIN_METERS = 200;
// Bigger areas use bigger squares, so the search stays quick.
const MOST_CELLS_PER_SIDE = 700;
// How often a straightened leg is checked for walls.
const CHECK_EVERY_METERS = 0.5;

const METERS_PER_DEGREE_LATITUDE = 111_320;

export function routeLength(route: readonly LngLat[]): number {
  return route.slice(1).reduce((total, point, index) => total + distanceInMeters(route[index], point), 0);
}

// A binary heap of cell numbers, smallest score first.
class Queue {
  private cells: number[] = [];
  constructor(private readonly score: Float64Array) {}
  get size(): number {
    return this.cells.length;
  }
  push(cell: number): void {
    const { cells, score } = this;
    cells.push(cell);
    for (let at = cells.length - 1; at > 0; ) {
      const parent = (at - 1) >> 1;
      if (score[cells[parent]] <= score[cells[at]]) {
        break;
      }
      [cells[parent], cells[at]] = [cells[at], cells[parent]];
      at = parent;
    }
  }
  pop(): number {
    const { cells, score } = this;
    const top = cells[0];
    const last = cells.pop() as number;
    if (cells.length > 0) {
      cells[0] = last;
      for (let at = 0; ; ) {
        const [left, right] = [at * 2 + 1, at * 2 + 2];
        let smallest = at;
        if (left < cells.length && score[cells[left]] < score[cells[smallest]]) {
          smallest = left;
        }
        if (right < cells.length && score[cells[right]] < score[cells[smallest]]) {
          smallest = right;
        }
        if (smallest === at) {
          break;
        }
        [cells[smallest], cells[at]] = [cells[at], cells[smallest]];
        at = smallest;
      }
    }
    return top;
  }
}

export function findRoute(from: LngLat, to: LngLat, isBlocked: (location: LngLat) => boolean): LngLat[] {
  // Flat meters east and north of `from`.
  const metersPerDegreeLongitude = METERS_PER_DEGREE_LATITUDE * Math.cos((from[1] * Math.PI) / 180);
  const toMeters = ([lng, lat]: LngLat) => [(lng - from[0]) * metersPerDegreeLongitude, (lat - from[1]) * METERS_PER_DEGREE_LATITUDE];
  const toPlace = (east: number, north: number): LngLat => [from[0] + east / metersPerDegreeLongitude, from[1] + north / METERS_PER_DEGREE_LATITUDE];
  const [goalEast, goalNorth] = toMeters(to);
  const west = Math.min(0, goalEast) - MARGIN_METERS;
  const south = Math.min(0, goalNorth) - MARGIN_METERS;
  const span = Math.max(Math.abs(goalEast), Math.abs(goalNorth)) + MARGIN_METERS * 2;
  const cell = Math.max(CELL_METERS, span / MOST_CELLS_PER_SIDE);
  const columns = Math.ceil((Math.abs(goalEast) + MARGIN_METERS * 2) / cell) + 1;
  const rows = Math.ceil((Math.abs(goalNorth) + MARGIN_METERS * 2) / cell) + 1;
  const cellOf = (east: number, north: number) => Math.round((north - south) / cell) * columns + Math.round((east - west) / cell);
  const centerOf = (index: number) => [west + (index % columns) * cell, south + Math.floor(index / columns) * cell];
  const start = cellOf(0, 0);
  const goal = cellOf(goalEast, goalNorth);

  // 0 not checked yet, 1 open, 2 blocked. A square counts as blocked if its middle or any corner is
  // inside a building, so the trail keeps a little way off walls.
  const state = new Uint8Array(columns * rows);
  const isOpen = (index: number): boolean => {
    if (index === start || index === goal) {
      return true;
    }
    if (state[index] === 0) {
      const [east, north] = centerOf(index);
      const half = cell / 2;
      const corners = [[0, 0], [-half, -half], [half, -half], [-half, half], [half, half]];
      state[index] = corners.some(([x, y]) => isBlocked(toPlace(east + x, north + y))) ? 2 : 1;
    }
    return state[index] === 1;
  };

  const cost = new Float64Array(columns * rows).fill(Number.POSITIVE_INFINITY);
  const score = new Float64Array(columns * rows);
  const cameFrom = new Int32Array(columns * rows).fill(-1);
  const goalColumn = goal % columns;
  const goalRow = Math.floor(goal / columns);
  const guess = (index: number) => {
    const across = Math.abs((index % columns) - goalColumn);
    const up = Math.abs(Math.floor(index / columns) - goalRow);
    return Math.max(across, up) + (Math.SQRT2 - 1) * Math.min(across, up);
  };
  const queue = new Queue(score);
  cost[start] = 0;
  score[start] = guess(start);
  queue.push(start);
  let reached = false;
  while (queue.size > 0) {
    const current = queue.pop();
    if (current === goal) {
      reached = true;
      break;
    }
    const column = current % columns;
    const row = Math.floor(current / columns);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [nextColumn, nextRow] = [column + dx, row + dy];
        if ((dx === 0 && dy === 0) || nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows) {
          continue;
        }
        const next = nextRow * columns + nextColumn;
        // A diagonal step can't squeeze between two blocked squares.
        if (!isOpen(next) || (dx !== 0 && dy !== 0 && (!isOpen(row * columns + nextColumn) || !isOpen(nextRow * columns + column)))) {
          continue;
        }
        const stepCost = cost[current] + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1);
        if (stepCost < cost[next]) {
          cost[next] = stepCost;
          cameFrom[next] = current;
          score[next] = stepCost + guess(next);
          queue.push(next);
        }
      }
    }
  }
  if (!reached) {
    return [from, to];
  }
  const cells: number[] = [];
  for (let at = goal; at !== -1; at = cameFrom[at]) {
    cells.unshift(at);
  }
  const points = cells.map((index) => toPlace(centerOf(index)[0], centerOf(index)[1]));
  points[0] = from;
  points[points.length - 1] = to;
  return straighten(points, isBlocked);
}

// Whether the straight walk between two points stays out of buildings.
function isClear(from: LngLat, to: LngLat, isBlocked: (location: LngLat) => boolean): boolean {
  const steps = Math.ceil(distanceInMeters(from, to) / CHECK_EVERY_METERS);
  for (let step = 1; step < steps; step++) {
    const share = step / steps;
    if (isBlocked([from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share])) {
      return false;
    }
  }
  return true;
}

// From each point, jumps to the farthest later point it can reach in a straight, clear line.
function straighten(points: LngLat[], isBlocked: (location: LngLat) => boolean): LngLat[] {
  const route = [points[0]];
  let at = 0;
  while (at < points.length - 1) {
    let farthest = at + 1;
    for (let candidate = points.length - 1; candidate > at + 1; candidate--) {
      if (isClear(points[at], points[candidate], isBlocked)) {
        farthest = candidate;
        break;
      }
    }
    route.push(points[farthest]);
    at = farthest;
  }
  return route;
}
