// How a person looks: the player's explorer (chosen in the character creator) and every trainer (each one
// different). All of them share one 3D person; a look repaints it (skin, hair, clothes, and shoes), moves
// its sleeves and hems (sleeveless to long sleeves, shorts to pants), and adds hair, hats, glasses,
// earrings, a ring, a necklace, a skirt, a hood, or a backpack, each fixed to the body so it moves with it.
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  type Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshToonMaterial,
  NearestFilter,
  type Object3D,
  RedFormat,
  RepeatWrapping,
  Quaternion,
  type SkinnedMesh,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";
import type { BattleType } from "./battleData";
import { type Build, shapeAroundBone, thicknessFor } from "./bodyShape";
import { addAnimeHair, addSportyLayers, type AnimeKit } from "./animeLook";
import { addOutlines } from "./cartoonLook";
import { addFaceFeatures, animeFace, faceFromSeed, facialHairAt, shapeHead, skinShade } from "./faces";
import { smoothBody } from "./smoothBody";
import { addTypeGear } from "./typeGear";

export type Body = "male" | "female";
export type HairStyle = "short" | "buzz" | "spiky" | "curly" | "long" | "ponytail" | "bun" | "braids" | "bald";
export type Top = "tshirt" | "sleeveless" | "longsleeve" | "hoodie" | "dress";
export type Bottom = "pants" | "shorts" | "skirt";
export type Shoes = "sneakers" | "boots" | "barefoot";
export type Hat = "none" | "cap" | "beanie" | "cowboy" | "tophat" | "sunhat";
export type Glasses = "none" | "round" | "sunglasses";
export type Earrings = "none" | "studs" | "hoops";
export type Metal = "gold" | "silver";
// A signature piece: the one thing that makes a character recognizable at a glance.
export type Signature =
  | "none"
  | "cape"
  | "scarf"
  | "sash"
  | "emblem"
  | "leafCrown"
  | "goggles"
  | "mask"
  | "lantern"
  | "visor"
  | "wingClips"
  | "pendant"
  | "stoneNecklace"
  | "pin"
  | "hammer";

export interface CharacterLook {
  body: Body;
  // Height as a share of the usual 1.75 m.
  height: number;
  build: Build;
  // Which face: every number gives a different one (see faces.ts).
  face: number;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  top: Top;
  topColor: string;
  bottom: Bottom;
  bottomColor: string;
  shoes: Shoes;
  shoeColor: string;
  hat: Hat;
  hatColor: string;
  glasses: Glasses;
  earrings: Earrings;
  ring: boolean;
  necklace: boolean;
  metal: Metal;
  backpack: boolean;
  backpackColor: string;
  signature: Signature;
  signatureColor: string;
  // A Gym Leader's type gear (flames, wings, horns...), which players can't choose.
  gear?: BattleType;
  // Sporty outfit layers over the top (collar, zip, straps, gloves, belt, stripes, bright soles; see
  // animeLook.ts). Harper's, so far.
  sporty?: boolean;
}

// The choices, in the order the character creator shows them, with their names.
export const CHOICES = {
  body: [
    ["male", "Male"],
    ["female", "Female"],
  ],
  build: [
    ["slim", "Slim"],
    ["average", "Average"],
    ["athletic", "Athletic"],
    ["stocky", "Stocky"],
  ],
  hairStyle: [
    ["short", "Short"],
    ["buzz", "Buzz cut"],
    ["spiky", "Spiky"],
    ["curly", "Curly"],
    ["long", "Long"],
    ["ponytail", "Ponytail"],
    ["bun", "Bun"],
    ["braids", "Braids"],
    ["bald", "Bald"],
  ],
  top: [
    ["tshirt", "T-shirt"],
    ["sleeveless", "Sleeveless"],
    ["longsleeve", "Long sleeves"],
    ["hoodie", "Hoodie"],
    ["dress", "Dress"],
  ],
  bottom: [
    ["pants", "Pants"],
    ["shorts", "Shorts"],
    ["skirt", "Skirt"],
  ],
  shoes: [
    ["sneakers", "Sneakers"],
    ["boots", "Boots"],
    ["barefoot", "Barefoot"],
  ],
  hat: [
    ["none", "No hat"],
    ["cap", "Cap"],
    ["beanie", "Beanie"],
    ["cowboy", "Cowboy hat"],
    ["tophat", "Top hat"],
    ["sunhat", "Sun hat"],
  ],
  glasses: [
    ["none", "No glasses"],
    ["round", "Glasses"],
    ["sunglasses", "Sunglasses"],
  ],
  earrings: [
    ["none", "No earrings"],
    ["studs", "Studs"],
    ["hoops", "Hoops"],
  ],
  metal: [
    ["gold", "Gold"],
    ["silver", "Silver"],
  ],
  signature: [
    ["none", "None"],
    ["cape", "Cape"],
    ["scarf", "Scarf"],
    ["sash", "Sash"],
    ["emblem", "Glowing emblem"],
    ["leafCrown", "Leaf crown"],
    ["goggles", "Goggles"],
    ["mask", "Mask"],
    ["lantern", "Lantern"],
    ["visor", "Visor"],
    ["wingClips", "Wing clips"],
    ["pendant", "Glowing pendant"],
    ["stoneNecklace", "Stone necklace"],
    ["pin", "Gold pin"],
    ["hammer", "Rock hammer"],
  ],
} as const;

