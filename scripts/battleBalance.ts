// The battle balance simulator: plays thousands of battles with the game's real rules and bot, with no
// graphics, and keeps score: who wins, how many hits each knockout took, which moves get picked, and how
// each animal does. It can find a Gym Leader who's too hard or too easy, a move that's always picked, an
// animal that never wins, or a knockout in fewer than 3 hits. It can't tell whether battles are fun.
import { type Animal, ANIMALS, OUTDOOR_ANIMALS } from "../src/animals";
import {
  type Action,
  activeFighter,
  type BattleState,
  canApex,
  canUseMove,
  chooseBotAction,
  mirrorState,
  needsReplacement,
  playTurn,
  seededRandom,
  sendOut,
  type SideName,
  startTeamBattle,
  type TeamMember,
  usableFighters,
} from "../src/battle";
import { type BattleType, MAX_HP } from "../src/battleData";
import { spawnStage, type Stage } from "../src/growth";
import { GYM_LEADERS, GYM_SIZE } from "../src/gyms";

// A battle that goes on longer than this many turns is counted as stuck.
const MOST_TURNS = 300;

export interface BattleRecord {
  winner: SideName | "stuck";
  turns: number;
}

export interface Tally {
  battles: number;
  wins: Record<SideName | "stuck", number>;
  turns: number[];
  // How many hits each knocked-out animal took, from full health.
  hitsToKnockOut: number[];
  // The biggest share of full health any one hit took, and the move that did it.
  biggestHit: { share: number; move: string };
  // Each move: times it was available to the side choosing, times it was picked, and damage it did.
  moves: Map<string, { available: number; picked: number; damage: number; hits: number }>;
  // Each animal: battles it was on a team in, and how many its team won.
  animals: Map<string, { battles: number; wins: number; knockOuts: number }>;
  // For each battle that never ended: the two animals left facing each other.
  stuck: string[];
}

export function emptyTally(): Tally {
  return { battles: 0, wins: { player: 0, bot: 0, stuck: 0 }, turns: [], hitsToKnockOut: [], biggestHit: { share: 0, move: "" }, moves: new Map(), animals: new Map(), stuck: [] };
}

export const member = (animal: Animal, stage: Stage = "adult", extras: Partial<TeamMember> = {}): TeamMember => ({ animal, stage, growth: null, apexStone: false, vCrystal: false, bond: 0, ...extras });

// The side's choice: the game's own bot, which picks its strongest move most of the time, and Apex
// Evolves the first chance it gets.
function choose(state: BattleState, side: SideName, random: () => number, surprise?: number): Action {
  const seenFrom = side === "bot" ? state : mirrorState(state);
  const action = chooseBotAction(seenFrom, random, surprise);
  return action.kind === "move" && canApex(seenFrom.bot) ? { ...action, apex: true } : action;
}

