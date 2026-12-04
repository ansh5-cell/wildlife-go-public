// The player's character as a 3D person standing in the world: the free "Animated Human" model by
// Quaternius (CC0), with walking and standing animations, a soft shadow under their feet, and the
// player's selfie on their face when the camera sees them from the front.
import {
  type AnimationAction,
  AnimationMixer,
  type Bone,
  CanvasTexture,
  type Group,
  type Material,
  LoopOnce,
  Euler,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { type CharacterLook, dressPerson, PERSON_MODEL_SCALE } from "./characterLook";
import type { LngLat } from "./geo";
import type { Motion } from "./playerCharacter";
import { applyGesture } from "./gestures";
import { JUMP_SECONDS, turnBetween } from "./playerMovement";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

const MODEL_URL = `${import.meta.env.BASE_URL}models/explorer.fbx`;
const SKIN_URL = `${import.meta.env.BASE_URL}models/ClothedLightSkin.png`;
// The model is 525 units tall; a person is about 1.75 m.
const MODEL_SCALE = PERSON_MODEL_SCALE;
const FACE_SIZE_METERS = 0.3;
// How far in front of the head bone the face sits, in meters.
const FACE_FORWARD_METERS = 0.12;
const FACE_UP_METERS = 0.12;
const SHADOW_SIZE_METERS = 0.9;
const ANIMATION_BLEND_SECONDS = 0.25;
// How far the explorer leans forward running and into turns (radians), and how quickly they ease into it.
const RUN_LEAN = 0.2;
const TURN_LEAN = 0.18;
const LEAN_EASE = 6;
// Running kicks up a puff of dust this often.
const DUST_EVERY_SECONDS = 0.16;
const DUST_SECONDS = 0.7;
// How fast the explorer sits down or gets up (a share of the way per second).
const SIT_SPEED = 3;

export interface Explorer3d {
  // elevation is the surface they stand on (a roof, a stair); hopMeters lifts them off it for a jump,
  // while their shadow stays on the surface.
  place(location: LngLat, heading: number, elevation?: number, hopMeters?: number): void;
  setMotion(motion: Motion): void;
  // The camera's direction, to show the face only when the camera sees the front.
  setCameraBearing(cameraBearing: number): void;
  setFace(faceUrl: string): void;
  // Hides the explorer while the player plays as one of their animals.
  setVisible(isVisible: boolean): void;
  // Redresses the explorer after the player changes their look.
  setLook(look: CharacterLook): void;
  // Sits down (on a dorm bed) or gets back up.
  setSitting(isSitting: boolean): void;
}

// How visible the face is: fully from the front, fading out toward the sides, hidden from behind.
export function faceOpacity(heading: number, cameraBearing: number): number {
  const angleFromBehind = Math.abs(turnBetween(cameraBearing, heading));
  return Math.min(1, Math.max(0, (angleFromBehind - 70) / 40));
}

function circleImage(draw: (context: CanvasRenderingContext2D, size: number) => void): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  draw(context, 256);
  return canvas;
}

// The selfie cropped into a circle with a white edge.
function faceTexture(faceUrl: string): CanvasTexture {
  const canvas = circleImage(() => {});
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const image = new Image();
  image.onload = () => {
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    context.clearRect(0, 0, 256, 256);
    context.save();
    context.beginPath();
    context.arc(128, 128, 120, 0, Math.PI * 2);
    context.clip();
    context.drawImage(image, 0, 0, 256, 256);
    context.restore();
    context.lineWidth = 10;
    context.strokeStyle = "#ffffff";
    context.beginPath();
    context.arc(128, 128, 122, 0, Math.PI * 2);
    context.stroke();
    texture.needsUpdate = true;
  };
  image.src = faceUrl;
  return texture;
}

function shadowTexture(): CanvasTexture {
  return new CanvasTexture(
    circleImage((context, size) => {
      const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0.45)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, size, size);
    }),
  );
}

export function findAction(mixer: AnimationMixer, model: Group, name: string): AnimationAction {
  const clip = model.animations.find((animation) => animation.name.endsWith(`|${name}`));
  if (clip === undefined) {
    throw new Error(`The explorer model has no ${name} animation`);
  }
  return mixer.clipAction(clip);
}

