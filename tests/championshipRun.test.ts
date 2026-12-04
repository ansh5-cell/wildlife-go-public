// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANIMALS } from "../src/animals";
import type { BattleOptions } from "../src/battleScreen";
import { CHAMPIONSHIP_STAGES } from "../src/championship";
import { GYM_LEADERS } from "../src/gyms";
import { createSavedGame } from "../src/savedGame";
import type { Trainer } from "../src/trainerBots";

// Each battle's result, chosen by the test, and what each battle was set up as.
const results: ("player" | "bot" | "left")[] = [];
const battles: { name: string; size: number; arena: unknown; battleground: unknown }[] = [];
vi.mock("../src/battleScreen", async (original) => ({
  ...(await original<typeof import("../src/battleScreen")>()),
  runBattle: async ({ opponent }: BattleOptions) => {
    battles.push({ name: opponent.name, size: await opponent.settleSize(async () => 1), arena: await opponent.settleArena(async () => "Fire"), battleground: opponent.battleground });
    return results.shift() ?? "bot";
  },
}));
// The messages shown at the top of the screen.
const messages: string[] = [];
vi.mock("../src/statusBanner", () => ({ flashStatus: (message: string) => messages.push(message), showStatus: () => {}, hideStatus: () => {} }));
const { createTrainerBattles } = await import("../src/trainerBattles");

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

const host: Trainer = { id: "championship", name: "Avery", home: [-88.2272, 40.1074], team: [], look: {} as never, type: null, stages: [], host: true };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// Answers the question on screen: yes or no.
async function answer(yes: boolean): Promise<string> {
  for (let tries = 0; tries < 20 && document.querySelector(".challenge-card") === null; tries++) {
    await flush();
  }
  const title = document.querySelector(".challenge-title")?.textContent ?? "";
  document.querySelector<HTMLButtonElement>(yes ? ".challenge-card .primary-button" : ".challenge-no")?.click();
  await flush();
  return title;
}

function qualifiedGame() {
  const game = createSavedGame(memoryStorage());
  for (const animal of ANIMALS.slice(0, 6)) {
    game.addCaught({ spawnId: animal.name, taxonId: animal.taxonId, name: animal.name, caughtAt: "2026-11-08T12:00:00Z" });
  }
  GYM_LEADERS.forEach((gym) => game.earnBadge(gym.type));
  return game;
}

describe("a championship run", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    battles.length = 0;
  });

  it("plays 4 rounds of 3v3 and 3 knockouts of 6v6 on neutral ground, keeping its place over a break, and crowns the champion", async () => {
    const game = qualifiedGame();
    let walkUp = createTrainerBattles({ trainers: { nearestWithin: () => host, remove() {}, update() {} } as never, game, canBeChallenged: () => true });
    results.push("player", "player");
    walkUp(host.home);
    expect(await answer(true)).toContain("ready for Round 1?");
    expect(await answer(true)).toBe("You won Round 1!");
    // Take a break after Round 2.
    expect(await answer(false)).toBe("You won Round 2!");
    expect(game.championshipRound()).toBe(2);
    // Coming back continues the run.
    walkUp = createTrainerBattles({ trainers: { nearestWithin: () => host, remove() {}, update() {} } as never, game, canBeChallenged: () => true });
    results.push("player", "player", "player", "player", "player");
    walkUp(host.home);
    expect(await answer(true)).toContain("ready for Round 3?");
    for (const stage of [2, 3, 4, 5]) {
      expect(await answer(true)).toContain(`You won ${stage < 4 ? CHAMPIONSHIP_STAGES[stage].name : `the ${CHAMPIONSHIP_STAGES[stage].name}`}!`);
    }
    for (let tries = 0; tries < 20 && document.querySelector(".champion-card") === null; tries++) {
      await flush();
    }
    expect(document.querySelector(".champion-card")?.textContent).toContain("World Champion");
    expect(battles.map((battle) => battle.size)).toEqual([3, 3, 3, 3, 6, 6, 6]);
    expect(battles.every((battle) => battle.arena === null)).toBe(true);
    // Each match is in a real-life place.
    expect(battles.every((battle) => typeof battle.battleground === "string")).toBe(true);
    expect(game.championshipTitles()).toHaveLength(1);
    expect(game.championshipRound()).toBe(0);
  });

  it("keeps the player's place when they leave a match with Exit, so they can play it again", async () => {
    const game = qualifiedGame();
    const walkUp = createTrainerBattles({ trainers: { nearestWithin: () => host, remove() {}, update() {} } as never, game, canBeChallenged: () => true });
    results.push("player", "left");
    walkUp(host.home);
    expect(await answer(true)).toContain("ready for Round 1?");
    expect(await answer(true)).toBe("You won Round 1!");
    for (let tries = 0; tries < 20 && !messages.some((message) => message.startsWith("You left")); tries++) {
      await flush();
    }
    expect(messages.at(-1)).toContain("Your place is saved");
    // Round 2 is next again, and leaving isn't a loss.
    expect(game.championshipRound()).toBe(1);
    expect(game.stat("battlesLost")).toBe(0);
  });

  it("turns away players without every badge", async () => {
    const game = createSavedGame(memoryStorage());
    const walkUp = createTrainerBattles({ trainers: { nearestWithin: () => host, remove() {}, update() {} } as never, game, canBeChallenged: () => true });
    walkUp(host.home);
    await flush();
    expect(document.querySelector(".challenge-card")).toBeNull();
    expect(messages.at(-1)).toContain("badge");
    expect(battles).toHaveLength(0);
  });
});
