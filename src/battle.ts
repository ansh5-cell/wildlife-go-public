// The rules of a battle from 1-on-1 to 6-on-6, turn by turn. Each turn both sides choose at once: a
// move for their active animal, or a switch to another. Switches happen first, then the faster animal
// attacks. Damage depends on the move's power, the type matchup, and a bit of luck. Each side can use as
// many different animals as the battle's size; when one faints, its side sends out another, and the
// first side to have that many faint loses.
import type { Animal } from "./animals";
import { type BattleAnimal, battleAnimal, battleName, type BattleType, effectiveness, MAX_HP, type Move } from "./battleData";
import { OWN_TYPE_BOOST, stadiumMoveBoost } from "./stadiumWeather";
import { type BattlegroundId, battlegroundById, CHAOS_DAMAGE, CRASH_SHARE, OBJECTS_PER_SIDE, STRAY_ON_HIT, STRAY_ON_MISS } from "./battlegrounds";
import { apexPower, apexToughness, GROW_AT, heartsText, nextStage, STAGE_POWER, type Stage } from "./growth";

export type SideName = "player" | "bot";

export interface Fighter {
  battler: BattleAnimal;
  hp: number;
  // Growth points toward its next stage, for an animal of the player's own that's growing up (not a
  // loaner or a trainer's).
  growth?: number;
  // Moves it has made this battle, which add to its bond with its player.
  movesMade?: number;
}

// An animal brought to a battle, with everything about it that both games need to agree on.
export interface TeamMember {
  animal: Animal;
  stage: Stage;
  // Growth points so far, or null if it doesn't grow (a loaner, or a trainer's animal).
  growth: number | null;
  apexStone: boolean;
  vCrystal: boolean;
  // Hearts of bond with its player.
  bond: number;
}

export interface Side {
  // Every animal this side could choose from (for the player, all of theirs).
  fighters: Fighter[];
  active: number;
  // Which fighters have come out so far; only `limit` different ones may.
  used: number[];
  limit: number;
  // Whether this side has used its one super move of the battle (any of its animals can, once in all).
  usedSuperMove?: boolean;
  // Animals (by taxon ID) this side has Apex Stones for; one of them may Apex Evolve, once per battle.
  apexIds?: number[];
  usedApex?: boolean;
  // Whether this side's V move is rested and ready; once used, it's gone for the battle.
  vReady?: boolean;
  usedVMove?: boolean;
  // On a battleground: objects still standing beside this side's animal, and whether one has fallen in
  // front of it, which will block the next attack on it.
  objectsStanding?: number;
  covered?: boolean;
}

export const SMALLEST_BATTLE = 1;
export const LARGEST_BATTLE = 6;

export interface BattleState {
  player: Side;
  bot: Side;
  winner: SideName | null;
  // The arena's type, if the battle is in a themed arena (see arenaBonus).
  arena?: BattleType | null;
  // How strong the arena's weather and home advantage are, from 0 (none) to 1 (full; the usual). A Gym
  // Leader's stadium grows stronger with each badge the player has (see difficulty.ts).
  arenaStrength?: number;
  // A real-life battleground, where attacks can set off the scenery (see battlegrounds).
  battleground?: BattlegroundId;
}

// In a type's stadium, its weather changes how strong moves are (see stadiumWeather), and animals of its
// type take a bit less from every move.
export const ARENA_MOVE_BOOST = OWN_TYPE_BOOST;
export const ARENA_TOUGHNESS = 0.85;

export function arenaBonus(arena: BattleType | null | undefined, moveType: BattleType, defender: BattleAnimal, strength = 1): number {
  if (arena === null || arena === undefined) {
    return 1;
  }
  const full = stadiumMoveBoost(arena, moveType) * (defender.types.includes(arena) ? ARENA_TOUGHNESS : 1);
  return 1 + (full - 1) * strength;
}

// A move, optionally Apex Evolving first (in the same turn, like in the games); or a switch.
export type Action = { kind: "move"; move: number; apex?: boolean } | { kind: "switch"; to: number };