let humanModelLoading: Promise<Group> | null = null;

// The 3D person model with its skin, loaded once and shared by everyone who uses it.
export function loadHumanModel(): Promise<Group> {
  humanModelLoading ??= Promise.all([new FBXLoader().loadAsync(MODEL_URL), new TextureLoader().loadAsync(SKIN_URL)]).then(
    ([model, skin]) => {
      // The skin is a tiny palette of flat colors, so keep its pixels sharp.
      skin.magFilter = NearestFilter;
      skin.colorSpace = SRGBColorSpace;
      model.traverse((child) => {
        const mesh = child as Mesh;
        if (mesh.isMesh) {
          const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as (Material & { map: unknown })[];
          materials.forEach((material) => {
            material.map = skin;
            material.needsUpdate = true;
          });
        }
      });
      return model;
    },
  );
  return humanModelLoading;
}

// A real-size copy of the person model, with its own skeleton so it can animate on its own.
export function personFromModel(model: Group): Group {
  const person = cloneSkinned(model) as Group;
  person.animations = model.animations;
  // The copy starts wherever the original stands; reset it so the caller places it.
  person.position.set(0, 0, 0);
  person.rotation.set(0, 0, 0);
  person.scale.setScalar(MODEL_SCALE);
  return person;
}

export function playAnimation(person: Group, name: string): AnimationMixer {
  const mixer = new AnimationMixer(person);
  findAction(mixer, person, name).play();
  return mixer;
}

