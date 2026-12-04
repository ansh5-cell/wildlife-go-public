// Doors on campus buildings, built in 3D and set into the building's wall. Standing at one shows an
// "Open" button that swings it open on its hinge, with warm light inside. Once the player walks through,
// the door swings shut behind them.
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from "three";
import type { CampusMap, Door } from "./campusMap";
import { bearingBetween } from "./animalMovement";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Only doors this close are built, so the scene isn't filled with hundreds of doors.
const SHOW_DOORS_WITHIN_METERS = 150;
// How close the player has to stand for the Open button to appear.
export const OPEN_DOOR_WITHIN_METERS = 10;

const DOOR_WIDTH_METERS = 1.3;
const DOOR_HEIGHT_METERS = 2.4;
const FRAME_BORDER_METERS = 0.15;
// Doors sit just outside the wall so they aren't hidden inside it.
const OUT_FROM_WALL_METERS = 0.08;
const OPEN_ANGLE = -1.4;
const SWING_SPEED_PER_SECOND = 4;

const FRAME_MATERIAL = new MeshLambertMaterial({ color: 0xf4efe6 });
const DOOR_MATERIAL = new MeshLambertMaterial({ color: 0x5a3420 });
const LIGHT_INSIDE_MATERIAL = new MeshBasicMaterial({ color: 0xffd98a });
// A door within this far behind the player, and this close to the camera's line of sight, fades out.
const CAMERA_WAY_METERS = 8;
const CAMERA_WAY_WIDTH_METERS = 2.5;
const FADED_OPACITY = 0.15;

interface DoorModel {
  door: Door;
  root: Group;
  hinge: Group;
  // Its own copies of the materials, so it can fade on its own when it's in the camera's way.
  materials: (MeshLambertMaterial | MeshBasicMaterial)[];
  isOpen: boolean;
  // The building the player was in when they opened it (null outdoors), to notice when they've gone through.
  openedFrom: number | null;
}

// What the Open button says: from inside, the door leads out.
export function openButtonText(door: Door, isInside: boolean, isOpen: boolean): string {
  if (isOpen) {
    return isInside ? "The door is open. Walk out!" : `The door to ${door.buildingName} is open. Walk in!`;
  }
  return isInside ? `Open · Leave ${door.buildingName}` : `Open · ${door.buildingName}`;
}

// Which way a door faces: away from the building, across the wall it's set into. Null for a door
// between two buildings that touch, which has no outside to reach it from.
export function doorFacing(door: Door, campus: CampusMap): number | null {
  const wallBearing = campus.wallBearingAt(door.location) ?? 0;
  for (const facing of [wallBearing + 90, wallBearing - 90]) {
    if (!campus.isInsideBuilding(pointInDirection(door.location, facing, 1))) {
      return facing;
    }
  }
  return null;
}

function buildDoor(door: Door, facing: number): DoorModel {
  const frameMaterial = FRAME_MATERIAL.clone();
  const lightMaterial = LIGHT_INSIDE_MATERIAL.clone();
  const panelMaterial = DOOR_MATERIAL.clone();
  for (const material of [frameMaterial, lightMaterial, panelMaterial]) {
    material.transparent = true;
  }
  const root = new Group();
  root.position.copy(scenePosition(pointInDirection(door.location, facing, OUT_FROM_WALL_METERS)));
  root.rotation.y = rotationForHeading(facing);
  root.userData.doorId = door.id;

  const frame = new Mesh(
    new BoxGeometry(DOOR_WIDTH_METERS + FRAME_BORDER_METERS * 2, DOOR_HEIGHT_METERS + FRAME_BORDER_METERS, 0.1),
    frameMaterial,
  );
  frame.position.y = (DOOR_HEIGHT_METERS + FRAME_BORDER_METERS) / 2;
  // The glowing doorway, seen when the door swings open.
  const lightInside = new Mesh(new BoxGeometry(DOOR_WIDTH_METERS, DOOR_HEIGHT_METERS, 0.02), lightMaterial);
  lightInside.position.set(0, DOOR_HEIGHT_METERS / 2, 0.06);

  // The door turns around a hinge at its left edge.
  const hinge = new Group();
  hinge.position.set(-DOOR_WIDTH_METERS / 2, 0, 0.12);
  const panel = new Mesh(new BoxGeometry(DOOR_WIDTH_METERS, DOOR_HEIGHT_METERS, 0.08), panelMaterial);
  panel.position.set(DOOR_WIDTH_METERS / 2, DOOR_HEIGHT_METERS / 2, 0);
  hinge.add(panel);

  root.add(frame, lightInside, hinge);
  return { door, root, hinge, materials: [frameMaterial, lightMaterial, panelMaterial], isOpen: false, openedFrom: null };
}

export function closestDoor(point: LngLat, doors: readonly Door[]): Door | null {
  let closest: Door | null = null;
  for (const door of doors) {
    if (closest === null || distanceInMeters(point, door.location) < distanceInMeters(point, closest.location)) {
      closest = door;
    }
  }
  return closest;
}

export interface DoorFinder {
  // Call with each new player location. Up on a roof, doors below don't offer to open.
  update(playerLocation: LngLat, isOnGround?: boolean): void;
  // The open door of a building within reach of a point, if any; the way in and out of buildings.
  openDoorNear(point: LngLat, buildingId: number, meters: number): Door | null;
}

