// @vitest-environment jsdom
// Behavior tests for the player's progress: the story's scenes, Gym badges, and the championship. Each
// plays the game's real rules; only the battles (their results are chosen here) and the 3D scenes (which
// can't be drawn in a test) are stood in for.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANIMALS } from "../src/animals";
import type { TeamMember } from "../src/battle";
import type { BattleOptions } from "../src/battleScreen";
import { GYM_LEADERS } from "../src/gyms";
import { createSavedGame, type SavedGame } from "../src/savedGame";
import type { Trainer } from "../src/trainerBots";

// Each battle's result, chosen by the test.
const results: ("player" | "bot")[] = [];
let battlesFought = 0;
// What each opponent brought: its team (for a 3v3) and how strong its stadium was.
const opponents: { team: TeamMember[]; arenaStrength: number | undefined }[] = [];
vi.mock("../src/battleScreen", async (original) => ({
  ...(await original<typeof import("../src/battleScreen")>()),
  runBattle: async ({ opponent }: BattleOptions) => {
    battlesFought++;
    opponents.push({ team: (await opponent.meet(3, [], 0, false)).theirs, arenaStrength: opponent.arenaStrength });
    return results.shift() ?? "bot";
  },
}));
vi.mock("../src/statusBanner", () => ({ flashStatus: () => {}, showStatus: () => {}, hideStatus: () => {} }));
// Which scenes played, in order: each scene stands in as its name.
const scenesPlayed: string[] = [];
vi.mock("../src/cutscene", () => ({ playCutscene: async (scene: { id: string }) => void scenesPlayed.push(scene.id) }));
vi.mock("../src/cutsceneScripts", () => ({
  welcomeScene: () => ({ id: "welcome" }),
  meetKaiScene: () => ({ id: "meetKai" }),
  marshScene: (scene: string) => ({ id: scene }),
  kaiChallenge: (battle: string) => ({ id: battle }),
  kaiReaction: (battle: string) => ({ id: `${battle} result` }),
  gymBackstory: (type: string) => ({ id: `${type} backstory` }),
  gymReaction: (type: string) => ({ id: `${type} reaction` }),
}));
const { createStoryRunner } = await import("../src/storyRunner");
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

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function catchAnimals(game: SavedGame, count: number, from = 0): void {
  for (const animal of ANIMALS.slice(from, from + count)) {
    game.addCaught({ spawnId: animal.name, taxonId: animal.taxonId, name: animal.name, caughtAt: "2026-11-10T12:00:00Z" });
  }
}

// Gives the story runner a moment to play whatever scene is due, then returns the scenes played since.
async function storyCheck(story: { check(): void }): Promise<string[]> {
  const before = scenesPlayed.length;
  story.check();
  for (let tries = 0; tries < 10; tries++) {
    await flush();
  }
  return scenesPlayed.slice(before);
}

// Answers the question on screen (yes or no), and returns its title.
async function answer(yes: boolean): Promise<string> {
  for (let tries = 0; tries < 20 && document.querySelector(".challenge-card") === null; tries++) {
    await flush();
  }
  const title = document.querySelector(".challenge-title")?.textContent ?? "";
  document.querySelector<HTMLButtonElement>(yes ? ".challenge-card .primary-button" : ".challenge-no")?.click();
  for (let tries = 0; tries < 5; tries++) {
    await flush();
  }
  return title;
}

afterEach(() => {
  document.body.innerHTML = "";
  results.length = 0;
  opponents.length = 0;
  scenesPlayed.length = 0;
  battlesFought = 0;
});

describe("the story", () => {
  it("plays the welcome and Kai, waits for 3 catches, then plays the first-gym scene, each once, even after a reload", async () => {
    const storage = memoryStorage();
    let game = createSavedGame(storage);
    let story = createStoryRunner(game);
    story.setMode("story");
    expect(await storyCheck(story)).toEqual(["welcome"]);
    expect(await storyCheck(story)).toEqual(["meetKai"]);
    // Nothing more until the player has caught 3 animals.
    catchAnimals(game, 2);
    expect(await storyCheck(story)).toEqual([]);
    catchAnimals(game, 1, 2);
    expect(await storyCheck(story)).toEqual(["firstGym"]);
    expect(await storyCheck(story)).toEqual([]);
    // Closing the game and opening it again replays nothing.
    game = createSavedGame(storage);
    story = createStoryRunner(game);
    expect(await storyCheck(story)).toEqual([]);
    // The first badge brings Kai's first battle, before the scene after it.
    game.earnBadge("Fire");
    results.push("player");
    expect(await storyCheck(story)).toEqual(["kaiBattle1", "kaiBattle1 result"]);
    expect(game.scenesSeen()).toEqual(["welcome", "meetKai", "firstGym", "kaiBattle1"]);
  });

  it("plays no scenes at all in free play", async () => {
    const game = createSavedGame(memoryStorage());
    const story = createStoryRunner(game);
    story.setMode("free");
    catchAnimals(game, 3);
    expect(await storyCheck(story)).toEqual([]);
  });
});

