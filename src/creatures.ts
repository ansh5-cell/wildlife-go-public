// Creatures that battle like animals but aren't real species (the night demons): their types and the
// powers they fight with. Kept here so battle rules can look them up without depending on the demons
// themselves.
import type { BattleType, Move } from "./battleData";

interface Creature {
  types: BattleType[];
  // The creature's own powers, used in place of an animal's type and natural moves.
  powers: Move[];
}

const creatures = new Map<string, Creature>();

export function addCreature(name: string, creature: Creature): void {
  creatures.set(name, creature);
}

export function creatureNamed(name: string): Creature | undefined {
  return creatures.get(name);
}
