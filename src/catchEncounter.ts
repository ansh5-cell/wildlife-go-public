// Catching, like Pokémon Go: walk up to an animal, and an Illini Ball appears at the bottom of the
// screen. The animal notices and starts running. Swipe the ball up toward it to throw: a hit always
// catches it, and a miss uses up the ball.
import { Vector3 } from "three";
import { CATCH_RANGE_METERS } from "./animalMovement";
import type { LngLat } from "./geo";
import type { SpawnFinder } from "./nearbySpawns";
import type { SavedGame } from "./savedGame";
import { showCaughtCard } from "./spawnCard";
import type { Spawn } from "./spawnGenerator";
import { flashStatus } from "./statusBanner";
import { playThrow } from "./throwAnimation";
import { isThrow, missDistance, type Swipe, throwHits } from "./throwAim";
import { scenePosition, type World3d } from "./world3d";

// The ball leaves the player's hand at about chest height.
const THROW_HEIGHT_METERS = 1.4;
// How far to the side of the animal a missed ball lands.
const MISS_LANDING_METERS = 2.5;

export interface CatchEncounterOptions {
  world: World3d;
  spawns: SpawnFinder;
  game: SavedGame;
  // Which way the camera looks, so a missed ball lands to the correct side.
  cameraBearing: () => number;
  // Whether the player can throw from one place to another; balls don't go through walls.
  canThrowBetween?: (from: LngLat, to: LngLat) => boolean;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  return created;
}

// Returns the function to call with each new player location.
export function createCatchEncounter({
  world,
  spawns,
  game,
  cameraBearing,
  canThrowBetween = () => true,
}: CatchEncounterOptions): (playerLocation: LngLat) => void {
  let playerLocation: LngLat | null = null;
  let target: Spawn | null = null;
  let isThrowing = false;

  // How many balls are left, always on screen.
  const counter = element("div", "ball-counter");
  counter.append(element("span", "illini-ball-picture"));
  const counterText = element("span", "ball-counter-number");
  counter.append(counterText);
  document.body.append(counter);
  function showBallCount(balls: number): void {
    counterText.textContent = `× ${balls}`;
    counter.setAttribute("aria-label", `${balls} Illini Balls left`);
    counter.classList.toggle("is-empty", balls === 0);
  }
  showBallCount(game.balls());
  game.onBallsChange(showBallCount);

  // While an animal is in reach: a hint near the top, and the ball to swipe at the bottom, below the
  // animals, so swiping up throws toward them.
  const hint = element("p", "throw-hint");
  hint.setAttribute("role", "status");
  hint.hidden = true;
  const ball = element("div", "throw-ball illini-ball-picture");
  ball.setAttribute("role", "button");
  ball.setAttribute("aria-label", "Illini Ball: swipe up to throw");
  ball.hidden = true;
  document.body.append(hint, ball);

  function refreshThrowZone(): void {
    if (isThrowing) {
      return;
    }
    const from = playerLocation;
    target = from === null ? null : spawns.nearestWithin(from, CATCH_RANGE_METERS, (spawnLocation) => canThrowBetween(from, spawnLocation));
    ball.hidden = target === null;
    if (target === null) {
      hint.hidden = true;
      return;
    }
    const isOutOfBalls = game.balls() === 0;
    ball.classList.toggle("is-empty", isOutOfBalls);
    // Out of balls, the bus hint takes this spot to point the way to the Illini Center.
    hint.hidden = isOutOfBalls;
    hint.textContent = `Swipe up to throw at the ${target.animal.name}!`;
  }
  game.onBallsChange(refreshThrowZone);

  function finishThrow(spawn: Spawn, isHit: boolean): void {
    isThrowing = false;
    ball.classList.remove("is-thrown");
    const { name } = spawn.animal;
    if (isHit) {
      game.addCaught({ spawnId: spawn.id, taxonId: spawn.animal.taxonId, name, caughtAt: new Date().toISOString(), stage: spawn.stage });
      spawns.remove(spawn.id);
      showCaughtCard(spawn.animal, game.collection().length, spawn.stage);
    } else {
      flashStatus(`Missed! Swipe straight toward the ${name}.`);
    }
    refreshThrowZone();
  }

  function throwBall(swipe: Swipe): void {
    const spawn = target;
    if (spawn === null || playerLocation === null) {
      return;
    }
    if (!game.useBall()) {
      flashStatus("You're out of Illini Balls. Restock at the Illini Center in the Illini Union.");
      return;
    }
    const animalOnScreen = spawns.animalOnScreen(spawn.id);
    const animalCenter = spawns.animalCenter(spawn.id);
    const ground = spawns.groundUnder(spawn.id);
    if (animalCenter === null || ground === null) {
      return;
    }
    // An animal behind the camera can't be hit.
    const targetOnScreen = animalOnScreen?.center ?? null;
    const isHit = targetOnScreen !== null && animalOnScreen !== null && throwHits(swipe, targetOnScreen, animalOnScreen.halfSize);
    if (isHit) {
      // A hit always catches, so the animal stops running and the catch plays out where it stands.
      spawns.freeze(spawn.id);
    }

    const scale = world.objectScale();
    const from = scenePosition(playerLocation, THROW_HEIGHT_METERS * scale);
    let to = animalCenter;
    if (!isHit) {
      // The ball lands on the side it went past: right of the animal if the target was left of the throw.
      const side = targetOnScreen !== null && missDistance(swipe, targetOnScreen) > 0 ? -1 : 1;
      const sideways = ((cameraBearing() + 90) * Math.PI) / 180;
      const offset = MISS_LANDING_METERS * scale * side;
      to = new Vector3(ground.x + Math.sin(sideways) * offset, 0, ground.z - Math.cos(sideways) * offset);
    }

    isThrowing = true;
    ball.classList.add("is-thrown");
    playThrow(world, {
      from,
      to,
      ground: isHit ? ground : to,
      isHit,
      scale,
      setAnimalSize: (size) => spawns.setAnimalSize(spawn.id, size),
      onDone: () => finishThrow(spawn, isHit),
    });
  }

  // The ball follows the finger, and letting go throws it.
  let swipeStart: { x: number; y: number } | null = null;
  ball.addEventListener("pointerdown", (event) => {
    if (isThrowing) {
      return;
    }
    if (game.balls() === 0) {
      flashStatus("You're out of Illini Balls. Restock at the Illini Center in the Illini Union.");
      return;
    }
    event.preventDefault();
    ball.setPointerCapture(event.pointerId);
    swipeStart = { x: event.clientX, y: event.clientY };
    ball.classList.add("is-held");
  });
  ball.addEventListener("pointermove", (event) => {
    if (swipeStart !== null) {
      ball.style.translate = `${event.clientX - swipeStart.x}px ${event.clientY - swipeStart.y}px`;
    }
  });
  const letGo = (event: PointerEvent) => {
    if (swipeStart === null) {
      return;
    }
    const swipe = { start: swipeStart, end: { x: event.clientX, y: event.clientY } };
    swipeStart = null;
    ball.style.translate = "";
    ball.classList.remove("is-held");
    // Small drags don't count, so the ball just snaps back without using a throw.
    if (isThrow(swipe)) {
      throwBall(swipe);
    }
  };
  ball.addEventListener("pointerup", letGo);
  ball.addEventListener("pointercancel", () => {
    swipeStart = null;
    ball.style.translate = "";
    ball.classList.remove("is-held");
  });
  ball.addEventListener("contextmenu", (event) => event.preventDefault());

  return (newLocation) => {
    playerLocation = newLocation;
    refreshThrowZone();
  };
}
