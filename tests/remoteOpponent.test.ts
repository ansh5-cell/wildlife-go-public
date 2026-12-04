import { describe, expect, it } from "vitest";
import { type Animal, ANIMALS } from "../src/animals";
import { startBattle, type TeamMember } from "../src/battle";
import { battleAnimal } from "../src/battleData";
import { DEFAULT_LOOK } from "../src/characterLook";
import type { Stage } from "../src/growth";
import type { BattleMessage } from "../src/onlineProtocol";
import { BattleInbox, checkedAction, remoteOpponent } from "../src/remoteOpponent";

// Two players' games, joined so each one's messages arrive in the other's inbox.
function twoGames() {
  const inboxes = { first: new BattleInbox(), second: new BattleInbox() };
  const make = (isFirst: boolean) =>
    remoteOpponent({
      name: isFirst ? "Sam" : "Ansh",
      look: DEFAULT_LOOK,
      isFirst,
      seed: 1234,
      inbox: isFirst ? inboxes.first : inboxes.second,
      send: (message: BattleMessage) => (isFirst ? inboxes.second : inboxes.first).receive(message),
      onFinish: () => {},
    });
  return { first: make(true), second: make(false), inboxes };
}

describe("battles between two players", () => {
  it("lets the player who said yes first pick the size and arena, and the other game follows", async () => {
    const { first, second } = twoGames();
    const [pickedSize, heardSize] = await Promise.all([first.settleSize(async () => 3), second.settleSize(async () => 6)]);
    expect([pickedSize, heardSize]).toEqual([3, 3]);
    const [pickedArena, heardArena] = await Promise.all([first.settleArena(async () => "Ice"), second.settleArena(async () => "Fire")]);
    expect([pickedArena, heardArena]).toEqual(["Ice", "Ice"]);
  });

  it("swaps teams and each turn's moves, and rolls the same dice in both games", async () => {
    const { first, second } = twoGames();
    const member = (animal: Animal, stage: Stage, apexStone = false): TeamMember => ({ animal, stage, growth: stage === "adult" ? null : 3, apexStone, vCrystal: false, bond: stage === "adult" ? 2 : 0 });
    const firstAnimals = ANIMALS.slice(0, 3);
    const secondAnimals = ANIMALS.slice(10, 13);
    const firstTeam = firstAnimals.map((animal) => member(animal, "baby", true));
    const secondTeam = secondAnimals.map((animal) => member(animal, "adult"));
    const [metByFirst, metBySecond] = await Promise.all([first.meet(2, firstTeam, 1, true), second.meet(2, secondTeam, 2, false)]);
    expect(metByFirst.theirs).toEqual(secondTeam);
    expect(metByFirst.theirFirst).toBe(2);
    expect(metByFirst.theirVReady).toBe(false);
    // Stages, growth, and stones arrive too, so both games build the same battle.
    expect(metBySecond.theirs).toEqual(firstTeam);
    expect(metBySecond.theirVReady).toBe(true);
    const state = startBattle(firstAnimals.map((animal) => battleAnimal(animal)), secondAnimals.map((animal) => battleAnimal(animal)), 2, 1, 2, "Normal");
    const [secondsMove, firstsMove] = await Promise.all([first.exchange(0, state, { kind: "move", move: 2 }), second.exchange(0, state, { kind: "move", move: 1 })]);
    expect(secondsMove).toEqual({ kind: "move", move: 1 });
    expect(firstsMove).toEqual({ kind: "move", move: 2 });
    const firstDice = first.random(4);
    const secondDice = second.random(4);
    expect([firstDice(), firstDice()]).toEqual([secondDice(), secondDice()]);
  });

  it("ends the battle if the other player leaves while this game is waiting", async () => {
    const { second, inboxes } = twoGames();
    const waiting = second.settleSize(async () => 1);
    inboxes.second.opponentLeft();
    await expect(waiting).rejects.toThrow();
  });

  it("turns a move the other game couldn't really make into an ordinary one", () => {
    const state = startBattle(ANIMALS.slice(0, 2).map((animal) => battleAnimal(animal)), ANIMALS.slice(5, 7).map((animal) => battleAnimal(animal)), 2, 0, 0, "Normal");
    expect(checkedAction({ kind: "move", move: 99 }, state, "bot")).toEqual({ kind: "move", move: 0 });
    expect(checkedAction({ kind: "switch", to: 0 }, state, "bot")).toEqual({ kind: "move", move: 0 });
    expect(checkedAction({ kind: "switch", to: 1 }, state, "bot")).toEqual({ kind: "switch", to: 1 });
  });
});