describe("Gym badges", () => {
  const gym = GYM_LEADERS[1];
  const leader: Trainer = { id: `gym:${gym.type}`, name: gym.name, home: [-88.2272, 40.1074], team: ANIMALS.slice(20, 23), look: {} as never, type: gym.type, stages: [], gym: gym.building };
  const far: [number, number] = [-88.22, 40.1];

  function walkUpTo(game: SavedGame) {
    return createTrainerBattles({ trainers: { nearestWithin: (at: [number, number]) => (at === far ? null : leader), remove() {}, update() {} } as never, game, canBeChallenged: () => true });
  }

  it("gives the badge for a win, not for a loss, and never twice for a rematch", async () => {
    const game = createSavedGame(memoryStorage());
    catchAnimals(game, 3);
    const walkUp = walkUpTo(game);

    // A loss: no badge.
    results.push("bot");
    walkUp(leader.home);
    expect(await answer(true)).toBe(`${gym.type} Gym Leader ${gym.name} wants to battle!`);
    expect(game.hasBadge(gym.type)).toBe(false);

    // Walking away and back, then winning: the badge.
    walkUp(far);
    results.push("player");
    walkUp(leader.home);
    await answer(true);
    expect(await answer(true)).toBe(`You earned the ${gym.type} badge!`);
    expect(game.badges()).toEqual([gym.type]);

    // A rematch win keeps the one badge.
    walkUp(far);
    results.push("player");
    walkUp(leader.home);
    await answer(true);
    for (let tries = 0; tries < 10; tries++) {
      await flush();
    }
    expect(document.querySelector(".badge-card")).toBeNull();
    expect(game.badges()).toEqual([gym.type]);
    expect(battlesFought).toBe(3);
  });

  it("brings a tougher team, in a stronger stadium, the more badges the player has", async () => {
    const newcomer = createSavedGame(memoryStorage());
    catchAnimals(newcomer, 3);
    walkUpTo(newcomer)(leader.home);
    await answer(true);
    const veteran = createSavedGame(memoryStorage());
    catchAnimals(veteran, 3);
    GYM_LEADERS.filter((each) => each.type !== gym.type).forEach((each) => veteran.earnBadge(each.type));
    walkUpTo(veteran)(leader.home);
    await answer(true);
    const [easy, hard] = opponents;
    expect(easy.team.map((member) => member.stage)).toEqual(["baby", "baby", "baby"]);
    expect(hard.team.map((member) => member.stage)).toEqual(["adult", "adult", "adult"]);
    expect(hard.team[0].apexStone && hard.team[0].vCrystal).toBe(true);
    expect(easy.arenaStrength).toBeLessThan(hard.arenaStrength ?? 0);
  });

  it("turns away challengers with fewer than 3 animals of their own", async () => {
    const game = createSavedGame(memoryStorage());
    catchAnimals(game, 2);
    walkUpTo(game)(leader.home);
    await flush();
    expect(document.querySelector(".challenge-card")).toBeNull();
    expect(battlesFought).toBe(0);
  });
});

describe("the championship", () => {
  const host: Trainer = { id: "championship", name: "Avery", home: [-88.2272, 40.1074], team: [], look: {} as never, type: null, stages: [], host: true };

  it("ends the run with one loss, starting the next run back at Round 1", async () => {
    const game = createSavedGame(memoryStorage());
    catchAnimals(game, 6);
    GYM_LEADERS.forEach((each) => game.earnBadge(each.type));
    const walkUp = createTrainerBattles({ trainers: { nearestWithin: () => host, remove() {}, update() {} } as never, game, canBeChallenged: () => true });
    // Win Round 1, then lose Round 2.
    results.push("player", "bot");
    walkUp(host.home);
    await answer(true);
    expect(await answer(true)).toBe("You won Round 1!");
    expect(document.querySelector(".challenge-card")).toBeNull();
    expect(game.championshipRound()).toBe(0);
    expect(game.championshipTitles()).toHaveLength(0);
    expect(battlesFought).toBe(2);
  });
});