export const SKIN_TONES = ["#ffe0c2", "#f6c79d", "#e0a878", "#c68650", "#8d5a35", "#5c3a24"];
export const HAIR_COLORS = ["#1c1410", "#4a2e1a", "#7c5823", "#c8902a", "#e8d080", "#a8341e", "#9a9a9a", "#e84a8a", "#3a6ad8"];
export const CLOTHING_COLORS = [
  "#13294b",
  "#e84a27",
  "#73a7c4",
  "#1560bd",
  "#2f7d4f",
  "#f5c542",
  "#8a2ad0",
  "#ff8ad8",
  "#ffffff",
  "#292929",
  "#8a5a3a",
  "#c8302e",
];

export const DEFAULT_LOOK: CharacterLook = {
  body: "male",
  height: 1,
  build: "average",
  face: 1,
  skin: SKIN_TONES[1],
  hairStyle: "short",
  hairColor: "#7c5823",
  top: "tshirt",
  topColor: "#73a7c4",
  bottom: "pants",
  bottomColor: "#1560bd",
  shoes: "sneakers",
  shoeColor: "#292929",
  hat: "none",
  hatColor: "#e84a27",
  glasses: "none",
  earrings: "none",
  ring: false,
  necklace: false,
  metal: "gold",
  backpack: false,
  backpackColor: "#e84a27",
  signature: "none",
  signatureColor: "#f5c542",
};

// A look picked at random for a man or a woman, the same every time for the same seed.
// The shortest and tallest anyone is, as a share of the usual height, and how many faces there are.
export const MIN_HEIGHT = 0.86;
export const MAX_HEIGHT = 1.14;
export const FACE_COUNT = 2 ** 30;

export function randomLook(seed: number, body: Body): CharacterLook {
  let value = seed >>> 0;
  const random = () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const isWoman = body === "female";
  const hairStyle: HairStyle = isWoman ? pick(["long", "ponytail", "bun", "braids", "curly", "long"] as const) : pick(["short", "buzz", "spiky", "curly", "short", "bald"] as const);
  const top: Top = isWoman ? pick(["tshirt", "sleeveless", "longsleeve", "hoodie", "dress"] as const) : pick(["tshirt", "sleeveless", "longsleeve", "hoodie"] as const);
  const bottom: Bottom = top === "dress" ? "skirt" : isWoman ? pick(["pants", "shorts", "skirt"] as const) : pick(["pants", "shorts", "pants"] as const);
  return {
    body,
    // From short to tall, and from slim to stocky, so no two people stand the same.
    height: isWoman ? MIN_HEIGHT + random() * 0.17 : 0.93 + random() * (MAX_HEIGHT - 0.93),
    build: pick(["slim", "average", "average", "athletic", "athletic", "stocky"] as const),
    face: Math.floor(random() * FACE_COUNT),
    skin: pick(SKIN_TONES),
    hairStyle,
    hairColor: pick(HAIR_COLORS.slice(0, isWoman ? 9 : 7)),
    top,
    topColor: pick(CLOTHING_COLORS),
    bottom,
    bottomColor: pick(CLOTHING_COLORS),
    shoes: pick(["sneakers", "boots", "sneakers"] as const),
    shoeColor: pick(CLOTHING_COLORS),
    hat: random() < 0.45 ? pick(["cap", "beanie", "cowboy", "tophat", "sunhat"] as const) : "none",
    hatColor: pick(CLOTHING_COLORS),
    glasses: random() < 0.35 ? pick(["round", "sunglasses"] as const) : "none",
    earrings: isWoman ? (random() < 0.7 ? pick(["studs", "hoops"] as const) : "none") : random() < 0.15 ? "studs" : "none",
    ring: random() < 0.3,
    necklace: random() < (isWoman ? 0.45 : 0.15),
    metal: pick(["gold", "silver"] as const),
    backpack: random() < 0.35,
    backpackColor: pick(CLOTHING_COLORS),
    signature: "none",
    signatureColor: pick(CLOTHING_COLORS),
  };
}

// The paint strip every look uses: one row per part of the body.
const PART_ROWS = ["skin", "eyes", "hair", "top", "bottom", "shoes", "hairShade", "beard", "stubble"] as const;
type Part = (typeof PART_ROWS)[number];

function paintStrip(look: CharacterLook): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = PART_ROWS.length * 4;
  const context = canvas.getContext("2d");
  const colors: Record<Part, string> = {
    skin: look.skin,
    eyes: "#292929",
    hair: look.hairColor,
    top: look.topColor,
    bottom: look.bottomColor,
    shoes: look.shoeColor,
    // Darker streaks through the hair, for strands.
    hairShade: `#${new Color(look.hairColor).multiplyScalar(0.62).getHexString()}`,
    beard: look.hairColor,
    stubble: `#${new Color(look.skin).lerp(new Color(look.hairColor), 0.38).multiplyScalar(0.9).getHexString()}`,
  };
  PART_ROWS.forEach((part, row) => {
    if (context !== null) {
      context.fillStyle = colors[part];
      context.fillRect(0, row * 4, 4, 4);
    }
  });
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Which part of the body each spot on the model is, given which bone moves it and what it was painted
// as originally (the model came with skin, eyes, hair, shirt, and pants rows, and no shoes).
export function partFor(bone: string, originalRow: number, look: CharacterLook): Part {
  const isFoot = /Foot|ToeBase/.test(bone);
  const isUpperArm = /Arm$/.test(bone) && !/ForeArm/.test(bone);
  const isForearm = /ForeArm/.test(bone);
  const isLowerLeg = /Leg$/.test(bone) && !/UpLeg/.test(bone);
  if (isFoot) {
    return look.shoes === "barefoot" ? "skin" : "shoes";
  }
  if (originalRow === 2) {
    return look.hairStyle === "bald" ? "skin" : "hair";
  }
  if (originalRow === 1) {
    return "eyes";
  }
  if (originalRow === 0) {
    const sleeves = look.top === "longsleeve" || look.top === "hoodie";
    if ((isUpperArm || isForearm) && sleeves) {
      return "top";
    }
    return "skin";
  }
  // The shirt and pants.
  if (isUpperArm) {
    return look.top === "sleeveless" || look.top === "dress" ? "skin" : "top";
  }
  if (isLowerLeg) {
    return look.bottom === "pants" ? "bottom" : "skin";
  }
  if (/UpLeg/.test(bone)) {
    return look.bottom === "skirt" ? "skin" : "bottom";
  }
  return originalRow === 3 ? "top" : "bottom";
}

