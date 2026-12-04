// Faces: everyone gets their own. A face is a set of traits picked from a number (the face's seed) and
// the person's body and skin: the shape of the head, jaw, chin, cheekbones, nose, and ears (made by
// reshaping the 3D head), and eyes, brows, lips, freckles, and facial hair (pieces added to the head).
// Every number gives a different mix, so no two people on campus share a face.
//
// Everything here is measured in the head bone's own space, where the head runs from about y = -0.1
// (bottom of the chin) to 1.3 (top), x = ±0.5 (side to side), and the face looks toward +z.
import {
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

export type FacialHair = "none" | "stubble" | "mustache" | "goatee" | "beard";

export interface FaceTraits {
  // Head shape: wider or narrower, taller or shorter, deeper or flatter.
  headWidth: number;
  headHeight: number;
  headDepth: number;
  // Lower face: a wide square jaw or a narrow one, and a chin that juts out and down, or tucks in.
  jaw: number;
  chinForward: number;
  chinDown: number;
  cheekbones: number;
  noseLength: number;
  noseWidth: number;
  noseDrop: number;
  ears: number;
  // Eyes: size, how far apart, how high, tilted up or down at the outside, how much the upper lid covers,
  // and the color of the iris.
  eyeSize: number;
  eyeSpacing: number;
  eyeHeight: number;
  eyeTilt: number;
  lid: number;
  irisColor: string;
  lashes: boolean;
  browThickness: number;
  browArch: number;
  browAngle: number;
  browRaise: number;
  browLength: number;
  mouthWidth: number;
  lipFullness: number;
  smile: number;
  lipColor: string;
  facialHair: FacialHair;
  freckles: boolean;
  // A beauty mark, where on the face (or none).
  mole: [number, number] | null;
  blush: number;
  // Drawn anime-style: big eyes with large irises and two shines, a bold upper lash line.
  anime?: boolean;
}

// Where the head's features sit before any reshaping.
const HEAD_MIDDLE_Y = 0.6;
const EYE_SURFACE_Z = 0.36;
const MOUTH_Y = 0.22;
const MOUTH_Z = 0.53;

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(from: string, to: string, amount: number): string {
  return `#${new Color(from).lerp(new Color(to), amount).getHexString()}`;
}

function lightness(color: string): number {
  const { r, g, b } = new Color(color);
  return (r + g + b) / 3;
}

// The same face, anime-style: bigger, more open eyes, a small nose and mouth, a slimmer chin, and finer
// brows set a little higher. Each face keeps its own mix (and its facial hair), so anime faces still
// differ from each other.
export function animeFace(face: FaceTraits): FaceTraits {
  return {
    ...face,
    anime: true,
    eyeSize: face.eyeSize * 1.4,
    eyeSpacing: face.eyeSpacing * 1.06,
    eyeHeight: face.eyeHeight - 0.02,
    eyeTilt: face.eyeTilt * 0.5,
    lid: 0.16 + face.lid * 0.35,
    lashes: true,
    browThickness: face.browThickness * 0.65,
    browRaise: face.browRaise * 1.25,
    noseLength: 0.5 + (face.noseLength - 0.55) * 0.2,
    noseWidth: 0.8,
    mouthWidth: face.mouthWidth * 0.55,
    lipFullness: 0.45,
    jaw: face.jaw * 0.9,
    chinForward: Math.min(face.chinForward, 0.01),
  };
}

// A face from a number: the same number always gives the same face.
export function faceFromSeed(seed: number, body: "male" | "female", skin: string): FaceTraits {
  const random = seeded(seed * 7919 + 17);
  const between = (low: number, high: number) => low + random() * (high - low);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const isWoman = body === "female";
  const isLight = lightness(skin) > 0.62;
  // Brown eyes are the most common everywhere; lighter skin makes blue, green, and gray more likely.
  const irisColor = pick(isLight ? ["#5a3a1e", "#3a6aa8", "#4a7a4a", "#7a6a3a", "#6a7a8a", "#3a2412"] : ["#3a2412", "#4a2e1a", "#5a3a1e", "#2a1a10", "#6a4a2a"]);
  const facialHair: FacialHair = isWoman ? "none" : pick(["none", "none", "none", "stubble", "stubble", "mustache", "goatee", "beard", "beard"] as const);
  return {
    headWidth: between(0.9, 1.1),
    headHeight: between(0.94, 1.08),
    headDepth: between(0.94, 1.06),
    jaw: isWoman ? between(0.8, 1.02) : between(0.92, 1.2),
    chinForward: between(-0.05, 0.07),
    chinDown: between(-0.04, 0.08),
    cheekbones: between(0.94, 1.1),
    noseLength: between(0.55, 1.7),
    noseWidth: between(0.75, 1.45),
    noseDrop: between(-0.03, 0.03),
    ears: between(0.85, 1.3),
    eyeSize: between(0.066, 0.088),
    eyeSpacing: between(0.17, 0.225),
    eyeHeight: between(0.63, 0.69),
    eyeTilt: between(-0.15, 0.2),
    lid: between(0.14, 0.38),
    irisColor,
    lashes: isWoman ? random() < 0.85 : random() < 0.1,
    browThickness: isWoman ? between(0.026, 0.04) : between(0.034, 0.06),
    browArch: between(0, 0.1),
    browAngle: between(-0.3, 0.25),
    browRaise: between(0.065, 0.11),
    browLength: between(0.17, 0.25),
    mouthWidth: between(0.2, 0.3),
    lipFullness: isWoman ? between(0.9, 1.5) : between(0.6, 1.2),
    smile: between(-0.25, 0.55),
    lipColor: mix(skin, isWoman ? pick(["#b8505a", "#c8687a", "#a84040", "#9a5a5a"]) : "#9a5a5a", isWoman ? 0.45 : 0.25),
    facialHair,
    freckles: isLight && random() < 0.25,
    mole: random() < 0.15 ? [between(-0.3, 0.3), between(0.25, 0.5)] : null,
    blush: isWoman ? between(0.1, 0.5) : between(0, 0.25),
  };
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

// Reshapes one point of the head (in the head bone's space) to a face's shape: nose, cheekbones, ears,
// jaw, and chin first, then the whole head wider or narrower, taller or shorter.
export function shapeHead(point: Vector3, face: FaceTraits): void {
  const { x, y, z } = point;
  const side = Math.abs(x);
  // The nose: the narrow middle of the face between the eyes and the mouth, sticking out the front.
  const noseWeight = (1 - smoothstep(0.09, 0.14, side)) * smoothstep(0.28, 0.34, y) * (1 - smoothstep(0.56, 0.62, y)) * smoothstep(0.4, 0.45, z);
  if (noseWeight > 0) {
    point.z = z + (0.42 + (z - 0.42) * face.noseLength - z) * noseWeight;
    point.x = x * (1 + (face.noseWidth - 1) * noseWeight);
    point.y = y + face.noseDrop * noseWeight;
  }
  // Cheekbones: the sides of the face between the mouth and the eyes.
  const cheekWeight = smoothstep(0.22, 0.36, side) * smoothstep(0.3, 0.42, y) * (1 - smoothstep(0.58, 0.7, y)) * smoothstep(-0.1, 0.15, z);
  point.x *= 1 + (face.cheekbones - 1) * cheekWeight;
  // Ears: the far sides of the head, halfway up.
  const earWeight = smoothstep(0.42, 0.47, side) * smoothstep(0.3, 0.4, y) * (1 - smoothstep(0.8, 0.9, y)) * (1 - smoothstep(0.15, 0.3, Math.abs(z)));
  point.x += Math.sign(x) * (side - 0.42) * (face.ears - 1) * earWeight;
  // The jaw widens or narrows the lower face, more toward the bottom; the chin moves out and down.
  const lowWeight = 1 - smoothstep(0.05, 0.45, point.y);
  point.x *= 1 + (face.jaw - 1) * lowWeight;
  const chinWeight = (1 - smoothstep(0.02, 0.25, point.y)) * smoothstep(0.15, 0.35, point.z) * (1 - smoothstep(0.2, 0.4, side));
  point.z += face.chinForward * chinWeight;
  point.y -= face.chinDown * chinWeight;
  // The whole head.
  point.x *= face.headWidth;
  point.y = HEAD_MIDDLE_Y + (point.y - HEAD_MIDDLE_Y) * face.headHeight;
  point.z *= face.headDepth;
}

// Where a spot on the face moves to with the head's shape, for placing eyes, brows, and lips on it.
function onFace(face: FaceTraits, x: number, y: number, z: number): Vector3 {
  return new Vector3(x * face.headWidth, HEAD_MIDDLE_Y + (y - HEAD_MIDDLE_Y) * face.headHeight, z * face.headDepth);
}

// Which paint a spot on the head gets: the jaw and chin are hair where there's a beard, darker where
// there's stubble.
export function facialHairAt(point: Vector3, face: FaceTraits): "beard" | "stubble" | null {
  const side = Math.abs(point.x);
  const isFront = point.z > 0.05;
  // The jawline and chin, below the cheeks: higher toward the ears (sideburns), lower near the mouth.
  const isJaw = isFront && point.y < 0.2 + smoothstep(0.2, 0.45, side) * 0.25;
  // The mouth stays clear, and the beard stops below the cheekbones.
  const isMouth = side < 0.12 && point.y > 0.14 && point.y < 0.3 && point.z > 0.4;
  if (face.facialHair === "beard" && isJaw && !isMouth) {
    return "beard";
  }
  if (face.facialHair === "goatee" && isJaw && side < 0.17 && point.y < 0.18) {
    return "beard";
  }
  if (face.facialHair === "stubble" && isJaw && !isMouth) {
    return "stubble";
  }
  return null;
}

const solid = (geometry: BufferGeometry, color: string) => new Mesh(geometry, new MeshLambertMaterial({ color: new Color(color) }));
const flat = (geometry: BufferGeometry, color: string) => new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color) }));

