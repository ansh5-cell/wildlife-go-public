import { describe, expect, it } from "vitest";
import { campusSurpriseFor, campusTeamFor, gymTeamFor, rungFor, TOP_BADGES } from "../src/difficulty";
import { OUTDOOR_ANIMALS } from "../src/animals";
import { typesOf } from "../src/battleData";
import { GYM_LEADERS } from "../src/gyms";

const RARITY = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
const STAGE = { baby: 0, kid: 1, adult: 2 };

describe("the difficulty ladder", () => {
  it("starts every Gym Leader easy and ends them at their toughest", () => {
    for (const gym of GYM_LEADERS) {
      const first = gymTeamFor(gym.type, 0);
      const last = gymTeamFor(gym.type, TOP_BADGES);
      expect(first.every((member) => member.stage === "baby" && !member.apexStone && !member.vCrystal), gym.type).toBe(true);
      expect(last.every((member) => member.stage === "adult"), gym.type).toBe(true);
      expect(last[0].apexStone && last[0].vCrystal, gym.type).toBe(true);
      expect([...first, ...last].every((member) => typesOf(member.animal).includes(gym.type)), gym.type).toBe(true);
    }
    expect(rungFor(0).surprise).toBeGreaterThan(rungFor(TOP_BADGES).surprise);
    expect(rungFor(0).stadium).toBeLessThan(rungFor(TOP_BADGES).stadium);
    expect(rungFor(TOP_BADGES).stadium).toBe(1);
  });

  it("never gets easier with another badge", () => {
    for (const gym of GYM_LEADERS) {
      for (let badges = 1; badges <= TOP_BADGES; badges++) {
        const before = gymTeamFor(gym.type, badges - 1);
        const after = gymTeamFor(gym.type, badges);
        const strength = (team: typeof before) => team.reduce((sum, member) => sum + RARITY.indexOf(member.animal.rarity.name) + STAGE[member.stage], 0);
        expect(strength(after), `${gym.type} at ${badges} badges`).toBeGreaterThanOrEqual(strength(before));
      }
      expect(rungFor(TOP_BADGES).surprise).toBeLessThanOrEqual(rungFor(0).surprise);
    }
  });

  it("toughens campus trainers too, a few badges behind the gyms", () => {
    const team = OUTDOOR_ANIMALS.slice(0, 3);
    expect(campusTeamFor(team, 0).every((member) => member.stage === "baby")).toBe(true);
    expect(campusTeamFor(team, TOP_BADGES).every((member) => member.stage === "adult")).toBe(true);
    expect(campusTeamFor(team, TOP_BADGES).some((member) => member.vCrystal)).toBe(false);
    expect(campusSurpriseFor(8)).toBeGreaterThan(rungFor(8).surprise);
  });
});
