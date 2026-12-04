// Random stuff for upper floors, by kind of building: a lounge in campus buildings (couches, tables,
// plants, bookshelves, lamps, rugs, an arcade machine, a piano), a bedroom in houses (beds, dressers,
// couches), and storage in garages (crates, workbenches). Scattered around the floor in the building's
// real shape, seeded by the building, so it looks the same every visit.
import { BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, SRGBColorSpace } from "three";
import type { LngLat } from "./geo";

const NAVY = 0x13294b;
const ORANGE = 0xe84a27;
const WOOD = 0x8a5a2b;
const CREAM = 0xf4efe6;

// Items are kept at least this far apart, and this far from the stairs.
const SPACING_METERS = 3.2;
// Big floors keep furniture well clear of the stairs; small ones can't spare that much room.
const CLEAR_OF_STAIRS_METERS = 3;
const SMALL_FLOOR_CLEARANCE_METERS = 1;
const SQUARE_METERS_PER_ITEM = 70;
const MAX_ITEMS = 60;
// Even the smallest building gets at least this much on its second floor, if there's room.
const MIN_ITEMS = 2;

function box(width: number, height: number, depth: number, color: number, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshLambertMaterial({ color }));
  mesh.position.set(x, y + height / 2, z);
  return mesh;
}

function cylinder(radiusTop: number, radiusBottom: number, height: number, color: number, y = 0): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radiusTop, radiusBottom, height, 16), new MeshLambertMaterial({ color }));
  mesh.position.y = y + height / 2;
  return mesh;
}

function couch(): Group {
  const group = new Group();
  group.add(box(2.1, 0.45, 0.9, NAVY), box(2.1, 0.55, 0.22, NAVY, 0, 0.45, -0.34));
  group.add(box(0.22, 0.65, 0.9, NAVY, -1.05), box(0.22, 0.65, 0.9, NAVY, 1.05));
  group.add(box(0.8, 0.12, 0.6, ORANGE, -0.48, 0.45, 0.05), box(0.8, 0.12, 0.6, ORANGE, 0.48, 0.45, 0.05));
  return group;
}

function coffeeTable(): Group {
  const group = new Group();
  group.add(box(1.2, 0.07, 0.65, WOOD, 0, 0.4));
  for (const [x, z] of [[-0.52, -0.26], [0.52, -0.26], [-0.52, 0.26], [0.52, 0.26]]) {
    group.add(box(0.06, 0.4, 0.06, WOOD, x, 0, z));
  }
  return group;
}

function plant(): Group {
  const group = new Group();
  group.add(cylinder(0.28, 0.22, 0.45, 0xb5562f));
  const leaves = new Mesh(new SphereGeometry(0.5, 16, 12), new MeshLambertMaterial({ color: 0x3f8f45 }));
  leaves.position.y = 0.95;
  group.add(leaves);
  return group;
}

function bookshelf(): Group {
  const group = new Group();
  group.add(box(1.6, 2, 0.4, WOOD));
  const bookColors = [ORANGE, NAVY, 0x3f8f45, 0xc9a227, 0x9b4dd8];
  for (let shelf = 0; shelf < 4; shelf++) {
    for (let book = 0; book < 6; book++) {
      group.add(box(0.18, 0.32, 0.3, bookColors[(shelf + book) % bookColors.length], -0.6 + book * 0.24, 0.12 + shelf * 0.48, 0.06));
    }
  }
  return group;
}

function lamp(): Group {
  const group = new Group();
  group.add(cylinder(0.04, 0.04, 1.5, 0x555555), cylinder(0.25, 0.25, 0.04, 0x555555));
  const shade = new Mesh(new ConeGeometry(0.35, 0.4, 16, 1, true), new MeshBasicMaterial({ color: 0xffe3a3 }));
  shade.position.y = 1.6;
  group.add(shade);
  return group;
}

function rug(): Group {
  const group = new Group();
  group.add(box(3, 0.02, 2, ORANGE), box(2.6, 0.025, 1.6, CREAM));
  return group;
}

let arcadeScreen: MeshBasicMaterial | null = null;

function arcadeMachine(): Group {
  arcadeScreen ??= (() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (context !== null) {
      context.fillStyle = "#101828";
      context.fillRect(0, 0, 128, 96);
      context.fillStyle = "#f5c542";
      context.font = "bold 26px system-ui, sans-serif";
      context.textAlign = "center";
      context.fillText("ARCADE", 64, 40);
      context.fillStyle = "#e84a27";
      context.fillRect(40, 58, 48, 10);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return new MeshBasicMaterial({ map: texture });
  })();
  const group = new Group();
  group.add(box(0.8, 1.8, 0.8, NAVY));
  const screen = new Mesh(new BoxGeometry(0.62, 0.48, 0.02), arcadeScreen);
  screen.position.set(0, 1.35, 0.41);
  group.add(screen, box(0.7, 0.1, 0.35, ORANGE, 0, 0.95, 0.4));
  return group;
}

