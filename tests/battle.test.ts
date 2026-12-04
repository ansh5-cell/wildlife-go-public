import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { activeFighter, ARENA_MOVE_BOOST, ARENA_TOUGHNESS, canUse, canUseMove, expectedDamage, chooseBotAction, faintedCount, MAX_HIT_SHARE, needsReplacement, playTurn, sendOut, startBattle, usableFighters } from "../src/battle";
import { battleAnimal, type BattleType, effectiveness, MAX_HP, TYPES, typesOf } from "../src/battleData";

const animal = (name: string) => {
  const found = ANIMALS.find((candidate) => candidate.name === name);
  if (found === undefined) {
    throw new Error(`${name} is not in the game`);
  }
  return battleAnimal(found);
};
// Always hits, with full damage, and the player wins speed ties.
const sureHit = () => 0;

describe("animal types and moves", () => {
  it("gives every animal one or two real types", () => {
    for (const each of ANIMALS) {
      const types = typesOf(each);
      expect(types.length).toBeGreaterThanOrEqual(1);
      expect(types.length).toBeLessThanOrEqual(2);
      expect(types.every((type) => TYPES.includes(type))).toBe(true);
    }
    expect(typesOf(ANIMALS.find((each) => each.name === "Lion") ?? ANIMALS[0])).toEqual(["Normal", "Fighting"]);
    expect(typesOf(ANIMALS.find((each) => each.name === "Polar Bear") ?? ANIMALS[0])).toEqual(["Ice", "Fighting"]);
  });

  it("gives every animal 5 different moves (3 of its types and 2 of its own) plus a super move", () => {
    for (const each of ANIMALS) {
      const fighter = battleAnimal(each);
      expect(fighter.moves).toHaveLength(6);
      expect(new Set(fighter.moves.map((move) => move.name)).size).toBe(6);
      expect(fighter.moves.slice(0, 3).every((move) => fighter.types.includes(move.type))).toBe(true);
    }
  });

  it("makes every animal's super move its own type, and far stronger than any of its other moves", () => {
    for (const each of ANIMALS) {
      const fighter = battleAnimal(each);
      const special = fighter.moves.filter((move) => move.oncePerBattle);
      expect(special, each.name).toHaveLength(1);
      expect(special[0].type).toBe(fighter.types[0]);
      const strongestOther = Math.max(...fighter.moves.filter((move) => !move.oncePerBattle).map((move) => move.power));
      expect(special[0].power).toBeGreaterThanOrEqual(strongestOther * 1.5);
    }
  });

  it("knows which types beat which", () => {
    expect(effectiveness("Water", ["Fire"])).toBe(2);
    expect(effectiveness("Electric", ["Ground"])).toBe(0);
    expect(effectiveness("Ice", ["Grass", "Flying"])).toBe(4);
    expect(effectiveness("Fire", ["Water", "Rock"])).toBe(0.25);
    expect(effectiveness("Normal", ["Fighting"])).toBe(1);
  });
});