export interface BattleEvent {
  text: string;
  // Which side's animal took damage, and its health after, for the hit animation.
  hitSide?: SideName;
  hpAfter?: number;
  // A side sent out a different animal.
  sentOut?: { side: SideName; index: number };
  // A side's animal used a move of this type (for the attack animation and its effect).
  usedBy?: SideName;
  moveType?: BattleType;
  moveName?: string;
  movePower?: number;
  // The attacker was Apex Evolved, so its attack looks bigger and golden.
  byApex?: boolean;
  // The move missed the other side's animal.
  missed?: SideName;
  // How effective a hit was (2 or more is super effective).
  multiplier?: number;
  // A side's animal fainted.
  fainted?: SideName;
  // A side's animal grew up to a new stage (and maybe learned a move).
  grew?: { side: SideName; stage: Stage };
  // A side's animal Apex Evolved.
  apexed?: SideName;
  // On a battleground, an object beside a side's animal (counting from 0) was hit by crossfire and fell
  // onto the animal or in front of it; or the fallen one in front blocked a hit.
  chaos?: { kind: "crash" | "cover" | "blocked"; side: SideName; object?: number };
}

// Damage scales so an even hit takes about a sixth of an animal's health, so battles last.
const DAMAGE_SCALE = 0.45;
// No single hit, however strong or super effective, takes more than this share of an animal's health,
// so it always takes at least 3 hits to knock one out.
export const MAX_HIT_SHARE = 0.4;
const MAX_HIT = Math.round(MAX_HP * MAX_HIT_SHARE);
// A V move can hit harder, but still under half, so no animal ever goes down in two hits.
export const MAX_V_HIT_SHARE = 0.49;
const MAX_V_HIT = Math.floor(MAX_HP * MAX_V_HIT_SHARE);
// Animals hit harder with moves of their own type.
const OWN_TYPE_BONUS = 1.2;
// How much luck varies each hit: from this share of full damage up to full.
const LOWEST_ROLL = 0.85;
// How often the bot picks a move at random instead of its best one, so it isn't predictable.
const BOT_SURPRISE_CHANCE = 0.25;

// A battle where each side may use `size` animals of the ones it brings, leading with the given first
// picks. (A bot brings exactly `size`; a player brings all of theirs.)
export function startBattle(
  playerChoices: BattleAnimal[],
  botChoices: BattleAnimal[],
  size: number,
  playerFirst = 0,
  botFirst = 0,
  arena: BattleType | null = null,
): BattleState {
  const limit = Math.min(LARGEST_BATTLE, Math.max(SMALLEST_BATTLE, Math.round(size)));
  const side = (team: BattleAnimal[], first: number): Side => ({
    fighters: team.map((battler) => ({ battler, hp: MAX_HP })),
    active: first,
    used: [first],
    limit,
  });
  return { player: side(playerChoices, playerFirst), bot: side(botChoices, botFirst), winner: null, arena };
}

// A battle between two teams of animals, each at its own stage, with its stones and crystals.
export function startTeamBattle(
  playerTeam: TeamMember[],
  botTeam: TeamMember[],
  size: number,
  firsts: { player: number; bot: number },
  arena: BattleType | null,
  vReady: { player: boolean; bot: boolean },
): BattleState {
  const battlers = (team: TeamMember[]) => team.map((member) => battleAnimal(member.animal, { stage: member.stage, vMove: member.vCrystal, bond: member.bond }));
  const state = startBattle(battlers(playerTeam), battlers(botTeam), size, firsts.player, firsts.bot, arena);
  for (const [name, team] of [["player", playerTeam], ["bot", botTeam]] as const) {
    team.forEach((member, index) => {
      if (member.growth !== null) {
        state[name].fighters[index].growth = member.growth;
      }
    });
    state[name].apexIds = team.filter((member) => member.apexStone).map((member) => member.animal.taxonId);
    state[name].vReady = vReady[name] && team.some((member) => member.vCrystal);
  }
  return state;
}

