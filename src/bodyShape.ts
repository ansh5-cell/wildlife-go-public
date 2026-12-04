// Body builds: slim, average, athletic, or stocky. Each one thickens or thins parts of the 3D person
// around their bones (wider shoulders and bigger arms for athletic, a fuller middle for stocky), so the
// build shows from any angle and moves with every animation.
import type { Vector3 } from "three";

export type Build = "slim" | "average" | "athletic" | "stocky";

// How much thicker each part is: [side to side, front to back], around the bone it moves with.
type Thickness = [number, number];

const BUILDS: Record<Build, Partial<Record<string, Thickness>>> = {
  average: {},
  slim: {
    Hips: [0.88, 0.86],
    Spine: [0.8, 0.76],
    Spine1: [0.8, 0.76],
    Spine2: [0.82, 0.8],
    Neck: [0.85, 0.85],
    Shoulder: [0.82, 0.82],
    Arm: [0.75, 0.75],
    ForeArm: [0.8, 0.8],
    UpLeg: [0.8, 0.8],
    Leg: [0.84, 0.84],
  },
  athletic: {
    Hips: [1.02, 1.0],
    Spine: [1.05, 1.0],
    Spine1: [1.25, 1.15],
    Spine2: [1.45, 1.3],
    Neck: [1.35, 1.3],
    Shoulder: [1.5, 1.5],
    Arm: [1.5, 1.5],
    ForeArm: [1.3, 1.3],
    UpLeg: [1.18, 1.2],
    Leg: [1.2, 1.2],
  },
  stocky: {
    Hips: [1.35, 1.45],
    Spine: [1.6, 1.8],
    Spine1: [1.5, 1.7],
    Spine2: [1.3, 1.4],
    Neck: [1.35, 1.35],
    Shoulder: [1.25, 1.25],
    Arm: [1.3, 1.3],
    ForeArm: [1.2, 1.2],
    UpLeg: [1.3, 1.3],
    Leg: [1.15, 1.15],
  },
};

// The thickness for a bone, by its name without the side ("LeftForeArm" is "ForeArm").
export function thicknessFor(build: Build, boneName: string): Thickness | null {
  const part = boneName.replace(/^.*:/, "").replace(/^(Left|Right)/, "");
  return BUILDS[build][part] ?? null;
}

// Thickens or thins one point around its bone, in that bone's own space (where the bone runs along y).
export function shapeAroundBone(point: Vector3, [sideways, frontBack]: Thickness): void {
  point.x *= sideways;
  point.z *= frontBack;
}
