// Decides which animals spawn where, like Pokémon Go: the world is split into small squares, and each
// square may hold an animal that stays for a while, then gets replaced.
// Spawns come from a seeded random number generator, so everyone standing in the same place at the
// same time sees the same animals, with no server needed.
import type { Animal } from "./animals";
import { distanceInMeters, type LngLat } from "./geo";
import { type Stage, spawnStage } from "./growth";

// Each square is roughly 55 m on a side around Champaign, so several animals are always in sight.
const CELL_LATITUDE_DEGREES = 0.0005;
const CELL_LONGITUDE_DEGREES = 0.00065;
export const SPAWN_RADIUS_METERS = 300;
const SPAWN_CHANCE_PER_CELL = 0.5;
// How long spawns stay before a new set appears.
export const SPAWN_LIFETIME_MS = 15 * 60 * 1000;
const LOCAL_SPAWN_BOOST = 1.5;
// How many spots in a square to try before giving up on it, when spots land inside buildings.
const PLACEMENT_TRIES = 4;

const METERS_PER_DEGREE_LATITUDE = 111_320;

export interface Spawn {
  id: string;
  animal: Animal;
  location: LngLat;
  // A baby, kid, or adult (babies are most common).
  stage: Stage;
}

// mulberry32: a tiny, well-known random number generator that gives the same numbers for the same seed.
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

function seedFor(cellX: number, cellY: number, timeWindow: number): number {
  let hash = 2166136261;
  for (const part of [cellX, cellY, timeWindow]) {
    hash = Math.imul(hash ^ (part | 0), 16777619);
  }
  return hash;
}

function spawnWeight(animal: Animal): number {
  return animal.rarity.spawnWeight * (animal.isLocal ? LOCAL_SPAWN_BOOST : 1);
}

export function pickAnimal(animals: readonly Animal[], randomNumber: number): Animal {
  const totalWeight = animals.reduce((sum, animal) => sum + spawnWeight(animal), 0);
  let remaining = randomNumber * totalWeight;
  for (const animal of animals) {
    remaining -= spawnWeight(animal);
    if (remaining < 0) {
      return animal;
    }
  }
  return animals[animals.length - 1];
}

export function timeWindowAt(time: number): number {
  return Math.floor(time / SPAWN_LIFETIME_MS);
}

// isOpenGround keeps animals out of places the player can't reach, like inside buildings.
export function spawnsNear(
  center: LngLat,
  time: number,
  animals: readonly Animal[],
  isOpenGround: (location: LngLat) => boolean = () => true,
): Spawn[] {
  const timeWindow = timeWindowAt(time);
  const radiusInCellsY = Math.ceil(SPAWN_RADIUS_METERS / (CELL_LATITUDE_DEGREES * METERS_PER_DEGREE_LATITUDE));
  const metersPerDegreeLongitude = METERS_PER_DEGREE_LATITUDE * Math.cos((center[1] * Math.PI) / 180);
  const radiusInCellsX = Math.ceil(SPAWN_RADIUS_METERS / (CELL_LONGITUDE_DEGREES * metersPerDegreeLongitude));
  const centerCellX = Math.floor(center[0] / CELL_LONGITUDE_DEGREES);
  const centerCellY = Math.floor(center[1] / CELL_LATITUDE_DEGREES);

  const spawns: Spawn[] = [];
  for (let cellX = centerCellX - radiusInCellsX; cellX <= centerCellX + radiusInCellsX; cellX++) {
    for (let cellY = centerCellY - radiusInCellsY; cellY <= centerCellY + radiusInCellsY; cellY++) {
      const random = seededRandom(seedFor(cellX, cellY, timeWindow));
      if (random() >= SPAWN_CHANCE_PER_CELL) {
        continue;
      }
      let location: LngLat | null = null;
      for (let attempt = 0; attempt < PLACEMENT_TRIES && location === null; attempt++) {
        const candidate: LngLat = [(cellX + random()) * CELL_LONGITUDE_DEGREES, (cellY + random()) * CELL_LATITUDE_DEGREES];
        if (isOpenGround(candidate)) {
          location = candidate;
        }
      }
      if (location === null || distanceInMeters(center, location) > SPAWN_RADIUS_METERS) {
        continue;
      }
      spawns.push({
        id: `${cellX}:${cellY}:${timeWindow}`,
        animal: pickAnimal(animals, random()),
        location,
        stage: spawnStage(random()),
      });
    }
  }
  return spawns;
}

const SQUARE_METERS_PER_INDOOR_ANIMAL = 500;
const MAX_INDOOR_ANIMALS = 4;

// A building's floor area, from its outline (the shoelace formula, on flat ground).
export function floorAreaSquareMeters(outline: LngLat[]): number {
  const metersPerDegreeLongitude = METERS_PER_DEGREE_LATITUDE * Math.cos((outline[0][1] * Math.PI) / 180);
  let twiceArea = 0;
  for (let index = 0; index < outline.length - 1; index++) {
    const [x1, y1] = outline[index];
    const [x2, y2] = outline[index + 1];
    twiceArea += x1 * metersPerDegreeLongitude * (y2 * METERS_PER_DEGREE_LATITUDE) - x2 * metersPerDegreeLongitude * (y1 * METERS_PER_DEGREE_LATITUDE);
  }
  return Math.abs(twiceArea) / 2;
}

// Indoor animals inside one building: one to four depending on its size, the same for everyone, and
// replaced on the same schedule as outdoor spawns.
export function spawnsInside(
  buildingId: number,
  outline: LngLat[],
  time: number,
  animals: readonly Animal[],
  isInside: (location: LngLat) => boolean,
): Spawn[] {
  if (outline.length < 4 || animals.length === 0) {
    return [];
  }
  const timeWindow = timeWindowAt(time);
  const random = seededRandom(seedFor(buildingId, -1, timeWindow));
  const count = Math.max(1, Math.min(MAX_INDOOR_ANIMALS, Math.round(floorAreaSquareMeters(outline) / SQUARE_METERS_PER_INDOOR_ANIMAL)));
  const longitudes = outline.map((corner) => corner[0]);
  const latitudes = outline.map((corner) => corner[1]);
  const [west, east] = [Math.min(...longitudes), Math.max(...longitudes)];
  const [south, north] = [Math.min(...latitudes), Math.max(...latitudes)];

  const spawns: Spawn[] = [];
  for (let index = 0; index < count; index++) {
    // Try random spots in the building's bounding box until one is inside its outline.
    for (let attempt = 0; attempt < 30; attempt++) {
      const location: LngLat = [west + random() * (east - west), south + random() * (north - south)];
      if (isInside(location)) {
        // Each animal in a building is a different species, as long as there are enough to go around.
        const notYetHere = animals.filter((animal) => !spawns.some((spawn) => spawn.animal.taxonId === animal.taxonId));
        const animal = pickAnimal(notYetHere.length > 0 ? notYetHere : animals, random());
        spawns.push({ id: `indoor:${buildingId}:${timeWindow}:${index}`, animal, location, stage: spawnStage(random()) });
        break;
      }
    }
  }
  return spawns;
}
