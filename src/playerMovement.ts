// Moves the player's character around the map with the on-screen controls.
import { type LngLat, pointInDirection } from "./geo";

// Faster than real walking so getting around campus doesn't take forever.
export const WALK_SPEED_METERS_PER_SECOND = 8;
// Double-tapping ▲ and holding it runs this much faster.
export const RUN_SPEED_METERS_PER_SECOND = 18;
export const TURN_SPEED_DEGREES_PER_SECOND = 90;
// How quickly the camera swings around behind a walking character; it settles in about a second.
const CAMERA_CATCH_UP_PER_SECOND = 4;

export interface HeldControls {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  // Set while ▲ is held after a double tap.
  running?: boolean;
}

export const NOTHING_HELD: HeldControls = { forward: false, backward: false, left: false, right: false };

export interface PlayerPosition {
  location: LngLat;
  // The compass direction the character faces and walks (0 is north, 90 is east).
  heading: number;
  // The compass direction the camera looks. It can differ from heading after looking around in 360 view.
  cameraBearing: number;
}

type WalkArrow = "forward" | "backward" | null;

export function isMoving(controls: HeldControls): boolean {
  return controls.forward || controls.backward || controls.left || controls.right;
}

export function wrapDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

// The shortest turn from one direction to another, from -180 to 180 degrees.
export function turnBetween(from: number, to: number): number {
  const turn = wrapDegrees(to - from);
  return turn > 180 ? turn - 360 : turn;
}

// Only running forward is faster; backing up is always a walk.
export function isRunning(controls: HeldControls): boolean {
  return (controls.running ?? false) && walkArrow(controls) === "forward";
}

function speedFor(controls: HeldControls): number {
  return isRunning(controls) ? RUN_SPEED_METERS_PER_SECOND : WALK_SPEED_METERS_PER_SECOND;
}

function walkArrow(controls: HeldControls): WalkArrow {
  if (controls.forward && !controls.backward) {
    return "forward";
  }
  if (controls.backward && !controls.forward) {
    return "backward";
  }
  return null;
}

// Where the character and camera end up after holding the controls for `seconds`.
// previousControls is what was held a moment ago, to notice when a walk arrow is first pressed.
export function stepPlayer(
  position: PlayerPosition,
  controls: HeldControls,
  previousControls: HeldControls,
  seconds: number,
): PlayerPosition {
  let { heading, cameraBearing } = position;

  // Pressing ▲ points the character where the camera looks; pressing ▼ turns them around to walk
  // toward the camera. Either way they then walk the way they face, so the camera ends up behind them.
  const arrow = walkArrow(controls);
  if (arrow !== walkArrow(previousControls)) {
    if (arrow === "forward") {
      heading = cameraBearing;
    } else if (arrow === "backward") {
      heading = wrapDegrees(cameraBearing + 180);
    }
  }

  // ◀ ▶ turn the character, and the camera turns with them.
  const turn = (Number(controls.right) - Number(controls.left)) * TURN_SPEED_DEGREES_PER_SECOND * seconds;
  heading = wrapDegrees(heading + turn);
  cameraBearing = wrapDegrees(cameraBearing + turn);

  if (arrow === null) {
    return { location: position.location, heading, cameraBearing };
  }
  const catchUp = 1 - Math.exp(-CAMERA_CATCH_UP_PER_SECOND * seconds);
  return {
    location: pointInDirection(position.location, heading, speedFor(controls) * seconds),
    heading,
    cameraBearing: wrapDegrees(cameraBearing + turnBetween(cameraBearing, heading) * catchUp),
  };
}

// A jump: a quick hop up and back down.
export const JUMP_SECONDS = 0.7;
export const JUMP_HEIGHT_METERS = 0.9;

// How high the character is a moment into a jump, or null once they've landed.
export function jumpHeightAt(secondsIntoJump: number): number | null {
  if (secondsIntoJump < 0 || secondsIntoJump >= JUMP_SECONDS) {
    return null;
  }
  const progress = secondsIntoJump / JUMP_SECONDS;
  return 4 * JUMP_HEIGHT_METERS * progress * (1 - progress);
}