const ACCESSORY = "lookAccessory";
// How far the model's built-in hair is pulled in toward the middle of the head in the anime style, and
// where that middle is, in the head bone's own space.
const TUCKED_HAIR = 0.86;
const HEAD_MIDDLE = 0.6;

// Whether a spot on the head is the model's built-in hair: painted as hair (or the streaks through it),
// and not the face's eyes and brows.
function isBuiltInHair(uvY: number, headPoint: Vector3): boolean {
  const row = Math.min(4, Math.floor((1 - uvY) * 5));
  const isFace = headPoint.z > 0.3 && headPoint.y < 0.9 && Math.abs(headPoint.x) < 0.48;
  return row === 2 || (row === 1 && !isFace);
}

// How thick the anime outline is, in meters.
const ANIME_OUTLINE_METERS = 0.006;
// Pieces smaller than this (in meters across, about) get no outline.
const SMALLEST_OUTLINED_METERS = 0.015;
// Rings thinner than this (how thick, as a share of how wide) get no outline.
const THIN_RING = 0.25;
// The 3D person is modeled about 525 units tall and drawn at this scale to stand 1.75 m tall.
export const PERSON_MODEL_SCALE = 1.75 / 525;
const METALS: Record<Metal, number> = { gold: 0xe8c040, silver: 0xd8dce4 };