export function activeFighter(side: Side): Fighter {
  return side.fighters[side.active];
}

export const otherSide = (name: SideName): SideName => (name === "player" ? "bot" : "player");
const sideLabel = (name: SideName) => (name === "player" ? "Your" : "The opponent's");

function copyState(state: BattleState): BattleState {
  const copySide = (side: Side): Side => ({
    ...side,
    fighters: side.fighters.map((fighter) => ({ ...fighter })),
    used: [...side.used],
    apexIds: side.apexIds === undefined ? undefined : [...side.apexIds],
  });
  return { player: copySide(state.player), bot: copySide(state.bot), winner: state.winner, arena: state.arena, arenaStrength: state.arenaStrength, battleground: state.battleground };
}

// Whether a side's active animal can use a move right now: a super move only if nobody on its side has
// used one yet this battle, and a V move only if it's rested and not used yet this battle.
export function canUseMove(side: Side, moveIndex: number): boolean {
  const move = activeFighter(side).battler.moves[moveIndex];
  return move !== undefined && sideCanUse(side, move);
}

// Whether a side may use a move: its one super move and rested V move are limited, the rest aren't.
export function sideCanUse(side: Side, move: Move): boolean {
  if (move.vMove) {
    return side.vReady === true && !side.usedVMove;
  }
  return !(move.oncePerBattle && side.usedSuperMove);
}

// The animal's Apex form, with the same stage, V move, and bond.
export function apexFormOf(battler: BattleAnimal): BattleAnimal {
  return battleAnimal(battler.animal, { stage: battler.stage, apex: true, vMove: battler.hasVMove, bond: battler.bond });
}

// Whether a side's active animal can Apex Evolve now: the side has its Apex Stone and hasn't Apex
// Evolved this battle.
export function canApex(side: Side): boolean {
  const fighter = activeFighter(side);
  return !side.usedApex && fighter.hp > 0 && !fighter.battler.apex && (side.apexIds ?? []).includes(fighter.battler.animal.taxonId);
}

// How much a move would hurt a defender, before luck, up to the most any one hit can do. Younger animals
// hit softer; Apex animals hit harder and take less.
export function expectedDamage(attacker: BattleAnimal, moveIndex: number, defender: BattleAnimal, arena: BattleType | null = null, arenaStrength = 1): number {
  const move = attacker.moves[moveIndex];
  const bonus = attacker.types.includes(move.type) ? OWN_TYPE_BONUS : 1;
  const strength = STAGE_POWER[attacker.stage] * (attacker.apex ? apexPower(attacker.bond) : 1) * (defender.apex ? apexToughness(defender.bond) : 1);
  const damage = move.power * DAMAGE_SCALE * bonus * strength * effectiveness(move.type, defender.types) * arenaBonus(arena, move.type, defender, arenaStrength);
  return Math.min(move.vMove ? MAX_V_HIT : MAX_HIT, damage);
}

// After a move, an animal that's growing up earns a point, and with enough it grows to its next stage
// right there in the battle, learning a new move.
function growAfterMove(state: BattleState, sideName: SideName, events: BattleEvent[]): void {
  const fighter = activeFighter(state[sideName]);
  if (fighter.growth === undefined) {
    return;
  }
  fighter.growth += 1;
  const { stage } = fighter.battler;
  const grownStage = nextStage(stage);
  if (grownStage === null || stage === "adult" || fighter.growth < GROW_AT[stage]) {
    return;
  }
  const before = fighter.battler;
  fighter.growth = 0;
  fighter.battler = battleAnimal(before.animal, { stage: grownStage, apex: before.apex, vMove: before.hasVMove, bond: before.bond });
  const learned = fighter.battler.moves.find((move) => !before.moves.some((known) => known.name === move.name));
  const owner = sideLabel(sideName);
  events.push({
    text: `${owner} ${before.animal.name} grew into ${grownStage === "adult" ? "an adult" : "a teen"}!${learned === undefined ? "" : ` It learned ${learned.name}!`}`,
    grew: { side: sideName, stage: grownStage },
  });
}

