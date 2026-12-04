import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { canApex, canUseMove, MAX_V_HIT_SHARE, playTurn, startTeamBattle, type TeamMember } from "../src/battle";
import { battleAnimal, MAX_HP, typesOf } from "../src/battleData";
import { earnedCrystals, earnedStones, GROW_AT, type Stage, WINS_PER_STONE } from "../src/growth";
import { createSavedGame } from "../src/savedGame";
import { trainersNear } from "../src/trainerBots";

const animal = (name: string) => ANIMALS.find((candidate) => candidate.name === name) ?? ANIMALS[0];
const member = (name: string, stage: Stage, extras: Partial<TeamMember> = {}): TeamMember => ({
  animal: animal(name),
  stage,
  growth: stage === "adult" ? null : 0,
  apexStone: false,
  vCrystal: false,
  bond: 0,
  ...extras,
});
const sureHit = () => 0.5;
const QUAD: [number, number] = [-88.2272, 40.1074];

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

describe("growing up", () => {
  it("gives babies fewer moves than kids, and kids fewer than adults", () => {
    const moves = (stage: Stage) => battleAnimal(animal("Red Fox"), { stage }).moves.filter((move) => !move.oncePerBattle).length;
    expect([moves("baby"), moves("kid"), moves("adult")]).toEqual([3, 4, 5]);
  });

  it("grows a kid into a teen and then an adult in the middle of one battle, learning a move each time", () => {
    let state = startTeamBattle([member("Red Fox", "baby")], [member("Moose", "adult")], 1, { player: 0, bot: 0 }, null, { player: false, bot: false });
    state.bot.fighters[0].hp = 99_999;
    state.player.fighters[0].hp = 99_999;
    const knewBefore = state.player.fighters[0].battler.moves.length;
    const grewTexts: string[] = [];
    for (let turn = 0; turn < GROW_AT.baby + GROW_AT.kid; turn++) {
      const { state: next, events } = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, sureHit);
      state = next;
      grewTexts.push(...events.filter((event) => event.grew?.side === "player").map((event) => event.text));
      if (turn === GROW_AT.baby - 1) {
        expect(state.player.fighters[0].battler.stage).toBe("kid");
        expect(state.player.fighters[0].battler.moves.length).toBe(knewBefore + 1);
      }
    }
    expect(state.player.fighters[0].battler.stage).toBe("adult");
    expect(grewTexts[0]).toMatch(/grew into a teen! It learned .+!/);
    expect(grewTexts[1]).toMatch(/grew into an adult!/);
    // Fast enough to see in a battle or two: about 10 moves from kid to adult.
    expect(GROW_AT.baby + GROW_AT.kid).toBeLessThanOrEqual(10);
    // The trainer's grown animal doesn't grow.
    expect(state.bot.fighters[0].growth).toBeUndefined();
  });
});

describe("Apex Evolution", () => {
  it("needs the animal's Apex Stone, and works once per battle", () => {
    const without = startTeamBattle([member("Red Fox", "adult")], [member("Moose", "adult")], 1, { player: 0, bot: 0 }, null, { player: false, bot: false });
    expect(canApex(without.player)).toBe(false);

    const state = startTeamBattle([member("Red Fox", "adult", { apexStone: true })], [member("Moose", "adult")], 1, { player: 0, bot: 0 }, null, { player: false, bot: false });
    state.bot.fighters[0].hp = 99_999;
    expect(canApex(state.player)).toBe(true);
    const before = state.player.fighters[0].battler;
    const { state: after, events } = playTurn(state, { kind: "move", move: 0, apex: true }, { kind: "move", move: 0 }, sureHit);
    const apex = after.player.fighters[0].battler;
    expect(events.some((event) => event.apexed === "player")).toBe(true);
    expect(apex.apex).toBe(true);
    expect(apex.speed).toBeGreaterThan(before.speed);
    expect(apex.types).toHaveLength(3);
    expect(canApex(after.player)).toBe(false);
  });
});

describe("V moves", () => {
  it("are only there with a V Crystal, work once per battle, and hit harder but never half an animal's health", () => {
    const plain = battleAnimal(animal("Red Fox"));
    expect(plain.moves.some((move) => move.vMove)).toBe(false);
    const state = startTeamBattle([member("Red Fox", "adult", { vCrystal: true })], [member("Moose", "adult")], 1, { player: 0, bot: 0 }, null, { player: true, bot: false });
    const vIndex = state.player.fighters[0].battler.moves.findIndex((move) => move.vMove);
    expect(vIndex).toBeGreaterThan(-1);
    expect(canUseMove(state.player, vIndex)).toBe(true);
    state.player.fighters[0].battler = { ...state.player.fighters[0].battler, speed: 999 };
    const { state: after } = playTurn(state, { kind: "move", move: vIndex }, { kind: "move", move: 0 }, () => 0.99);
    const damage = MAX_HP - after.bot.fighters[0].hp;
    expect(damage).toBeGreaterThan(MAX_HP * 0.3);
    expect(damage).toBeLessThanOrEqual(MAX_HP * MAX_V_HIT_SHARE);
    expect(canUseMove(after.player, vIndex)).toBe(false);
  });

  it("rests for 2 battles after being used, so it's once every 3 battles", () => {
    const game = createSavedGame(memoryStorage());
    expect(game.isVReady()).toBe(true);
    game.finishBattle(true);
    const readyEachBattle: boolean[] = [];
    for (let battle = 0; battle < 3; battle++) {
      readyEachBattle.push(game.isVReady());
      game.finishBattle(false);
    }
    expect(readyEachBattle).toEqual([false, false, true]);
  });
});

describe("type trainers and their rewards", () => {
  it("earns an Apex Stone every 3 wins and a V Crystal every 5, given to the animal the player picks", () => {
    const game = createSavedGame(memoryStorage());
    for (let win = 0; win < WINS_PER_STONE; win++) {
      game.addTypeWin("Fire");
    }
    expect(earnedStones(game.typeRecord("Fire"))).toBe(1);
    expect(earnedCrystals(game.typeRecord("Fire"))).toBe(0);
    game.giveApexStone("Fire", 123);
    expect(game.hasApexStone(123)).toBe(true);
    expect(earnedStones(game.typeRecord("Fire"))).toBe(0);
    game.addTypeWin("Fire");
    game.addTypeWin("Fire");
    expect(earnedCrystals(game.typeRecord("Fire"))).toBe(1);
  });

  it("puts type trainers on campus whose teams lead with their type", () => {
    const trainers = Array.from({ length: 12 }, (_, hour) => trainersNear(QUAD, hour * 3_600_000, () => true)).flat();
    const typed = trainers.filter((trainer) => trainer.type !== null);
    expect(typed.length).toBeGreaterThan(0);
    expect(typed.length).toBeLessThan(trainers.length);
    for (const trainer of typed) {
      expect(typesOf(trainer.team[0])).toContain(trainer.type);
      expect(trainer.stages.every((stage) => stage === "adult")).toBe(true);
    }
  });
});