// Plays one battle to the end and adds what happened to the tally. `setUp` can change the battle before
// the first turn (like placing it on a battleground).
export function playBattle(
  playerTeam: TeamMember[],
  botTeam: TeamMember[],
  arena: BattleType | null,
  seed: number,
  tally: Tally,
  setUp?: (state: BattleState) => void,
  botSurprise?: number,
): BattleRecord {
  const random = seededRandom(seed);
  const size = Math.min(playerTeam.length, botTeam.length);
  let state = startTeamBattle(playerTeam, botTeam, size, { player: 0, bot: 0 }, arena, { player: true, bot: true });
  setUp?.(state);
  // Hits each animal has taken since it was last at full health (by side and team spot).
  const hitsTaken: Record<SideName, number[]> = { player: playerTeam.map(() => 0), bot: botTeam.map(() => 0) };
  let turns = 0;
  while (state.winner === null && turns < MOST_TURNS) {
    turns++;
    const actions = { player: choose(state, "player", random), bot: choose(state, "bot", random, botSurprise) };
    for (const side of ["player", "bot"] as const) {
      const action = actions[side];
      const fighter = activeFighter(state[side]);
      if (action.kind === "move") {
        fighter.battler.moves.forEach((move, index) => {
          // Only moves it could use right now (a used super move or V move doesn't count).
          if (!canUseMove(state[side], index)) {
            return;
          }
          const key = `${move.name} (${move.type}, ${move.power})`;
          const stats = tally.moves.get(key) ?? { available: 0, picked: 0, damage: 0, hits: 0 };
          stats.available++;
          if (index === action.move) {
            stats.picked++;
          }
          tally.moves.set(key, stats);
        });
      }
    }
    const before = { player: state.player.fighters.map((fighter) => fighter.hp), bot: state.bot.fighters.map((fighter) => fighter.hp) };
    const activeBefore = { player: state.player.active, bot: state.bot.active };
    const result = playTurn(state, actions.player, actions.bot, random);
    // Who used which move, so its damage can be credited to it.
    const moveBy: Partial<Record<SideName, string>> = {};
    for (const event of result.events) {
      if (event.usedBy !== undefined) {
        moveBy[event.usedBy] = `${event.moveName} (${event.moveType}, ${event.movePower})`;
      }
    }
    // Each hit on its own: an attack and a falling object in the same turn are two hits. Only one animal
    // per side can be hit in a turn (the one out), so its health is followed through the turn's events.
    for (const side of ["player", "bot"] as const) {
      const index = result.state[side].fighters.findIndex((fighter, at) => fighter.hp < before[side][at]);
      if (index === -1) {
        continue;
      }
      let health = before[side][index];
      if (health === MAX_HP) {
        hitsTaken[side][index] = 0;
      }
      for (const event of result.events) {
        if (event.hitSide !== side || event.hpAfter === undefined) {
          continue;
        }
        const lost = health - event.hpAfter;
        health = event.hpAfter;
        hitsTaken[side][index]++;
        const source = event.chaos === undefined ? (moveBy[side === "player" ? "bot" : "player"] ?? "") : "falling object";
        const stats = tally.moves.get(source);
        if (stats !== undefined) {
          stats.damage += lost;
          stats.hits++;
        }
        if (lost / MAX_HP > tally.biggestHit.share) {
          tally.biggestHit = { share: lost / MAX_HP, move: source };
        }
      }
      if (result.state[side].fighters[index].hp === 0) {
        tally.hitsToKnockOut.push(hitsTaken[side][index]);
        const knocker = side === "player" ? botTeam : playerTeam;
        const credit = tally.animals.get(knocker[activeBefore[side === "player" ? "bot" : "player"]]?.animal.name ?? "");
        if (credit !== undefined) {
          credit.knockOuts++;
        }
      }
    }
    state = result.state;
    if (needsReplacement(state)) {
      state = sendOut(state, usableFighters(state.player)[0]);
    }
  }
  const winner = state.winner ?? "stuck";
  if (winner === "stuck") {
    const out = (side: SideName) => activeFighter(state[side]);
    tally.stuck.push(`${out("player").battler.animal.name} (${out("player").battler.types.join("/")}, ${out("player").hp} HP, moves: ${out("player").battler.moves.map((move) => move.type).join(", ")}) vs ${out("bot").battler.animal.name} (${out("bot").battler.types.join("/")}, ${out("bot").hp} HP, moves: ${out("bot").battler.moves.map((move) => move.type).join(", ")})`);
  }
  tally.battles++;
  tally.wins[winner]++;
  tally.turns.push(turns);
  for (const [side, team] of [["player", playerTeam], ["bot", botTeam]] as const) {
    for (const { animal } of team.slice(0, size)) {
      const stats = tally.animals.get(animal.name) ?? { battles: 0, wins: 0, knockOuts: 0 };
      stats.battles++;
      if (winner === side) {
        stats.wins++;
      }
      tally.animals.set(animal.name, stats);
    }
  }
  return { winner, turns };
}

// A team a typical player has early on: animals picked the way they spawn on campus (common ones far
// more often), at the stages they spawn at (mostly babies and kids), still growing.
export function typicalPlayerTeam(random: () => number, size = GYM_SIZE): TeamMember[] {
  const weights = OUTDOOR_ANIMALS.map((animal) => animal.rarity.spawnWeight * (animal.isLocal ? 1.5 : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const team: TeamMember[] = [];
  while (team.length < size) {
    let roll = random() * total;
    const animal = OUTDOOR_ANIMALS.find((_, index) => (roll -= weights[index]) < 0) ?? OUTDOOR_ANIMALS[0];
    if (!team.some((each) => each.animal === animal)) {
      team.push(member(animal, spawnStage(random()), { growth: 0 }));
    }
  }
  return team;
}

export function randomTeam(random: () => number, size: number, pool: readonly Animal[] = ANIMALS, extras: Partial<TeamMember> = {}): TeamMember[] {
  const team: TeamMember[] = [];
  while (team.length < size) {
    const animal = pool[Math.floor(random() * pool.length)];
    if (!team.some((each) => each.animal === animal)) {
      team.push(member(animal, "adult", extras));
    }
  }
  return team;
}

export { GYM_LEADERS };