function apexEvolve(state: BattleState, sideName: SideName, events: BattleEvent[]): void {
  const side = state[sideName];
  const fighter = activeFighter(side);
  side.usedApex = true;
  fighter.battler = apexFormOf(fighter.battler);
  events.push({
    text: `${sideLabel(sideName)} Heartstone answered ${fighter.battler.animal.name}'s heart ${heartsText(fighter.battler.bond)}! It Apex Evolved into ${battleName(fighter.battler)}!`,
    apexed: sideName,
  });
}

function effectivenessText(multiplier: number): string | null {
  if (multiplier === 0) {
    return "It had no effect.";
  }
  if (multiplier >= 2) {
    return "It's super effective!";
  }
  if (multiplier < 1) {
    return "It's not very effective.";
  }
  return null;
}

function attack(state: BattleState, attackerSide: SideName, moveIndex: number, random: () => number, events: BattleEvent[]): void {
  const attacker = activeFighter(state[attackerSide]);
  const defenderSide = otherSide(attackerSide);
  const defender = activeFighter(state[defenderSide]);
  if (attacker.hp <= 0 || defender.hp <= 0) {
    return;
  }
  const move = attacker.battler.moves[moveIndex];
  if (move.oncePerBattle) {
    state[attackerSide].usedSuperMove = true;
  }
  if (move.vMove) {
    state[attackerSide].usedVMove = true;
  }
  events.push({ text: `${sideLabel(attackerSide)} ${battleName(attacker.battler)} used ${move.name}!`, usedBy: attackerSide, moveType: move.type, moveName: move.name, movePower: move.power, byApex: attacker.battler.apex });
  if (random() >= move.accuracy) {
    events.push({ text: "It missed!", missed: defenderSide });
    strayCrossfire(state, defenderSide, move.name, STRAY_ON_MISS, random, events);
    return;
  }
  const defenderTeam = state[defenderSide];
  if (defenderTeam.covered && state.battleground !== undefined) {
    defenderTeam.covered = false;
    events.push({
      text: `The fallen ${battlegroundById(state.battleground).object} blocked the attack on ${sideLabel(defenderSide).toLowerCase()} ${battleName(defender.battler)}!`,
      chaos: { kind: "blocked", side: defenderSide },
    });
    return;
  }
  const multiplier = effectiveness(move.type, defender.battler.types);
  const roll = LOWEST_ROLL + (1 - LOWEST_ROLL) * random();
  const damage = multiplier === 0 ? 0 : Math.max(1, Math.round(expectedDamage(attacker.battler, moveIndex, defender.battler, state.arena ?? null, state.arenaStrength ?? 1) * roll));
  defender.hp = Math.max(0, defender.hp - damage);
  const note = effectivenessText(multiplier);
  if (damage > 0) {
    events.push({ text: note ?? `It dealt ${damage} damage.`, hitSide: defenderSide, hpAfter: defender.hp, multiplier });
  } else if (note !== null) {
    events.push({ text: note, missed: defenderSide });
  }
  if (damage > 0) {
    strayCrossfire(state, defenderSide, move.name, STRAY_ON_HIT, random, events);
  }
  if (defender.hp === 0) {
    events.push({ text: `${sideLabel(defenderSide)} ${defender.battler.animal.name} fainted!`, fainted: defenderSide });
  }
}

