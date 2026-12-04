// Real-life battlegrounds for championship matches: neutral places (no type is helped) with objects
// standing beside each animal from the start: trees, palm trees, rock spires, lampposts, rock pillars,
// or ice spires. When an attack is aimed at an animal, its crossfire can hit one of the objects beside
// it (more often when the attack misses), and the object falls: onto that animal, for a little extra
// damage, or in front of it, blocking the next attack on it. Fallen objects stay down.
export type BattlegroundId = "forest" | "beach" | "mountain" | "city" | "desert" | "tundra";

export interface Battleground {
  id: BattlegroundId;
  name: string;
  // Said at the start of the battle.
  intro: string;
  // What stands beside each animal.
  object: string;
}

export const BATTLEGROUNDS: Battleground[] = [
  { id: "forest", name: "Deep forest", intro: "A deep forest of tall pines. Stray attacks could bring the trees down!", object: "tree" },
  { id: "beach", name: "Stormy beach", intro: "A stormy beach lined with palms. Stray attacks could bring them down!", object: "palm tree" },
  { id: "mountain", name: "Mountain pass", intro: "A rocky mountain pass full of rock spires. Stray attacks could topple them!", object: "rock spire" },
  { id: "city", name: "City street", intro: "A city street at night. Stray attacks could knock over the lampposts!", object: "lamppost" },
  { id: "desert", name: "Desert canyon", intro: "A blazing desert canyon. Stray attacks could topple the rock pillars!", object: "rock pillar" },
  { id: "tundra", name: "Frozen tundra", intro: "A frozen tundra of ice spires. Stray attacks could shatter them!", object: "ice spire" },
];

// Objects standing beside each animal at the start.
export const OBJECTS_PER_SIDE = 2;
// How often an attack's crossfire hits an object beside its target: more often when it misses.
export const STRAY_ON_HIT = 0.2;
export const STRAY_ON_MISS = 0.5;
// How often a struck object falls onto the animal (the rest fall in front of it), and the extra damage:
// small, so no animal goes down in two hits even with a crash or two on top.
export const CRASH_SHARE = 0.6;
export const CHAOS_DAMAGE = 12;

export function battlegroundById(id: BattlegroundId): Battleground {
  return BATTLEGROUNDS.find((ground) => ground.id === id) ?? BATTLEGROUNDS[0];
}

// A battleground for a match, the same for the same seed.
export function pickBattleground(seed: number): BattlegroundId {
  const mixed = Math.imul(seed ^ 0x5bd1e995, 0x27d4eb2d) >>> 0;
  return BATTLEGROUNDS[mixed % BATTLEGROUNDS.length].id;
}