// Dresses a person (the explorer, or a copy of the 3D person) in a look, drawn in the anime trainer style
// (see animeLook.ts), or the classic look from before it (for the people showroom). Can be called again
// with a new look: it undoes the old one first.
export function dressPerson(person: Group, look: CharacterLook, { selfieFace = false, classic = false }: { selfieFace?: boolean; classic?: boolean } = {}): void {
  const isAnime = !classic;
  person.traverse((child) => {
    if (child.userData[ACCESSORY] === true) {
      child.removeFromParent();
    }
  });
  let mesh: SkinnedMesh | null = null;
  person.traverse((child) => {
    if ((child as SkinnedMesh).isSkinnedMesh) {
      mesh = child as SkinnedMesh;
    }
  });
  if (mesh === null) {
    return;
  }
  const skinned = mesh as SkinnedMesh;
  // Each person gets their own copy of the shape, with its spots moved to the right row of paint.
  if (skinned.userData.originalGeometry === undefined) {
    skinned.userData.originalGeometry = skinned.geometry;
  }
  const original = skinned.userData.originalGeometry as BufferGeometry;
  const geometry = original.clone();
  const uv = geometry.attributes.uv as BufferAttribute;
  const originalUv = original.attributes.uv as BufferAttribute;
  const skinIndex = geometry.attributes.skinIndex as BufferAttribute;
  const skinWeight = geometry.attributes.skinWeight as BufferAttribute;
  const position = geometry.attributes.position as BufferAttribute;
  const originalPosition = original.attributes.position as BufferAttribute;
  const bones = skinned.skeleton.bones.map((bone) => bone.name);
  const face = isAnime ? animeFace(faceFromSeed(look.face, look.body, look.skin)) : faceFromSeed(look.face, look.body, look.skin);
  const headIndex = bones.findIndex((name) => name === "Head" || name.endsWith(":Head"));
  // Each bone's own space, as it stood when the model was made, for reshaping the head and body.
  const boneInverses = skinned.skeleton.boneInverses;
  const boneSpaces = boneInverses.map((inverse) => inverse.clone().invert());
  const colors = new Float32Array(position.count * 3);
  const point = new Vector3();
  const moved = new Vector3();
  const shapedPoint = new Vector3();
  // Which bone moves each spot most, and where it sits on the head (for spots on the head).
  const mainBones = new Int32Array(position.count);
  const headPoints: (Vector3 | null)[] = [];
  for (let index = 0; index < position.count; index++) {
    let weight = -1;
    // Reshaping: each bone that moves this spot reshapes it in its own space (the head to the face's
    // shape, the body to its build), blended by how much that bone moves it.
    point.fromBufferAttribute(originalPosition, index);
    moved.set(0, 0, 0);
    for (let slot = 0; slot < 4; slot++) {
      const share = skinWeight.getComponent(index, slot);
      const slotBone = skinIndex.getComponent(index, slot);
      if (share > weight) {
        weight = share;
        mainBones[index] = slotBone;
      }
      if (share <= 0) {
        continue;
      }
      shapedPoint.copy(point).applyMatrix4(skinned.bindMatrix).applyMatrix4(boneInverses[slotBone]);
      if (slotBone === headIndex) {
        // In the anime style, the model's own built-in hair is tucked inside the head, so only the anime
        // hairstyle shows (its points would poke through it).
        if (isAnime && isBuiltInHair(originalUv.getY(index), shapedPoint)) {
          shapedPoint.multiplyScalar(TUCKED_HAIR);
          shapedPoint.y += HEAD_MIDDLE * (1 - TUCKED_HAIR);
        }
        shapeHead(shapedPoint, face);
      } else {
        const thickness = thicknessFor(look.build, bones[slotBone]);
        if (thickness !== null) {
          shapeAroundBone(shapedPoint, thickness);
        }
      }
      shapedPoint.applyMatrix4(boneSpaces[slotBone]).applyMatrix4(skinned.bindMatrixInverse);
      moved.addScaledVector(shapedPoint.sub(point), share);
    }
    position.setXYZ(index, point.x + moved.x, point.y + moved.y, point.z + moved.z);
    headPoints.push(mainBones[index] === headIndex ? point.clone().applyMatrix4(skinned.bindMatrix).applyMatrix4(boneInverses[headIndex]) : null);
  }
  // Painting, a whole triangle at a time so no triangle blends two paints.
  const middle = new Vector3();
  for (let first = 0; first < position.count; first += 3) {
    const corners = [first, first + 1, first + 2].filter((corner) => corner < position.count);
    const bone = mainBones[first];
    const originalRow = Math.min(4, Math.floor((1 - originalUv.getY(first)) * 5));
    let part = partFor(bones[bone], originalRow, look);
    const onHead = corners.every((corner) => headPoints[corner] !== null);
    if (onHead) {
      middle.set(0, 0, 0);
      corners.forEach((corner) => middle.add(headPoints[corner] as Vector3));
      middle.divideScalar(corners.length);
      if (originalRow === 1) {
        // The model's own painted eyes and brows give way to the face's own; elsewhere this row is
        // streaks through the hair.
        const isFace = middle.z > 0.3 && middle.y < 0.9 && Math.abs(middle.x) < 0.48;
        part = isFace || look.hairStyle === "bald" ? "skin" : "hairShade";
      } else if (originalRow === 0) {
        part = facialHairAt(middle, face) ?? part;
      }
    }
    const row = PART_ROWS.indexOf(part);
    // Shading: a little variety everywhere so nothing looks like flat paint, more in the hair (strands).
    const noise = Math.sin(first * 12.9898) * 43758.5453;
    const grain = noise - Math.floor(noise);
    const variation = part === "hair" || part === "hairShade" || part === "beard" ? 0.78 + grain * 0.32 : part === "skin" ? 0.96 + grain * 0.06 : 0.93 + grain * 0.09;
    for (const corner of corners) {
      const shade = onHead && part === "skin" ? skinShade(headPoints[corner] as Vector3, face) : [1, 1, 1];
      colors.set([shade[0] * variation, shade[1] * variation, shade[2] * variation], corner * 3);
      uv.setXY(corner, 0.5, 1 - (row + 0.5) / PART_ROWS.length);
    }
  }
  position.needsUpdate = true;
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  if (geometry.index === null) {
    geometry.computeVertexNormals();
  }
  if (skinned.geometry !== original) {
    skinned.geometry.dispose();
  }
  skinned.geometry = geometry;
  const material = new MeshLambertMaterial({ map: paintStrip(look), vertexColors: true });
  const oldMaterial = skinned.material as MeshLambertMaterial;
  if (oldMaterial.userData?.[ACCESSORY] === true) {
    oldMaterial.map?.dispose();
    oldMaterial.dispose();
  }
  material.userData[ACCESSORY] = true;
  skinned.material = material;

  // Height: a little taller or shorter than usual.
  if (person.userData.baseScale === undefined) {
    person.userData.baseScale = person.scale.x;
  }
  person.userData.heightScale = look.height;

  addAccessories(person, look, selfieFace, skinned, isAnime);
  const headBone = bone(person, "Head");
  if (headBone !== null) {
    addFaceFeatures(headBone, face, look.skin, look.hairColor, (piece) => piece.traverse((child) => (child.userData[ACCESSORY] = true)));
  }
  if (isAnime) {
    drawAnime(person, skinned);
  }
}

// Softer bands of light than the animals' for people, so faces aren't crossed by dark shadow bands.
let personGradient: DataTexture | null = null;
function personToonGradient(): DataTexture {
  if (personGradient === null) {
    personGradient = new DataTexture(new Uint8Array([175, 225, 255]), 3, 1, RedFormat);
    personGradient.minFilter = NearestFilter;
    personGradient.magFilter = NearestFilter;
    personGradient.generateMipmaps = false;
    personGradient.needsUpdate = true;
  }
  return personGradient;
}

// The anime finish: a rounder body, cartoon shading (light in a few flat bands), and a dark outline
// around the person and everything they wear.
function drawAnime(person: Group, body: SkinnedMesh): void {
  const rounder = smoothBody(body.geometry, body.userData.originalGeometry as BufferGeometry);
  body.geometry.dispose();
  body.geometry = rounder;
  person.traverse((child) => {
    const mesh = child as Mesh;
    const material = mesh.material as MeshLambertMaterial | undefined;
    if (mesh.isMesh && material?.isMeshLambertMaterial === true) {
      const toon = new MeshToonMaterial({ color: material.color, map: material.map, vertexColors: material.vertexColors, gradientMap: personToonGradient() });
      toon.userData[ACCESSORY] = material.userData[ACCESSORY];
      mesh.material = toon;
    }
  });
  const before = new Set<Object3D>();
  person.traverse((child) => before.add(child));
  // Tiny pieces (freckles, eye shines, a beauty mark) and thin rings (glasses, hoops, chains) get no
  // outline: it would be thicker than they are.
  const meters = person.getWorldScale(new Vector3()).x / PERSON_MODEL_SCALE;
  const scale = new Vector3();
  const isTiny = (mesh: Mesh) => {
    const ring = (mesh.geometry as TorusGeometry).parameters;
    if (mesh.geometry.type === "TorusGeometry" && ring.tube / ring.radius < THIN_RING) {
      return true;
    }
    if (mesh.geometry.boundingSphere === null) {
      mesh.geometry.computeBoundingSphere();
    }
    const radius = (mesh.geometry.boundingSphere?.radius ?? 0) * mesh.getWorldScale(scale).x;
    return radius / meters < SMALLEST_OUTLINED_METERS;
  };
  addOutlines(person, ANIME_OUTLINE_METERS * meters, isTiny);
  person.traverse((child) => {
    if (!before.has(child)) {
      child.userData[ACCESSORY] = true;
    }
  });
}

