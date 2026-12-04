// Each stage's coat, painted in the animal's type colors, getting bolder as it grows (like a game's
// three-stage evolution line): a kid is plain, with just a hint of its type color at its tips; a teen has
// stripes of it coming in down its back and colored tips; an adult has bold stripes, strongly colored
// tips (tail, ears, feet, wings), and a chest patch in its second type's color. Painted per point of the
// model, so it works on any animal.
import { type BufferAttribute, Color, Float32BufferAttribute, type Matrix4, Matrix3, type Mesh, type MeshToonMaterial, Vector3 } from "three";
import type { BattleType } from "./battleData";
import type { Stage } from "./growth";

export interface CoatPlan {
  stripes: number;
  // How strongly each marking takes the type color (0 is not at all, 1 is fully).
  stripeStrength: number;
  tips: number;
  chest: number;
}

export const COAT_PLANS: Record<Stage, CoatPlan> = {
  baby: { stripes: 0, stripeStrength: 0, tips: 0.3, chest: 0 },
  kid: { stripes: 3, stripeStrength: 0.75, tips: 0.8, chest: 0.5 },
  adult: { stripes: 5, stripeStrength: 0.85, tips: 0.9, chest: 0.8 },
};

// Vivid marking colors for each type (the badge colors are too muted to show on a coat).
const MARKING_COLORS: Record<BattleType, string> = {
  Normal: "#f4e6c4", Fire: "#ff5a1f", Water: "#2f7cff", Electric: "#ffd21f", Grass: "#3fc23f", Ice: "#8fe8ff",
  Fighting: "#d8301f", Poison: "#a540d8", Ground: "#d89a3a", Flying: "#a8c4ff", Psychic: "#ff4f9a", Bug: "#a8c820",
  Rock: "#a88a4a", Ghost: "#7048d0", Dragon: "#5a30ff", Dark: "#2a2036", Steel: "#c4ccdc", Fairy: "#ff9ad8",
};

// The colors an animal's markings take: its main type's (a type other than Normal, where it has one),
// and its other type's for the chest.
export function markingColors(types: readonly BattleType[]): [Color, Color] {
  const ordered = [...types.filter((type) => type !== "Normal"), ...types.filter((type) => type === "Normal")];
  const first = ordered[0] ?? "Normal";
  const second = ordered[1] ?? "Normal";
  return [new Color(MARKING_COLORS[first]), new Color(MARKING_COLORS[second])];
}

// The animal's shape, in its own space (facing +z): its bounds and its head.
export interface BodyFrame {
  low: Vector3;
  high: Vector3;
  middle: Vector3;
  size: number;
}

function smoothstep(from: number, to: number, value: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
}

// How much of each type color a point on the body takes: the first type for stripes and tips, the second
// for the chest.
export function coatWeights(point: Vector3, normal: Vector3, frame: BodyFrame, plan: CoatPlan): { first: number; second: number } {
  const span = frame.high.clone().sub(frame.low).max(new Vector3(1e-6, 1e-6, 1e-6));
  const center = frame.low.clone().add(frame.high).multiplyScalar(0.5);
  const up = (point.y - frame.low.y) / span.y;
  const forward = (point.z - frame.low.z) / span.z;
  const isLong = span.z >= span.y * 0.8;
  const awayFromHead = smoothstep(frame.size * 0.9, frame.size * 1.4, point.distanceTo(frame.middle));

  // Stripes across the back of a long animal, or around the middle of an upright one.
  let stripes = 0;
  if (plan.stripes > 0) {
    const along = isLong ? forward : up;
    const onBack = isLong ? smoothstep(0.45, 0.62, up) : smoothstep(0.2, 0.3, up) * (1 - smoothstep(0.7, 0.8, up)) * smoothstep(0.3, -0.2, normal.z);
    const band = 0.5 + 0.5 * Math.cos(along * plan.stripes * Math.PI * 2);
    stripes = smoothstep(0.5, 0.7, band) * onBack * awayFromHead * plan.stripeStrength;
  }

  // Tips: the ends of the body: feet, the top of the head and ears, the tail end of a long animal, and
  // the outer ends of an upright one's arms or wings.
  const side = Math.abs(point.x - center.x) / (span.x / 2);
  const ends = Math.max(1 - smoothstep(0.04, 0.1, up), smoothstep(0.9, 0.96, up), isLong ? 1 - smoothstep(0.06, 0.13, forward) : smoothstep(0.86, 0.95, side) * (1 - smoothstep(0.5, 0.6, up)));
  const tips = ends * plan.tips;

  // Chest: the front of the body, below the head.
  const chest = isLong
    ? smoothstep(0.6, 0.72, forward) * smoothstep(0.22, 0.32, up) * (1 - smoothstep(0.6, 0.7, up)) * smoothstep(0.1, 0.4, normal.z)
    : smoothstep(0.3, 0.6, normal.z) * smoothstep(0.35, 0.45, up) * (1 - smoothstep(0.65, 0.75, up));
  return { first: Math.min(1, Math.max(stripes, tips)), second: chest * awayFromHead * plan.chest };
}

