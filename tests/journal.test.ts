// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { addJournalButton, trainersStillNeeded } from "../src/journal";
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

const lion = ANIMALS.find((animal) => animal.name === "Lion") ?? ANIMALS[0];

describe("the journal", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("says how many more trainers each reward needs", () => {
    expect(trainersStillNeeded(0)).toEqual({ stone: 3, crystal: 5 });
    expect(trainersStillNeeded(2)).toEqual({ stone: 1, crystal: 3 });
    expect(trainersStillNeeded(3)).toEqual({ stone: 3, crystal: 2 });
    expect(trainersStillNeeded(5)).toEqual({ stone: 1, crystal: 5 });
  });

  it("opens from its button and shows counts, trainers still needed, stats, and activity", () => {
    const game = createSavedGame(memoryStorage());
    game.addCaught({ spawnId: "s1", taxonId: lion.taxonId, name: lion.name, caughtAt: "2026-11-06T12:00:00Z", stage: "kid" });
    game.addTypeWin("Fire");
    game.addTypeWin("Fire");
    game.giveApexStone("Fighting", lion.taxonId);
    game.useBall();
    game.addStat("battlesWon");
    addJournalButton(game);

    document.querySelector<HTMLButtonElement>(".journal-button")?.click();
    const text = document.querySelector(".journal-screen")?.textContent ?? "";
    expect(document.querySelector(".journal-apex-count")?.textContent).toContain("1");
    expect(document.querySelector(".journal-v-count")?.textContent).toContain("0");
    const fire = [...document.querySelectorAll(".journal-type")].find((row) => row.textContent?.includes("Fire"));
    expect(fire?.textContent).toContain("1 more for an Apex Stone");
    expect(fire?.textContent).toContain("3 more for a V Crystal");
    expect(text).toContain("Illini Balls thrown1");
    expect(text).toContain("Battles won1");
    expect(text).toContain("Caught a teen Lion");
    // The trainer's own stone is always there, and each animal's bond shows.
    expect(text).toContain("Your Heartstone");
    expect(text).toContain("♡♡♡♡♡");
  });

  it("keeps counts and activity after a reload", () => {
    const storage = memoryStorage();
    const game = createSavedGame(storage);
    game.addStat("metersWalked", 120);
    game.logActivity("Beat Fire Trainer Maya");
    const reloaded = createSavedGame(storage);
    expect(reloaded.stat("metersWalked")).toBe(120);
    expect(reloaded.activity()[0].text).toBe("Beat Fire Trainer Maya");
  });
});
