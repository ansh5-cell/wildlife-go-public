import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { CHAMPIONSHIP_STAGES, canEnterChampionship, championshipOpponent, stageInSentence } from "../src/championship";
import { GYM_LEADERS } from "../src/gyms";
import { createSavedGame } from "../src/savedGame";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

const RARITY_ORDER = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];

describe("the championship", () => {
  it("is 4 rounds of 3v3, then a quarterfinal, semifinal, and final at 6v6", () => {
    expect(CHAMPIONSHIP_STAGES.map((stage) => `${stage.name}:${stage.size}`)).toEqual([
      "Round 1:3",
      "Round 2:3",
      "Round 3:3",
      "Round 4:3",
      "Quarterfinal:6",
      "Semifinal:6",
      "Final:6",
    ]);
  });

  it("names stages naturally in sentences", () => {
    expect(stageInSentence(1)).toBe("Round 2");
    expect(stageInSentence(6)).toBe("the Final");
  });

  it("lets in only players with every badge and 6 animals of their own", () => {
    const game = createSavedGame(memoryStorage());
    for (const animal of ANIMALS.slice(0, 6)) {
      game.addCaught({ spawnId: animal.name, taxonId: animal.taxonId, name: animal.name, caughtAt: "2026-11-08T12:00:00Z" });
    }
    expect(canEnterChampionship(game).canEnter).toBe(false);
    GYM_LEADERS.slice(0, -1).forEach((gym) => game.earnBadge(gym.type));
    expect(canEnterChampionship(game).reason).toContain("1 more badge");
    game.earnBadge(GYM_LEADERS[GYM_LEADERS.length - 1].type);
    expect(canEnterChampionship(game).canEnter).toBe(true);
  });

  it("sends stronger trainers each round, each with a full grown team", () => {
    const strength = (stage: number) => {
      const teams = Array.from({ length: 20 }, (_, seed) => championshipOpponent(stage, seed).team);
      return teams.flat().reduce((total, animal) => total + RARITY_ORDER.indexOf(animal.rarity.name), 0) / (teams.length * 6);
    };
    expect(strength(6)).toBeGreaterThan(strength(0));
    const finalist = championshipOpponent(6, 1);
    expect(finalist.team).toHaveLength(6);
    expect(new Set(finalist.team).size).toBe(6);
    expect(finalist.stages.every((stage) => stage === "adult")).toBe(true);
  });

  it("remembers how far the current run got, ends it on a loss, and keeps titles", () => {
    const storage = memoryStorage();
    const game = createSavedGame(storage);
    expect(game.championshipRound()).toBe(0);
    game.setChampionshipRound(4);
    expect(createSavedGame(storage).championshipRound()).toBe(4);
    game.setChampionshipRound(0);
    game.addChampionshipTitle();
    const reloaded = createSavedGame(storage);
    expect(reloaded.championshipRound()).toBe(0);
    expect(reloaded.championshipTitles()).toHaveLength(1);
  });
});
