import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { MAX_HIT_SHARE, MAX_V_HIT_SHARE, placeBattleground, playTurn, startTeamBattle, type TeamMember } from "../src/battle";
import { MAX_HP } from "../src/battleData";
import { BATTLEGROUNDS, CHAOS_DAMAGE, OBJECTS_PER_SIDE, pickBattleground } from "../src/battlegrounds";

const member = (name: string): TeamMember => ({ animal: ANIMALS.find((each) => each.name === name) ?? ANIMALS[0], stage: "adult", growth: null, apexStone: false, vCrystal: false, bond: 0 });

// Dice that roll the given numbers in turn, over and over.
const rolls = (...numbers: number[]) => {
  let next = 0;
  return () => numbers[next++ % numbers.length];
};

function battle(battleground?: string) {
  const state = startTeamBattle([member("Lion")], [member("Moose")], 1, { player: 0, bot: 0 }, null, { player: false, bot: false });
  if (battleground !== undefined) {
    placeBattleground(state, battleground as never);
  }
  state.player.fighters[0].battler = { ...state.player.fighters[0].battler, speed: 999 };
  return state;
}

describe("real-life battlegrounds", () => {
  it("has 6 places, each named, picked at random but the same for the same match", () => {
    expect(BATTLEGROUNDS).toHaveLength(6);
    expect(new Set(BATTLEGROUNDS.map((ground) => ground.name)).size).toBe(6);
    expect(pickBattleground(42)).toBe(pickBattleground(42));
    expect(new Set(Array.from({ length: 40 }, (_, seed) => pickBattleground(seed))).size).toBeGreaterThan(3);
  });

  it("stands objects beside each animal from the start", () => {
    const state = battle("forest");
    expect(state.player.objectsStanding).toBe(OBJECTS_PER_SIDE);
    expect(state.bot.objectsStanding).toBe(OBJECTS_PER_SIDE);
  });

  it("never knocks anything over in a stadium or ordinary battle", () => {
    const { events } = playTurn(battle(), { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01));
    expect(events.some((event) => event.chaos !== undefined)).toBe(false);
  });

  it("lets an attack's crossfire hit a tree beside its target, which crashes onto the target for a little extra damage", () => {
    // Low rolls: the attack lands, its crossfire hits a tree, and the tree falls on the target.
    const { state, events } = playTurn(battle("forest"), { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01));
    const crash = events.find((event) => event.chaos?.kind === "crash" && event.chaos.side === "bot");
    expect(crash?.text).toMatch(/stray .+ hit a tree.+crashing down on the opponent's Moose/i);
    expect(crash?.chaos?.object).toBe(0);
    const hit = events.find((event) => event.hitSide === "bot" && event.chaos === undefined);
    expect((hit?.hpAfter ?? 0) - state.bot.fighters[0].hp).toBe(CHAOS_DAMAGE);
    expect(state.bot.objectsStanding).toBe(OBJECTS_PER_SIDE - 1);
  });

  it("lets a miss's crossfire knock an object over too, more often than a hit does", () => {
    // The miss roll (1 is past every move's accuracy), then the crossfire roll: 0.3 is under the
    // miss chance but over the hit chance.
    const missed = playTurn(battle("city"), { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(1, 0.3, 0.01));
    expect(missed.events.some((event) => event.chaos?.side === "bot")).toBe(true);
    const hit = playTurn(battle("city"), { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01, 0.5, 0.3, 0.01));
    expect(hit.events.some((event) => event.chaos?.side === "bot")).toBe(false);
  });

  it("can drop an object in front of the target instead, blocking the next attack on it once", () => {
    const { state, events } = playTurn(battle("mountain"), { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01, 0.01, 0.01, 0.99));
    expect(events.some((event) => event.chaos?.kind === "cover" && event.chaos.side === "bot")).toBe(true);
    const hpBefore = state.bot.fighters[0].hp;
    const next = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.5));
    expect(next.state.bot.fighters[0].hp).toBe(hpBefore);
    expect(next.events.some((event) => event.chaos?.kind === "blocked")).toBe(true);
    const after = playTurn(next.state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.5));
    expect(after.state.bot.fighters[0].hp).toBeLessThan(hpBefore);
  });

  it("stops once every object beside an animal has fallen", () => {
    let state = battle("desert");
    for (let turn = 0; turn < 6; turn++) {
      state.bot.fighters[0].hp = MAX_HP;
      state.player.fighters[0].hp = MAX_HP;
      state = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01)).state;
    }
    expect(state.bot.objectsStanding).toBe(0);
    const { events } = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, rolls(0.01));
    expect(events.some((event) => event.chaos?.side === "bot")).toBe(false);
  });

  it("keeps the extra small, so even a V move, a hard hit, and two crashes can't knock out a full-health animal", () => {
    expect(Math.floor(MAX_HP * MAX_V_HIT_SHARE) + Math.round(MAX_HP * MAX_HIT_SHARE) + 2 * CHAOS_DAMAGE).toBeLessThan(MAX_HP);
  });
});
