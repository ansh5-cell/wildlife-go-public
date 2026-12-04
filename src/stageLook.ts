// How each stage of an animal looks, on any model, like a three-stage evolution line: the same animal,
// but each stage bigger, bolder, and stronger. A kid has a big head, short stubby legs, a soft pale coat
// with baby spots and a fluffy tuft; a teen is leaner, with its type color coming in as stripes and tips
// and a short crest; an adult is the bold final form, with strong type-colored stripes, tips, a chest
// patch in its second type's color, and a full crest (see stageCoat.ts and stageMarkings.ts). Works by
// reshaping and painting the model's own geometry (each animal gets its own copy), so it moves with the
// model's animations and outlines follow it.
import { type BufferAttribute, type BufferGeometry, Color, Float32BufferAttribute, Matrix4, type Mesh, type MeshToonMaterial, type Object3D, type SkinnedMesh, Vector3 } from "three";
import type { BattleType } from "./battleData";
import type { Stage } from "./growth";
import { COAT_PLANS, markingColors, paintCoat } from "./stageCoat";
import { addMarkings, placeMarkings, surfaceOf } from "./stageMarkings";

export interface StageShape {
  // How much bigger the head is.
  head: number;
  // How long the legs are (the bottom part of the body), next to an adult's.
  legs: number;
  // How far the colors fade toward white.
  pale: number;
}

export const STAGE_SHAPES: Record<Stage, StageShape> = {
  baby: { head: 1.45, legs: 0.7, pale: 0.35 },
  kid: { head: 1.2, legs: 0.85, pale: 0.15 },
  adult: { head: 1, legs: 1, pale: 0 },
};

// The share of the body's height, from the ground, that counts as legs.
const LEGS_SHARE = 0.35;
// The head's size, as a share of the body's longest side.
const HEAD_SHARE = 0.2;
// Points this many head-sizes from the head's middle aren't moved at all.
const HEAD_FADE = 1.7;
const WHITE = new Color(0xffffff);

function smoothstep(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

// Where the head is: the frontmost, topmost part of the body (the model faces +z), which also finds the
// head of an upright animal (at the top) and of a fish or snake (at the front).
export function findHead(points: Vector3[]): { middle: Vector3; size: number; bottom: number; height: number; low: Vector3; high: Vector3 } {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const point of points) {
    low.min(point);
    high.max(point);
  }
  const span = high.clone().sub(low);
  const score = (point: Vector3) => (point.y - low.y) / Math.max(span.y, 1e-6) + 0.8 * ((point.z - low.z) / Math.max(span.z, 1e-6));
  const best = points.reduce((most, point) => Math.max(most, score(point)), -Infinity);
  const near = points.filter((point) => score(point) >= best - 0.25);
  const middle = near.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(Math.max(near.length, 1));
  const size = HEAD_SHARE * Math.max(span.x, span.y, span.z);
  // The head's middle sits inside the head, not on its surface.
  middle.z -= size * 0.35;
  middle.y -= size * 0.2;
  return { middle, size, bottom: low.y, height: span.y, low, high };
}

// Moves one point (in the animal's own space) to where it is at a stage.
export function stagePoint(point: Vector3, head: ReturnType<typeof findHead>, shape: StageShape): Vector3 {
  const moved = point.clone();
  // Bigger head: points near its middle are pushed out from it, fading to nothing further away.
  const distance = moved.distanceTo(head.middle);
  const grow = 1 + (shape.head - 1) * (1 - smoothstep(head.size, head.size * HEAD_FADE, distance));
  moved.sub(head.middle).multiplyScalar(grow).add(head.middle);
  // Shorter legs: the bottom of the body is squeezed, and everything above it comes down to meet it.
  const legsTop = head.bottom + head.height * LEGS_SHARE;
  const lowered = head.height * LEGS_SHARE * (1 - shape.legs);
  moved.y = moved.y < legsTop ? head.bottom + (moved.y - head.bottom) * shape.legs : moved.y - lowered;
  return moved;
}