// One eye: the white, the iris, the pupil, a glint of light, the upper lid (skin colored, covering the
// top), and lashes for some.
function eye(face: FaceTraits, skin: string, side: number): Group {
  const size = face.eyeSize;
  const group = new Group();
  // Named so a person can blink.
  group.name = "faceEye";
  const white = solid(new SphereGeometry(size, 16, 12), "#f4f0ea");
  white.scale.set(1.25, 1, 0.55);
  group.add(white);
  const iris = solid(new SphereGeometry(size * (face.anime ? 0.72 : 0.55), 14, 10), face.irisColor);
  iris.scale.z = 0.35;
  iris.position.z = size * 0.42;
  group.add(iris);
  const pupil = flat(new SphereGeometry(size * (face.anime ? 0.36 : 0.27), 10, 8), "#0a0a0a");
  pupil.scale.z = 0.3;
  pupil.position.z = size * 0.52;
  group.add(pupil);
  const glint = flat(new SphereGeometry(size * (face.anime ? 0.17 : 0.1), 6, 5), "#ffffff");
  glint.position.set(side * size * 0.15, size * 0.18, size * 0.6);
  group.add(glint);
  if (face.anime) {
    // A second, smaller shine low on the other side, as in anime eyes.
    const shine = flat(new SphereGeometry(size * 0.08, 6, 5), "#ffffff");
    shine.position.set(-side * size * 0.2, -size * 0.22, size * 0.58);
    group.add(shine);
  }
  // The upper lid: a skin-colored cap over the top of the eye, lower for sleepy eyes.
  const lid = solid(new SphereGeometry(size * 1.08, 16, 8, 0, Math.PI * 2, 0, Math.PI * (0.18 + face.lid * 0.5)), skin);
  lid.scale.set(1.25, 1, 0.6);
  lid.rotation.x = 0.35;
  group.add(lid);
  const lineColor = face.lashes ? "#141010" : mix(skin, "#000000", 0.45);
  const line = solid(new TorusGeometry(size * 1.05, size * (face.anime ? 0.24 : face.lashes ? 0.16 : 0.08), 5, 16, Math.PI), lineColor);
  line.scale.set(1.2, 0.55 + face.lid * 0.6, 0.6);
  line.position.z = size * 0.12;
  line.position.y = size * (0.35 - face.lid * 0.5);
  group.add(line);
  // The outside corner tips up or down.
  group.rotation.z = side * face.eyeTilt;
  return group;
}