// Finds a bone by the end of its name.
function bone(person: Object3D, name: string): Object3D | null {
  let found: Object3D | null = null;
  person.traverse((child) => {
    if (found === null && (child.name === name || child.name.endsWith(`:${name}`))) {
      found = child;
    }
  });
  return found;
}

// Puts a piece on a bone at an offset from it (in meters, facing the way the person faces), sized in
// meters, so it moves with that part of the body.
function attach(person: Group, boneName: string, piece: Object3D, offset: Vector3): void {
  const target = bone(person, boneName);
  if (target === null) {
    return;
  }
  person.updateMatrixWorld(true);
  // How many world units one meter on this person is (more for a taller person, or a zoomed-out view).
  const personScale = person.getWorldScale(new Vector3()).x / PERSON_MODEL_SCALE;
  const boneScale = target.getWorldScale(new Vector3()).x;
  const personRotation = person.getWorldQuaternion(new Quaternion());
  const boneRotation = target.getWorldQuaternion(new Quaternion());
  // Where the piece goes, in the world, from the bone.
  const world = target.getWorldPosition(new Vector3()).add(offset.clone().multiplyScalar(personScale).applyQuaternion(personRotation));
  piece.position.copy(target.worldToLocal(world));
  // Upright like the person, plus the piece's own tilt.
  const ownTilt = piece.quaternion.clone();
  piece.quaternion.copy(boneRotation.invert().multiply(personRotation)).multiply(ownTilt);
  piece.scale.multiplyScalar(personScale / boneScale);
  piece.userData[ACCESSORY] = true;
  piece.traverse((child) => (child.userData[ACCESSORY] = true));
  target.add(piece);
}

function solid(geometry: BufferGeometry, color: string | number, isHair = false): Mesh {
  return new Mesh(geometry, isHair ? new MeshLambertMaterial({ map: strandsTexture(String(color)) }) : new MeshLambertMaterial({ color: new Color(color) }));
}

