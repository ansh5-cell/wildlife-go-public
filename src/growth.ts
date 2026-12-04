// How animals grow up, and what they earn from type trainers.
//
// Every animal is a kid, a teen, or an adult (in code: "baby", "kid", "adult"). Campus has all three; a
// kid is small, looks young (see stageLook.ts), and knows fewer moves. Your animals earn a growth point
// for every move they make in battle, and once they have enough they grow up right there in the battle,
// changing form and learning a new move: a kid becomes a teen within its first battle or two, and a teen
// an adult a battle or two after that.
//
// Type trainers (a Fire trainer with only Fire animals, and so on) reward beating them: every 3 wins
// against one type's trainers earns an Apex Stone, and every 5 a V Crystal, each for one of your animals
// of that type (you choose which). An Apex Stone lets that animal Apex Evolve once per battle; a V
// Crystal gives it a V move, by far its strongest, which can be used once per battle and then needs 2
// battles' rest.
import type { BattleType } from "./battleData";

export type Stage = "baby" | "kid" | "adult";
export const STAGES: readonly Stage[] = ["baby", "kid", "adult"];
// What players see: Ansh calls the stages kid, teen, and adult.
export const STAGE_NAMES: Record<Stage, string> = { baby: "Kid", kid: "Teen", adult: "Adult" };

// How big each stage looks, next to a full-grown adult.
export const STAGE_SIZE: Record<Stage, number> = { baby: 0.5, kid: 0.75, adult: 1 };
// How hard each stage hits, and how much faster or slower it is than an adult: growing up is a real jump
// in power, like a three-stage evolution line (Ansh, 2026-11-17).
export const STAGE_POWER: Record<Stage, number> = { baby: 0.7, kid: 0.85, adult: 1 };
export const STAGE_SPEED: Record<Stage, number> = { baby: -15, kid: -7, adult: 0 };
// How many of an animal's ordinary moves it knows at each stage (plus the team's super move, and a V
// move if it has a V Crystal). Each time it grows, it learns one more.
export const STAGE_MOVES: Record<Stage, number> = { baby: 3, kid: 4, adult: 5 };
// Growth points needed to grow out of a stage: one point per move made, a few per battle.
export const GROW_AT: Record<Exclude<Stage, "adult">, number> = { baby: 4, kid: 6 };

export function nextStage(stage: Stage): Stage | null {
  return stage === "baby" ? "kid" : stage === "kid" ? "adult" : null;
}

export function isStage(value: unknown): value is Stage {
  return value === "baby" || value === "kid" || value === "adult";
}

// The stage of an animal on campus: babies are most common, adults the rarest.
export function spawnStage(randomNumber: number): Stage {
  return randomNumber < 0.45 ? "baby" : randomNumber < 0.8 ? "kid" : "adult";
}

// An animal of yours, as far as growing up goes.
export interface Growth {
  stage: Stage;
  // Growth points toward the next stage.
  points: number;
}

// The bond between the player and an animal: it earns a point for every move it makes in battle, and a
// heart for every BOND_POINTS_PER_HEART points. The player's Heartstone answers that bond, so the more
// hearts, the stronger the animal's Apex form.
export const MAX_HEARTS = 5;
export const BOND_POINTS_PER_HEART = 10;

export function heartsFor(points: number): number {
  return Math.min(MAX_HEARTS, Math.floor(Math.max(0, points) / BOND_POINTS_PER_HEART));
}

// Hearts as text, like ♥♥♥♡♡.
export function heartsText(hearts: number): string {
  return "♥".repeat(hearts) + "♡".repeat(MAX_HEARTS - hearts);
}

// How an Apex Evolved animal changes, by its bond: bigger, hits harder, takes less. It's also faster,
// and has 3 types and a new set of moves (see apexTypes and battleAnimal).
export const apexSize = (hearts: number) => 1.2 + 0.05 * hearts;
export const apexPower = (hearts: number) => 1.1 + 0.05 * hearts;
export const apexToughness = (hearts: number) => 0.95 - 0.03 * hearts;
export const APEX_SPEED = 15;
const APEX_NEXT_TYPE: Record<BattleType, BattleType> = {
  Normal: "Fighting",
  Fire: "Dragon",
  Water: "Ice",
  Electric: "Steel",
  Grass: "Fairy",
  Ice: "Psychic",
  Fighting: "Steel",
  Poison: "Dark",
  Ground: "Rock",
  Flying: "Dragon",
  Psychic: "Fairy",
  Bug: "Steel",
  Rock: "Steel",
  Ghost: "Dark",
  Dragon: "Fire",
  Dark: "Ghost",
  Steel: "Electric",
  Fairy: "Psychic",
};

// Types to fall back on when an animal's next types are ones it already has (Fire and Dragon lead only
// to each other, for example).
const APEX_SPARE_TYPES: readonly BattleType[] = ["Steel", "Psychic", "Fairy", "Dark"];

// An Apex form's 3 types: the animal's own, then the next types along from them. The last one is skipped
// if the form couldn't hurt an animal of its own 3 types with any of them (Normal, Ghost, and Fighting
// can't touch each other), so two such forms can never be stuck in a battle neither can win.
export function apexTypes(types: readonly BattleType[], canHurt: (attackers: readonly BattleType[], defenders: readonly BattleType[]) => boolean = () => true): BattleType[] {
  const apex = [...types];
  const candidates = [...types.map((type) => APEX_NEXT_TYPE[type]), ...types.map((type) => APEX_NEXT_TYPE[APEX_NEXT_TYPE[type]]), ...APEX_SPARE_TYPES];
  for (const candidate of candidates) {
    if (apex.length >= 3 || apex.includes(candidate)) {
      continue;
    }
    const next = [...apex, candidate];
    if (next.length === 3 && !canHurt(next, next)) {
      continue;
    }
    apex.push(candidate);
  }
  return apex;
}

// Type trainer rewards: how many wins against one type's trainers earn each.
export const WINS_PER_STONE = 3;
export const WINS_PER_CRYSTAL = 5;
// After using a V move, battles to sit out before using one again.
export const V_REST_BATTLES = 2;

export interface TypeRecord {
  wins: number;
  // Stones and crystals already given to an animal.
  stonesGiven: number;
  crystalsGiven: number;
}

export function earnedStones(record: TypeRecord): number {
  return Math.floor(record.wins / WINS_PER_STONE) - record.stonesGiven;
}

export function earnedCrystals(record: TypeRecord): number {
  return Math.floor(record.wins / WINS_PER_CRYSTAL) - record.crystalsGiven;
}

// A line telling the player how close they are to the next reward of a type.
export function rewardProgress(type: BattleType, wins: number): string {
  const towardStone = wins % WINS_PER_STONE;
  const towardCrystal = wins % WINS_PER_CRYSTAL;
  return `${type} wins: ${towardStone} of ${WINS_PER_STONE} toward an Apex Stone, ${towardCrystal} of ${WINS_PER_CRYSTAL} toward a V Crystal.`;
}

// "Kid Red Fox", "Teen Red Fox", or just "Red Fox" for an adult.
export function stagedName(name: string, stage: Stage): string {
  return stage === "adult" ? name : `${STAGE_NAMES[stage]} ${name}`;
}