function brow(face: FaceTraits, color: string, side: number): Group {
  const group = new Group();
  const length = face.browLength;
  // Two pieces meeting at the arch, thicker toward the middle of the face.
  const inner = solid(new CylinderGeometry(face.browThickness * 0.5, face.browThickness * 0.62, length * 0.55, 6), color);
  inner.rotation.z = Math.PI / 2 + side * face.browArch;
  inner.position.x = -side * length * 0.22;
  inner.scale.z = 0.5;
  const outer = solid(new CylinderGeometry(face.browThickness * 0.32, face.browThickness * 0.5, length * 0.55, 6), color);
  outer.rotation.z = Math.PI / 2 - side * face.browArch * 1.6;
  outer.position.set(side * length * 0.25, -face.browArch * length * 0.25, -0.01);
  outer.scale.z = 0.5;
  group.add(inner, outer);
  group.rotation.z = side * face.browAngle;
  return group;
}

// Lips: the upper and lower lip, curving up at the corners for a smile or down for a frown.
function lips(face: FaceTraits): Group {
  const group = new Group();
  const width = face.mouthWidth;
  const thickness = 0.03 * face.lipFullness;
  const upper = solid(new SphereGeometry(0.5, 14, 8), face.lipColor);
  upper.scale.set(width, thickness, 0.05);
  upper.position.y = thickness * 0.45;
  const lower = solid(new SphereGeometry(0.5, 14, 8), face.lipColor);
  lower.scale.set(width * 0.85, thickness * 1.3, 0.055);
  lower.position.y = -thickness * 0.55;
  const line = flat(new TorusGeometry(width * 0.5, 0.006, 4, 16, Math.PI), mix(face.lipColor, "#000000", 0.5));
  // The line between the lips, bent into a smile (or frown) as wide as the mouth.
  line.scale.set(1, Math.max(0.05, Math.abs(face.smile)) * 0.35, 1);
  line.rotation.z = face.smile >= 0 ? Math.PI : 0;
  line.position.set(0, face.smile >= 0 ? width * 0.5 * Math.abs(face.smile) * 0.35 - 0.002 : -0.002, 0.03);
  group.add(upper, lower, line);
  return group;
}