// Blends each point's marking (its color, and how strongly) over the material's finished color, after
// its picture (texture) and its own colors, so a marking shows true on any coat, light or dark.
function showMarkings(material: MeshToonMaterial): void {
  if (material.userData.showsMarkings === true) {
    return;
  }
  material.userData.showsMarkings = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec4 marking;\nvarying vec4 vMarking;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vMarking = marking;")}`;
    shader.fragmentShader = `varying vec4 vMarking;\n${shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb, vMarking.rgb, vMarking.a);")}`;
  };
  material.customProgramCacheKey = () => "markings";
  material.needsUpdate = true;
}

// Which of a mesh's materials each of its points uses.
function materialOfPoints(mesh: Mesh): number[] {
  const count = mesh.geometry.getAttribute("position").count;
  const which = new Array<number>(count).fill(0);
  const index = mesh.geometry.getIndex();
  for (const group of mesh.geometry.groups) {
    for (let at = group.start; at < group.start + group.count; at++) {
      const point = index === null ? at : index.getX(at);
      if (point < count) {
        which[point] = group.materialIndex ?? 0;
      }
    }
  }
  return which;
}

// Paints the coat onto each mesh: each point gets a marking color and how strongly it shows.
export function paintCoat(meshes: { mesh: Mesh; matrix: Matrix4 }[], drawnAt: (mesh: Mesh, index: number) => Matrix4, frame: BodyFrame, plan: CoatPlan, colors: [Color, Color]): void {
  for (const { mesh, matrix } of meshes) {
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    const normals = mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
    const meshMaterials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshToonMaterial[];
    const which = materialOfPoints(mesh);
    const markings = new Float32BufferAttribute(position.count * 4, 4);
    const point = new Vector3();
    const normal = new Vector3();
    const color = new Color();
    for (let index = 0; index < position.count; index++) {
      const material = meshMaterials[which[index]] ?? meshMaterials[0];
      // Eyes, noses, and other black parts keep their color.
      if (material.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.03) {
        continue;
      }
      const toAnimal = matrix.clone().multiply(drawnAt(mesh, index));
      point.fromBufferAttribute(position, index).applyMatrix4(toAnimal);
      if (normals !== undefined) {
        normal.fromBufferAttribute(normals, index).applyMatrix3(new Matrix3().getNormalMatrix(toAnimal)).normalize();
      } else {
        normal.set(0, 1, 0);
      }
      const { first, second } = coatWeights(point, normal, frame, plan);
      const strength = Math.min(1, first + second);
      color.copy(colors[0]).lerp(colors[1], strength > 0 ? second / (first + second) : 0);
      markings.setXYZW(index, color.r, color.g, color.b, strength);
    }
    mesh.geometry.setAttribute("marking", markings);
    meshMaterials.forEach(showMarkings);
  }
}
