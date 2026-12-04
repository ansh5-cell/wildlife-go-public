// Motions made in code, for acting out the story: the person model only comes with 7 motions (idle,
// walk, run, jump, punch, working, and falling down), so these bend its skeleton directly, on top of
// whatever motion is playing: talking with the hands, nodding, pointing, waving, cheering, bowing,
// kneeling, looking up, shivering, crying, shrugging, crossing arms, flexing, thinking, laughing, and
// looking around.
import { Euler, type Object3D, Quaternion } from "three";

export type Gesture =
  | "none"
  | "talk"
  | "nod"
  | "point"
  | "wave"
  | "cheer"
  | "bow"
  | "kneel"
  | "lookUp"
  | "shiver"
  | "cry"
  | "shrug"
  | "crossArms"
  | "flex"
  | "think"
  | "laugh"
  | "lookAround"
  | "sit";

type Bend = [number, number, number];
type Pose = Partial<Record<BoneName, Bend>>;
type BoneName =
  | "Hips"
  | "Spine"
  | "Spine1"
  | "Spine2"
  | "Neck"
  | "Head"
  | "LeftShoulder"
  | "RightShoulder"
  | "LeftArm"
  | "RightArm"
  | "LeftForeArm"
  | "RightForeArm"
  | "LeftUpLeg"
  | "RightUpLeg"
  | "LeftLeg"
  | "RightLeg";

const wave = (time: number, speed: number, size: number, offset = 0) => Math.sin(time * speed + offset) * size;

// Which way each bone bends, measured on the model: an arm lifts out to the side with −x; the right arm
// swings forward (and on up overhead) with −z and the left with +z; the right elbow bends forward with −z and the left with
// +z; the spine and head bow forward with +x and turn with y; the right thigh lifts forward with +z and
// the left with −z; the right knee bends with −z and the left with +z. With an arm held out to the side,
// its forearm bends straight up with −x, and folds in across the chest with +x.
const R_FORWARD = -1;
const L_FORWARD = 1;

