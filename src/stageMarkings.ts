// The pieces each stage adds to the body (see stageLook.ts): a kid has cream baby spots over its back
// and a fluffy tuft on its head, like a fawn; a teen has a short, scruffy crest of spikes down its head
// and back, half its type color; an adult has a full, tall crest in its type color. Works on any model:
// the pieces are placed on the body's surface and ride along with it as it moves.
import { Bone, type BufferAttribute, type BufferGeometry, Color, ConeGeometry, Matrix3, type Matrix4, Mesh, MeshToonMaterial, type Object3D, Quaternion, type SkinnedMesh, SphereGeometry, Vector3 } from "three";
import { toonGradient } from "./cartoonLook";
import type { Stage } from "./growth";

export interface SurfacePoint {
  point: Vector3;
  // Which way the body's surface faces there.
  normal: Vector3;
}

export interface HeadPlace {
  middle: Vector3;
  size: number;
  low: Vector3;
  high: Vector3;
}

export interface Markings {
  spots: { at: Vector3; normal: Vector3; radius: number }[];
  crest: { at: Vector3; height: number }[];
  tuft: { at: Vector3; radius: number }[];
  // How much of the type color the crest takes.
  crestColor: number;
}

interface MarkingPlan {
  spots: number;
  // Spot size, as a share of the body's height.
  spotSize: number;
  crest: number;
  // Crest spike height, as a share of the body's height.
  crestSize: number;
  // How much of the type color the crest takes (the rest is the coat's dark color).
  crestColor: number;
  tuft: boolean;
}

const PLANS: Record<Stage, MarkingPlan> = {
  baby: { spots: 16, spotSize: 0.045, crest: 0, crestSize: 0, crestColor: 0, tuft: true },
  kid: { spots: 0, spotSize: 0, crest: 6, crestSize: 0.075, crestColor: 0.7, tuft: false },
  adult: { spots: 0, spotSize: 0, crest: 9, crestSize: 0.11, crestColor: 1, tuft: false },
};

const SPOT_COLOR = new Color(0xfff4dc);
const TUFT_COLOR = new Color(0xfff8ec);

// A steady shuffle, so the same animal gets the same spots every time.
function shuffleKey(index: number): number {
  return Math.sin(index * 12.9898) * 43758.5453 - Math.floor(Math.sin(index * 12.9898) * 43758.5453);
}

// Where a young animal's spots, crest, and tuft go on its body (in its own space, facing +z).
export function placeMarkings(surface: SurfacePoint[], head: HeadPlace, stage: Stage): Markings {
  const plan = PLANS[stage];
  const markings: Markings = { spots: [], crest: [], tuft: [], crestColor: plan.crestColor };
  if (surface.length === 0) {
    return markings;
  }
  const span = head.high.clone().sub(head.low);
  const height = span.y;
  const middleX = (head.low.x + head.high.x) / 2;

  // Spots: on the upper body, facing up or out, away from the head, spread apart.
  const spotRadius = plan.spotSize * height;
  const onBack = surface
    .map((each, index) => ({ ...each, key: shuffleKey(index) }))
    .filter(({ point, normal }) => point.y > head.low.y + height * 0.45 && normal.y > -0.1 && point.distanceTo(head.middle) > head.size * 1.4)
    .sort((first, second) => first.key - second.key);
  for (const { point, normal } of onBack) {
    if (markings.spots.length >= plan.spots) {
      break;
    }
    if (markings.spots.every((spot) => spot.at.distanceTo(point) > spotRadius * 3.2)) {
      markings.spots.push({ at: point.clone(), normal: normal.clone().normalize(), radius: spotRadius });
    }
  }

  // Crest: the top of the body along its middle, from the top of the head back toward the tail.
  const nearMiddle = surface.filter(({ point }) => Math.abs(point.x - middleX) < span.x * 0.12);
  for (let step = 0; step < plan.crest; step++) {
    const z = head.middle.z - head.size * 0.3 - (step / Math.max(1, plan.crest - 1)) * span.z * 0.55;
    const slice = nearMiddle.filter(({ point }) => Math.abs(point.z - z) < Math.max(span.z * 0.05, head.size * 0.25));
    const top = slice.reduce<SurfacePoint | null>((best, each) => (best === null || each.point.y > best.point.y ? each : best), null);
    if (top !== null && markings.crest.every((spike) => spike.at.distanceTo(top.point) > height * 0.04)) {
      // Tallest at the head, getting shorter down the back.
      markings.crest.push({ at: top.point.clone(), height: height * plan.crestSize * (1 - (step / plan.crest) * 0.5) });
    }
  }

  // Tuft: a few fluffy puffs on the top of the head.
  if (plan.tuft) {
    // The crown, between the ears (not an ear tip).
    const onHead = surface.filter(({ point }) => point.distanceTo(head.middle) < head.size * 1.3 && Math.abs(point.x - head.middle.x) < head.size * 0.2);
    const top = onHead.reduce<SurfacePoint | null>((best, each) => (best === null || each.point.y > best.point.y ? each : best), null);
    if (top !== null) {
      const puff = head.size * 0.18;
      for (const [x, z] of [
        [0, 0],
        [-0.8, -0.5],
        [0.8, -0.5],
        [0, -1],
      ]) {
        markings.tuft.push({ at: top.point.clone().add(new Vector3(x * puff, -puff * 0.5, z * puff)), radius: puff });
      }
    }
  }
  return markings;
}

