// Draws a residence hall's floors from its layout (see dormLayout.ts): room walls with doorways, a number
// plaque over each door, two beds, two desks, and a mini-fridge in every bedroom, tiled bathrooms with
// signs, and a lounge with sofas. Each floor is its own group, so the cut-away view can hide the floors above the player.
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BED_LENGTH_METERS, DORM_WALL_HEIGHT_METERS, type DormLayout, type DormRoom } from "./dormLayout";
import { scenePosition } from "./world3d";

const LOW_WALL_HEIGHT_METERS = 1;
const WALL_THICKNESS_METERS = 0.15;
const PLAQUE_HEIGHT_METERS = 2.25;
const WALL_MATERIAL = new MeshLambertMaterial({ color: 0xf4eee2 });
const BED_MATERIAL = new MeshLambertMaterial({ color: 0x4a6aa8 });
const DESK_MATERIAL = new MeshLambertMaterial({ color: 0x9a6b42 });
const SOFA_MATERIAL = new MeshLambertMaterial({ color: 0xe84a27 });
const PILLOW_MATERIAL = new MeshLambertMaterial({ color: 0xffffff });
const FRIDGE_MATERIAL = new MeshLambertMaterial({ color: 0xe8ecef });
const TILE_MATERIALS: Record<"boys" | "girls" | "lounge", MeshLambertMaterial> = {
  boys: new MeshLambertMaterial({ color: 0xa8d8f0 }),
  girls: new MeshLambertMaterial({ color: 0xf6c0dc }),
  lounge: new MeshLambertMaterial({ color: 0xd9c8a0 }),
};

export interface DormFloor {
  height: number;
  // Floor-to-ceiling walls (the usual view), and low ones (the cut-away view).
  full: Group;
  low: Group;
  // Furniture, tiles, and plaques, seen in either view.
  items: Group;
}

function wall(from: Vector3, to: Vector3, height: number, material: Material): Mesh | null {
  const length = from.distanceTo(to);
  if (length < 0.1) {
    return null;
  }
  const piece = new Mesh(new BoxGeometry(length, height, WALL_THICKNESS_METERS), material);
  piece.position.set((from.x + to.x) / 2, height / 2, (from.z + to.z) / 2);
  piece.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
  return piece;
}

const PLAQUE_COLORS: Record<DormRoom["kind"], string> = { room: "#13294b", boys: "#1560bd", girls: "#c8307a", lounge: "#e84a27" };
const PLAQUE_CELL = { width: 256, height: 96 };
const PLAQUES_PER_ROW = 8;