// Each gesture's bends (radians, in each bone's own frame) at a moment in time, and how far the hips
// drop (a share of their height), for kneeling.
const POSES: Record<Exclude<Gesture, "none">, (time: number) => Pose> = {
  talk: (t) => ({
    RightArm: [-0.25, 0, R_FORWARD * (0.45 + wave(t, 2.6, 0.15))],
    RightForeArm: [0, 0, R_FORWARD * (0.9 + wave(t, 3.1, 0.35))],
    LeftArm: [-0.2, 0, L_FORWARD * (0.35 + wave(t, 2.2, 0.12, 1))],
    LeftForeArm: [0, 0, L_FORWARD * (0.7 + wave(t, 2.7, 0.3, 2))],
    Head: [wave(t, 4.5, 0.06), wave(t, 1.3, 0.12), 0],
    Spine2: [0, wave(t, 1.6, 0.07), 0],
  }),
  nod: (t) => ({ Head: [Math.abs(wave(t, 4, 0.3)), 0, 0], Neck: [Math.abs(wave(t, 4, 0.1)), 0, 0] }),
  point: () => ({ RightArm: [0, 0, R_FORWARD * 1.45], RightForeArm: [0, 0, 0], Head: [0.05, 0.15, 0] }),
  wave: (t) => ({ RightArm: [-1.6, 0, 0], RightForeArm: [-1.5, 0, wave(t, 9, 0.4)], Head: [0, 0.1, 0] }),
  cheer: (t) => ({
    RightArm: [-1.6 - Math.abs(wave(t, 6, 0.25)), 0, 0],
    LeftArm: [-1.6 - Math.abs(wave(t, 6, 0.25)), 0, 0],
    RightForeArm: [-1.4, 0, 0],
    LeftForeArm: [-1.4, 0, 0],
    Head: [-0.25, 0, 0],
    Spine: [-0.1, 0, 0],
  }),
  bow: () => ({ Spine: [0.6, 0, 0], Spine1: [0.25, 0, 0], Head: [0.2, 0, 0] }),
  kneel: () => ({
    Hips: [0, 0, 0],
    RightUpLeg: [0, 0, 1.55],
    RightLeg: [0, 0, -1.55],
    LeftUpLeg: [0, 0, 0.15],
    LeftLeg: [0, 0, 1.7],
    Spine: [0.2, 0, 0],
    RightArm: [0, 0, R_FORWARD * 0.6],
    RightForeArm: [0, 0, R_FORWARD * 0.8],
  }),
  lookUp: (t) => ({ Neck: [-0.35, 0, 0], Head: [-0.35, wave(t, 0.7, 0.15), 0], Spine2: [-0.12, 0, 0] }),
  shiver: (t) => ({
    RightArm: [0.35, 0, R_FORWARD * 0.9],
    LeftArm: [0.35, 0, L_FORWARD * 0.9],
    RightForeArm: [0, 0, R_FORWARD * 2],
    LeftForeArm: [0, 0, L_FORWARD * 2],
    Spine2: [0.1, 0, wave(t, 38, 0.04)],
    Head: [0.15, wave(t, 31, 0.05), 0],
  }),
  cry: (t) => ({
    Head: [0.45, 0, 0],
    Neck: [0.2, 0, 0],
    Spine2: [0.25 + wave(t, 5, 0.05), 0, 0],
    RightArm: [0.15, 0, R_FORWARD * 1.15],
    LeftArm: [0.15, 0, L_FORWARD * 1.15],
    RightForeArm: [0, 0, R_FORWARD * 2.2],
    LeftForeArm: [0, 0, L_FORWARD * 2.2],
  }),
  shrug: (t) => ({
    RightArm: [-0.35, 0, R_FORWARD * 0.2],
    LeftArm: [-0.35, 0, L_FORWARD * 0.2],
    RightForeArm: [0, 0, R_FORWARD * 1.3],
    LeftForeArm: [0, 0, L_FORWARD * 1.3],
    Head: [0, 0, 0.18 * Math.sin(t * 2)],
    Spine2: [-0.05, 0, 0],
  }),
  crossArms: () => ({ RightArm: [0.9, 0, R_FORWARD * 0.6], LeftArm: [0.9, 0, L_FORWARD * 0.6], RightForeArm: [1.5, 0, 0], LeftForeArm: [1.5, 0, 0] }),
  flex: (t) => ({
    RightArm: [-1.5, 0, 0],
    LeftArm: [-1.5, 0, 0],
    RightForeArm: [-1.7 - wave(t, 5, 0.15), 0, 0],
    LeftForeArm: [-1.7 - wave(t, 5, 0.15), 0, 0],
    Spine: [-0.1, 0, 0],
  }),
  think: (t) => ({
    RightArm: [0.1, 0, R_FORWARD * 0.95],
    RightForeArm: [0, 0, R_FORWARD * 2.35],
    LeftArm: [0.35, 0, L_FORWARD * 0.55],
    LeftForeArm: [0, 0, L_FORWARD * 1.5],
    Head: [0.12, 0.15, 0.12 + wave(t, 1.2, 0.04)],
  }),
  laugh: (t) => ({ Spine: [-0.15 + wave(t, 12, 0.06), 0, 0], Head: [-0.3 + wave(t, 12, 0.08), 0, 0], RightArm: [0.2, 0, R_FORWARD * 0.5], RightForeArm: [0, 0, R_FORWARD * 1.3] }),
  lookAround: (t) => ({ Head: [0, wave(t, 1.1, 0.7), 0], Neck: [0, wave(t, 1.1, 0.25), 0] }),
  // Sitting on the edge of a bed: thighs forward, knees bent, hands resting on the knees.
  sit: (t) => ({
    RightUpLeg: [0, 0, 1.5],
    LeftUpLeg: [0, 0, -1.5],
    RightLeg: [0, 0, -1.45],
    LeftLeg: [0, 0, 1.45],
    RightArm: [0.2, 0, R_FORWARD * 0.7],
    LeftArm: [0.2, 0, L_FORWARD * 0.7],
    RightForeArm: [0, 0, R_FORWARD * 0.5],
    LeftForeArm: [0, 0, L_FORWARD * 0.5],
    Spine: [-0.05, 0, 0],
    Head: [wave(t, 0.9, 0.04), wave(t, 0.6, 0.12), 0],
  }),
};

// How far the hips drop for a gesture, as a share of their height.
const HIP_DROP: Partial<Record<Gesture, number>> = { kneel: 0.47, sit: 0.42 };

// The bones of a person, found once.
const bonesOf = new WeakMap<Object3D, Map<string, Object3D>>();
function bone(person: Object3D, name: BoneName): Object3D | undefined {
  let bones = bonesOf.get(person);
  if (bones === undefined) {
    bones = new Map();
    person.traverse((child) => {
      if ((child as { isBone?: boolean }).isBone) {
        bones?.set(child.name, child);
      }
    });
    bonesOf.set(person, bones);
  }
  return bones.get(name);
}

const euler = new Euler();
const turn = new Quaternion();

// Bends a person into a gesture at a moment in time, on top of the motion the animation mixer just set
// (so call it right after the mixer updates). Weight from 0 to 1 blends it in or out.
export function applyGesture(person: Object3D, gesture: Gesture, time: number, weight = 1): void {
  if (gesture === "none" || weight <= 0) {
    return;
  }
  const pose = POSES[gesture](time);
  const drop = HIP_DROP[gesture];
  const hips = bone(person, "Hips");
  if (drop !== undefined && hips !== undefined) {
    hips.position.y *= 1 - drop * weight;
  }
  for (const [name, [x, y, z]] of Object.entries(pose) as [BoneName, Bend][]) {
    const target = bone(person, name);
    if (target !== undefined) {
      turn.setFromEuler(euler.set(x * weight, y * weight, z * weight));
      target.quaternion.multiply(turn);
    }
  }
}

export const GESTURES = Object.keys(POSES) as Exclude<Gesture, "none">[];