// On a battleground, the crossfire of an attack aimed at a side's animal may hit an object still standing
// beside it, and the object falls: onto the animal, or in front of it as cover.
function strayCrossfire(state: BattleState, side: SideName, moveName: string, chance: number, random: () => number, events: BattleEvent[]): void {
  const target = state[side];
  const animal = activeFighter(target);
  const standing = target.objectsStanding ?? 0;
  if (state.battleground === undefined || standing <= 0 || animal.hp <= 0 || random() >= chance) {
    return;
  }
  const object = OBJECTS_PER_SIDE - standing;
  target.objectsStanding = standing - 1;
  const { object: name } = battlegroundById(state.battleground);
  const whose = `${sideLabel(side).toLowerCase()} ${battleName(animal.battler)}`;
  const struck = `The stray ${moveName} hit a ${name}`;
  if (random() < CRASH_SHARE) {
    animal.hp = Math.max(0, animal.hp - CHAOS_DAMAGE);
    events.push({ text: `${struck}, and it came crashing down on ${whose}!`, hitSide: side, hpAfter: animal.hp, chaos: { kind: "crash", side, object } });
    if (animal.hp === 0) {
      events.push({ text: `${sideLabel(side)} ${animal.battler.animal.name} fainted!`, fainted: side });
    }
  } else {
    target.covered = true;
    events.push({ text: `${struck}, and it fell in front of ${whose}, shielding it from the next attack!`, chaos: { kind: "cover", side, object } });
  }
}

// Sets a battle in a real-life battleground, with its objects standing beside both animals.
export function placeBattleground(state: BattleState, battleground: BattlegroundId): void {
  state.battleground = battleground;
  state.player.objectsStanding = OBJECTS_PER_SIDE;
  state.bot.objectsStanding = OBJECTS_PER_SIDE;
}

// Whether a side can send this animal out: it hasn't fainted, and it has already been out or the side
// still has room for another.
export function canUse(side: Side, index: number): boolean {
  const fighter = side.fighters[index];
  return fighter !== undefined && fighter.hp > 0 && (side.used.includes(index) || side.used.length < side.limit);
}

// The animals a side could still send out, including the one out now.
export function usableFighters(side: Side): number[] {
  return side.fighters.flatMap((_, index) => (canUse(side, index) ? [index] : []));
}

// How many of a side's animals have fainted so far.
export function faintedCount(side: Side): number {
  return side.used.filter((index) => side.fighters[index].hp <= 0).length;
}

function bringOut(side: Side, index: number): void {
  side.active = index;
  if (!side.used.includes(index)) {
    side.used.push(index);
  }
}

function checkWinner(state: BattleState): void {
  if (usableFighters(state.player).length === 0) {
    state.winner = "bot";
  } else if (usableFighters(state.bot).length === 0) {
    state.winner = "player";
  }
}

// Plays one turn: both sides' choices, in order. A bot sends out its next animal right away when one
// faints (autoReplaceBot); a player chooses theirs (see needsReplacement).
export function playTurn(
  state: BattleState,
  playerAction: Action,
  botAction: Action,
  random: () => number = Math.random,
  autoReplaceBot = true,
): { state: BattleState; events: BattleEvent[] } {
  const next = copyState(state);
  const events: BattleEvent[] = [];
  for (const [name, action] of [["player", playerAction], ["bot", botAction]] as const) {
    if (action.kind === "switch" && action.to !== next[name].active && canUse(next[name], action.to)) {
      bringOut(next[name], action.to);
      events.push({
        text: `${name === "player" ? "You" : "The opponent"} sent out ${activeFighter(next[name]).battler.animal.name}!`,
        sentOut: { side: name, index: action.to },
      });
    }
  }
  // Apex Evolution comes before anyone attacks, so it counts for this turn's move.
  for (const [name, action] of [["player", playerAction], ["bot", botAction]] as const) {
    if (action.kind === "move" && action.apex === true && canApex(next[name])) {
      apexEvolve(next, name, events);
    }
  }
  const attackers = (["player", "bot"] as const).filter((name) => (name === "player" ? playerAction : botAction).kind === "move");
  const speedOf = (name: SideName) => activeFighter(next[name]).battler.speed;
  attackers.sort((first, second) => speedOf(second) - speedOf(first) || (random() < 0.5 ? -1 : 1));
  for (const name of attackers) {
    const action = name === "player" ? playerAction : botAction;
    if (action.kind === "move") {
      // A super move that was already used falls back to the animal's first move.
      const attackerBefore = activeFighter(next[name]);
      if (attackerBefore.hp > 0) {
        attackerBefore.movesMade = (attackerBefore.movesMade ?? 0) + 1;
      }
      attack(next, name, canUseMove(next[name], action.move) ? action.move : 0, random, events);
      // Only an animal that's still standing (and actually got to move) grows.
      if (attackerBefore.hp > 0 && activeFighter(next[name]) === attackerBefore) {
        growAfterMove(next, name, events);
      }
    }
  }
  checkWinner(next);
  if (autoReplaceBot && next.winner === null && activeFighter(next.bot).hp === 0) {
    bringOut(next.bot, usableFighters(next.bot)[0]);
    events.push({ text: `The opponent sent out ${activeFighter(next.bot).battler.animal.name}!`, sentOut: { side: "bot", index: next.bot.active } });
  }
  return { state: next, events };
}