// Puts the face's eyes, brows, lips, mustache, freckles, and beauty mark on the head bone, where they
// move with the head. Brows and facial hair take the hair's color.
export function addFaceFeatures(head: Object3D, face: FaceTraits, skin: string, hairColor: string, markPiece: (piece: Object3D) => void): void {
  const browColor = mix(hairColor, "#000000", lightness(hairColor) > 0.6 ? 0.25 : 0.1);
  const put = (piece: Object3D, at: Vector3) => {
    piece.position.copy(at);
    markPiece(piece);
    head.add(piece);
  };
  for (const side of [-1, 1]) {
    // The eye sits a little into the face, so its lid and lashes meet the skin.
    put(eye(face, skin, side), onFace(face, side * face.eyeSpacing, face.eyeHeight, EYE_SURFACE_Z + 0.005));
    put(brow(face, browColor, side), onFace(face, side * (face.eyeSpacing + 0.01), face.eyeHeight + face.browRaise, EYE_SURFACE_Z + 0.02));
  }
  put(lips(face), onFace(face, 0, MOUTH_Y, MOUTH_Z));
  if (face.facialHair === "mustache" || face.facialHair === "goatee" || face.facialHair === "beard") {
    const mustache = solid(new SphereGeometry(0.5, 12, 8), hairColor);
    mustache.scale.set(face.mouthWidth * 1.15, 0.035, 0.05);
    put(mustache, onFace(face, 0, MOUTH_Y + 0.045, MOUTH_Z - 0.005));
  }
  if (face.freckles) {
    const random = seeded(Math.round(face.eyeSpacing * 1e6));
    for (let dot = 0; dot < 14; dot++) {
      const side = dot % 2 === 0 ? -1 : 1;
      const freckle = flat(new SphereGeometry(0.008, 5, 4), mix(skin, "#6a3a1a", 0.45));
      // On the cheeks, below anime eyes too.
      put(freckle, onFace(face, side * (0.1 + random() * 0.16), (face.anime ? 0.36 : 0.42) + random() * 0.1, 0.45 - random() * 0.06));
    }
  }
  if (face.mole !== null) {
    put(flat(new SphereGeometry(0.011, 6, 5), "#3a2014"), onFace(face, face.mole[0], face.mole[1], 0.47));
  }
}

// How a spot of skin is shaded: a little blush on the cheeks and nose, a touch darker under the eyes and
// at the temples, so skin doesn't look like flat paint.
export function skinShade(point: Vector3, face: FaceTraits): [number, number, number] {
  const side = Math.abs(point.x);
  const cheek = smoothstep(0.12, 0.25, side) * (1 - smoothstep(0.35, 0.45, side)) * smoothstep(0.3, 0.38, point.y) * (1 - smoothstep(0.5, 0.58, point.y)) * smoothstep(0.2, 0.3, point.z);
  const blush = cheek * face.blush * 0.35;
  const temple = smoothstep(0.35, 0.48, side) * smoothstep(0.55, 0.7, point.y) * 0.08;
  return [1 - temple, 1 - blush * 0.75 - temple, 1 - blush * 0.7 - temple];
}