// A plaque over every doorway on a floor (the room's number, or what it is), all painted on one sheet
// and drawn as one piece, since a separate sign for each of up to 80 rooms would slow the game.
function plaques(rooms: DormRoom[]): { mesh: Mesh; dispose: () => void } | null {
  if (rooms.length === 0) {
    return null;
  }
  const rows = Math.ceil(rooms.length / PLAQUES_PER_ROW);
  const canvas = document.createElement("canvas");
  canvas.width = PLAQUES_PER_ROW * PLAQUE_CELL.width;
  canvas.height = rows * PLAQUE_CELL.height;
  const context = canvas.getContext("2d");
  const pieces = rooms.map((room, index) => {
    const column = index % PLAQUES_PER_ROW;
    const row = Math.floor(index / PLAQUES_PER_ROW);
    const isWord = room.label.length > 4;
    if (context !== null) {
      const [x, y] = [column * PLAQUE_CELL.width, row * PLAQUE_CELL.height];
      context.fillStyle = PLAQUE_COLORS[room.kind];
      context.fillRect(x, y, PLAQUE_CELL.width, PLAQUE_CELL.height);
      context.fillStyle = "#ffffff";
      context.font = `bold ${isWord ? 30 : 56}px system-ui, -apple-system, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(room.label, x + PLAQUE_CELL.width / 2, y + PLAQUE_CELL.height / 2 + 2, PLAQUE_CELL.width - 16);
    }
    // This plaque's patch of the sheet.
    const piece = new PlaneGeometry(isWord ? 1.3 : 0.7, 0.26);
    const uv = piece.attributes.uv;
    for (let corner = 0; corner < uv.count; corner++) {
      uv.setXY(corner, (column + uv.getX(corner)) / PLAQUES_PER_ROW, 1 - (row + 1 - uv.getY(corner)) / rows);
    }
    // Over the doorway, just out in the hallway, facing along the wall.
    const frame = roomFrame(room);
    const placed = new Mesh(piece);
    placed.position.copy(scenePosition(room.door)).addScaledVector(frame.inward, -0.1).setY(PLAQUE_HEIGHT_METERS);
    placed.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), frame.inward.clone().negate());
    placed.updateMatrix();
    return piece.applyMatrix4(placed.matrix);
  });
  const merged = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  if (merged === null) {
    return null;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({ map: texture, side: DoubleSide });
  const mesh = new Mesh(merged, material);
  return {
    mesh,
    dispose: () => {
      texture.dispose();
      material.dispose();
      merged.dispose();
    },
  };
}

// A room's own directions in the scene: along the hallway, and in from the hallway to the back wall.
function roomFrame(room: DormRoom) {
  const [nearFrom, nearTo, , farFrom] = room.corners.map((corner) => scenePosition(corner));
  const along = nearTo.clone().sub(nearFrom);
  const inward = farFrom.clone().sub(nearFrom);
  return { origin: nearFrom, along: along.clone().normalize(), width: along.length(), inward: inward.clone().normalize(), depth: inward.length() };
}

// A spot in a room: `across` meters along the hallway from its first corner, `back` meters in from the
// hallway, at a height.
function spotIn(room: ReturnType<typeof roomFrame>, across: number, back: number, height: number): Vector3 {
  return room.origin.clone().addScaledVector(room.along, across).addScaledVector(room.inward, back).setY(height);
}

export function dormFloors(layout: DormLayout, floorHeights: number[]): { floors: DormFloor[]; dispose: () => void } {
  const disposers: (() => void)[] = [];
  const floors = floorHeights.map((height, index) => {
    const floorNumber = index + 1;
    const full = new Group();
    const low = new Group();
    const items = new Group();
    full.position.y = height;
    low.position.y = height;
    items.position.y = height;
    // All of a floor's walls are drawn as one piece (hundreds of separate walls would slow the game).
    const tallWalls: BufferGeometry[] = [];
    const lowWalls: BufferGeometry[] = [];
    for (const { from, to } of layout.walls) {
      const [a, b] = [scenePosition(from), scenePosition(to)];
      for (const [wallHeight, list] of [
        [DORM_WALL_HEIGHT_METERS, tallWalls],
        [LOW_WALL_HEIGHT_METERS, lowWalls],
      ] as const) {
        const piece = wall(a, b, wallHeight, WALL_MATERIAL);
        if (piece !== null) {
          piece.updateMatrix();
          list.push(piece.geometry.applyMatrix4(piece.matrix));
        }
      }
    }
    for (const [list, group] of [
      [tallWalls, full],
      [lowWalls, low],
    ] as const) {
      const merged = list.length === 0 ? null : mergeGeometries(list);
      list.forEach((geometry) => geometry.dispose());
      if (merged !== null) {
        group.add(new Mesh(merged, WALL_MATERIAL));
      }
    }
    const rooms = layout.rooms.filter((room) => room.floor === floorNumber);
    // Two beds, two desks, and a mini-fridge in every bedroom, each kind drawn together.
    const bedrooms = rooms.filter((room) => room.kind === "room" && room.furniture !== null);
    const beds = new InstancedMesh(new BoxGeometry(0.95, 0.5, BED_LENGTH_METERS), BED_MATERIAL, bedrooms.length * 2);
    const pillows = new InstancedMesh(new BoxGeometry(0.7, 0.14, 0.35), PILLOW_MATERIAL, bedrooms.length * 2);
    const desks = new InstancedMesh(new BoxGeometry(0.55, 0.75, 1.0), DESK_MATERIAL, bedrooms.length * 2);
    const fridges = new InstancedMesh(new BoxGeometry(0.5, 0.85, 0.5), FRIDGE_MATERIAL, bedrooms.length);
    const place = new Matrix4();
    const turn = new Quaternion();
    const one = new Vector3(1, 1, 1);
    bedrooms.forEach((room, roomIndex) => {
      const frame = roomFrame(room);
      const furniture = room.furniture as NonNullable<DormRoom["furniture"]>;
      // Lined up with the room: beds and desks run in from the hallway, along the side walls.
      turn.setFromUnitVectors(new Vector3(0, 0, 1), frame.inward);
      furniture.beds.forEach((bed, index) => {
        const middle = scenePosition(bed, 0.25);
        place.compose(middle, turn, one);
        beds.setMatrixAt(roomIndex * 2 + index, place);
        // The pillow at the back-wall end.
        place.compose(middle.clone().addScaledVector(frame.inward, BED_LENGTH_METERS / 2 - 0.3).setY(0.57), turn, one);
        pillows.setMatrixAt(roomIndex * 2 + index, place);
      });
      furniture.desks.forEach((desk, index) => {
        place.compose(scenePosition(desk, 0.375), turn, one);
        desks.setMatrixAt(roomIndex * 2 + index, place);
      });
      place.compose(scenePosition(furniture.fridge, 0.425), turn, one);
      fridges.setMatrixAt(roomIndex, place);
    });
    items.add(beds, pillows, desks, fridges);
    disposers.push(() => [beds, pillows, desks, fridges].forEach((mesh) => mesh.geometry.dispose()));
    for (const room of rooms) {
      const frame = roomFrame(room);
      // Tiles in the bathrooms, a rug in the lounge, with sofas.
      if (room.kind !== "room") {
        const tiles = new Mesh(new BoxGeometry(frame.width - 0.2, 0.02, frame.depth - 0.2), TILE_MATERIALS[room.kind]);
        tiles.position.copy(spotIn(frame, frame.width / 2, frame.depth / 2, 0.02));
        tiles.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), frame.along);
        items.add(tiles);
      }
      if (room.kind === "lounge") {
        for (const back of [frame.depth - 0.6, 1.4]) {
          const sofa = new Mesh(new BoxGeometry(2.2, 0.8, 0.8), SOFA_MATERIAL);
          sofa.position.copy(spotIn(frame, frame.width / 2, back, 0.4));
          sofa.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), frame.along);
          items.add(sofa);
        }
      }
    }
    const signs = plaques(rooms);
    if (signs !== null) {
      items.add(signs.mesh);
      disposers.push(signs.dispose);
    }
    low.visible = false;
    return { height, full, low, items };
  });
  return {
    floors,
    dispose: () => {
      disposers.forEach((dispose) => dispose());
      floors.forEach(({ full, low, items }) =>
        [full, low, items].forEach((group) =>
          group.traverse((child) => {
            const mesh = child as Mesh;
            if (mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) {
              mesh.geometry.dispose();
            }
          }),
        ),
      );
    },
  };
}
