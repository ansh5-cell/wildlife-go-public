// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANIMALS } from "../src/animals";
import { askToBattle, botOpponent, runBattle } from "../src/battleScreen";
import { createSavedGame } from "../src/savedGame";
import { battleChoices } from "../src/trainerBattles";
import { TRAINER_RADIUS_METERS, trainersNear, trainerSpot } from "../src/trainerBots";
import { distanceInMeters } from "../src/geo";

// The trainer code uses MapLibre map coordinates, which need WebGL; this stand-in does the same math.
vi.mock("maplibre-gl", () => ({
  MercatorCoordinate: class {
    x: number;
    y: number;
    z = 0;
    constructor(x: number, y: number) {
      this.x = x;
      this.y = y;
    }
    static fromLngLat([lng, lat]: [number, number]) {
      return new this((lng + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2);
    }
    meterInMercatorCoordinateUnits() {
      return 1 / (40075016.686 * Math.cos((40.1074 * Math.PI) / 180));
    }
  },
}));

const QUAD: [number, number] = [-88.2272, 40.1074];
const AFTERNOON = new Date(2026, 9, 23, 15, 0).getTime();
const named = (name: string) => ANIMALS.find((animal) => animal.name === name) ?? ANIMALS[0];

describe("trainers on campus", () => {
  it("has a decent number of trainers around the player, outdoors, each with 6 different animals", () => {
    const trainers = trainersNear(QUAD, AFTERNOON, () => true);
    expect(trainers.length).toBeGreaterThanOrEqual(4);
    for (const trainer of trainers) {
      expect(distanceInMeters(QUAD, trainer.home)).toBeLessThanOrEqual(TRAINER_RADIUS_METERS);
      expect(new Set(trainer.team.map((animal) => animal.taxonId)).size).toBe(6);
      expect(trainer.team.every((animal) => animal.habitat === "outdoor")).toBe(true);
    }
  });

  it("puts the same trainers in the same places for everyone", () => {
    expect(trainersNear(QUAD, AFTERNOON, () => true)).toEqual(trainersNear(QUAD, AFTERNOON + 60_000, () => true));
  });

  it("keeps trainers walking a small loop around their spot", () => {
    const [trainer] = trainersNear(QUAD, AFTERNOON, () => true);
    const here = trainerSpot(trainer, AFTERNOON).location;
    const later = trainerSpot(trainer, AFTERNOON + 5000).location;
    expect(distanceInMeters(here, later)).toBeGreaterThan(0.5);
    expect(distanceInMeters(trainer.home, later)).toBeLessThan(5);
  });
});

describe("how trainers look", () => {
  it("has both men and women around, and no two trainers dressed alike", () => {
    const trainers = trainersNear(QUAD, AFTERNOON, () => true);
    const bodies = new Set(trainers.map((trainer) => trainer.look.body));
    expect(bodies).toEqual(new Set(["male", "female"]));
    expect(new Set(trainers.map((trainer) => JSON.stringify(trainer.look))).size).toBe(trainers.length);
  });
});

describe("picking a battle team", () => {
  beforeEach(() => localStorage.clear());

  it("lends common animals to a player who hasn't caught enough for the battle's size", () => {
    const game = createSavedGame();
    game.addCaught({ spawnId: "a", taxonId: named("Red Fox").taxonId, name: "Red Fox", caughtAt: "2026-10-23T10:00:00Z" });
    const { choices, loanerIds } = battleChoices(game, 3);
    expect(choices.map((animal) => animal.name)).toEqual(["Red Fox", "Eastern Gray Squirrel", "American Robin"]);
    expect(loanerIds.size).toBe(2);
    // Enough loaners for a 6v6.
    expect(battleChoices(game, 6).choices).toHaveLength(6);
  });

  it("uses only the player's own animals once they have enough", () => {
    const game = createSavedGame();
    ["Red Fox", "Lion", "Koala", "Mallard"].forEach((name, index) =>
      game.addCaught({ spawnId: String(index), taxonId: named(name).taxonId, name, caughtAt: `2026-10-23T1${index}:00:00Z` }),
    );
    const { choices, loanerIds } = battleChoices(game, 3);
    expect(choices).toHaveLength(4);
    expect(loanerIds.size).toBe(0);
  });
});

describe("the battle screens", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("asks whether to battle, and hears the answer", async () => {
    const answer = askToBattle("Trainer Jordan wants to battle!");
    expect(document.querySelector(".challenge-title")?.textContent).toBe("Trainer Jordan wants to battle!");
    document.querySelector<HTMLButtonElement>(".challenge-no")?.click();
    await expect(answer).resolves.toBe(false);
  });

  it("plays a whole battle: pick the size and first animal, choose the next ones, then head back to campus", async () => {
    vi.useFakeTimers();
    const choices = ["Lion", "Tiger", "Orca", "Koala"].map(named);
    const battle = runBattle({
      opponent: botOpponent("Trainer Jordan", ["House Mouse", "Goldfish", "Rock Pigeon", "Mallard", "Emu", "Koala"].map(named)),
      choicesFor: () => ({ choices, loanerIds: new Set() }),
    });
    await vi.advanceTimersByTimeAsync(10);
    expect(document.body.classList.contains("in-battle")).toBe(true);

    // Choose 2v2 out of 1v1 to 6v6.
    const sizes = [...document.querySelectorAll<HTMLButtonElement>(".size-choice")];
    expect(sizes.map((size) => size.textContent)).toEqual(["1v1", "2v2", "3v3", "4v4", "5v5", "6v6"]);
    sizes[1].click();
    await vi.advanceTimersByTimeAsync(10);

    // Then an arena: one for each of the 18 types.
    const arenas = [...document.querySelectorAll<HTMLButtonElement>(".arena-card")];
    expect(arenas).toHaveLength(18);
    expect(arenas[2].textContent).toContain("Water stadium");
    arenas[2].click();
    await vi.advanceTimersByTimeAsync(10);

    // Lead with the Orca, the third of four.
    expect(document.querySelector(".team-pick .battle-panel-title")?.textContent).toBe("Choose your first animal");
    document.querySelectorAll<HTMLButtonElement>(".team-pick .team-card")[2].click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(document.querySelector(".battle-slot-player .battle-name")?.textContent).toBe("Orca");
    expect(document.querySelectorAll(".battle-slot-bot .team-dot")).toHaveLength(2);

    // Keep using the first move (or sending out the next animal) until there's a result.
    for (let turn = 0; turn < 60 && document.querySelector(".battle-result") === null; turn++) {
      const choice = document.querySelector<HTMLButtonElement>(".battle-controls .team-card, .battle-choice:not(:disabled)");
      choice?.click();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(document.querySelector(".battle-result .battle-panel-title")?.textContent).toMatch(/won!$/);
    document.querySelector<HTMLButtonElement>(".battle-result .primary-button")?.click();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(battle).resolves.toMatch(/^(player|bot)$/);
    expect(document.querySelector(".battle-dimension")).toBeNull();
    expect(document.body.classList.contains("in-battle")).toBe(false);
  });

  it("pauses with Exit and goes back to campus, then Resume picks up right where it was, or End battle leaves for good", async () => {
    vi.useFakeTimers();
    let finished = false;
    const battle = runBattle({
      opponent: botOpponent("Trainer Jordan", ["House Mouse", "Goldfish"].map(named)),
      choicesFor: () => ({ choices: ["Lion", "Tiger"].map(named), loanerIds: new Set() }),
      onFinished: () => {
        finished = true;
      },
    });
    await vi.advanceTimersByTimeAsync(10);
    document.querySelectorAll<HTMLButtonElement>(".size-choice")[0].click();
    await vi.advanceTimersByTimeAsync(10);
    document.querySelectorAll<HTMLButtonElement>(".arena-card")[0].click();
    await vi.advanceTimersByTimeAsync(10);
    document.querySelectorAll<HTMLButtonElement>(".team-pick .team-card")[0].click();
    await vi.advanceTimersByTimeAsync(2000);
    // Partway through, mid-battle: Exit pauses it and shows the Resume bar on campus.
    const healthBefore = document.querySelector(".battle-slot-bot .hp-text")?.textContent;
    expect(document.querySelector(".battle-exit-button")?.textContent).toBe("Exit");
    document.querySelector<HTMLButtonElement>(".battle-exit-button")?.click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(document.querySelector(".battle-dimension")?.classList.contains("is-paused")).toBe(true);
    expect(document.body.classList.contains("in-battle")).toBe(false);
    expect(document.querySelector(".paused-battle-text")?.textContent).toBe("Battle vs. Trainer Jordan paused");

    // Resume: the same battle, as it was, with its moves ready.
    [...document.querySelectorAll<HTMLButtonElement>(".paused-battle-bar button")].find((each) => each.textContent === "Resume battle")?.click();
    await vi.advanceTimersByTimeAsync(2000);
    expect(document.querySelector(".paused-battle-bar")).toBeNull();
    expect(document.querySelector(".battle-dimension")?.classList.contains("is-paused")).toBe(false);
    expect(document.body.classList.contains("in-battle")).toBe(true);
    expect(document.querySelector(".battle-slot-bot .hp-text")?.textContent).toBe(healthBefore);
    expect(document.querySelector(".battle-choice:not(:disabled)")).not.toBeNull();

    // Exit again, then End battle: back to campus for good, with no winner.
    document.querySelector<HTMLButtonElement>(".battle-exit-button")?.click();
    await vi.advanceTimersByTimeAsync(2000);
    document.querySelector<HTMLButtonElement>(".paused-battle-end")?.click();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(battle).resolves.toBe("left");
    expect(document.querySelector(".paused-battle-bar")).toBeNull();
    expect(document.querySelector(".battle-dimension")).toBeNull();
    expect(document.body.classList.contains("in-battle")).toBe(false);
    expect(finished).toBe(false);
  });
});
