import { describe, expect, it } from "vitest";
import { distanceInMeters } from "../src/geo";
import {
  type HeldControls,
  JUMP_HEIGHT_METERS,
  JUMP_SECONDS,
  jumpHeightAt,
  NOTHING_HELD,
  RUN_SPEED_METERS_PER_SECOND,
  stepPlayer,
  turnBetween,
  WALK_SPEED_METERS_PER_SECOND,
} from "../src/playerMovement";

const QUAD: [number, number] = [-88.2272, 40.1074];
const FORWARD: HeldControls = { ...NOTHING_HELD, forward: true };
const BACKWARD: HeldControls = { ...NOTHING_HELD, backward: true };

// Holds the controls for a number of 1/60-second frames, like the game does.
function hold(controls: HeldControls, frames: number, start = { location: QUAD, heading: 0, cameraBearing: 0 }) {
  let position = start;
  let previous = NOTHING_HELD;
  for (let frame = 0; frame < frames; frame++) {
    position = stepPlayer(position, controls, previous, 1 / 60);
    previous = controls;
  }
  return position;
}

describe("moving the character", () => {
  it("walks forward in the direction the camera looks", () => {
    const after = hold(FORWARD, 60);
    expect(after.location[1]).toBeGreaterThan(QUAD[1]);
    expect(after.location[0]).toBeCloseTo(QUAD[0], 8);
    expect(distanceInMeters(QUAD, after.location)).toBeCloseTo(WALK_SPEED_METERS_PER_SECOND, 0);
  });

  it("runs much faster than it walks, but only forward", () => {
    const after = hold({ ...FORWARD, running: true }, 60);
    expect(distanceInMeters(QUAD, after.location)).toBeCloseTo(RUN_SPEED_METERS_PER_SECOND, 0);
    expect(RUN_SPEED_METERS_PER_SECOND).toBeGreaterThan(WALK_SPEED_METERS_PER_SECOND * 2);
    const backing = hold({ ...BACKWARD, running: true }, 60);
    expect(distanceInMeters(QUAD, backing.location)).toBeCloseTo(WALK_SPEED_METERS_PER_SECOND, 0);
  });

  it("turns around to walk backward, and the camera swings around behind", () => {
    const after = hold(BACKWARD, 120, { location: QUAD, heading: 90, cameraBearing: 90 });
    expect(after.heading).toBe(270);
    expect(after.location[0]).toBeLessThan(QUAD[0]);
    expect(Math.abs(turnBetween(after.cameraBearing, 270))).toBeLessThan(5);
  });

  it("walks where the player looked in 360 view", () => {
    const lookingEast = { location: QUAD, heading: 0, cameraBearing: 90 };
    const after = hold(FORWARD, 30, lookingEast);
    expect(after.heading).toBe(90);
    expect(after.location[0]).toBeGreaterThan(QUAD[0]);
  });

  it("turns left and right, wrapping around the compass, with the camera turning too", () => {
    const right = stepPlayer({ location: QUAD, heading: 0, cameraBearing: 0 }, { ...NOTHING_HELD, right: true }, NOTHING_HELD, 1);
    expect(right.heading).toBe(90);
    expect(right.cameraBearing).toBe(90);
    const left = stepPlayer({ location: QUAD, heading: 0, cameraBearing: 0 }, { ...NOTHING_HELD, left: true }, NOTHING_HELD, 1);
    expect(left.heading).toBe(270);
  });

  it("stays put when nothing is held", () => {
    const standing = { location: QUAD, heading: 45, cameraBearing: 200 };
    expect(stepPlayer(standing, NOTHING_HELD, NOTHING_HELD, 1)).toEqual(standing);
  });

  it("finds the shortest turn between two directions", () => {
    expect(turnBetween(350, 10)).toBe(20);
    expect(turnBetween(10, 350)).toBe(-20);
  });
});

describe("jumping", () => {
  it("hops up to about a meter and lands", () => {
    expect(jumpHeightAt(0)).toBe(0);
    expect(jumpHeightAt(JUMP_SECONDS / 2)).toBeCloseTo(JUMP_HEIGHT_METERS);
    expect(jumpHeightAt(JUMP_SECONDS * 0.9)).toBeGreaterThan(0);
    expect(jumpHeightAt(JUMP_SECONDS)).toBeNull();
  });
});
