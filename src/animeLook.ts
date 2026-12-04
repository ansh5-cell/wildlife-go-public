// The anime trainer look everyone is drawn in, in the style of a modern monster-catching game (our own
// designs, nothing copied): cartoon shading with a dark outline (see characterLook.ts), each hairstyle
// built from tapered locks, and, for Harper, sporty outfit layers (a collar and zip in a trim color,
// backpack straps, fingerless gloves, a belt, leg stripes, and bright sneaker soles).
import { BoxGeometry, type BufferGeometry, Color, ConeGeometry, Group, Mesh, MeshLambertMaterial, type Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from "three";
import type { CharacterLook } from "./characterLook";

type Offset = [number, number, number];

export interface AnimeKit {
  onBone: (bone: string, piece: Object3D, offset: Offset) => void;
  onHead: (piece: Object3D, x: number, y: number, z: number) => void;
  headRadius: number;
  // How far the top of the head is above its middle.
  headTop: number;
  // How far the face is in front of the head's middle.
  faceFront: number;
}

const solid = (geometry: BufferGeometry, color: string) => new Mesh(geometry, new MeshLambertMaterial({ color: new Color(color) }));
const UP = new Vector3(0, 1, 0);

// One lock of hair: a tapered spike from its root, pointing one way.
function lock(color: string, length: number, width: number, direction: Vector3): Mesh {
  const geometry = new ConeGeometry(width, length, 6);
  geometry.translate(0, length / 2, 0);
  const piece = solid(geometry, color);
  piece.quaternion.copy(new Quaternion().setFromUnitVectors(UP, direction.clone().normalize()));
  return piece;
}

// A cap of hair over the top and back of the head, leaving the face clear.
function hairCap(kit: AnimeKit, color: string): Mesh {
  const cap = solid(new SphereGeometry(kit.headRadius * 1.1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), color);
  cap.rotation.x = -0.5;
  return cap;
}

// Bangs: locks falling over the forehead to the brows, swept a little to one side.
function bangs(kit: AnimeKit, color: string, count: number, length: number): void {
  for (let index = 0; index < count; index++) {
    const across = (index / (count - 1) - 0.5) * 2;
    const direction = new Vector3(across * 0.2 + 0.25, -1, 0.3);
    // Rooted inside the hair's edge over the forehead, so their thick ends never stick out the sides.
    kit.onHead(lock(color, length, 0.038, direction), across * kit.headRadius * 0.5, kit.headTop - 0.05, kit.faceFront - 0.07);
  }
}

// Each hairstyle drawn anime-style, keeping its kind: short stays short, a bun stays a bun.
export function addAnimeHair(kit: AnimeKit, look: CharacterLook): void {
  const color = look.hairColor;
  const style = look.hairStyle;
  if (style === "bald") {
    return;
  }
  if (style === "buzz") {
    // Buzz cut: close to the head, with only a hint of a fringe.
    const buzz = solid(new SphereGeometry(kit.headRadius * 1.04, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), color);
    buzz.rotation.x = -0.45;
    kit.onHead(buzz, 0, 0.02, -0.02);
    bangs(kit, color, 3, 0.05);
    return;
  }
  kit.onHead(hairCap(kit, color), 0, 0.03, -0.02);
  if (style === "spiky") {
    // Spiky: short locks swept back and out from the crown, and bangs over the forehead.
    for (let index = 0; index < 16; index++) {
      const angle = (index / 16) * Math.PI * 2;
      const outward = new Vector3(Math.sin(angle), 0, Math.cos(angle));
      const direction = outward.clone().multiplyScalar(0.9).add(new Vector3(0, 0.55, -0.6));
      const ring = index % 2 === 0 ? 0.75 : 0.45;
      kit.onHead(lock(color, 0.08 + (index % 3) * 0.025, 0.04, direction), outward.x * kit.headRadius * ring, kit.headTop - 0.035 - (1 - ring) * 0.02, outward.z * kit.headRadius * ring - 0.03);
    }
    bangs(kit, color, 4, 0.11);
    return;
  }
  if (style === "short" && look.body === "male") {
    // Short: neat locks lying flat, swept to one side and back, and short side-swept bangs.
    for (let index = 0; index < 12; index++) {
      const angle = (index / 12) * Math.PI * 2;
      const outward = new Vector3(Math.sin(angle), 0, Math.cos(angle));
      const direction = outward.clone().multiplyScalar(0.7).add(new Vector3(0.35, -0.15, -0.45));
      kit.onHead(lock(color, 0.07, 0.04, direction), outward.x * kit.headRadius * 0.7, kit.headTop - 0.04, outward.z * kit.headRadius * 0.6 - 0.03);
    }
    bangs(kit, color, 3, 0.07);
    return;
  }
  if (style === "curly") {
    // Fluffy: soft puffs all over.
    for (let index = 0; index < 14; index++) {
      const angle = (index / 14) * Math.PI * 2;
      const height = (index % 3) * 0.04;
      kit.onHead(solid(new SphereGeometry(0.06, 10, 8), color), Math.sin(angle) * kit.headRadius * 0.9, kit.headTop - 0.06 + height, Math.cos(angle) * kit.headRadius * 0.8 - 0.04);
    }
    bangs(kit, color, 3, 0.08);
    return;
  }
  bangs(kit, color, 5, 0.12);
  // Locks framing the face at both sides.
  for (const side of [-1, 1]) {
    kit.onHead(lock(color, 0.22, 0.03, new Vector3(side * 0.15, -1, 0.15)), side * kit.headRadius * 0.92, 0.02, kit.faceFront * 0.35);
  }
  if (style === "short") {
    // A bob: hair to the jaw all the way around.
    for (let index = 0; index < 9; index++) {
      const angle = Math.PI * 0.35 + (index / 8) * Math.PI * 1.3;
      const outward = new Vector3(Math.sin(angle), 0, Math.cos(angle));
      kit.onHead(lock(color, 0.2, 0.05, outward.clone().multiplyScalar(0.25).add(new Vector3(0, -1, 0))), outward.x * kit.headRadius * 0.95, 0.02, outward.z * kit.headRadius * 0.9 - 0.02);
    }
    return;
  }
  if (style === "long") {
    // Long: locks falling down the back to the shoulder blades.
    for (let index = 0; index < 7; index++) {
      const across = (index / 6 - 0.5) * 2;
      kit.onHead(lock(color, 0.36, 0.05, new Vector3(across * 0.2, -1, -0.25)), across * kit.headRadius * 0.8, 0, -kit.headRadius * 0.75);
    }
    return;
  }
  if (style === "bun") {
    // A bun high at the back, with a band around it.
    kit.onHead(solid(new SphereGeometry(0.075, 14, 10), color), 0, kit.headTop - 0.02, -kit.headRadius * 0.8);
    const band = solid(new TorusGeometry(0.05, 0.012, 6, 16), "#1c1c22");
    band.rotation.x = Math.PI / 2 - 0.6;
    kit.onHead(band, 0, kit.headTop - 0.05, -kit.headRadius * 0.72);
    return;
  }
  if (style === "braids") {
    // Two braids hanging over the shoulders, each a chain of plaits.
    for (const side of [-1, 1]) {
      for (let plait = 0; plait < 6; plait++) {
        kit.onHead(solid(new SphereGeometry(0.034 - plait * 0.003, 10, 8), color), side * kit.headRadius * 0.95, -0.08 - plait * 0.055, -0.02 + plait * 0.012);
      }
    }
    return;
  }
  // Ponytail: tied high at the back, falling in a swaying tail.
  const tail = new Group();
  const segments = [0.15, 0.13, 0.11].map((length, index) => {
    const segment = lock(color, length, 0.055 - index * 0.012, new Vector3(0, -1, -0.35));
    segment.position.set(0, -index * 0.11, -index * 0.04);
    tail.add(segment);
    return segment;
  });
  segments[0].onBeforeRender = () => {
    const time = performance.now() / 1000;
    tail.rotation.z = Math.sin(time * 2.2) * 0.12;
  };
  kit.onHead(solid(new SphereGeometry(0.04, 10, 8), color), 0, kit.headTop - 0.06, -kit.headRadius * 0.85);
  kit.onHead(tail, 0, kit.headTop - 0.08, -kit.headRadius * 0.95);
}

// A trim color that stands out against the top: the signature color, or a bright one.
function trimColor(look: CharacterLook): string {
  if (look.signature !== "none") {
    return look.signatureColor;
  }
  const top = new Color(look.topColor);
  return top.r + top.g + top.b > 1.8 ? "#13294b" : "#f5c542";
}

export function addSportyLayers(kit: AnimeKit, look: CharacterLook): void {
  const trim = trimColor(look);
  const dark = "#1c1c22";
  // A collar and a zip down the front of the top.
  const collar = solid(new TorusGeometry(0.085, 0.022, 8, 20), trim);
  collar.rotation.x = Math.PI / 2;
  kit.onBone("Neck", collar, [0, -0.03, 0.005]);
  kit.onBone("Spine2", solid(new BoxGeometry(0.025, 0.34, 0.012), trim), [0, -0.1, 0.15]);
  // Backpack straps over the shoulders.
  for (const side of [-1, 1]) {
    const strap = solid(new BoxGeometry(0.045, 0.3, 0.015), dark);
    strap.rotation.z = side * 0.12;
    kit.onBone("Spine2", strap, [side * 0.1, -0.05, 0.145]);
  }
  // Fingerless gloves: a dark glove with a trim band at the wrist.
  for (const hand of ["LeftHand", "RightHand"]) {
    const glove = solid(new SphereGeometry(0.048, 10, 8), dark);
    glove.scale.set(1, 1.15, 0.7);
    kit.onBone(hand, glove, [0, -0.03, 0]);
    const band = solid(new TorusGeometry(0.042, 0.012, 6, 14), trim);
    band.rotation.x = Math.PI / 2;
    kit.onBone(hand, band, [0, 0.01, 0]);
  }
  // A belt.
  const belt = solid(new TorusGeometry(0.165, 0.02, 6, 26), dark);
  belt.rotation.x = Math.PI / 2;
  belt.scale.y = 0.8;
  kit.onBone("Hips", belt, [0, 0.06, 0]);
  kit.onBone("Hips", solid(new BoxGeometry(0.05, 0.035, 0.015), trim), [0, 0.06, 0.13]);
  // Stripes down the outside of each leg, and bright sneaker soles.
  for (const side of ["Left", "Right"] as const) {
    const outward = side === "Left" ? 1 : -1;
    if (look.bottom === "pants") {
      kit.onBone(`${side}UpLeg`, solid(new BoxGeometry(0.012, 0.36, 0.02), trim), [outward * 0.075, -0.2, 0]);
      kit.onBone(`${side}Leg`, solid(new BoxGeometry(0.012, 0.34, 0.02), trim), [outward * 0.06, -0.2, 0]);
    }
    if (look.shoes !== "barefoot") {
      kit.onBone(`${side}Foot`, solid(new BoxGeometry(0.1, 0.025, 0.25), trim), [0, -0.075, 0.05]);
    }
  }
}
