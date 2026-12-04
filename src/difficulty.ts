// How hard battles are: every badge you earn makes the next Gym Leader, and the trainers on campus,
// tougher. Whichever Gym Leader you challenge first brings young, common animals of their type; by your
// last badge, they bring the rarest, fully grown, and Apex Evolve with a V move ready. Campus trainers
// climb the same way, a little behind the gyms, since campus is where you practice.
import type { Animal } from "./animals";
import type { TeamMember } from "./battle";
import { type BattleType, typesOf } from "./battleData";
import type { Stage } from "./growth";
import { OUTDOOR_ANIMALS } from "./animals";

// The most badges there are; a player with all of them is at the top of the ladder.
export const TOP_BADGES = 16;
const RARITY_ORDER = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];
// How far behind the gyms campus trainers are, in badges.
const CAMPUS_BADGES_BEHIND = 3;
// The most hearts of bond a Gym Leader's Apex animal has.
const MOST_LEADER_HEARTS = 1;
// How often a trainer picks a random move, at the bottom of the ladder and at the top.
const BEGINNER_SURPRISE = 0.95;
const EXPERT_SURPRISE = 0.3;
// How strong the first gym's stadium is, as a share of full strength.
const MILDEST_STADIUM = 0.1;

export interface Rung {
  // 0 at the first gym, 1 at the last.
  height: number;
  stages: Stage[];
  // Whether the lead animal holds an Apex Stone, and with how many hearts of bond.
  apex: boolean;
  bond: number;
  vCrystal: boolean;
  // How often the trainer picks a random move instead of their best: often at the bottom (a beginner),
  // rarely at the top.
  surprise: number;
  // How strong a Gym Leader's stadium is (its weather and home advantage): mild at the first gym, full
  // by the last.
  stadium: number;
}

// Where on the ladder a player with this many badges is (counting only badges already earned, so the
// first Gym Leader you challenge is at the bottom).
export function rungFor(badges: number): Rung {
  const height = Math.min(1, Math.max(0, badges / TOP_BADGES));
  const stage = (offset: number): Stage => {
    const level = height + offset;
    return level < 0.3 ? "baby" : level < 0.6 ? "kid" : "adult";
  };
  return {
    height,
    stages: [stage(0.05), stage(0), stage(-0.05)],
    apex: height >= 0.6,
    bond: Math.max(0, Math.min(MOST_LEADER_HEARTS, Math.round((height - 0.6) * 7.5))),
    vCrystal: height >= 0.9,
    surprise: BEGINNER_SURPRISE - (BEGINNER_SURPRISE - EXPERT_SURPRISE) * height,
    stadium: MILDEST_STADIUM + (1 - MILDEST_STADIUM) * height,
  };
}

const rarityRank = (animal: Animal) => RARITY_ORDER.indexOf(animal.rarity.name);

// A Gym Leader's team for a player with this many badges: animals of their type, from the most common
// at the bottom of the ladder to the rarest at the top, at the ladder's stages, with an Apex Stone and V
// Crystal near the top.
export function gymTeamFor(type: BattleType, badges: number, size = 3, animals: readonly Animal[] = OUTDOOR_ANIMALS): TeamMember[] {
  const rung = rungFor(badges);
  const ofType = animals.filter((animal) => typesOf(animal).includes(type)).sort((first, second) => rarityRank(first) - rarityRank(second) || first.name.localeCompare(second.name));
  const pool = ofType.length >= size ? ofType : [...ofType, ...animals.filter((animal) => !ofType.includes(animal))];
  const start = Math.round(rung.height * (pool.length - size));
  return pool.slice(start, start + size).map((animal, index) => member(animal, rung, index));
}

// A campus trainer's own animals, grown and equipped for where a player with this many badges is,
// a few badges behind the gyms.
export function campusTeamFor(team: readonly Animal[], badges: number): TeamMember[] {
  const rung = rungFor(badges - CAMPUS_BADGES_BEHIND);
  return team.map((animal, index) => member(animal, { ...rung, vCrystal: false }, index));
}

// How often a campus trainer picks a random move, a few badges behind the gyms.
export function campusSurpriseFor(badges: number): number {
  return rungFor(badges - CAMPUS_BADGES_BEHIND).surprise;
}

function member(animal: Animal, rung: Rung, index: number): TeamMember {
  return {
    animal,
    stage: rung.stages[index] ?? rung.stages[rung.stages.length - 1],
    growth: null,
    // Only the lead animal holds the stone and crystal.
    apexStone: rung.apex && index === 0,
    vCrystal: rung.vCrystal && index === 0,
    bond: rung.bond,
  };
}
