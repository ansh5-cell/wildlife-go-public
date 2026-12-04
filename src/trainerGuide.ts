// The guide: after Guide me in the journal, a glowing trail on the ground leads to the chosen trainer,
// around buildings, and a banner at the top of the screen points their way and counts down the
// distance. Dots the player has passed disappear, and the trail is laid again if they wander off it. It
// all ends on arrival, when the trainer has been battled, or when that trainer moves on with the next
// set of trainers.
import { bearingBetween } from "./animalMovement";
import { compassWord, distanceInMeters, type LngLat } from "./geo";
import { CircleGeometry, DoubleSide, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { flashStatus } from "./statusBanner";
import { findRoute } from "./trailRoute";
import { scenePosition, type World3d } from "./world3d";
import { type Trainer, trainerSpot, trainerTitle, trainerWindowAt } from "./trainerBots";

// Close enough that the trainer is right there and about to ask to battle.
const ARRIVED_METERS = 10;
// The trail's dots: how far apart, how big, and how far off it the player can stray before it's laid
// again (at most this often).
const DOT_SPACING_METERS = 3;
const DOT_RADIUS_METERS = 0.45;
const OFF_TRAIL_METERS = 15;
const REROUTE_EVERY_MS = 2000;
const TRAIL_GOLD = 0xffd23a;

export interface TrainerGuide {
  guideTo(trainer: Trainer): void;
  setPlayerLocation(location: LngLat): void;
}

export interface TrainerGuideOptions {
  onFrame: (update: (seconds?: number) => void) => void;
  cameraBearing: () => number;
  isGone: (trainerId: string) => boolean;
  now?: () => number;
  // Where to lay the trail, and what it has to go around. Without it, there's only the arrow.
  trail?: { world: World3d; isBlocked: (location: LngLat) => boolean };
}

// Spots every few meters along a route.
function dotsAlong(route: readonly LngLat[]): LngLat[] {
  const dots: LngLat[] = [route[0]];
  for (let leg = 1; leg < route.length; leg++) {
    const [from, to] = [route[leg - 1], route[leg]];
    const steps = Math.max(1, Math.round(distanceInMeters(from, to) / DOT_SPACING_METERS));
    for (let step = 1; step <= steps; step++) {
      dots.push([from[0] + ((to[0] - from[0]) * step) / steps, from[1] + ((to[1] - from[1]) * step) / steps]);
    }
  }
  return dots;
}

const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

export function createTrainerGuide({ onFrame, cameraBearing, isGone, now = Date.now, trail }: TrainerGuideOptions): TrainerGuide {
  let guided: { trainer: Trainer; window: number; banner: HTMLElement; arrow: HTMLElement; text: HTMLElement } | null = null;
  let playerLocation: LngLat | null = null;
  // The trail's dots, the first one not yet passed, and when it was laid.
  let laid: { mesh: InstancedMesh; dots: LngLat[]; next: number; at: number } | null = null;
  let pulse = 0;

  function clearTrail(): void {
    if (laid !== null && trail !== undefined) {
      trail.world.scene.remove(laid.mesh);
      laid.mesh.geometry.dispose();
      (laid.mesh.material as MeshBasicMaterial).dispose();
    }
    laid = null;
  }

  function layTrail(from: LngLat, to: LngLat): void {
    if (trail === undefined) {
      return;
    }
    clearTrail();
    const dots = dotsAlong(findRoute(from, to, trail.isBlocked));
    const mesh = new InstancedMesh(
      new CircleGeometry(DOT_RADIUS_METERS, 16),
      new MeshBasicMaterial({ color: TRAIL_GOLD, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false }),
      dots.length,
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    trail.world.scene.add(mesh);
    laid = { mesh, dots, next: 0, at: now() };
  }

  // Each dot sits on the ground, sized with the view; passed dots shrink to nothing, and a pulse of
  // bigger dots runs along toward the trainer.
  function drawTrail(seconds: number): void {
    if (laid === null || trail === undefined || playerLocation === null) {
      return;
    }
    const { dots, mesh } = laid;
    // The closest dot, looking a little behind and ahead of the last one passed.
    let closest = laid.next;
    let closestMeters = Number.POSITIVE_INFINITY;
    for (let dot = Math.max(0, laid.next - 20); dot < Math.min(dots.length, laid.next + 60); dot++) {
      const meters = distanceInMeters(playerLocation, dots[dot]);
      if (meters < closestMeters) {
        closest = dot;
        closestMeters = meters;
      }
    }
    if (closestMeters > OFF_TRAIL_METERS && now() - laid.at > REROUTE_EVERY_MS && guided !== null) {
      layTrail(playerLocation, guided.trainer.home);
      return;
    }
    laid.next = closest;
    pulse += seconds * 4;
    const scale = trail.world.objectScale();
    const matrix = new Matrix4();
    for (let dot = 0; dot < dots.length; dot++) {
      const isAhead = dot > closest;
      const wave = Math.max(0, Math.sin(pulse - dot * 0.45));
      const size = isAhead ? scale * (0.8 + 0.5 * wave) : 0;
      matrix.compose(scenePosition(dots[dot], 0.06), FLAT, new Vector3(size, size, size));
      mesh.setMatrixAt(dot, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function stop(): void {
    guided?.banner.remove();
    guided = null;
    clearTrail();
  }

  onFrame((seconds = 0) => {
    if (guided === null || playerLocation === null) {
      return;
    }
    const { trainer } = guided;
    const title = trainerTitle(trainer);
    const time = now();
    if (isGone(trainer.id)) {
      stop();
      return;
    }
    if (trainerWindowAt(time) !== guided.window) {
      stop();
      flashStatus(`${title} has moved on. Open your Journal to find the next one.`, 5000);
      return;
    }
    const spot = trainerSpot(trainer, time).location;
    const meters = distanceInMeters(playerLocation, spot);
    if (meters <= ARRIVED_METERS) {
      stop();
      flashStatus(`${title} is right here!`, 3000);
      return;
    }
    if (laid === null) {
      layTrail(playerLocation, trainer.home);
    }
    drawTrail(seconds);
    const bearing = bearingBetween(playerLocation, spot);
    // 0 means straight ahead on screen, whichever way the camera faces.
    guided.arrow.style.transform = `rotate(${((bearing - cameraBearing() + 540) % 360) - 180}deg)`;
    guided.text.textContent = `${title}: ${Math.round(meters)} m ${compassWord(bearing)}`;
  });

  return {
    guideTo(trainer) {
      stop();
      const banner = document.createElement("div");
      banner.className = "trainer-guide";
      banner.setAttribute("role", "status");
      const arrow = document.createElement("span");
      arrow.className = "trainer-guide-arrow";
      arrow.textContent = "▲";
      arrow.setAttribute("aria-hidden", "true");
      const text = document.createElement("span");
      text.className = "trainer-guide-text";
      text.textContent = trainerTitle(trainer);
      const close = document.createElement("button");
      close.type = "button";
      close.className = "trainer-guide-close";
      close.textContent = "✕";
      close.setAttribute("aria-label", "Stop guiding");
      close.addEventListener("click", stop);
      banner.append(arrow, text, close);
      document.body.append(banner);
      guided = { trainer, window: trainerWindowAt(now()), banner, arrow, text };
    },
    setPlayerLocation(location) {
      playerLocation = location;
    },
  };
}
