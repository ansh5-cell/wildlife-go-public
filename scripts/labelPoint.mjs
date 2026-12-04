// Where a building's name goes: the spot deepest inside its outline (farthest from every wall), so the
// name always sits on its own building, even an L-shaped or curved one, never on a lawn or a neighbor.

function isInside([x, y], ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToWalls([x, y], ring) {
  let closest = Infinity;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const [x1, y1] = ring[index];
    const [x2, y2] = ring[previous];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = dx * dx + dy * dy;
    const along = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length));
    closest = Math.min(closest, Math.hypot(x - (x1 + along * dx), y - (y1 + along * dy)));
  }
  return closest;
}

// Searches a grid over the building, then a finer one around the best spot.
export function labelPoint(ring) {
  const xs = ring.map(([x]) => x);
  const ys = ring.map(([, y]) => y);
  let box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let best = null;
  let bestDistance = -1;
  for (let pass = 0; pass < 3; pass++) {
    const [left, bottom, right, top] = box;
    const steps = 24;
    for (let column = 0; column <= steps; column++) {
      for (let row = 0; row <= steps; row++) {
        const point = [left + ((right - left) * column) / steps, bottom + ((top - bottom) * row) / steps];
        if (!isInside(point, ring)) {
          continue;
        }
        const distance = distanceToWalls(point, ring);
        if (distance > bestDistance) {
          best = point;
          bestDistance = distance;
        }
      }
    }
    if (best === null) {
      break;
    }
    const spanX = (right - left) / steps;
    const spanY = (top - bottom) / steps;
    box = [best[0] - spanX, best[1] - spanY, best[0] + spanX, best[1] + spanY];
  }
  return best ?? ring[0];
}
