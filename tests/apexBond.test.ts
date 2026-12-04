import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { canApex, expectedDamage, playTurn, startTeamBattle, type TeamMember } from "../src/battle";
import { battleAnimal, TYPES } from "../src/battleData";
import { moveStyle, styledMoveNames } from "../src/battleMoves";
import { apexPower, apexSize, apexToughness, heartsFor } from "../src/growth";
import { createSavedGame } from "../src/savedGame";

const animal = (name: string) => ANIMALS.find((candidate) => candidate.name === name) ?? ANIMALS[0];
const member = (name: string, extras: Partial<TeamMember> = {}): TeamMember => ({ animal: animal(name), stage: "adult", growth: null, apexStone: false, vCrystal: false, bond: 0, ...extras });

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

describe("the bond", () => {
  it("earns a heart every 10 moves, up to 5", () => {
    expect([0, 9, 10, 49, 50, 500].map(heartsFor)).toEqual([0, 0, 1, 4, 5, 5]);
  });

  it("makes a stronger Apex form the stronger it is", () => {
    expect(apexPower(0)).toBeCloseTo(1.1);
    expect(apexPower(5)).toBeCloseTo(1.35);
    expect(apexToughness(5)).toBeLessThan(apexToughness(0));
    expect(apexSize(5)).toBeGreaterThan(apexSize(0));
    const moose = battleAnimal(animal("Moose"));
    const weak = battleAnimal(animal("Lion"), { apex: true, bond: 0 });
    const strong = battleAnimal(animal("Lion"), { apex: true, bond: 5 });
    const plainMove = weak.moves.findIndex((move) => move.power === 100);
    expect(expectedDamage(strong, plainMove, moose)).toBeGreaterThan(expectedDamage(weak, plainMove, moose));
  });

  it("is saved per animal and survives a reload", () => {
    const storage = memoryStorage();
    createSavedGame(storage).addBond(42, 23);
    const game = createSavedGame(storage);
    expect(game.bondPoints(42)).toBe(23);
    expect(game.bondPoints(7)).toBe(0);
  });
});

describe("the Apex form", () => {
  it("always has exactly 3 different types, keeping the animal's own", () => {
    for (const each of ANIMALS) {
      const normal = battleAnimal(each);
      const apex = battleAnimal(each, { apex: true });
      expect(new Set(apex.types).size).toBe(3);
      expect(normal.types.every((type) => apex.types.includes(type))).toBe(true);
      expect(apex.types.every((type) => TYPES.includes(type))).toBe(true);
    }
  });

  // Found by the battle balance simulator (2026-11-10): two Apex Opossums or Geckos were both
  // Normal/Ghost/Fighting and couldn't hurt each other, so their battle never ended.
  it("never leaves two animals, Apex or not, unable to hurt each other", () => {
    const forms = ANIMALS.flatMap((each) => [battleAnimal(each), battleAnimal(each, { apex: true, bond: 5, vMove: true })]);
    const harmless = (attacker: (typeof forms)[number], defender: (typeof forms)[number]) => attacker.moves.every((_, index) => expectedDamage(attacker, index, defender) === 0);
    const stuck = forms.flatMap((first, index) => forms.slice(index).filter((second) => harmless(first, second) && harmless(second, first)).map((second) => `${first.animal.name} vs ${second.animal.name}`));
    expect(stuck).toEqual([]);
  });

  it("lets two Apex Opossums finish their battle", () => {
    const opossum = member("Virginia Opossum", { apexStone: true, bond: 5 });
    let state = startTeamBattle([opossum], [{ ...opossum }], 1, { player: 0, bot: 0 }, null, { player: false, bot: false });
    state = playTurn(state, { kind: "move", move: 0, apex: true }, { kind: "move", move: 0, apex: true }, () => 0.5).state;
    expect(battleAnimal(animal("Virginia Opossum"), { apex: true }).types).not.toContain("Fighting");
    for (let turn = 0; turn < 60 && state.winner === null; turn++) {
      const best = (side: "player" | "bot") => state[side].fighters[0].battler.moves.reduce((top, _, index, moves) => (expectedDamage(state[side].fighters[0].battler, index, state[side === "player" ? "bot" : "player"].fighters[0].battler) > expectedDamage(state[side].fighters[0].battler, top, state[side === "player" ? "bot" : "player"].fighters[0].battler) && !moves[index].oncePerBattle ? index : top), 0);
      state = playTurn(state, { kind: "move", move: best("player") }, { kind: "move", move: best("bot") }, () => 0.5).state;
    }
    expect(state.winner).not.toBeNull();
  });

  it("swaps every ordinary move for a stronger Apex move of its 3 types, whatever its stage", () => {
    for (const stage of ["baby", "kid", "adult"] as const) {
      const normal = battleAnimal(animal("Lion"), { stage });
      const apex = battleAnimal(animal("Lion"), { stage, apex: true });
      const ordinary = apex.moves.filter((move) => !move.oncePerBattle && !move.vMove);
      expect(ordinary).toHaveLength(5);
      expect(ordinary.every((move) => move.name.startsWith("Apex "))).toBe(true);
      expect(new Set(ordinary.map((move) => move.type))).toEqual(new Set(apex.types));
      const strongestNormal = Math.max(...normal.moves.filter((move) => !move.oncePerBattle).map((move) => move.power));
      expect(Math.min(...ordinary.map((move) => move.power))).toBeGreaterThan(strongestNormal);
    }
  });

  it("acts out each Apex move the way its ordinary version is acted out", () => {
    const blaze = styledMoveNames().find((name) => name === "Blaze Burst") ?? "";
    expect(moveStyle(`Apex ${blaze}`, "Fire")).toEqual(moveStyle(blaze, "Fire"));
  });

  it("uses the chosen Apex move in the same turn, and lasts until the animal faints, then it's out of Apex for good", () => {
    const start = startTeamBattle([member("Lion", { apexStone: true, bond: 3 }), member("Tiger", { apexStone: true })], [member("Moose")], 2, { player: 0, bot: 0 }, null, { player: false, bot: false });
    start.bot.fighters[0].hp = 99_999;
    const { state, events } = playTurn(start, { kind: "move", move: 0, apex: true }, { kind: "move", move: 0 }, () => 0.5);
    const apex = state.player.fighters[0].battler;
    expect(apex.apex).toBe(true);
    expect(apex.bond).toBe(3);
    expect(events.find((event) => event.usedBy === "player")?.moveName).toBe(apex.moves[0].name);
    expect(events.find((event) => event.apexed === "player")?.text).toContain("Heartstone");
    // Only one Apex Evolution per battle, even for another animal with its own stone.
    state.player.active = 1;
    expect(canApex(state.player)).toBe(false);
  });
});
