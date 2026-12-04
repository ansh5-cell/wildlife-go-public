// @vitest-environment jsdom
import { Scene } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import type { Explorer3d } from "../src/explorer3d";
import { CAMPUS_MOVES, createPlayerAnimal, moveOffset } from "../src/playerAnimal";
import { createSavedGame } from "../src/savedGame";
import type { World3d } from "../src/world3d";

const world = { scene: new Scene(), onFrame: () => () => {}, objectScale: () => 1 } as unknown as World3d;
const explorer = { setVisible: () => {} } as unknown as Explorer3d;
const pressKey = (code: string) => document.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true }));

describe("playing as an animal", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("asks you to catch one first if you haven't caught any", () => {
    createPlayerAnimal({ world, game: createSavedGame(), explorer, onSwitch: () => {} });
    pressKey("KeyQ");
    expect(document.querySelector(".animal-picker")).toBeNull();
    expect(document.body.textContent).toContain("Catch an animal first");
  });

  it("opens a list of the animals you caught when you press Q the first time", () => {
    const game = createSavedGame();
    for (const name of ["Red Fox", "Lion"]) {
      const animal = ANIMALS.find((each) => each.name === name);
      game.addCaught({ spawnId: name, taxonId: animal?.taxonId ?? 0, name, caughtAt: "2026-11-01T10:00:00Z" });
    }
    createPlayerAnimal({ world, game, explorer, onSwitch: () => {} });
    expect(document.querySelector(".play-animal-button")?.textContent).toBe("Animal (Q)");
    // The Attack button only shows while you're an animal.
    expect(document.querySelector<HTMLButtonElement>(".animal-attack-button")?.hidden).toBe(true);
    pressKey("KeyQ");
    const names = [...document.querySelectorAll(".animal-picker .team-card-name")].map((name) => name.textContent);
    expect(names.sort()).toEqual(["Lion", "Red Fox"]);
  });

  it("does each fun move and ends right back where it started", () => {
    for (const move of CAMPUS_MOVES) {
      const end = moveOffset(move, 1, 1);
      expect(Math.abs(end.forward), move).toBeLessThan(0.01);
      expect(Math.abs(end.up), move).toBeLessThan(0.01);
    }
    expect(moveOffset("pounce", 0.5, 1).up).toBeGreaterThan(1);
    expect(moveOffset("charge", 0.5, 1).forward).toBeGreaterThan(2);
    expect(moveOffset("spin", 1, 1).spin).toBe(1);
  });
});
