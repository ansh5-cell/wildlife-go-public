// Rounds out a person: splits every triangle of the 3D person into four, then relaxes the surface so
// corners become curves, the way smooth 3D characters are made. Everything that makes the person move
// (which bones move each spot, and how much) is carried along, so they still animate exactly as before.
//
// Everyone shares one 3D person, so the bookkeeping (where the new corners go, which spots are the same
// spot, and which spots neighbor each other) is worked out once per shape and reused for every person;
// each person then only needs a few quick passes over plain number arrays.
import { BufferAttribute, BufferGeometry } from "three";

interface Plan {
  // Each new corner lies halfway between two old ones (the same one twice for an old corner).
  from: Int32Array;
  to: Int32Array;
  // Bone influences for the new corners, the same for everyone.
  skinIndex: Float32Array;
  skinWeight: Float32Array;
  // Which spot each new corner is (corners of touching triangles share a spot), and each spot's
  // neighbors, packed: spot s's neighbors are neighbors[start[s]] to neighbors[start[s + 1] - 1].
  spotOf: Int32Array;
  spots: number;
  start: Int32Array;
  neighbors: Int32Array;
}

const plans = new WeakMap<BufferAttribute, Plan>();

// Which spot each corner is: corners at the same place (to 4 decimals) are one spot.
function spotsOf(positions: ArrayLike<number>, count: number): { spotOf: Int32Array; spots: number } {
  const ids = new Map<string, number>();
  const spotOf = new Int32Array(count);
  for (let index = 0; index < count; index++) {
    const key = `${Math.round(positions[index * 3] * 1e4)},${Math.round(positions[index * 3 + 1] * 1e4)},${Math.round(positions[index * 3 + 2] * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    spotOf[index] = id;
  }
  return { spotOf, spots: ids.size };
}

function makePlan(geometry: BufferGeometry): Plan {
  const position = geometry.attributes.position as BufferAttribute;
  const indexes = geometry.attributes.skinIndex as BufferAttribute;
  const weights = geometry.attributes.skinWeight as BufferAttribute;
  const triangles = Math.floor(position.count / 3);
  const count = triangles * 12;
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  let written = 0;
  for (let triangle = 0; triangle < triangles; triangle++) {
    const [a, b, c] = [triangle * 3, triangle * 3 + 1, triangle * 3 + 2];
    // Corners and edge middles, as pairs: [a,a] is corner a, [a,b] the middle of edge ab.
    const quads: [number, number][][] = [
      [[a, a], [a, b], [c, a]],
      [[a, b], [b, b], [b, c]],
      [[c, a], [b, c], [c, c]],
      [[a, b], [b, c], [c, a]],
    ];
    for (const quad of quads) {
      for (const [one, two] of quad) {
        from[written] = one;
        to[written] = two;
        written++;
      }
    }
  }
  // Bone influences: a middle combines both corners', keeping the strongest four.
  const skinIndex = new Float32Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let corner = 0; corner < count; corner++) {
    const combined = new Map<number, number>();
    for (const source of from[corner] === to[corner] ? [from[corner]] : [from[corner], to[corner]]) {
      const share = from[corner] === to[corner] ? 1 : 0.5;
      for (let slot = 0; slot < 4; slot++) {
        const bone = indexes.getComponent(source, slot);
        combined.set(bone, (combined.get(bone) ?? 0) + weights.getComponent(source, slot) * share);
      }
    }
    const strongest = [...combined.entries()].sort((one, two) => two[1] - one[1]).slice(0, 4);
    const total = strongest.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    strongest.forEach(([bone, weight], slot) => {
      skinIndex[corner * 4 + slot] = bone;
      skinWeight[corner * 4 + slot] = weight / total;
    });
  }
  // Spots, from where the new corners sit on the model as it was made.
  const source = position.array;
  const placed = new Float32Array(count * 3);
  for (let corner = 0; corner < count; corner++) {
    for (let axis = 0; axis < 3; axis++) {
      placed[corner * 3 + axis] = (source[from[corner] * 3 + axis] + source[to[corner] * 3 + axis]) / 2;
    }
  }
  const { spotOf, spots } = spotsOf(placed, count);
  const touching = Array.from({ length: spots }, () => new Set<number>());
  for (let first = 0; first < count; first += 3) {
    const [a, b, c] = [spotOf[first], spotOf[first + 1], spotOf[first + 2]];
    touching[a].add(b).add(c);
    touching[b].add(a).add(c);
    touching[c].add(a).add(b);
  }
  const start = new Int32Array(spots + 1);
  touching.forEach((set, spot) => (start[spot + 1] = start[spot] + set.size));
  const neighbors = new Int32Array(start[spots]);
  touching.forEach((set, spot) => [...set].forEach((other, index) => (neighbors[start[spot] + index] = other)));
  return { from, to, skinIndex, skinWeight, spotOf, spots, start, neighbors };
}

// A rounder copy of a person's shape (whose triangles each have their own 3 corners, like every dressed
// person): split once, relaxed, and lit smoothly. `shape` is the model's shape before this person's
// reshaping, so the bookkeeping can be shared by everyone made from it.
export function smoothBody(geometry: BufferGeometry, shape: BufferGeometry = geometry, rounds = 2): BufferGeometry {
  const shapePosition = shape.attributes.position as BufferAttribute;
  let plan = plans.get(shapePosition);
  if (plan === undefined) {
    plan = makePlan(shape);
    plans.set(shapePosition, plan);
  }
  const { from, to, spotOf, spots, start, neighbors } = plan;
  const count = from.length;
  const split = new BufferGeometry();
  // Everything but bone influences is averaged between the two corners.
  for (const name of Object.keys(geometry.attributes)) {
    if (name === "skinIndex" || name === "skinWeight") {
      continue;
    }
    const attribute = geometry.attributes[name] as BufferAttribute;
    const size = attribute.itemSize;
    const source = attribute.array;
    const values = new Float32Array(count * size);
    for (let corner = 0; corner < count; corner++) {
      for (let component = 0; component < size; component++) {
        values[corner * size + component] = (source[from[corner] * size + component] + source[to[corner] * size + component]) / 2;
      }
    }
    split.setAttribute(name, new BufferAttribute(values, size, attribute.normalized));
  }
  split.setAttribute("skinIndex", new BufferAttribute(plan.skinIndex.slice(), 4));
  split.setAttribute("skinWeight", new BufferAttribute(plan.skinWeight.slice(), 4));

  // Relax: each spot moves toward the middle of its neighbors, then slightly back out (Taubin
  // smoothing), which rounds corners without shrinking the person.
  const position = split.attributes.position as BufferAttribute;
  const points = new Float32Array(spots * 3);
  for (let corner = 0; corner < count; corner++) {
    points.set([position.array[corner * 3], position.array[corner * 3 + 1], position.array[corner * 3 + 2]], spotOf[corner] * 3);
  }
  const next = new Float32Array(spots * 3);
  const step = (amount: number) => {
    for (let spot = 0; spot < spots; spot++) {
      const total = start[spot + 1] - start[spot];
      for (let axis = 0; axis < 3; axis++) {
        let middle = 0;
        for (let index = start[spot]; index < start[spot + 1]; index++) {
          middle += points[neighbors[index] * 3 + axis];
        }
        const here = points[spot * 3 + axis];
        next[spot * 3 + axis] = total === 0 ? here : here + (middle / total - here) * amount;
      }
    }
    points.set(next);
  };
  for (let round = 0; round < rounds; round++) {
    step(0.5);
    step(-0.53);
  }
  for (let corner = 0; corner < count; corner++) {
    position.setXYZ(corner, points[spotOf[corner] * 3], points[spotOf[corner] * 3 + 1], points[spotOf[corner] * 3 + 2]);
  }

  // Smooth lighting: every corner at a spot faces the average way of the triangles meeting there.
  split.computeVertexNormals();
  const normal = split.attributes.normal as BufferAttribute;
  const sums = new Float32Array(spots * 3);
  for (let corner = 0; corner < count; corner++) {
    for (let axis = 0; axis < 3; axis++) {
      sums[spotOf[corner] * 3 + axis] += normal.array[corner * 3 + axis];
    }
  }
  for (let corner = 0; corner < count; corner++) {
    const spot = spotOf[corner] * 3;
    const length = Math.hypot(sums[spot], sums[spot + 1], sums[spot + 2]) || 1;
    normal.setXYZ(corner, sums[spot] / length, sums[spot + 1] / length, sums[spot + 2] / length);
  }
  return split;
}
