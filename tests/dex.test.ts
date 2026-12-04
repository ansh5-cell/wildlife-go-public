// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { addDexButton, dexEntries, showDex } from "../src/dex";
import { createSavedGame } from "../src/savedGame";

const fox = ANIMALS.find((animal) => animal.name === "Red Fox") ?? ANIMALS[0];
const lemur = ANIMALS.find((animal) => animal.name === "Ring-tailed Lemur") ?? ANIMALS[1];

function catchAnimal(game: ReturnType<typeof createSavedGame>, animal: typeof fox, spawnId: string, caughtAt: string): void {
  game.addCaught({ spawnId, taxonId: animal.taxonId, name: animal.name, caughtAt });
}

describe("dex", () => {
  beforeEach(() => {
    localStorage.clear();
    document.querySelectorAll(".dex-button, .dex-screen, .spawn-card-backdrop").forEach((leftover) => leftover.remove());
  });

  it("lists each species once, in the order first caught, counting repeats", () => {
    const game = createSavedGame();
    catchAnimal(game, lemur, "a", "2026-10-17T15:00:00Z");
    catchAnimal(game, fox, "b", "2026-10-17T16:00:00Z");
    catchAnimal(game, lemur, "c", "2026-10-17T17:00:00Z");
    const entries = dexEntries(game.collection());
    expect(entries.map((entry) => entry.animal.name)).toEqual(["Ring-tailed Lemur", "Red Fox"]);
    expect(entries[0].timesCaught).toBe(2);
  });

  it("explains how to catch an animal when the dex is empty", () => {
    showDex(createSavedGame());
    expect(document.querySelector(".dex-progress")?.textContent).toBe(`0 of ${ANIMALS.length} species caught`);
    expect(document.querySelector(".dex-empty")?.textContent).toContain("swipe an Illini Ball");
  });

  it("opens from the button, shows caught animals, and opens an animal's details", () => {
    const game = createSavedGame();
    addDexButton(game);
    const badge = () => document.querySelector<HTMLElement>(".dex-badge");
    expect(badge()?.hidden).toBe(true);

    catchAnimal(game, fox, "a", "2026-10-17T15:00:00Z");
    catchAnimal(game, fox, "b", "2026-10-17T16:00:00Z");
    expect(badge()?.textContent).toBe("1");

    document.querySelector<HTMLButtonElement>(".dex-button")?.click();
    const cards = document.querySelectorAll<HTMLButtonElement>(".dex-card");
    expect(cards).toHaveLength(1);
    expect(cards[0].querySelector(".dex-card-name")?.textContent).toBe("Red Fox");
    expect(cards[0].querySelector(".dex-card-count")?.textContent).toBe("× 2");

    cards[0].click();
    expect(document.querySelector(".spawn-card-name")?.textContent).toBe("Red Fox");
    expect(document.querySelector(".spawn-card")?.textContent).toContain("Caught 2 times");

    document.querySelector<HTMLButtonElement>(".dex-close")?.click();
    expect(document.querySelector(".dex-screen")).toBeNull();
  });
});