// Hair strands: streaks of lighter and darker hair running from the crown down, for each hair color.
const strandTextures = new Map<string, CanvasTexture>();
function strandsTexture(color: string): CanvasTexture {
  const made = strandTextures.get(color);
  if (made !== undefined) {
    return made;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    const base = new Color(color);
    for (let strand = 0; strand < 140; strand++) {
      const shade = base.clone().multiplyScalar(strand % 3 === 0 ? 1.35 : 0.6 + (strand % 5) * 0.05);
      context.strokeStyle = `#${shade.getHexString()}`;
      context.globalAlpha = 0.35 + ((strand * 37) % 10) / 25;
      context.lineWidth = 1 + (strand % 2);
      const x = (strand * 53) % canvas.width;
      context.beginPath();
      context.moveTo(x, 0);
      context.bezierCurveTo(x + 3, canvas.height * 0.3, x - 3, canvas.height * 0.7, x + ((strand % 7) - 3), canvas.height);
      context.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  strandTextures.set(color, texture);
  return texture;
}

// The head as it stands right now: its middle and size, in meters, measured from the head bone and
// facing the way the person faces, from the head's own surface.
function measureHead(person: Group, mesh: SkinnedMesh): { center: Vector3; size: Vector3 } {
  person.updateMatrixWorld(true);
  const headBone = bone(person, "Head");
  const bones = mesh.skeleton.bones;
  const headIndex = headBone === null ? -1 : bones.indexOf(headBone as (typeof bones)[number]);
  const skinIndex = mesh.geometry.attributes.skinIndex as BufferAttribute;
  const skinWeight = mesh.geometry.attributes.skinWeight as BufferAttribute;
  const position = mesh.geometry.attributes.position as BufferAttribute;
  // From the world to "meters on this person, from the head bone, facing the way they face".
  const boneAt = headBone === null ? new Vector3() : headBone.getWorldPosition(new Vector3());
  const unturn = person.getWorldQuaternion(new Quaternion()).invert();
  const meters = person.getWorldScale(new Vector3()).x / PERSON_MODEL_SCALE;
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    let strongest = 0;
    let weight = -1;
    for (let slot = 0; slot < 4; slot++) {
      if (skinWeight.getComponent(index, slot) > weight) {
        weight = skinWeight.getComponent(index, slot);
        strongest = skinIndex.getComponent(index, slot);
      }
    }
    if (strongest !== headIndex) {
      continue;
    }
    point.fromBufferAttribute(position, index);
    mesh.applyBoneTransform(index, point);
    point.applyMatrix4(mesh.matrixWorld).sub(boneAt).applyQuaternion(unturn).divideScalar(meters);
    min.min(point);
    max.max(point);
  }
  return { center: min.clone().add(max).multiplyScalar(0.5), size: max.clone().sub(min) };
}

function addAccessories(person: Group, look: CharacterLook, selfieFace: boolean, mesh: SkinnedMesh, isAnime: boolean): void {
  const measured = measureHead(person, mesh);
  const HEAD_CENTER = measured.center;
  const HEAD_TOP = measured.center.y + measured.size.y / 2;
  const EAR_SIDE = measured.size.x / 2 + 0.005;
  // The explorer's selfie sits a little in front of the face, so glasses go in front of it.
  const faceFront = measured.center.z + measured.size.z / 2;
  const EYES = {
    model: new Vector3(measured.center.x, measured.center.y - 0.045, faceFront + 0.015),
    selfie: new Vector3(measured.center.x, measured.center.y - 0.04, faceFront + 0.13),
  };
  // A piece on the head, placed from the middle of the head.
  const head = (piece: Object3D, x: number, y: number, z: number) =>
    attach(person, "Head", piece, new Vector3(HEAD_CENTER.x + x, HEAD_CENTER.y + y, HEAD_CENTER.z + z));
  const hair = look.hairColor;
  // A cap of hair hugging the top of the head, sized to it.
  const headRadius = Math.max(measured.size.x, measured.size.z) / 2;
  const cap = () => {
    const dome = solid(new SphereGeometry(headRadius * 1.06, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.8), hair, true);
    dome.scale.y = (measured.size.y * 0.62) / (headRadius * 1.06);
    // Tipped back, so it leaves the forehead and eyes clear.
    dome.rotation.x = -0.45;
    return dome;
  };

  // Anime: its own hairstyles and sporty outfit layers, in place of the usual hair.
  const animeKit: AnimeKit = {
    onBone: (boneName, piece, [x, y, z]) => attach(person, boneName, piece, new Vector3(x, y, z)),
    onHead: head,
    headRadius,
    headTop: HEAD_TOP - HEAD_CENTER.y,
    faceFront: faceFront - HEAD_CENTER.z,
  };
  if (isAnime) {
    addAnimeHair(animeKit, look);
  }
  if (isAnime && look.sporty === true) {
    addSportyLayers(animeKit, look);
  }
  // Hair beyond the short hair painted on the head (the classic look).
  switch (isAnime ? "bald" : look.hairStyle) {
    case "long": {
      head(cap(), 0, 0.04, -0.03);
      // Hanging down the back to the shoulders, and over the ears at the sides.
      head(solid(new BoxGeometry(headRadius * 1.9, 0.36, 0.07), hair, true), 0, -0.17, -headRadius * 0.85);
      for (const side of [-1, 1]) {
        head(solid(new BoxGeometry(0.04, 0.26, headRadius * 1.1), hair, true), side * headRadius * 0.98, -0.12, -headRadius * 0.35);
      }
      break;
    }
    case "ponytail": {
      head(cap(), 0, 0.04, -0.03);
      head(solid(new SphereGeometry(0.045, 10, 8), hair, true), 0, 0.02, -0.16);
      const tail = solid(new CylinderGeometry(0.045, 0.02, 0.34, 8), hair, true);
      tail.rotation.x = 0.4;
      head(tail, 0, -0.14, -0.21);
      break;
    }
    case "bun": {
      head(cap(), 0, 0.04, -0.03);
      head(solid(new SphereGeometry(0.08, 14, 10), hair, true), 0, 0.14, -0.12);
      break;
    }
    case "braids": {
      head(cap(), 0, 0.04, -0.03);
      for (const side of [-1, 1]) {
        head(solid(new CylinderGeometry(0.035, 0.025, 0.38, 8), hair, true), side * 0.13, -0.2, -0.04);
        head(solid(new SphereGeometry(0.035, 8, 6), hair, true), side * 0.13, -0.4, -0.04);
      }
      break;
    }
    case "curly":
      head(solid(new SphereGeometry(0.19, 12, 10), hair, true), 0, 0.09, -0.09);
      break;
    case "spiky":
      for (let spike = 0; spike < 9; spike++) {
        const cone = solid(new ConeGeometry(0.04, 0.14, 5), hair, true);
        const column = (spike % 3) - 1;
        const row = Math.floor(spike / 3) - 1;
        cone.rotation.set(-row * 0.45, 0, -column * 0.45);
        head(cone, column * 0.07, 0.17, row * 0.07);
      }
      break;
    default:
      break;
  }

  // Hats, sitting on top of the head (and its hair).
  const hat = look.hatColor;
  const top = HEAD_TOP - HEAD_CENTER.y;
  switch (look.hat) {
    case "cap": {
      const crown = solid(new SphereGeometry(headRadius * 1.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat);
      head(crown, 0, top - headRadius * 0.95, 0);
      // The brim sticks out over the face.
      const brim = solid(new CylinderGeometry(headRadius * 0.9, headRadius * 0.9, 0.018, 16, 1, false, -Math.PI / 2, Math.PI), hat);
      brim.rotation.x = 0.12;
      head(brim, 0, top - headRadius * 0.95, headRadius * 0.75);
      break;
    }
    case "beanie": {
      const beanie = solid(new SphereGeometry(0.175, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat);
      beanie.scale.y = 1.25;
      head(beanie, 0, top - 0.17, -0.01);
      break;
    }
    case "cowboy":
      head(solid(new CylinderGeometry(0.34, 0.34, 0.02, 28), hat), 0, top - 0.07, 0);
      head(solid(new CylinderGeometry(0.13, 0.15, 0.16, 16), hat), 0, top + 0.01, 0);
      break;
    case "tophat":
      head(solid(new CylinderGeometry(0.23, 0.23, 0.02, 28), hat), 0, top - 0.05, 0);
      head(solid(new CylinderGeometry(0.14, 0.14, 0.28, 16), hat), 0, top + 0.09, 0);
      break;
    case "sunhat":
      head(solid(new CylinderGeometry(0.38, 0.38, 0.015, 32), hat), 0, top - 0.08, 0);
      head(solid(new SphereGeometry(0.165, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat), 0, top - 0.12, 0);
      break;
    default:
      break;
  }

  // Glasses, in front of the eyes (or the selfie).
  if (look.glasses !== "none") {
    const eyes = selfieFace ? EYES.selfie : EYES.model;
    const isSun = look.glasses === "sunglasses";
    for (const side of [-1, 1]) {
      const lens = isSun ? solid(new CircleGeometry(0.04, 16), 0x111111) : solid(new TorusGeometry(0.036, 0.007, 6, 16), 0x222222);
      attach(person, "Head", lens, new Vector3(eyes.x + side * 0.05, eyes.y, eyes.z));
    }
    attach(person, "Head", solid(new BoxGeometry(0.03, 0.008, 0.008), 0x222222), eyes.clone());
    for (const side of [-1, 1]) {
      attach(person, "Head", solid(new BoxGeometry(0.008, 0.008, 0.16), 0x222222), new Vector3(eyes.x + side * 0.088, eyes.y, eyes.z - 0.08));
    }
  }

  // Earrings and the rest of the jewelry.
  const metal = METALS[look.metal];
  if (look.earrings !== "none") {
    for (const side of [-1, 1]) {
      const earring = look.earrings === "hoops" ? solid(new TorusGeometry(0.025, 0.006, 6, 14), metal) : solid(new SphereGeometry(0.016, 8, 6), metal);
      head(earring, side * EAR_SIDE, -0.1, 0.03);
    }
  }
  if (look.ring) {
    attach(person, "LeftHandIndex1", solid(new TorusGeometry(0.012, 0.004, 6, 12), metal), new Vector3(0, 0, 0));
    attach(person, "RightHandIndex1", solid(new TorusGeometry(0.012, 0.004, 6, 12), metal), new Vector3(0, 0, 0));
  }
  if (look.necklace) {
    const chain = solid(new TorusGeometry(0.09, 0.008, 6, 24), metal);
    chain.rotation.x = Math.PI / 2 + 0.3;
    attach(person, "Neck", chain, new Vector3(0, -0.04, 0.02));
    attach(person, "Neck", solid(new SphereGeometry(0.018, 8, 6), metal), new Vector3(0, -0.1, 0.09));
  }

  // Skirts, dresses, and hoods.
  if (look.bottom === "skirt" || look.top === "dress") {
    const color = look.top === "dress" ? look.topColor : look.bottomColor;
    const length = look.top === "dress" ? 0.48 : 0.34;
    attach(person, "Hips", solid(new CylinderGeometry(0.17, 0.3, length, 16, 1, true), color), new Vector3(0, -length / 2 + 0.08, 0));
  }
  if (look.top === "hoodie") {
    const hood = solid(new TorusGeometry(0.11, 0.045, 8, 16, Math.PI), look.topColor);
    hood.rotation.set(Math.PI / 2, 0, Math.PI);
    attach(person, "Neck", hood, new Vector3(0, 0, -0.05));
  }
  if (look.shoes === "boots") {
    for (const side of ["Left", "Right"]) {
      attach(person, `${side}Foot`, solid(new CylinderGeometry(0.06, 0.06, 0.16, 10), look.shoeColor), new Vector3(0, 0.06, 0));
    }
  }
  if (look.backpack) {
    attach(person, "Spine2", solid(new BoxGeometry(0.3, 0.38, 0.14), look.backpackColor), new Vector3(0, -0.05, -0.17));
  }
  addSignature(person, look, head, { headRadius, headTopAbove: HEAD_TOP - HEAD_CENTER.y, faceFront: faceFront - HEAD_CENTER.z, earSide: EAR_SIDE });
  if (look.gear !== undefined) {
    addTypeGear(look.gear, {
      onBone: (boneName, piece, [x, y, z]) => attach(person, boneName, piece, new Vector3(x, y, z)),
      onHead: head,
      headRadius,
      headTopAbove: HEAD_TOP - HEAD_CENTER.y,
      faceFront: faceFront - HEAD_CENTER.z,
    });
  }
}

// A piece that glows: lit from within, not by the sun.
function glowing(geometry: BufferGeometry, color: string | number, opacity = 1): Mesh {
  return new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color), transparent: opacity < 1, opacity }));
}

