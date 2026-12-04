// The inside of a building, drawn when the player walks in: a wooden floor in the building's real shape,
// low walls around the edge with gaps at the doors (low so the camera can see in, like a dollhouse),
// and the real rooms where volunteers have mapped them, with their names on signs.
import {
  BoxGeometry,
  Path,
  CanvasTexture,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import type { CampusMap } from "./campusMap";
import { FURNITURE_BY_LOOK, FURNITURE_MAKERS, furnitureSpots } from "./loungeFurniture";
import { withFriendRooms } from "./dormFriends";
import { dormFloors } from "./dormInterior";
import { dormLayout, type DormLayout } from "./dormLayout";
import { floorAreaSquareMeters } from "./spawnGenerator";
import { distanceFromStairs, type Staircase, stairsOutline } from "./stairs";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Low walls for the cut-away view; full walls go floor to ceiling.
const OUTER_WALL_HEIGHT_METERS = 1.4;
// Doorways are this tall, with wall above them.
const DOORWAY_HEIGHT_METERS = 2.6;
const WINDOW_SPACING_METERS = 4;
const WINDOW_WIDTH_METERS = 1.4;
const WINDOW_BOTTOM_METERS = 1.1;
const WINDOW_HEIGHT_METERS = 1.1;
const WINDOW_MATERIAL = new MeshBasicMaterial({ color: 0xbfe0f5 });
const FULL_WALL_MATERIAL = new MeshLambertMaterial({ color: 0xf1e8d8 });
const CEILING_MATERIAL = new MeshLambertMaterial({ color: 0xfaf7f0, side: DoubleSide });
const ROOM_WALL_HEIGHT_METERS = 1;
const WALL_THICKNESS_METERS = 0.25;
// Each door gets a gap this wide in the outer wall.
const DOOR_GAP_METERS = 2.2;
const SIGN_HEIGHT_METERS = 2.2;
// The sign on an upper floor hangs higher and smaller, so it doesn't fill the view when stepping off the stairs.
const UPPER_SIGN_HEIGHT_METERS = 3;
const UPPER_SIGN_SCALE = 0.6;

const FLOOR_MATERIAL = new MeshLambertMaterial({ color: 0xc9a27a, side: DoubleSide });
// Upper floors: navy carpet on top, a plain ceiling seen from below.
const CARPET_MATERIAL = new MeshLambertMaterial({ color: 0x2a4a7a, side: DoubleSide });
// The opening around the stairs is a little wider than them, so the player doesn't bump their head.
const STAIRS_OPENING_MARGIN_METERS = 0.6;
const STEP_MATERIAL = new MeshLambertMaterial({ color: 0xd8d2c6 });
const STEP_EDGE_MATERIAL = new MeshLambertMaterial({ color: 0xe84a27 });
// Each step rises about this much.
const STEP_RISE_METERS = 0.3;
const OUTER_WALL_MATERIAL = new MeshLambertMaterial({ color: 0xefe6d6 });
const ROOM_WALL_MATERIAL = new MeshLambertMaterial({ color: 0xf8f3ea });

export interface Interior {
  // Enclosed (Behind view): full walls and ceilings, like being in a room. Cut away (Top and 360 views):
  // low walls, and the floors above the player hidden, so the camera can see in from above.
  setCutaway(isCutaway: boolean, playerElevation: number): void;
  // In a residence hall, its dorm rooms (see dormLayout.ts); null in other buildings.
  dorm: DormLayout | null;
  dispose(): void;
}

// A straight wall between two points in the scene, standing on the floor.
function wallBetween(from: Vector3, to: Vector3, height: number, material: Material): Mesh | null {
  const length = from.distanceTo(to);
  if (length < 0.2) {
    return null;
  }
  const wall = new Mesh(new BoxGeometry(length, height, WALL_THICKNESS_METERS), material);
  wall.position.set((from.x + to.x) / 2, height / 2, (from.z + to.z) / 2);
  wall.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
  return wall;
}

// The parts of a wall from `from` to `to` that are left after cutting gaps at the given door spots.
export function wallPiecesAroundDoors(from: Vector3, to: Vector3, doorSpots: Vector3[], gap: number): [Vector3, Vector3][] {
  const length = from.distanceTo(to);
  const direction = to.clone().sub(from).normalize();
  // Where along the wall each door is, for doors right on this wall.
  const cuts = doorSpots
    .map((spot) => {
      const along = spot.clone().sub(from).dot(direction);
      const sideways = spot.clone().sub(from.clone().add(direction.clone().multiplyScalar(along))).length();
      return { along, sideways };
    })
    .filter(({ along, sideways }) => sideways < 1.5 && along > -gap / 2 && along < length + gap / 2)
    .map(({ along }) => along)
    .sort((first, second) => first - second);

  const pieces: [Vector3, Vector3][] = [];
  let start = 0;
  for (const cut of cuts) {
    const end = Math.max(start, cut - gap / 2);
    if (end > start) {
      pieces.push([from.clone().add(direction.clone().multiplyScalar(start)), from.clone().add(direction.clone().multiplyScalar(end))]);
    }
    start = Math.max(start, cut + gap / 2);
  }
  if (start < length) {
    pieces.push([from.clone().add(direction.clone().multiplyScalar(start)), to.clone()]);
  }
  return pieces;
}

// Windows along a wall on every floor, spaced out and kept clear of doorways: light-blue panes set just
// inside the wall, so the room feels like a room with a view.
function windowsAlong(from: Vector3, to: Vector3, floorHeights: number[], doorSpots: Vector3[]): Mesh[] {
  const length = from.distanceTo(to);
  const count = Math.floor(length / WINDOW_SPACING_METERS);
  if (count === 0) {
    return [];
  }
  const direction = to.clone().sub(from).normalize();
  const windows: Mesh[] = [];
  for (let index = 0; index < count; index++) {
    const along = (index + 0.5) * (length / count);
    const spot = from.clone().add(direction.clone().multiplyScalar(along));
    const nearDoor = doorSpots.some((door) => door.distanceTo(spot) < DOOR_GAP_METERS);
    for (const floor of floorHeights) {
      if (floor === 0 && nearDoor) {
        continue;
      }
      const pane = new Mesh(new BoxGeometry(WINDOW_WIDTH_METERS, WINDOW_HEIGHT_METERS, WALL_THICKNESS_METERS + 0.04), WINDOW_MATERIAL);
      pane.position.set(spot.x, floor + WINDOW_BOTTOM_METERS + WINDOW_HEIGHT_METERS / 2, spot.z);
      pane.rotation.y = -Math.atan2(direction.z, direction.x);
      windows.push(pane);
    }
  }
  return windows;
}

// A floor in the building's shape, optionally with an opening (like where stairs come through).
function floorFor(outline: LngLat[], height = 0.04, material: Material = FLOOR_MATERIAL, opening: LngLat[] | null = null): Mesh {
  // The shape is drawn flat, then laid down: its y becomes the scene's -z.
  const flat = (corner: LngLat) => {
    const point = scenePosition(corner);
    return new Vector2(point.x, -point.z);
  };
  // Outlines repeat their first corner at the end; filling a shape needs each corner just once.
  const corners = outline[0][0] === outline.at(-1)?.[0] && outline[0][1] === outline.at(-1)?.[1] ? outline.slice(0, -1) : outline;
  const shape = new Shape(corners.map(flat));
  if (opening !== null) {
    shape.holes.push(new Path(opening.map(flat)));
  }
  const floor = new Mesh(new ShapeGeometry(shape), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = height;
  return floor;
}

// An upper floor: carpet with an opening for the stairs, furniture, and a sign by the stairs.
function upperFloor(
  outline: LngLat[],
  height: number,
  stairs: Staircase | null,
  buildingId: number,
  isInside: (location: LngLat) => boolean,
  label: string,
  look: string,
  // Lounge furniture scattered around; a residence hall has its own rooms and furniture instead.
  hasLoungeFurniture = true,
): { floor: Group; sign: ReturnType<typeof roomSign> } {
  const floor = new Group();
  floor.add(floorFor(outline, height, CARPET_MATERIAL, stairs === null ? null : stairsOutline(stairs, STAIRS_OPENING_MARGIN_METERS)));
  const spots = !hasLoungeFurniture ? [] : furnitureSpots(
    buildingId * 31 + Math.round(height),
    FURNITURE_BY_LOOK[look] ?? FURNITURE_BY_LOOK.brick,
    outline,
    floorAreaSquareMeters(outline),
    isInside,
    (location, clearance) => stairs === null || distanceFromStairs(stairs, location) >= clearance,
    distanceInMeters,
  );
  for (const spot of spots) {
    const item = FURNITURE_MAKERS[spot.kind]();
    item.position.copy(scenePosition(spot.location, height));
    item.rotation.y = spot.turn;
    floor.add(item);
  }
  const sign = roomSign(label);
  if (stairs !== null) {
    // Beside the stairs where they reach this floor, so it's the first thing the player sees stepping off.
    const along = (height / stairs.topHeight) * stairs.lengthMeters;
    const spot = pointInDirection(pointInDirection(stairs.bottom, stairs.bearing, along), stairs.bearing + 90, stairs.widthMeters + 3);
    sign.sign.position.copy(scenePosition(spot, height + UPPER_SIGN_HEIGHT_METERS));
    sign.sign.scale.setScalar(UPPER_SIGN_SCALE);
  }
  return { floor, sign };
}

function roomSign(name: string): { sign: Mesh; texture: CanvasTexture; material: MeshBasicMaterial } {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = "#13294b";
    context.fillRect(0, 0, 512, 128);
    context.fillStyle = "#ffffff";
    context.font = "bold 44px system-ui, -apple-system, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(name, 256, 64, 480);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({ map: texture, side: DoubleSide });
  return { sign: new Mesh(new PlaneGeometry(3, 0.75), material), texture, material };
}

// A staircase as solid steps from the floor up to the roof, each with an orange edge so it reads clearly.
export function stairsModel(stairs: Staircase): Group {
  const model = new Group();
  model.name = "stairs";
  const bottom = scenePosition(stairs.bottom);
  const top = scenePosition(stairs.top);
  const stepCount = Math.max(4, Math.round(stairs.topHeight / STEP_RISE_METERS));
  const run = stairs.lengthMeters / stepCount;
  const rise = stairs.topHeight / stepCount;
  for (let step = 0; step < stepCount; step++) {
    const height = rise * (step + 1);
    const block = new Mesh(new BoxGeometry(stairs.widthMeters, height, run), STEP_MATERIAL);
    const along = (step + 0.5) / stepCount;
    block.position.set(bottom.x + (top.x - bottom.x) * along, height / 2, bottom.z + (top.z - bottom.z) * along);
    const edge = new Mesh(new BoxGeometry(stairs.widthMeters, 0.04, 0.08), STEP_EDGE_MATERIAL);
    edge.position.set(0, height / 2 + 0.02, run / 2 - 0.04);
    block.add(edge);
    block.rotation.y = rotationForHeading(stairs.bearing);
    model.add(block);
  }
  return model;
}

// Each residence hall's layout (with any friends' rooms numbered as asked), worked out the first time
// it's needed, then remembered.
const dormLayouts = new Map<number, DormLayout | null>();
export function dormLayoutFor(campus: CampusMap, buildingId: number, stairs: Staircase | null): DormLayout | null {
  if (!dormLayouts.has(buildingId)) {
    const doors = campus.doors.filter((door) => door.buildingId === buildingId).map((door) => door.location);
    const layout = dormLayout(campus.buildingOutline(buildingId), stairs, doors);
    dormLayouts.set(buildingId, layout === null ? null : withFriendRooms(layout, campus.buildingName(buildingId) ?? ""));
  }
  return dormLayouts.get(buildingId) ?? null;
}

export function createInterior(
  world: World3d,
  campus: CampusMap,
  buildingId: number,
  cameraBearing: () => number,
  stairs: Staircase | null = null,
  upperFloorHeights: number[] = [],
): Interior {
  const interior = new Group();
  if (stairs !== null) {
    interior.add(stairsModel(stairs));
  }
  const roofHeight = campus.roofHeight(buildingId);
  // Each upper floor (and the ceiling under the roof) with its height, to hide the ones above the player
  // in the cut-away view.
  // Each level also has low walls for the cut-away view, shown only in that view and only with its level.
  const levels: { height: number; group: Group; lowWalls: Group }[] = [];
  const upperSigns: ReturnType<typeof roomSign>[] = [];
  upperFloorHeights.forEach((height, index) => {
    const { floor, sign } = upperFloor(
      campus.buildingOutline(buildingId),
      height,
      stairs,
      buildingId,
      (location) => campus.isInsideBuildingNumber(location, buildingId),
      `${campus.buildingName(buildingId) ?? "Building"} · Floor ${index + 2}`,
      campus.data.buildings.features[buildingId]?.properties.look ?? "brick",
      !campus.isDorm(buildingId),
    );
    floor.add(sign.sign);
    upperSigns.push(sign);
    const levelLowWalls = new Group();
    levelLowWalls.visible = false;
    levels.push({ height, group: floor, lowWalls: levelLowWalls });
    interior.add(floor, levelLowWalls);
  });
  const outline = campus.buildingOutline(buildingId);
  interior.add(floorFor(outline));
  const ceiling = new Group();
  ceiling.add(floorFor(outline, roofHeight - 0.05, CEILING_MATERIAL, stairs === null ? null : stairsOutline(stairs, STAIRS_OPENING_MARGIN_METERS)));
  levels.push({ height: roofHeight, group: ceiling, lowWalls: new Group() });
  interior.add(ceiling);

  // Full walls from floor to ceiling, with doorways (and wall above them) and windows on every floor;
  // and low walls for the cut-away view.
  const fullWalls = new Group();
  const lowWalls = new Group();
  const doorSpots = campus.doors.filter((door) => door.buildingId === buildingId).map((door) => scenePosition(door.location));
  const floorHeights = [0, ...upperFloorHeights];
  const corners = outline.map((corner) => scenePosition(corner));
  for (let index = 0; index < corners.length - 1; index++) {
    const [from, to] = [corners[index], corners[index + 1]];
    for (const [pieceFrom, pieceTo] of wallPiecesAroundDoors(from, to, doorSpots, DOOR_GAP_METERS)) {
      const doorHeightPiece = wallBetween(pieceFrom, pieceTo, DOORWAY_HEIGHT_METERS, FULL_WALL_MATERIAL);
      const lowPiece = wallBetween(pieceFrom, pieceTo, OUTER_WALL_HEIGHT_METERS, OUTER_WALL_MATERIAL);
      if (doorHeightPiece !== null) {
        fullWalls.add(doorHeightPiece);
      }
      if (lowPiece !== null) {
        lowWalls.add(lowPiece);
      }
    }
    const upper = wallBetween(from, to, roofHeight - DOORWAY_HEIGHT_METERS, FULL_WALL_MATERIAL);
    if (upper !== null) {
      upper.position.y += DOORWAY_HEIGHT_METERS;
      fullWalls.add(upper);
    }
    for (const window of windowsAlong(from, to, floorHeights, doorSpots)) {
      fullWalls.add(window);
    }
    // Low walls around each upper floor too, for the cut-away view.
    for (const level of levels) {
      const low = level.group === ceiling ? null : wallBetween(from, to, OUTER_WALL_HEIGHT_METERS, OUTER_WALL_MATERIAL);
      if (low !== null) {
        low.position.y += level.height;
        level.lowWalls.add(low);
      }
    }
  }
  interior.add(fullWalls, lowWalls);
  lowWalls.visible = false;

  // Real rooms, with a sign over each named one that turns to face the camera.
  const signs: { sign: Mesh; texture: CanvasTexture; material: MeshBasicMaterial }[] = [...upperSigns];
  for (const room of campus.roomsIn(buildingId)) {
    const roomCorners = room.ring.map((corner) => scenePosition(corner));
    for (let index = 0; index < roomCorners.length - 1; index++) {
      const wall = wallBetween(roomCorners[index], roomCorners[index + 1], ROOM_WALL_HEIGHT_METERS, ROOM_WALL_MATERIAL);
      if (wall !== null) {
        interior.add(wall);
      }
    }
    if (room.name !== null) {
      const label = roomSign(room.name);
      const middle = roomCorners.slice(0, -1).reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(roomCorners.length - 1);
      label.sign.position.set(middle.x, SIGN_HEIGHT_METERS, middle.z);
      signs.push(label);
      interior.add(label.sign);
    }
  }

  // A residence hall's dorm rooms, on every floor.
  const dorm = campus.isDorm(buildingId) ? dormLayoutFor(campus, buildingId, stairs) : null;
  const dormDrawing = dorm === null ? null : dormFloors(dorm, floorHeights);
  dormDrawing?.floors.forEach(({ full, low, items }) => interior.add(full, low, items));

  world.scene.add(interior);
  const stopTurningSigns = world.onFrame(() => {
    const facingCamera = rotationForHeading(cameraBearing() + 180);
    signs.forEach(({ sign }) => {
      sign.rotation.y = facingCamera;
    });
  });

  return {
    setCutaway(isCutaway, playerElevation) {
      fullWalls.visible = !isCutaway;
      lowWalls.visible = isCutaway;
      for (const level of levels) {
        const isShown = !isCutaway || level.height <= playerElevation + 1;
        level.group.visible = isShown;
        level.lowWalls.visible = isCutaway && isShown;
      }
      for (const floor of dormDrawing?.floors ?? []) {
        const isShown = !isCutaway || floor.height <= playerElevation + 1;
        floor.full.visible = !isCutaway && isShown;
        floor.low.visible = isCutaway && isShown;
        floor.items.visible = isShown;
      }
    },
    dorm,
    dispose() {
      stopTurningSigns();
      dormDrawing?.dispose();
      world.scene.remove(interior);
      interior.traverse((child) => {
        const mesh = child as Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
        }
      });
      signs.forEach(({ texture, material }) => {
        texture.dispose();
        material.dispose();
      });
    },
  };
}
