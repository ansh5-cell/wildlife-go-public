// How animals react to the player: they stand still until the player is close enough to throw an
// Illini Ball, then run away, zigzagging a little. Rarer animals run faster.
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import type { RarityTier } from "./rarity";

// How close the player has to be to throw at an animal; animals notice the player at the same distance.
export const CATCH_RANGE_METERS = 15;
// How far the zigzag swings to either side of straight away from the player, in degrees.
const ZIGZAG_DEGREES = 50;
// How many times a second the zigzag swings back and forth.
const ZIGZAG_PER_SECOND = 0.35;

// The compass direction from one point to another.
export function bearingBetween(from: LngLat, to: LngLat): number {
  const east = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180);
  const north = to[1] - from[1];
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

export function isAlert(animalLocation: LngLat, playerLocation: LngLat): boolean {
  return distanceInMeters(animalLocation, playerLocation) <= CATCH_RANGE_METERS;
}

// Where a running animal is after `seconds`. zigzagPhase is the animal's own running time, so each
// animal swings on its own rhythm. It stays put rather than run into a building.
export function stepFleeing(
  animalLocation: LngLat,
  playerLocation: LngLat,
  rarity: RarityTier,
  zigzagPhase: number,
  seconds: number,
  isOpenGround: (location: LngLat) => boolean,
): LngLat {
  const awayFromPlayer = bearingBetween(playerLocation, animalLocation);
  const zigzag = Math.sin(zigzagPhase * ZIGZAG_PER_SECOND * Math.PI * 2) * ZIGZAG_DEGREES;
  const distance = rarity.fleeSpeed * seconds;
  // If a wall is in the way, try running along it instead, either way.
  for (const turn of [zigzag, zigzag + 60, zigzag - 60, zigzag + 100, zigzag - 100]) {
    const next = pointInDirection(animalLocation, awayFromPlayer + turn, distance);
    if (isOpenGround(next)) {
      return next;
    }
  }
  return animalLocation;
}