// How a rigged model's skeleton moves one stored point to where it's drawn (its pose), as a matrix; for
// a model without a skeleton, it's drawn where it's stored.
function skinningAt(mesh: Mesh, index: number): Matrix4 {
  const skinned = mesh as SkinnedMesh;
  if (skinned.isSkinnedMesh !== true) {
    return new Matrix4();
  }
  // The skinning is a fixed transform for each point, so where it sends the origin and three
  // directions gives its matrix.
  const origin = skinned.applyBoneTransform(index, new Vector3());
  const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((axis) => skinned.applyBoneTransform(index, axis).sub(origin));
  return new Matrix4().makeBasis(axes[0], axes[1], axes[2]).setPosition(origin);
}

function drawnPoint(mesh: Mesh, index: number): Vector3 {
  const position = mesh.geometry.getAttribute("position") as BufferAttribute;
  return new Vector3().fromBufferAttribute(position, index).applyMatrix4(skinningAt(mesh, index));
}

// Reshapes, paints, and marks a model (before it gets outlines) for its stage, in its type colors.
// Returns the geometry it made, to dispose with the model.
export function dressForStage(root: Object3D, materials: MeshToonMaterial[], stage: Stage, types: readonly BattleType[]): BufferGeometry[] {
  const shape = STAGE_SHAPES[stage];
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const meshes: { mesh: Mesh; matrix: Matrix4 }[] = [];
  root.traverse((child) => {
    const mesh = child as Mesh;
    if (mesh.isMesh) {
      (mesh as SkinnedMesh).skeleton?.update();
      meshes.push({ mesh, matrix: toRoot.clone().multiply(mesh.matrixWorld) });
    }
  });
  // Every point, in the animal's own space as it's drawn, to find its head (a sample is plenty).
  const points: Vector3[] = [];
  for (const { mesh, matrix } of meshes) {
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    const step = Math.max(1, Math.floor(position.count / 4000));
    for (let index = 0; index < position.count; index += step) {
      points.push(drawnPoint(mesh, index).applyMatrix4(matrix));
    }
  }
  if (points.length === 0) {
    return [];
  }
  const head = findHead(points);
  const isReshaped = shape.head !== 1 || shape.legs !== 1;
  const copies: BufferGeometry[] = [];
  for (const { mesh, matrix } of meshes) {
    const geometry = mesh.geometry.clone();
    // Many models store their points compressed into -1 to 1, where a point pushed past the edge would
    // wrap around to the other side; the reshaped points are stored in full.
    const stored = geometry.getAttribute("position") as BufferAttribute;
    const position = new Float32BufferAttribute(stored.count * 3, 3);
    for (let index = 0; index < stored.count; index++) {
      position.setXYZ(index, stored.getX(index), stored.getY(index), stored.getZ(index));
    }
    geometry.setAttribute("position", position);
    if (isReshaped) {
      for (let index = 0; index < position.count; index++) {
        // From the model's stored point to where it's drawn in the animal's space, reshaped, and back.
        const toAnimal = matrix.clone().multiply(skinningAt(mesh, index));
        const point = new Vector3().fromBufferAttribute(position, index).applyMatrix4(toAnimal);
        const moved = stagePoint(point, head, shape).applyMatrix4(toAnimal.invert());
        position.setXYZ(index, moved.x, moved.y, moved.z);
      }
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    mesh.geometry = geometry;
    copies.push(geometry);
  }
  for (const material of materials) {
    material.color.lerp(WHITE, shape.pale);
  }
  const surface = surfaceOf(meshes, skinningAt);
  if (surface.length === 0) {
    return copies;
  }
  const body = findHead(surface.map(({ point }) => point));
  const colors = markingColors(types);
  // Its coat in its type colors (see stageCoat.ts), then its spots, crest, and tuft (stageMarkings.ts).
  paintCoat(meshes, skinningAt, body, COAT_PLANS[stage], colors);
  copies.push(...addMarkings(root, surface, placeMarkings(surface, body, stage), materials, colors[0]));
  return copies;
}