// The body's surface, as drawn, in the animal's own space: a sample of points with which way each faces,
// and which mesh point it is (to attach pieces to whatever moves that point).
export function surfaceOf(meshes: { mesh: Mesh; matrix: Matrix4 }[], drawnAt: (mesh: Mesh, index: number) => Matrix4): (SurfacePoint & { mesh: Mesh; index: number })[] {
  const surface: (SurfacePoint & { mesh: Mesh; index: number })[] = [];
  for (const { mesh, matrix } of meshes) {
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    const normals = mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
    if (normals === undefined) {
      continue;
    }
    const step = Math.max(1, Math.floor(position.count / 3000));
    for (let index = 0; index < position.count; index += step) {
      const toAnimal = matrix.clone().multiply(drawnAt(mesh, index));
      const point = new Vector3().fromBufferAttribute(position, index).applyMatrix4(toAnimal);
      const normal = new Vector3().fromBufferAttribute(normals, index).applyMatrix3(new Matrix3().getNormalMatrix(toAnimal)).normalize();
      surface.push({ point, normal, mesh, index });
    }
  }
  return surface;
}

// What moves a mesh point: for a rigged model, the bone that pulls it most; otherwise the mesh.
function holderOf(mesh: Mesh, index: number): Object3D {
  const skinned = mesh as SkinnedMesh;
  if (skinned.isSkinnedMesh !== true) {
    return mesh;
  }
  const bones = skinned.geometry.getAttribute("skinIndex") as BufferAttribute;
  const weights = skinned.geometry.getAttribute("skinWeight") as BufferAttribute;
  let best = 0;
  for (let slot = 1; slot < 4; slot++) {
    if (weights.getComponent(index, slot) > weights.getComponent(index, best)) {
      best = slot;
    }
  }
  const bone = skinned.skeleton.bones[bones.getComponent(index, best)];
  return bone instanceof Bone ? bone : mesh;
}

// The coat's darkest color, for the teen's crest.
function darkCoat(materials: MeshToonMaterial[]): Color {
  const darkest = materials.reduce((best, material) => (material.color.getHSL({ h: 0, s: 0, l: 0 }).l < best.getHSL({ h: 0, s: 0, l: 0 }).l ? material.color : best), materials[0]?.color ?? new Color(0x333333));
  return darkest.clone().multiplyScalar(0.7);
}

// Builds the markings onto the model. New materials join the model's own (so they flash when hit); the
// geometry made here is returned, to dispose with the model.
export function addMarkings(root: Object3D, surface: (SurfacePoint & { mesh: Mesh; index: number })[], markings: Markings, materials: MeshToonMaterial[], typeColor: Color): BufferGeometry[] {
  const made: BufferGeometry[] = [];
  const closest = (at: Vector3) => surface.reduce((best, each) => (each.point.distanceToSquared(at) < best.point.distanceToSquared(at) ? each : best), surface[0]);
  const place = (piece: Mesh, at: Vector3, up: Vector3, outlined = true) => {
    // Soft markings (spots, fluff) have no ink outline; spikes do.
    piece.userData.noOutline = !outlined;
    root.add(piece);
    piece.position.copy(at);
    piece.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
    root.updateMatrixWorld(true);
    const { mesh, index } = closest(at);
    holderOf(mesh, index).attach(piece);
  };
  const material = (color: Color) => {
    const made = new MeshToonMaterial({ color, gradientMap: toonGradient() });
    materials.push(made);
    return made;
  };
  if (markings.spots.length > 0) {
    const spotMaterial = material(SPOT_COLOR.clone());
    for (const spot of markings.spots) {
      const geometry = new SphereGeometry(spot.radius, 10, 6);
      geometry.scale(1, 0.3, 1);
      made.push(geometry);
      place(new Mesh(geometry, spotMaterial), spot.at, spot.normal, false);
    }
  }
  if (markings.crest.length > 0) {
    const crestMaterial = material(darkCoat(materials).lerp(typeColor, markings.crestColor));
    for (const spike of markings.crest) {
      const geometry = new ConeGeometry(spike.height * 0.32, spike.height, 6);
      geometry.translate(0, spike.height * 0.4, 0);
      made.push(geometry);
      // Swept back a little, like ruffled fur.
      place(new Mesh(geometry, crestMaterial), spike.at, new Vector3(0, 1, -0.45).normalize());
    }
  }
  if (markings.tuft.length > 0) {
    const tuftMaterial = material(TUFT_COLOR.clone());
    for (const puff of markings.tuft) {
      const geometry = new SphereGeometry(puff.radius, 10, 8);
      made.push(geometry);
      place(new Mesh(geometry, tuftMaterial), puff.at, new Vector3(0, 1, 0), false);
    }
  }
  return made;
}