// The signature piece, in its own color.
function addSignature(
  person: Group,
  look: CharacterLook,
  head: (piece: Object3D, x: number, y: number, z: number) => void,
  { headRadius, headTopAbove, faceFront, earSide }: { headRadius: number; headTopAbove: number; faceFront: number; earSide: number },
): void {
  const color = look.signatureColor;
  switch (look.signature) {
    case "cape": {
      const cape = solid(new BoxGeometry(0.44, 0.8, 0.02), color);
      cape.rotation.x = 0.12;
      attach(person, "Spine2", cape, new Vector3(0, -0.3, -0.16));
      break;
    }
    case "scarf": {
      const wrap = solid(new TorusGeometry(0.08, 0.035, 8, 18), color);
      wrap.rotation.x = Math.PI / 2;
      attach(person, "Neck", wrap, new Vector3(0, -0.02, 0.01));
      attach(person, "Neck", solid(new BoxGeometry(0.06, 0.22, 0.025), color), new Vector3(0.05, -0.15, 0.09));
      break;
    }
    case "sash": {
      const sash = solid(new BoxGeometry(0.07, 0.62, 0.02), color);
      sash.rotation.z = 0.75;
      attach(person, "Spine2", sash, new Vector3(0, -0.12, 0.14));
      break;
    }
    case "emblem":
      attach(person, "Spine2", glowing(new CircleGeometry(0.07, 20), color), new Vector3(0, 0, 0.16));
      break;
    case "leafCrown": {
      const band = solid(new TorusGeometry(headRadius * 0.95, 0.012, 6, 24), "#2f7d3f");
      band.rotation.x = Math.PI / 2;
      head(band, 0, headTopAbove - 0.04, 0);
      for (let leaf = 0; leaf < 8; leaf++) {
        const angle = (leaf / 8) * Math.PI * 2;
        const spike = solid(new ConeGeometry(0.018, 0.06, 4), color);
        head(spike, Math.cos(angle) * headRadius * 0.95, headTopAbove - 0.01, Math.sin(angle) * headRadius * 0.95);
      }
      break;
    }
    case "goggles": {
      for (const side of [-1, 1]) {
        head(solid(new TorusGeometry(0.03, 0.01, 6, 14), color), side * 0.045, 0.07, faceFront - 0.01);
      }
      const strap = solid(new TorusGeometry(headRadius * 1.02, 0.008, 6, 24), "#3a2a1a");
      strap.rotation.x = Math.PI / 2 - 0.2;
      head(strap, 0, 0.06, 0);
      break;
    }
    case "mask": {
      const mask = solid(new BoxGeometry(0.17, 0.06, 0.03), color);
      mask.rotation.x = -0.6;
      head(mask, 0, headTopAbove - 0.02, faceFront - 0.06);
      break;
    }
    case "lantern":
      attach(person, "RightHand", solid(new BoxGeometry(0.07, 0.1, 0.07), "#2a2a2a"), new Vector3(0, -0.14, 0));
      attach(person, "RightHand", glowing(new SphereGeometry(0.035, 10, 8), color), new Vector3(0, -0.14, 0));
      break;
    case "visor":
      head(glowing(new BoxGeometry(0.2, 0.045, 0.02), color, 0.7), 0, -0.04, faceFront + 0.02);
      break;
    case "wingClips":
      for (const side of [-1, 1]) {
        const wing = glowing(new CircleGeometry(0.045, 3), color, 0.85);
        wing.rotation.y = side * Math.PI / 2;
        head(wing, side * (earSide + 0.005), 0.06, -0.01);
      }
      break;
    case "pendant": {
      const chain = solid(new TorusGeometry(0.09, 0.005, 6, 24), "#c0c0c8");
      chain.rotation.x = Math.PI / 2 + 0.3;
      attach(person, "Neck", chain, new Vector3(0, -0.04, 0.02));
      attach(person, "Neck", glowing(new SphereGeometry(0.025, 10, 8), color), new Vector3(0, -0.11, 0.09));
      break;
    }
    case "stoneNecklace":
      for (let stone = 0; stone < 9; stone++) {
        const angle = Math.PI * (0.15 + (stone / 8) * 0.7);
        attach(person, "Neck", solid(new SphereGeometry(0.018, 8, 6), stone % 2 === 0 ? color : "#8a8a80"), new Vector3(Math.cos(angle) * 0.09, -0.07 - Math.sin(angle) * 0.03, Math.sin(angle) * 0.09));
      }
      break;
    case "pin":
      attach(person, "Spine2", solid(new CylinderGeometry(0.025, 0.025, 0.01, 12).rotateX(Math.PI / 2), "#f5c542"), new Vector3(0.08, 0.06, 0.15));
      break;
    case "hammer":
      attach(person, "Hips", solid(new CylinderGeometry(0.012, 0.012, 0.24, 6), "#6a4228"), new Vector3(0.19, -0.08, 0.03));
      attach(person, "Hips", solid(new BoxGeometry(0.1, 0.04, 0.04), color), new Vector3(0.19, 0.04, 0.03));
      break;
    case "none":
      break;
  }
}