// A side's active animal fainted, so it needs to pick the next one before the battle goes on.
export function needsReplacement(state: BattleState, side: SideName = "player"): boolean {
  return state.winner === null && activeFighter(state[side]).hp === 0;
}

export function sendOut(state: BattleState, index: number, side: SideName = "player"): BattleState {
  const next = copyState(state);
  if (canUse(next[side], index)) {
    bringOut(next[side], index);
  }
  return next;
}

// Two players see the same battle from opposite sides. The rules always run from the first player's
// side; the second player sees it flipped, with "your" and "the opponent's" swapped.
export function mirrorState(state: BattleState): BattleState {
  return { player: state.bot, bot: state.player, winner: state.winner === null ? null : otherSide(state.winner), arena: state.arena, arenaStrength: state.arenaStrength, battleground: state.battleground };
}

export function mirrorEvent(event: BattleEvent): BattleEvent {
  const flip = (side: SideName | undefined) => (side === undefined ? undefined : otherSide(side));
  const text = event.text.replace(/^(Your |The opponent's |You sent out |The opponent sent out )/, (start) =>
    ({ "Your ": "The opponent's ", "The opponent's ": "Your ", "You sent out ": "The opponent sent out ", "The opponent sent out ": "You sent out " })[start] ?? start,
  );
  return {
    ...event,
    text,
    hitSide: flip(event.hitSide),
    usedBy: flip(event.usedBy),
    missed: flip(event.missed),
    fainted: flip(event.fainted),
    grew: event.grew === undefined ? undefined : { ...event.grew, side: otherSide(event.grew.side) },
    apexed: flip(event.apexed),
    chaos: event.chaos === undefined ? undefined : { ...event.chaos, side: otherSide(event.chaos.side) },
    sentOut: event.sentOut === undefined ? undefined : { ...event.sentOut, side: otherSide(event.sentOut.side) },
  };
}

// The same "dice rolls" for both players' games, from a shared seed (mulberry32).
export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// The bot uses its strongest move against the player's animal, now and then (surpriseChance of the
// time) picking one at random: often for a beginner trainer, rarely for a skilled one.
export function chooseBotAction(state: BattleState, random: () => number = Math.random, surpriseChance = BOT_SURPRISE_CHANCE): Action {
  const fighter = activeFighter(state.bot);
  const bot = fighter.battler;
  const target = activeFighter(state.player).battler;
  const usable = bot.moves.flatMap((_, index) => (canUseMove(state.bot, index) ? [index] : []));
  if (random() < surpriseChance) {
    return { kind: "move", move: usable[Math.floor(random() * usable.length)] };
  }
  let best = usable[0];
  for (const index of usable) {
    const score = expectedDamage(bot, index, target, state.arena ?? null, state.arenaStrength ?? 1) * bot.moves[index].accuracy;
    if (score > expectedDamage(bot, best, target, state.arena ?? null, state.arenaStrength ?? 1) * bot.moves[best].accuracy) {
      best = index;
    }
  }
  return { kind: "move", move: best };
}
