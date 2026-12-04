import { describe, expect, it } from "vitest";
import { arenaTypes } from "../src/battleArenas";
import { TYPES } from "../src/battleData";
import { ARENA_DESCRIPTIONS } from "../src/battleScreen";

describe("battle arenas", () => {
  it("has an arena, with a description for its card, for every type", () => {
    expect([...arenaTypes()].sort()).toEqual([...TYPES].sort());
    for (const type of TYPES) {
      expect(ARENA_DESCRIPTIONS[type].length).toBeGreaterThan(10);
    }
  });
});