// Whether a door stands between the camera and the player, close enough to hide them. The camera sits
// behind the player, looking along cameraBearing.
export function isInCameraWay(doorLocation: LngLat, playerLocation: LngLat, cameraBearing: number): boolean {
  const distance = distanceInMeters(playerLocation, doorLocation);
  const angle = ((bearingBetween(playerLocation, doorLocation) - (cameraBearing + 180)) * Math.PI) / 180;
  const behind = Math.cos(angle) * distance;
  const sideways = Math.abs(Math.sin(angle) * distance);
  return behind > 0 && behind < CAMERA_WAY_METERS && sideways < CAMERA_WAY_WIDTH_METERS;
}

// cameraBearing says which way the camera looks, so doors in its way can fade.
export function createDoorFinder(world: World3d, campus: CampusMap, cameraBearing: () => number = () => 0): DoorFinder {
  const builtDoors = new Map<string, DoorModel>();
  let doorInReach: Door | null = null;
  let playerBuilding: number | null = null;
  let lastPlayerLocation: LngLat | null = null;
  // Each door's facing is worked out once, the first time the player comes near it.
  const facings = new Map<string, number | null>();
  const facingByDoorId = (door: Door): number | null => {
    if (!facings.has(door.id)) {
      facings.set(door.id, doorFacing(door, campus));
    }
    return facings.get(door.id) ?? null;
  };

  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.className = "open-door-button";
  openButton.hidden = true;
  document.body.append(openButton);

  function showButtonState(): void {
    const model = doorInReach === null ? undefined : builtDoors.get(doorInReach.id);
    if (doorInReach === null || model === undefined) {
      return;
    }
    openButton.textContent = openButtonText(doorInReach, playerBuilding === doorInReach.buildingId, model.isOpen);
    openButton.disabled = model.isOpen;
  }

  openButton.addEventListener("click", () => {
    const model = doorInReach === null ? undefined : builtDoors.get(doorInReach.id);
    if (model !== undefined) {
      model.isOpen = true;
      model.openedFrom = playerBuilding;
      showButtonState();
    }
  });

  // Doors swing smoothly toward open or shut, and fade while they're in the camera's way.
  world.onFrame((seconds) => {
    for (const model of builtDoors.values()) {
      const target = model.isOpen ? OPEN_ANGLE : 0;
      model.hinge.rotation.y += (target - model.hinge.rotation.y) * Math.min(1, SWING_SPEED_PER_SECOND * seconds);
      const isInWay = lastPlayerLocation !== null && isInCameraWay(model.door.location, lastPlayerLocation, cameraBearing());
      const opacity = isInWay ? FADED_OPACITY : 1;
      model.materials.forEach((material) => {
        material.opacity = opacity;
        // A faded door doesn't hide what's behind it.
        material.depthWrite = !isInWay;
      });
    }
  });

  function showOpenButtonFor(door: Door | null): void {
    if (door?.id === doorInReach?.id) {
      return;
    }
    // Walking away from a door lets it swing shut.
    if (doorInReach !== null) {
      const previous = builtDoors.get(doorInReach.id);
      if (previous !== undefined) {
        previous.isOpen = false;
      }
    }
    doorInReach = door;
    openButton.hidden = door === null;
    showButtonState();
  }

  function update(playerLocation: LngLat, isOnGround = true): void {
    playerBuilding = campus.buildingAt(playerLocation);
    lastPlayerLocation = playerLocation;
    // Once the player has gone through an open door, in or out, it swings shut behind them.
    for (const model of builtDoors.values()) {
      if (model.isOpen && model.openedFrom !== playerBuilding) {
        model.isOpen = false;
        if (model.door.id === doorInReach?.id) {
          showButtonState();
        }
      }
    }

    const nearbyDoors = campus.doorsNear(playerLocation, SHOW_DOORS_WITHIN_METERS).filter((door) => facingByDoorId(door) !== null);
    const nearbyIds = new Set(nearbyDoors.map((door) => door.id));
    for (const [doorId, model] of builtDoors) {
      if (!nearbyIds.has(doorId)) {
        world.scene.remove(model.root);
        model.materials.forEach((material) => material.dispose());
        builtDoors.delete(doorId);
      }
    }
    for (const door of nearbyDoors) {
      const facing = facingByDoorId(door);
      if (!builtDoors.has(door.id) && facing !== null) {
        const model = buildDoor(door, facing);
        world.scene.add(model.root);
        builtDoors.set(door.id, model);
      }
    }

    const closest = closestDoor(playerLocation, nearbyDoors);
    const isInReach =
      isOnGround && closest !== null && distanceInMeters(playerLocation, closest.location) <= OPEN_DOOR_WITHIN_METERS;
    showOpenButtonFor(isInReach ? closest : null);
  }

  return {
    update,
    openDoorNear(point, buildingId, meters) {
      for (const { door, isOpen } of builtDoors.values()) {
        if (isOpen && door.buildingId === buildingId && distanceInMeters(point, door.location) <= meters) {
          return door;
        }
      }
      return null;
    },
  };
}