function piano(): Group {
  const group = new Group();
  group.add(box(1.5, 1.1, 0.6, 0x1d1d1d), box(1.4, 0.05, 0.25, 0xffffff, 0, 0.75, 0.38), box(0.9, 0.45, 0.4, 0x1d1d1d, 0, 0, 0.8));
  return group;
}

function cafeTable(): Group {
  const group = new Group();
  group.add(cylinder(0.5, 0.5, 0.05, CREAM, 0.72), cylinder(0.06, 0.06, 0.72, 0x555555));
  for (const angle of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const chair = new Group();
    chair.add(box(0.42, 0.45, 0.42, ORANGE), box(0.42, 0.45, 0.06, ORANGE, 0, 0.45, -0.18));
    chair.position.set(Math.sin(angle) * 0.85, 0, Math.cos(angle) * 0.85);
    chair.rotation.y = angle + Math.PI;
    group.add(chair);
  }
  return group;
}

function bed(): Group {
  const group = new Group();
  group.add(box(1.5, 0.45, 2.1, WOOD), box(1.4, 0.2, 2, 0xffffff, 0, 0.45), box(1.4, 0.06, 1.3, NAVY, 0, 0.65, 0.35));
  group.add(box(0.55, 0.15, 0.4, 0xffffff, -0.35, 0.65, -0.75), box(0.55, 0.15, 0.4, 0xffffff, 0.35, 0.65, -0.75));
  group.add(box(1.5, 1, 0.1, WOOD, 0, 0, -1.05));
  return group;
}

function dresser(): Group {
  const group = new Group();
  group.add(box(1.2, 0.9, 0.5, WOOD));
  for (const y of [0.12, 0.42]) {
    group.add(box(1.1, 0.24, 0.02, 0xa8743f, 0, y, 0.26));
  }
  return group;
}

function crates(): Group {
  const group = new Group();
  group.add(box(0.8, 0.8, 0.8, 0xb08850), box(0.7, 0.7, 0.7, 0xa07a45, 0.85, 0, 0.1), box(0.6, 0.6, 0.6, 0xc09860, 0.4, 0.8, 0));
  return group;
}

function workbench(): Group {
  const group = new Group();
  group.add(box(1.8, 0.08, 0.7, WOOD, 0, 0.85));
  for (const [x, z] of [[-0.8, -0.28], [0.8, -0.28], [-0.8, 0.28], [0.8, 0.28]]) {
    group.add(box(0.08, 0.85, 0.08, 0x555555, x, 0, z));
  }
  group.add(box(0.4, 0.15, 0.25, ORANGE, -0.4, 0.93), box(0.3, 0.3, 0.3, NAVY, 0.5, 0.93));
  return group;
}

export const FURNITURE_MAKERS = [couch, coffeeTable, plant, bookshelf, lamp, rug, arcadeMachine, piano, cafeTable, bed, dresser, crates, workbench];

// Which furniture goes in each kind of building, by its look (see campusStyle): indexes into FURNITURE_MAKERS.
export const FURNITURE_BY_LOOK: Record<string, number[]> = {
  brick: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  house: [9, 10, 0, 4, 2, 5],
  shed: [11, 12, 4, 11],
};

// mulberry32: the same small seeded random number generator the spawns use.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FurnitureSpot {
  location: LngLat;
  kind: number;
  turn: number;
}

// Where furniture goes on a floor: random spots inside the building, spread apart and clear of the stairs.
export function furnitureSpots(
  seed: number,
  kinds: number[],
  outline: LngLat[],
  floorAreaSquareMeters: number,
  isInside: (location: LngLat) => boolean,
  isClearOfStairs: (location: LngLat, clearance: number) => boolean,
  distanceInMeters: (from: LngLat, to: LngLat) => number,
): FurnitureSpot[] {
  const random = seededRandom(seed);
  const longitudes = outline.map((corner) => corner[0]);
  const latitudes = outline.map((corner) => corner[1]);
  const [west, east, south, north] = [Math.min(...longitudes), Math.max(...longitudes), Math.min(...latitudes), Math.max(...latitudes)];
  const wanted = Math.min(MAX_ITEMS, Math.max(MIN_ITEMS, Math.round(floorAreaSquareMeters / SQUARE_METERS_PER_ITEM)));
  const clearance = Math.min(CLEAR_OF_STAIRS_METERS, Math.max(SMALL_FLOOR_CLEARANCE_METERS, Math.sqrt(floorAreaSquareMeters) / 8));
  const spacing = Math.min(SPACING_METERS, Math.max(1.5, Math.sqrt(floorAreaSquareMeters) / 4));
  const spots: FurnitureSpot[] = [];
  for (let attempt = 0; attempt < wanted * 30 && spots.length < wanted; attempt++) {
    const location: LngLat = [west + random() * (east - west), south + random() * (north - south)];
    const kind = kinds[Math.floor(random() * kinds.length)];
    const turn = random() * Math.PI * 2;
    if (
      isInside(location) &&
      isClearOfStairs(location, clearance) &&
      spots.every((spot) => distanceInMeters(spot.location, location) >= spacing)
    ) {
      spots.push({ location, kind, turn });
    }
  }
  return spots;
}
