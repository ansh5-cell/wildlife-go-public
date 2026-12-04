// What the game and the server say to each other over the live connection, shared by both so they always
// agree. Players' games send where they are and what they look like; the server passes each player only
// the others within NEARBY_METERS, relays "yes, let's battle", and passes battle moves between the two
// games in a battle.
import { distanceInMeters, type LngLat } from "./geo";

// Players farther apart than this don't see each other, so nobody can follow everyone across campus.
export const NEARBY_METERS = 200;
// How close two players have to be for the "Battle?" question, the same as with bot trainers.
export const PLAYER_CHALLENGE_METERS = 8;
export const MAX_NAME_LENGTH = 20;
// Anything bigger is refused, so one game can't flood the others.
export const MAX_MESSAGE_BYTES = 64 * 1024;

export interface PlayerPlace {
  lng: number;
  lat: number;
  heading: number;
  // "standing", "walking", or "running", for the animation.
  motion: string;
  // Meters above the ground (on a roof or upstairs).
  elevation: number;
  // Outdoors on the ground, where battles can be asked for.
  outdoors: boolean;
}

// Another player, as one game sees them. The look is checked with cleanLook before it's drawn.
export interface OtherPlayer extends PlayerPlace {
  id: string;
  name: string;
  look: unknown;
  battling: boolean;
}

// What a battle message carries, game to game. The server passes them along without reading them.
export type BattleMessage =
  | { kind: "size"; size: number }
  | { kind: "arena"; arena: string }
  | { kind: "team"; members: { taxonId: number; stage: string; growth: number | null; apexStone: boolean; vCrystal: boolean; bond: number }[]; first: number; vReady: boolean }
  | { kind: "action"; turn: number; action: { kind: "move"; move: number; apex?: boolean } | { kind: "switch"; to: number } }
  | { kind: "next"; turn: number; index: number };

export type ToServer =
  | { type: "hello"; name: string; look: unknown }
  | ({ type: "place" } & PlayerPlace)
  // This player said yes (or no) to battling another player.
  | { type: "answer"; to: string; yes: boolean }
  | { type: "battle"; message: BattleMessage }
  // This player's battle screen closed.
  | { type: "battleDone" };

export type ToGame =
  | { type: "welcome"; id: string }
  | { type: "player"; player: OtherPlayer }
  | { type: "gone"; id: string }
  // The other player said yes or no to battling this one.
  | { type: "answer"; from: string; yes: boolean }
  | { type: "battleStart"; opponent: OtherPlayer; isFirst: boolean; seed: number }
  | { type: "battle"; message: BattleMessage }
  // The other player in this battle left (closed their game or lost connection).
  | { type: "opponentLeft" };

export function placeOf(place: PlayerPlace): LngLat {
  return [place.lng, place.lat];
}

export function areNearby(first: PlayerPlace, second: PlayerPlace): boolean {
  return distanceInMeters(placeOf(first), placeOf(second)) <= NEARBY_METERS;
}

// A player name with extra spaces and control characters removed, cut to the length limit; empty if
// nothing usable is left.
export function cleanName(name: unknown): string {
  if (typeof name !== "string") {
    return "";
  }
  return name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

// A place from a game, or null if any part of it is missing or out of range.
export function cleanPlace(input: Record<string, unknown>): PlayerPlace | null {
  const { lng, lat, heading, motion, elevation, outdoors } = input;
  const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
  if (!isNumber(lng) || !isNumber(lat) || !isNumber(heading) || !isNumber(elevation) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
    return null;
  }
  return {
    lng,
    lat,
    heading: ((heading % 360) + 360) % 360,
    motion: motion === "walking" || motion === "running" ? motion : "standing",
    elevation: Math.min(Math.max(elevation, 0), 500),
    outdoors: outdoors === true,
  };
}
