// A one-time championship tryout (http://localhost:5173/?championship): the game runs on a copy of the
// save kept in memory, with every badge and at least 6 animals, and the player starts in front of the
// Championship Host, ready for Round 1, with no character creator or story scenes first. Nothing done in the tryout is saved; the real save is untouched.
// Remove this once Ansh has tried the championship.
import { ANIMALS } from "./animals";
import { CHAMPIONSHIP_STAGES } from "./championship";
import { dexEntries } from "./dex";
import { type LngLat, pointInDirection } from "./geo";
import { GYM_LEADERS } from "./gyms";
import { createSavedGame, type SavedGame } from "./savedGame";

// Common animals lent to fill out the team when the player has fewer than 6 of their own.
const FILL_IN_NAMES = ["Red Fox", "White-tailed Deer", "Common Raccoon", "Eastern Gray Squirrel", "Mallard", "Canada Goose"];
const TEAM_SIZE = 6;
// How far in front of the Championship Host the player starts: close enough that the host asks.
const START_METERS = 3;

export function isChampionshipTryout(): boolean {
  return new URLSearchParams(window.location.search).has("championship");
}

// ?championship=final starts at the final instead of Round 1.
export function tryoutStartsAtFinal(): boolean {
  return new URLSearchParams(window.location.search).get("championship") === "final";
}

// A copy of the save in memory, qualified for the championship and starting from Round 1.
export function tryoutGame(realStorage: Storage, atFinal = false): SavedGame {
  const items = new Map<string, string>();
  for (let index = 0; index < realStorage.length; index++) {
    const key = realStorage.key(index);
    if (key !== null && key.startsWith("wildlifeGo.")) {
      items.set(key, realStorage.getItem(key) ?? "");
    }
  }
  const copy: Storage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
  const game = createSavedGame(copy);
  GYM_LEADERS.forEach((gym) => game.earnBadge(gym.type));
  for (const name of FILL_IN_NAMES) {
    const animal = ANIMALS.find((each) => each.name === name);
    if (dexEntries(game.collection()).length >= TEAM_SIZE || animal === undefined || game.hasCaught(`tryout:${name}`)) {
      continue;
    }
    if (!dexEntries(game.collection()).some((entry) => entry.animal.name === name)) {
      game.addCaught({ spawnId: `tryout:${name}`, taxonId: animal.taxonId, name, caughtAt: new Date().toISOString() });
    }
  }
  game.setChampionshipRound(atFinal ? CHAMPIONSHIP_STAGES.length - 1 : 0);
  // Straight to the championship: no story scenes and no battle with Kai first.
  game.setStoryMode("free");
  return game;
}

// Where the player starts: just in front of the Championship Host.
export function tryoutStart(host: LngLat): LngLat {
  return pointInDirection(host, 180, START_METERS);
}