// Where the explorer's look is kept between visits.
export const LOOK_KEY = "wildlifeGo.explorerLook";

// A look that came from storage, the server, or another player, with anything unknown or broken put back
// to the default, so a bad look can never break drawing a person.
function faceFromText(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return (hash >>> 0) % FACE_COUNT;
}

export function cleanLook(input: unknown): CharacterLook {
  const given = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  // Looks saved before faces existed get one from the rest of the look, so they don't all share one.
  const look: CharacterLook = { ...DEFAULT_LOOK, face: faceFromText(JSON.stringify(given)) };
  const writable = look as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_LOOK) as (keyof CharacterLook)[]) {
    const value = given[key];
    const fallback = DEFAULT_LOOK[key];
    if (key in CHOICES) {
      const allowed = CHOICES[key as keyof typeof CHOICES].map(([choice]) => choice as string);
      if (typeof value === "string" && allowed.includes(value)) {
        writable[key] = value;
      }
    } else if (key === "height") {
      if (typeof value === "number" && Number.isFinite(value)) {
        look.height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, value));
      }
    } else if (key === "face") {
      if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value < FACE_COUNT) {
        look.face = value;
      }
    } else if (typeof fallback === "boolean") {
      if (typeof value === "boolean") {
        writable[key] = value;
      }
    } else if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
      writable[key] = value;
    }
  }
  return look;
}

export function savedLook(): CharacterLook {
  try {
    return cleanLook(JSON.parse(window.localStorage.getItem(LOOK_KEY) ?? "null"));
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

// Whether this player has chosen a look yet (on this device, or brought back from their account).
export function hasSavedLook(): boolean {
  try {
    return window.localStorage.getItem(LOOK_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveLook(look: CharacterLook): void {
  try {
    window.localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Without storage the look lasts until the page closes.
  }
}