export async function createExplorer3d(world: World3d, faceUrl: string, look: CharacterLook): Promise<Explorer3d> {
  // The explorer's own copy of the person, dressed in the player's look.
  const model = personFromModel(await loadHumanModel());
  dressPerson(model, look, { selfieFace: true });
  let height = look.height;
  world.scene.add(model);

  const shadow = new Mesh(
    new PlaneGeometry(SHADOW_SIZE_METERS, SHADOW_SIZE_METERS),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  world.scene.add(shadow);

  // A flat picture that faces the same way as the character, so it is only seen from the front.
  const faceMaterial = new MeshBasicMaterial({ map: faceTexture(faceUrl), transparent: true, opacity: 0 });
  const face = new Mesh(new PlaneGeometry(FACE_SIZE_METERS, FACE_SIZE_METERS), faceMaterial);
  world.scene.add(face);
  const headBone = model.getObjectByName("Head") as Bone | undefined;
  const spineBone = model.getObjectByName("Spine") as Bone | undefined;
  let motion: Motion = "standing";
  // Sitting eases in and out, from 0 (standing) to 1 (seated).
  let isSitting = false;
  let sitting = 0;
  let clock = 0;
  // The lean right now (forward, and to the side into a turn), and the heading a moment ago.
  let leanForward = 0;
  let leanSide = 0;
  let headingBefore = 0;
  const leanTurn = new Quaternion();
  const leanAngles = new Euler();

  // Little puffs of dust that swell and fade where the explorer's feet hit the ground while running.
  const dustMaterial = new MeshBasicMaterial({ color: 0xcdbb94, transparent: true, depthWrite: false });
  const dustShape = new SphereGeometry(0.16, 8, 6);
  const puffs: { mesh: Mesh; age: number }[] = [];
  let sinceDust = 0;
  function kickUpDust(scale: number): void {
    let puff = puffs.find((candidate) => candidate.age >= DUST_SECONDS);
    if (puff === undefined) {
      puff = { mesh: new Mesh(dustShape, dustMaterial.clone()), age: 0 };
      puffs.push(puff);
      world.scene.add(puff.mesh);
    }
    puff.age = 0;
    puff.mesh.position.set(shadow.position.x + (Math.random() - 0.5) * 0.3 * scale, shadow.position.y + 0.1 * scale, shadow.position.z + (Math.random() - 0.5) * 0.3 * scale);
    puff.mesh.visible = model.visible;
  }
  function updateDust(seconds: number, scale: number): void {
    for (const puff of puffs) {
      puff.age += seconds;
      const progress = Math.min(1, puff.age / DUST_SECONDS);
      puff.mesh.scale.setScalar(scale * (0.5 + progress * 1.4));
      puff.mesh.position.y += seconds * 0.4 * scale;
      (puff.mesh.material as MeshBasicMaterial).opacity = 0.55 * (1 - progress);
    }
  }

  const mixer = new AnimationMixer(model);
  const idle = findAction(mixer, model, "Idle");
  const walk = findAction(mixer, model, "Walk");
  const run = findAction(mixer, model, "Run");
  const jump = findAction(mixer, model, "Jump");
  // The jump plays once, sped up to match how long the hop lasts.
  jump.setLoop(LoopOnce, 1);
  jump.clampWhenFinished = true;
  jump.timeScale = jump.getClip().duration / JUMP_SECONDS;
  const actions: Record<Motion, AnimationAction> = { standing: idle, walking: walk, running: run, jumping: jump };
  idle.play();
  let current = idle;
  let heading = 0;

  const headPosition = new Vector3();
  world.onFrame((seconds) => {
    mixer.update(seconds);
    const scale = world.objectScale();
    // Leaning forward to run, and into turns, eased so it never snaps.
    const turnRate = seconds > 0 ? turnBetween(headingBefore, heading) / seconds : 0;
    headingBefore = heading;
    const ease = 1 - Math.exp(-seconds * LEAN_EASE);
    const isMoving = motion === "walking" || motion === "running";
    leanForward += ((motion === "running" ? RUN_LEAN : motion === "walking" ? RUN_LEAN * 0.25 : 0) - leanForward) * ease;
    leanSide += ((isMoving ? Math.max(-1, Math.min(1, turnRate / 180)) * TURN_LEAN : 0) - leanSide) * ease;
    if (spineBone !== undefined) {
      spineBone.quaternion.multiply(leanTurn.setFromEuler(leanAngles.set(leanForward, 0, -leanSide)));
    }
    sinceDust += seconds;
    if (motion === "running" && sinceDust >= DUST_EVERY_SECONDS) {
      sinceDust = 0;
      kickUpDust(scale);
    }
    updateDust(seconds, scale);
    clock += seconds;
    sitting = Math.max(0, Math.min(1, sitting + (isSitting ? seconds : -seconds) * SIT_SPEED));
    if (sitting > 0) {
      applyGesture(model, "sit", clock, sitting);
    }
    model.scale.setScalar(MODEL_SCALE * scale * height);
    shadow.scale.setScalar(scale);
    face.scale.setScalar(scale * height);
    if (headBone !== undefined) {
      headBone.getWorldPosition(headPosition);
      const radians = (heading * Math.PI) / 180;
      face.position.set(
        headPosition.x + Math.sin(radians) * FACE_FORWARD_METERS * scale * height,
        headPosition.y + FACE_UP_METERS * scale * height,
        headPosition.z - Math.cos(radians) * FACE_FORWARD_METERS * scale * height,
      );
      face.rotation.y = rotationForHeading(heading);
    }
  });

  return {
    place(location, newHeading, elevation = 0, hopMeters = 0) {
      heading = newHeading;
      const position = scenePosition(location);
      model.position.set(position.x, elevation + hopMeters * world.objectScale(), position.z);
      model.rotation.y = rotationForHeading(heading);
      shadow.position.set(position.x, elevation + 0.02, position.z);
    },
    setSitting(newIsSitting) {
      isSitting = newIsSitting;
    },
    setMotion(newMotion) {
      motion = newMotion;
      const next = actions[newMotion];
      if (next !== current) {
        next.reset().play();
        current.crossFadeTo(next, ANIMATION_BLEND_SECONDS, false);
        current = next;
      }
    },
    setCameraBearing(cameraBearing) {
      faceMaterial.opacity = faceOpacity(heading, cameraBearing);
    },
    setLook(newLook) {
      dressPerson(model, newLook, { selfieFace: true });
      height = newLook.height;
    },
    setVisible(isVisible) {
      model.visible = isVisible;
      shadow.visible = isVisible;
      face.visible = isVisible;
    },
    setFace(newFaceUrl) {
      faceMaterial.map = faceTexture(newFaceUrl);
      faceMaterial.needsUpdate = true;
    },
  };
}
