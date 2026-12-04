// Campus buses, for a quick trip to the Illini Center once the player runs out of Illini Balls. Real
// bus stops stand on the map as signs. Out of balls, a hint shows the nearest stop; at a stop, a button
// calls the bus, which pulls up, and after a short ride the player is dropped outside the Illini Union.
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
} from "three";
import type { BusStop, CampusMap, Door } from "./campusMap";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { ILLINI_BLUE, ILLINI_ORANGE } from "./illiniBall";
import type { SavedGame } from "./savedGame";
import { distanceText } from "./spawnCard";
import { flashStatus } from "./statusBanner";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Only stops this close get a sign, so the scene isn't filled with all 200 of them.
const SHOW_STOPS_WITHIN_METERS = 250;
// How close to a stop the player has to stand to catch the bus.
export const BOARD_WITHIN_METERS = 10;
// Where the player is dropped off: this far outside the Union's door, facing it.
const DROP_OFF_METERS = 4;
const BUS_ARRIVAL_SECONDS = 2;
const BUS_LENGTH_METERS = 11;
const FADE_MS = 600;
const RIDE_MS = 1400;

export type RideOffer = { kind: "ride"; stop: BusStop } | { kind: "notYet"; stop: BusStop } | { kind: "none" };

// What the player can do at a spot: ride (out of balls, at a stop), not yet (at a stop with balls
// left), or nothing (no stop in reach).
export function rideOfferAt(location: LngLat, balls: number, campus: CampusMap): RideOffer {
  const stop = campus.nearestBusStop(location);
  if (stop === null || distanceInMeters(location, stop.location) > BOARD_WITHIN_METERS || campus.buildingAt(location) !== null) {
    return { kind: "none" };
  }
  return balls === 0 ? { kind: "ride", stop } : { kind: "notYet", stop };
}

export function nearestStopHint(location: LngLat, campus: CampusMap): string | null {
  const stop = campus.nearestBusStop(location);
  if (stop === null) {
    return null;
  }
  return `Out of Illini Balls! Nearest bus stop: ${stop.name}, ${distanceText(distanceInMeters(location, stop.location))}. Ride it to the Illini Union.`;
}

// Where the bus leaves the player: just outside the Illini Union's door, facing it.
export function dropOffAtUnion(unionDoor: Door, doorFacing: number): { location: LngLat; heading: number } {
  return { location: pointInDirection(unionDoor.location, doorFacing, DROP_OFF_METERS), heading: doorFacing + 180 };
}

function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context !== null) {
    draw(context);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const POLE_MATERIAL = new MeshLambertMaterial({ color: 0x8c8c86 });
let signMaterial: MeshBasicMaterial | null = null;

// A bus stop: a gray pole with a navy sign saying BUS, with an orange stripe.
function createStopSign(): Group {
  signMaterial ??= new MeshBasicMaterial({
    side: DoubleSide,
    map: canvasTexture(256, 160, (context) => {
      context.fillStyle = ILLINI_BLUE;
      context.fillRect(0, 0, 256, 160);
      context.fillStyle = ILLINI_ORANGE;
      context.fillRect(0, 128, 256, 32);
      context.fillStyle = "#ffffff";
      context.font = "bold 84px system-ui, -apple-system, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText("BUS", 128, 66);
    }),
  });
  const sign = new Group();
  const pole = new Mesh(new CylinderGeometry(0.05, 0.05, 2.6, 10), POLE_MATERIAL);
  pole.position.y = 1.3;
  const board = new Mesh(new BoxGeometry(0.9, 0.56, 0.04), signMaterial);
  board.position.y = 2.4;
  sign.add(pole, board);
  return sign;
}

// The campus bus, in the game's own orange and navy: a long body, a band of windows, and wheels.
function createBus(): Group {
  const bus = new Group();
  const body = new Mesh(new BoxGeometry(2.5, 2.4, BUS_LENGTH_METERS), new MeshLambertMaterial({ color: ILLINI_ORANGE }));
  body.position.y = 1.6;
  const windows = new Mesh(new BoxGeometry(2.52, 0.8, BUS_LENGTH_METERS - 1), new MeshLambertMaterial({ color: ILLINI_BLUE }));
  windows.position.y = 2.15;
  const roof = new Mesh(new BoxGeometry(2.5, 0.12, BUS_LENGTH_METERS), new MeshLambertMaterial({ color: 0xffffff }));
  roof.position.y = 2.86;
  bus.add(body, windows, roof);
  const wheelMaterial = new MeshLambertMaterial({ color: 0x222222 });
  for (const side of [-1.15, 1.15]) {
    for (const along of [-3.6, 3.6]) {
      const wheel = new Mesh(new CylinderGeometry(0.5, 0.5, 0.3, 16), wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side, 0.5, along);
      bus.add(wheel);
    }
  }
  return bus;
}

function disposeGroup(group: Group): void {
  group.traverse((child) => {
    const mesh = child as Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      if (mesh.material !== POLE_MATERIAL && mesh.material !== signMaterial) {
        (mesh.material as Material).dispose();
      }
    }
  });
}

