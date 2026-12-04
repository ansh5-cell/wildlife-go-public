import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { canEnterChampionship, CHAMPIONSHIP_STAGES } from "../src/championship";
import { tryoutGame } from "../src/championshipTryout";
import { dexEntries } from "../src/dex";
import { GYM_LEADERS } from "../src/gyms";
import { createSavedGame } from "../src/savedGame";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

describe("the championship tryout", () => {
  it("qualifies a copy of the save for Round 1 and never touches the real one", () => {
    const real = memoryStorage();
    const game = createSavedGame(real);
    game.setStoryMode("story");
    game.markSceneSeen("welcome");
    game.earnBadge("Fire");
    const animal = ANIMALS[0];
    game.addCaught({ spawnId: "mine", taxonId: animal.taxonId, name: animal.name, caughtAt: "2026-11-11T12:00:00Z" });
    game.setChampionshipRound(3);
    const before = new Map(Array.from({ length: real.length }, (_, index) => [real.key(index), real.getItem(real.key(index) ?? "")]));

    const tryout = tryoutGame(real);
    expect(tryout.badges()).toHaveLength(GYM_LEADERS.length);
    expect(dexEntries(tryout.collection()).length).toBeGreaterThanOrEqual(6);
    expect(canEnterChampionship(tryout).canEnter).toBe(true);
    expect(tryout.championshipRound()).toBe(0);
    // Straight to the championship: no story scenes or Kai battle first.
    expect(tryout.storyMode()).toBe("free");
    tryout.setChampionshipRound(5);

    // The real save is exactly as it was.
    const after = new Map(Array.from({ length: real.length }, (_, index) => [real.key(index), real.getItem(real.key(index) ?? "")]));
    expect(after).toEqual(before);
    expect(createSavedGame(real).badges()).toEqual(["Fire"]);
    expect(createSavedGame(real).championshipRound()).toBe(3);
    expect(createSavedGame(real).storyMode()).toBe("story");
    // Or straight to the final.
    expect(tryoutGame(real, true).championshipRound()).toBe(CHAMPIONSHIP_STAGES.length - 1);
    expect(CHAMPIONSHIP_STAGES.at(-1)?.size).toBe(6);
  });
});
