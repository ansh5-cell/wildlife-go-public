// Another real player as a battle opponent. Both games run the same battle rules side by side: they swap
// each choice (the size and arena, picked by whoever said yes first; their animals; each turn's action;
// the next animal after a faint) and roll the same dice from a shared seed, so both screens show the
// same battle.
import { type Animal, ANIMALS } from "./animals";
import { type Action, activeFighter, apexFormOf, type BattleState, canApex, LARGEST_BATTLE, seededRandom, SMALLEST_BATTLE, type TeamMember, usableFighters } from "./battle";
import { type BattleType, TYPES } from "./battleData";
import type { BattleOpponent } from "./battleScreen";
import type { CharacterLook } from "./characterLook";
import { BOND_POINTS_PER_HEART, heartsFor, isStage } from "./growth";
import type { BattleMessage } from "./onlineProtocol";

// Battle messages from the other game, waiting to be used. Asking for one that hasn't arrived waits for
// it; if the other player leaves, every wait fails, which ends the battle.
export class BattleInbox {
  private waiting: BattleMessage[] = [];
  private waiters: { matches: (message: BattleMessage) => boolean; resolve: (message: BattleMessage) => void; reject: (error: Error) => void }[] = [];
  private hasLeft = false;

  receive(message: BattleMessage): void {
    const waiter = this.waiters.find(({ matches }) => matches(message));
    if (waiter === undefined) {
      this.waiting.push(message);
      return;
    }
    this.waiters = this.waiters.filter((other) => other !== waiter);
    waiter.resolve(message);
  }

  take<K extends BattleMessage["kind"]>(kind: K, turn?: number): Promise<Extract<BattleMessage, { kind: K }>> {
    const matches = (message: BattleMessage) => message.kind === kind && (turn === undefined || ("turn" in message && message.turn === turn));
    const found = this.waiting.findIndex(matches);
    if (found >= 0) {
      return Promise.resolve(this.waiting.splice(found, 1)[0] as Extract<BattleMessage, { kind: K }>);
    }
    if (this.hasLeft) {
      return Promise.reject(new Error("The other player left"));
    }
    return new Promise((resolve, reject) => {
      this.waiters.push({ matches, resolve: (message) => resolve(message as Extract<BattleMessage, { kind: K }>), reject });
    });
  }

  opponentLeft(): void {
    this.hasLeft = true;
    this.waiters.forEach(({ reject }) => reject(new Error("The other player left")));
    this.waiters = [];
  }
}

// The other player's action, or their first move if it isn't one they could really make (a game sending
// nonsense can't break this one).
export function checkedAction(action: Action, state: BattleState, theirSide: "player" | "bot"): Action {
  const side = state[theirSide];
  // Apex Evolving first means choosing from the Apex form's moves.
  const moves = action.kind === "move" && action.apex === true && canApex(side) ? apexFormOf(activeFighter(side).battler).moves : activeFighter(side).battler.moves;
  if (action.kind === "move" && Number.isInteger(action.move) && action.move >= 0 && action.move < moves.length) {
    return action.apex === true ? { kind: "move", move: action.move, apex: true } : { kind: "move", move: action.move };
  }
  if (action.kind === "switch" && usableFighters(side).includes(action.to) && action.to !== side.active) {
    return action;
  }
  return { kind: "move", move: 0 };
}

export interface RemoteOpponentOptions {
  name: string;
  look: CharacterLook;
  // Whether this player said yes first: they pick the size and arena, and the rules run from their side.
  isFirst: boolean;
  seed: number;
  inbox: BattleInbox;
  send: (message: BattleMessage) => void;
  // This game's battle is over.
  onFinish: () => void;
  animals?: readonly Animal[];
}

export function remoteOpponent({ name, look, isFirst, seed, inbox, send, onFinish, animals = ANIMALS }: RemoteOpponentOptions): BattleOpponent {
  const theirSide = isFirst ? "bot" : "player";
  return {
    name,
    look,
    isFirst,
    choosesOwnNext: true,
    async settleSize(pickHere) {
      if (isFirst) {
        const size = await pickHere();
        send({ kind: "size", size });
        return size;
      }
      const { size } = await inbox.take("size");
      return Math.min(LARGEST_BATTLE, Math.max(SMALLEST_BATTLE, Math.round(size) || SMALLEST_BATTLE));
    },
    async settleArena(pickHere) {
      if (isFirst) {
        const arena = await pickHere();
        send({ kind: "arena", arena });
        return arena;
      }
      const { arena } = await inbox.take("arena");
      return TYPES.includes(arena as BattleType) ? (arena as BattleType) : "Normal";
    },
    async meet(_size, mine, myFirst, myVReady) {
      send({
        kind: "team",
        members: mine.map(({ animal, stage, growth, apexStone, vCrystal, bond }) => ({ taxonId: animal.taxonId, stage, growth, apexStone, vCrystal, bond })),
        first: myFirst,
        vReady: myVReady,
      });
      const { members, first, vReady } = await inbox.take("team");
      const theirs = (Array.isArray(members) ? members : []).slice(0, 300).flatMap((member): TeamMember[] => {
        const animal = animals.find((candidate) => candidate.taxonId === member.taxonId);
        if (animal === undefined) {
          return [];
        }
        const growth = typeof member.growth === "number" && Number.isFinite(member.growth) ? Math.max(0, Math.floor(member.growth)) : null;
        return [{ animal, stage: isStage(member.stage) ? member.stage : "adult", growth, apexStone: member.apexStone === true, vCrystal: member.vCrystal === true, bond: heartsFor((Number(member.bond) || 0) * BOND_POINTS_PER_HEART) }];
      });
      if (theirs.length === 0) {
        throw new Error("The other player's team didn't arrive");
      }
      return { theirs, theirFirst: Number.isInteger(first) && first >= 0 && first < theirs.length ? first : 0, theirVReady: vReady === true };
    },
    async exchange(turn, state, action) {
      send({ kind: "action", turn, action });
      return checkedAction((await inbox.take("action", turn)).action, state, theirSide);
    },
    // The same dice in both games: a fresh roll sequence for each turn from the shared seed.
    random: (turn) => seededRandom((seed + Math.imul(turn + 1, 0x9e3779b1)) >>> 0),
    sendNext(turn, index) {
      send({ kind: "next", turn, index });
    },
    async theirNext(turn) {
      return (await inbox.take("next", turn)).index;
    },
    finish: onFinish,
  };
}
