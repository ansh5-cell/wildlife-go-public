import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { battleAnimal } from "../src/battleData";
import { moveStyle, styledMoveNames } from "../src/battleMoves";

describe("how moves are acted out", () => {
  it("gives every move any animal can use its own way of fighting", () => {
    const styled = new Set(styledMoveNames());
    for (const animal of ANIMALS) {
      for (const move of battleAnimal(animal).moves) {
        expect(styled.has(move.name), move.name).toBe(true);
      }
    }
  });

  it("has close-up moves hit physically and ranged moves fire from where the animal stands", () => {
    expect(moveStyle("Bite", "Dark")).toEqual({ kind: "contact", style: "bite" });
    expect(moveStyle("Stampede", "Normal")).toEqual({ kind: "contact", style: "charge" });
    expect(moveStyle("Mega Stomp", "Normal")).toEqual({ kind: "contact", style: "slam" });
    expect(moveStyle("Shadow Ambush", "Dark")).toEqual({ kind: "contact", style: "ambush" });
    expect(moveStyle("Blaze Burst", "Fire")).toEqual({ kind: "shot", style: "projectile" });
    expect(moveStyle("Static Zap", "Electric")).toEqual({ kind: "shot", style: "beam" });
    expect(moveStyle("Thunder Jolt", "Electric")).toEqual({ kind: "shot", style: "sky" });
    expect(moveStyle("Mind Crush", "Psychic")).toEqual({ kind: "shot", style: "lift" });
  });
});
