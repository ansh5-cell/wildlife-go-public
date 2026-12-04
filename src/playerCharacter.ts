// Steers the player's character with the controls, and moves the camera to follow it in the view
// the player picked. The camera settles behind the character whenever it walks, like a video game.
import type { JumpToOptions, Map as MapLibreMap } from "maplibre-gl";
import type { LngLat } from "./geo";
import { type HeldControls, isMoving, isRunning, jumpHeightAt, type PlayerPosition, stepPlayer, wrapDegrees } from "./playerMovement";

export type Motion = "standing" | "walking" | "running" | "jumping";

// Longest step the game takes in one frame, so a stalled frame can't teleport the character.
const MAX_FRAME_SECONDS = 0.1;

export interface PlayerCharacter {
  position(): PlayerPosition;
  // How high the character stands, like on a roof or partway up stairs.
  elevation(): number;
  moveTo(location: LngLat): void;
  // Spins the camera around the character, for looking around in 360 view.
  lookAround(degrees: number): void;
  // Puts the character somewhere else, facing a direction with the camera behind, like after a bus ride.
  dropOff(location: LngLat, heading: number): void;
  // A hop up and back down; ignored while already in the air.
  jump(): void;
  // Turns the character to face a compass direction, where they stand.
  turnTo(heading: number): void;
}

export interface PlayerCharacterOptions {
  // Draws the character where it now stands, what it's doing, how high it stands (roofs, stairs), and
  // how high a jump has it above that.
  showCharacter: (position: PlayerPosition, motion: Motion, elevation: number, hopMeters: number) => void;
  // Hears every new location, so spawns and doors can update.
  onMove: (location: LngLat) => void;
  // Walls: returns true when a step would go somewhere the character can't, given how high a jump has them.
  isStepBlocked: (from: LngLat, to: LngLat, hopMeters: number) => boolean;
  // Height: follows stairs and roofs, and falls off edges. Updated every frame.
  heights: { elevation(): number; update(location: LngLat, seconds: number): void; reset(): void };
  // Where the map's camera goes for the view the player picked.
  cameraOptions: (location: LngLat, cameraBearing: number, elevation: number) => JumpToOptions;
}

export function startPlayerCharacter(
  map: MapLibreMap,
  start: LngLat,
  controls: HeldControls,
  { showCharacter, onMove, isStepBlocked, heights, cameraOptions }: PlayerCharacterOptions,
): PlayerCharacter {
  let position: PlayerPosition = { location: start, heading: map.getBearing(), cameraBearing: map.getBearing() };
  let previousControls: HeldControls = { ...controls };

  // Seconds since the jump began, or null on the ground.
  let jumpSeconds: number | null = null;

  const hopNow = () => (jumpSeconds === null ? 0 : (jumpHeightAt(jumpSeconds) ?? 0));

  function show(isWalking: boolean): void {
    const motion = jumpSeconds !== null ? "jumping" : !isWalking ? "standing" : isRunning(controls) ? "running" : "walking";
    showCharacter(position, motion, heights.elevation(), hopNow());
    map.jumpTo(cameraOptions(position.location, position.cameraBearing, heights.elevation()));
    onMove(position.location);
  }

  let lastFrameTime = performance.now();
  let wasMoving = false;
  function frame(time: number): void {
    const seconds = Math.min((time - lastFrameTime) / 1000, MAX_FRAME_SECONDS);
    lastFrameTime = time;
    const moving = isMoving(controls);
    if (moving) {
      const next = stepPlayer(position, controls, previousControls, seconds);
      // Turning always works; walking stops at walls.
      position = isStepBlocked(position.location, next.location, hopNow()) ? { ...next, location: position.location } : next;
    }
    // Climbing, landing, and falling happen even while standing still.
    const elevationBefore = heights.elevation();
    heights.update(position.location, seconds);
    const isChangingHeight = heights.elevation() !== elevationBefore;
    const wasJumping = jumpSeconds !== null;
    if (jumpSeconds !== null) {
      jumpSeconds += seconds;
      if (jumpHeightAt(jumpSeconds) === null) {
        jumpSeconds = null;
      }
    }
    if (moving || wasMoving || wasJumping || isChangingHeight) {
      show(moving);
    }
    wasMoving = moving;
    previousControls = { ...controls };
    requestAnimationFrame(frame);
  }

  show(false);
  requestAnimationFrame(frame);

  return {
    position: () => position,
    elevation: () => heights.elevation(),
    moveTo(location) {
      position = { ...position, location };
      show(false);
    },
    lookAround(degrees) {
      position = { ...position, cameraBearing: wrapDegrees(position.cameraBearing + degrees) };
      show(false);
    },
    dropOff(location, heading) {
      heights.reset();
      position = { location, heading: wrapDegrees(heading), cameraBearing: wrapDegrees(heading) };
      show(false);
    },
    jump() {
      if (jumpSeconds === null) {
        jumpSeconds = 0;
      }
    },
    turnTo(heading) {
      position = { ...position, heading: wrapDegrees(heading) };
      show(false);
    },
  };
}