describe("battles", () => {
  it("starts with everyone at full health and the first picks out front", () => {
    const state = startBattle([animal("Lion"), animal("Mallard"), animal("Koala")], [animal("Tiger"), animal("Orca"), animal("Emu")], 3);
    expect(activeFighter(state.player).battler.animal.name).toBe("Lion");
    expect(activeFighter(state.bot).battler.animal.name).toBe("Tiger");
    expect([...state.player.fighters, ...state.bot.fighters].every((fighter) => fighter.hp === MAX_HP)).toBe(true);
  });

  it("lets the faster animal attack first, and type matchups change the damage", () => {
    const water = animal("Largemouth Bass");
    const fire = animal("Red Panda");
    const state = startBattle([water, water, water], [fire, fire, fire], 3);
    const waterMove = water.moves.findIndex((move) => move.type === "Water");
    const { state: after, events } = playTurn(state, { kind: "move", move: waterMove }, { kind: "move", move: 0 }, sureHit);
    const fasterName = (water.speed >= fire.speed ? "Your Largemouth Bass" : "The opponent's Red Panda");
    expect(events[0].text.startsWith(fasterName)).toBe(true);
    expect(events.some((event) => event.text === "It's super effective!")).toBe(true);
    expect(activeFighter(after.bot).hp).toBeLessThan(MAX_HP);
  });

  it("switches before anyone attacks", () => {
    const state = startBattle([animal("Lion"), animal("Koala"), animal("Emu")], [animal("Tiger"), animal("Orca"), animal("Emu")], 3);
    const { state: after, events } = playTurn(state, { kind: "switch", to: 1 }, { kind: "move", move: 0 }, sureHit);
    expect(events[0].text).toBe("You sent out Koala!");
    expect(activeFighter(after.player).battler.animal.name).toBe("Koala");
    expect(after.player.fighters[0].hp).toBe(MAX_HP);
  });

  it("asks the player for a new animal when theirs faints, and sends out the bot's next one automatically", () => {
    let state = startBattle([animal("House Mouse"), animal("Koala"), animal("Emu")], [animal("Tiger"), animal("Orca"), animal("Emu")], 3);
    state.player.fighters[0].hp = 1;
    state.bot.fighters[0].hp = 1;
    const { state: after } = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, sureHit);
    const someoneFainted = after.player.fighters[0].hp === 0 || after.bot.fighters[0].hp === 0;
    expect(someoneFainted).toBe(true);
    if (after.bot.fighters[0].hp === 0) {
      expect(after.bot.active).toBe(1);
    }
    if (after.player.fighters[0].hp === 0) {
      expect(needsReplacement(after)).toBe(true);
      state = sendOut(after, 2);
      expect(activeFighter(state.player).battler.animal.name).toBe("Emu");
    }
  });

  it("ends when one side has no animals left", () => {
    const state = startBattle([animal("Lion"), animal("Koala"), animal("Emu")], [animal("Tiger"), animal("Orca"), animal("Emu")], 3);
    state.bot.fighters.forEach((fighter, index) => (fighter.hp = index === 0 ? 1 : 0));
    const lionMove = state.player.fighters[0].battler.moves.findIndex((move) => move.power > 0);
    // Make sure the lion moves first by giving it the edge.
    state.player.fighters[0].battler = { ...state.player.fighters[0].battler, speed: 999 };
    const { state: after } = playTurn(state, { kind: "move", move: lionMove }, { kind: "move", move: 0 }, sureHit);
    expect(after.winner).toBe("player");
  });

  it("lets the player lead with any of their animals and choose any other next, up to the battle's size", () => {
    const mine = ["Lion", "Koala", "Emu", "Mallard", "Orca"].map(animal);
    let state = startBattle(mine, [animal("Tiger"), animal("Orca")], 2, 3);
    expect(activeFighter(state.player).battler.animal.name).toBe("Mallard");
    // The bot brings exactly as many as the size.
    expect(state.bot.fighters).toHaveLength(2);
    state.player.fighters[3].hp = 0;
    expect(needsReplacement(state)).toBe(true);
    // Any of the other four can come next...
    expect(usableFighters(state.player)).toEqual([0, 1, 2, 4]);
    state = sendOut(state, 4);
    expect(activeFighter(state.player).battler.animal.name).toBe("Orca");
    // ...but that was the second of two, so no one else can come out.
    expect(canUse(state.player, 0)).toBe(false);
    expect(usableFighters(state.player)).toEqual([4]);
  });

  it("ends a 2v2 once two of a side's animals faint, even with more back home", () => {
    const state = startBattle(["House Mouse", "Koala", "Emu", "Lion"].map(animal), [animal("Tiger"), animal("Orca")], 2);
    state.player.used = [0, 1];
    state.player.fighters[0].hp = 0;
    state.player.fighters[1].hp = 1;
    state.player.active = 1;
    const { state: after } = playTurn(state, { kind: "move", move: 0 }, { kind: "move", move: 0 }, sureHit);
    if (after.player.fighters[1].hp === 0) {
      expect(faintedCount(after.player)).toBe(2);
      expect(after.winner).toBe("bot");
    }
  });

  it("keeps battle sizes between 1v1 and 6v6", () => {
    const team = ["Lion", "Koala", "Emu", "Mallard", "Orca", "Tiger", "Moose"].map(animal);
    expect(startBattle(team, team, 0).player.limit).toBe(1);
    expect(startBattle(team, team, 9).bot.limit).toBe(6);
  });

  it("lets each team use one super move per battle, for the player and the bot alike", () => {
    let state = startBattle([animal("Lion"), animal("Koala")], [animal("Tiger"), animal("Orca")], 2);
    const lionSuper = state.player.fighters[0].battler.moves.findIndex((move) => move.oncePerBattle);
    expect(canUseMove(state.player, lionSuper)).toBe(true);
    state.bot.fighters[0].hp = 999;
    const { state: after, events } = playTurn(state, { kind: "move", move: lionSuper }, { kind: "move", move: 0 }, sureHit);
    expect(events.some((event) => event.moveName === state.player.fighters[0].battler.moves[lionSuper].name)).toBe(true);
    expect(canUseMove(after.player, lionSuper)).toBe(false);
    // Trying again just uses the first move instead.
    state = after;
    const { state: later, events: again } = playTurn(state, { kind: "move", move: lionSuper }, { kind: "move", move: 0 }, sureHit);
    expect(again.some((event) => event.moveName === state.player.fighters[0].battler.moves[lionSuper].name)).toBe(false);
    // The rest of the team can't use theirs either.
    const withKoala = sendOut(later, 1);
    const koalaSuper = withKoala.player.fighters[1].battler.moves.findIndex((move) => move.oncePerBattle);
    expect(canUseMove(withKoala.player, koalaSuper)).toBe(false);
    // The bot uses its super move when it's the strongest, then never again.
    const bot = startBattle([animal("Koala")], [animal("Tiger")], 1);
    const tigerSuper = bot.bot.fighters[0].battler.moves.findIndex((move) => move.oncePerBattle);
    expect(chooseBotAction(bot, () => 0.9)).toEqual({ kind: "move", move: tigerSuper });
    bot.bot.usedSuperMove = true;
    expect(chooseBotAction(bot, () => 0.9)).not.toEqual({ kind: "move", move: tigerSuper });
  });

  it("never knocks an animal out in one or two hits, even with the hardest-hitting move in the game", () => {
    // Find the strongest hit there is: every animal's every move against every animal, in every arena.
    let strongest = { attacker: ANIMALS[0], defender: ANIMALS[0], move: 0, arena: null as BattleType | null, damage: 0 };
    const battlers = ANIMALS.map((animal) => battleAnimal(animal));
    for (const attacker of battlers) {
      for (const defender of battlers) {
        attacker.moves.forEach((_, move) => {
          for (const arena of [null, ...TYPES]) {
            const damage = expectedDamage(attacker, move, defender, arena);
            if (damage > strongest.damage) {
              strongest = { attacker: attacker.animal, defender: defender.animal, move, arena, damage };
            }
          }
        });
      }
    }
    expect(strongest.damage).toBeLessThanOrEqual(MAX_HP * MAX_HIT_SHARE);
    // A V move plus the hardest normal hit still leaves under full health gone.
    expect(Math.floor(MAX_HP * 0.49) + MAX_HP * MAX_HIT_SHARE).toBeLessThan(MAX_HP);
    // Two of those hits in a real battle, with the luckiest rolls, still leave the defender standing.
    let state = startBattle([battleAnimal(strongest.attacker)], [battleAnimal(strongest.defender)], 1, 0, 0, strongest.arena);
    state.player.fighters[0].battler = { ...state.player.fighters[0].battler, speed: 999 };
    for (let hit = 0; hit < 2; hit++) {
      state = playTurn(state, { kind: "move", move: strongest.move }, { kind: "move", move: 0 }, () => 0.99).state;
      state.player.usedSuperMove = false;
    }
    expect(state.bot.fighters[0].hp).toBeGreaterThan(0);
    // Checks every animal against every animal in every stadium, so it takes a few seconds.
  }, 30_000);

  it("makes moves of the arena's type hit harder, and animals of the arena's type tougher", () => {
    const bass = animal("Largemouth Bass");
    const lion = animal("Lion");
    const waterMove = bass.moves.findIndex((move) => move.type === "Water" && !move.oncePerBattle);
    const plain = expectedDamage(bass, waterMove, lion);
    expect(expectedDamage(bass, waterMove, lion, "Water")).toBeCloseTo(plain * ARENA_MOVE_BOOST);
    // A stadium of a type with no effect on Water leaves it alone; harsh sunlight in the Fire stadium
    // weakens it.
    expect(expectedDamage(bass, waterMove, lion, "Psychic")).toBeCloseTo(plain);
    expect(expectedDamage(bass, waterMove, lion, "Fire")).toBeLessThan(plain);
    // A Water animal takes less from everything in a Water arena.
    const lionMove = lion.moves.findIndex((move) => !move.oncePerBattle);
    expect(expectedDamage(lion, lionMove, bass, "Water")).toBeCloseTo(expectedDamage(lion, lionMove, bass) * ARENA_TOUGHNESS);
    // And the battle uses it: the same hit lands harder in the Water arena.
    const hitIn = (arena: BattleType | null) => {
      const state = startBattle([bass], [lion], 1, 0, 0, arena);
      state.player.fighters[0].battler = { ...bass, speed: 999 };
      const { state: after } = playTurn(state, { kind: "move", move: waterMove }, { kind: "move", move: lionMove }, () => 0.99);
      return MAX_HP - after.bot.fighters[0].hp;
    };
    expect(hitIn("Water")).toBeGreaterThan(hitIn(null));
  });

  it("has the bot pick its strongest move against the player's animal", () => {
    const state = startBattle([animal("Red Panda"), animal("Koala"), animal("Emu")], [animal("Largemouth Bass"), animal("Orca"), animal("Emu")], 3);
    // A roll above the surprise chance means the bot plays its best move.
    const action = chooseBotAction(state, () => 0.9);
    expect(action.kind).toBe("move");
    if (action.kind === "move") {
      expect(state.bot.fighters[0].battler.moves[action.move].type).toBe("Water");
    }
  });
});