export interface BusRideOptions {
  world: World3d;
  campus: CampusMap;
  game: SavedGame;
  cameraBearing: () => number;
  // Whether the player is already inside the Illini Union, where the hint isn't needed.
  isAtIlliniCenter: () => boolean;
  // Where to drop the player off; null if the Union has no usable door.
  unionDropOff: { location: LngLat; heading: number } | null;
  dropOff: (location: LngLat, heading: number) => void;
}

// Returns the function to call with each new player location.
export function createBusRides({ world, campus, game, cameraBearing, isAtIlliniCenter, unionDropOff, dropOff }: BusRideOptions): (playerLocation: LngLat) => void {
  const signs = new Map<string, Group>();
  let playerLocation: LngLat | null = null;
  let isRiding = false;

  const hint = document.createElement("p");
  hint.className = "bus-hint";
  hint.setAttribute("role", "status");
  hint.hidden = true;
  const rideButton = document.createElement("button");
  rideButton.type = "button";
  rideButton.className = "bus-ride-button";
  rideButton.hidden = true;
  const fade = document.createElement("div");
  fade.className = "bus-ride-fade";
  fade.textContent = "Riding to the Illini Union…";
  document.body.append(hint, rideButton, fade);

  // Signs turn to face the camera and grow with the view, like the animals.
  world.onFrame(() => {
    const facingCamera = rotationForHeading(cameraBearing() + 180);
    const scale = world.objectScale();
    for (const sign of signs.values()) {
      sign.rotation.y = facingCamera;
      sign.scale.setScalar(scale);
    }
  });

  function refresh(): void {
    if (playerLocation === null || isRiding) {
      return;
    }
    const offer = rideOfferAt(playerLocation, game.balls(), campus);
    rideButton.hidden = offer.kind === "none";
    rideButton.disabled = offer.kind !== "ride";
    if (offer.kind !== "none") {
      rideButton.textContent =
        offer.kind === "ride" ? "Ride the bus to the Illini Union" : "The bus only picks you up when you're out of Illini Balls";
    }
    const hintText = game.balls() === 0 && offer.kind === "none" && !isAtIlliniCenter() ? nearestStopHint(playerLocation, campus) : null;
    hint.hidden = hintText === null;
    hint.textContent = hintText ?? "";
  }
  game.onBallsChange(refresh);

  function ride(stop: BusStop): void {
    if (unionDropOff === null || isRiding) {
      return;
    }
    isRiding = true;
    rideButton.hidden = true;
    hint.hidden = true;

    // The bus drives in across the view and stops just in front of the player.
    const roadBearing = cameraBearing() + 90;
    const stopSpot = pointInDirection(stop.location, cameraBearing(), 4);
    const from = scenePosition(pointInDirection(stopSpot, roadBearing + 180, 40));
    const to = scenePosition(stopSpot);
    const bus = createBus();
    bus.rotation.y = rotationForHeading(roadBearing);
    bus.position.copy(from);
    world.scene.add(bus);
    let elapsed = 0;
    const stopDriving = world.onFrame((seconds) => {
      elapsed += seconds;
      const progress = Math.min(1, elapsed / BUS_ARRIVAL_SECONDS);
      // Slows down as it pulls in.
      bus.position.lerpVectors(from, to, 1 - (1 - progress) ** 3);
      if (progress >= 1) {
        stopDriving();
        fade.classList.add("is-showing");
        setTimeout(() => {
          world.scene.remove(bus);
          disposeGroup(bus);
          dropOff(unionDropOff.location, unionDropOff.heading);
          setTimeout(() => {
            fade.classList.remove("is-showing");
            isRiding = false;
            flashStatus("You're at the Illini Union! Open the door and restock at the Illini Center.", 4000);
            refresh();
          }, RIDE_MS);
        }, FADE_MS);
      }
    });
  }

  rideButton.addEventListener("click", () => {
    if (playerLocation === null) {
      return;
    }
    const offer = rideOfferAt(playerLocation, game.balls(), campus);
    if (offer.kind === "ride") {
      ride(offer.stop);
    }
  });

  return (newLocation) => {
    playerLocation = newLocation;
    // Signs for nearby stops only.
    const nearby = new Set(campus.busStops.filter((stop) => distanceInMeters(newLocation, stop.location) <= SHOW_STOPS_WITHIN_METERS));
    for (const [stopId, sign] of signs) {
      if (![...nearby].some((stop) => stop.id === stopId)) {
        world.scene.remove(sign);
        disposeGroup(sign);
        signs.delete(stopId);
      }
    }
    for (const stop of nearby) {
      if (!signs.has(stop.id)) {
        const sign = createStopSign();
        sign.position.copy(scenePosition(stop.location));
        world.scene.add(sign);
        signs.set(stop.id, sign);
      }
    }
    refresh();
  };
}
