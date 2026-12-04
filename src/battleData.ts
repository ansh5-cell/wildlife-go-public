// Everything a battle needs to know about animals: their types, their 5 moves (3 from their types and 2
// of their own), how fast they are, and how well each type of move works against each type of animal.
// The type names and matchups follow the classic 18-type idea; every move name is the game's own.
import { creatureNamed } from "./creatures";
import type { Animal } from "./animals";
import animalTypes from "./animalTypes.json";
import { APEX_SPEED, apexTypes, STAGE_MOVES, STAGE_NAMES, STAGE_SPEED, type Stage } from "./growth";

export const TYPES = [
  "Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting", "Poison", "Ground",
  "Flying", "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy",
] as const;
export type BattleType = (typeof TYPES)[number];

// For each attacking type, the defending types it's strong (2), weak (0.5), or useless (0) against.
const MATCHUPS: Record<BattleType, Partial<Record<BattleType, number>>> = {
  Normal: { Rock: 0.5, Ghost: 0, Steel: 0.5 },
  Fire: { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 2, Bug: 2, Rock: 0.5, Dragon: 0.5, Steel: 2 },
  Water: { Fire: 2, Water: 0.5, Grass: 0.5, Ground: 2, Rock: 2, Dragon: 0.5 },
  Electric: { Water: 2, Electric: 0.5, Grass: 0.5, Ground: 0, Flying: 2, Dragon: 0.5 },
  Grass: { Fire: 0.5, Water: 2, Grass: 0.5, Poison: 0.5, Ground: 2, Flying: 0.5, Bug: 0.5, Rock: 2, Dragon: 0.5, Steel: 0.5 },
  Ice: { Fire: 0.5, Water: 0.5, Grass: 2, Ice: 0.5, Ground: 2, Flying: 2, Dragon: 2, Steel: 0.5 },
  Fighting: { Normal: 2, Ice: 2, Poison: 0.5, Flying: 0.5, Psychic: 0.5, Bug: 0.5, Rock: 2, Ghost: 0, Dark: 2, Steel: 2, Fairy: 0.5 },
  Poison: { Grass: 2, Poison: 0.5, Ground: 0.5, Rock: 0.5, Ghost: 0.5, Steel: 0, Fairy: 2 },
  Ground: { Fire: 2, Electric: 2, Grass: 0.5, Poison: 2, Flying: 0, Bug: 0.5, Rock: 2, Steel: 2 },
  Flying: { Electric: 0.5, Grass: 2, Fighting: 2, Bug: 2, Rock: 0.5, Steel: 0.5 },
  Psychic: { Fighting: 2, Poison: 2, Psychic: 0.5, Dark: 0, Steel: 0.5 },
  Bug: { Fire: 0.5, Grass: 2, Fighting: 0.5, Poison: 0.5, Flying: 0.5, Psychic: 2, Ghost: 0.5, Dark: 2, Steel: 0.5, Fairy: 0.5 },
  Rock: { Fire: 2, Ice: 2, Fighting: 0.5, Ground: 0.5, Flying: 2, Bug: 2, Steel: 0.5 },
  Ghost: { Normal: 0, Psychic: 2, Ghost: 2, Dark: 0.5 },
  Dragon: { Dragon: 2, Steel: 0.5, Fairy: 0 },
  Dark: { Fighting: 0.5, Psychic: 2, Ghost: 2, Dark: 0.5, Fairy: 0.5 },
  Steel: { Fire: 0.5, Water: 0.5, Electric: 0.5, Ice: 2, Rock: 2, Steel: 0.5, Fairy: 2 },
  Fairy: { Fire: 0.5, Fighting: 2, Poison: 0.5, Dragon: 2, Dark: 2, Steel: 0.5 },
};

// How well a move of one type works against an animal: the matchups for each of its types, multiplied.
export function effectiveness(moveType: BattleType, defenderTypes: readonly BattleType[]): number {
  return defenderTypes.reduce((total, defender) => total * (MATCHUPS[moveType][defender] ?? 1), 1);
}

export interface Move {
  name: string;
  type: BattleType;
  // How hard it hits, and how likely it is to land, from 0 to 1.
  power: number;
  accuracy: number;
  // A super move: far stronger than the rest, but each team can use one only once per battle.
  oncePerBattle?: boolean;
  // A V move, from a V Crystal: stronger still, once per battle, then 2 battles' rest.
  vMove?: boolean;
}

const move = (name: string, type: BattleType, power: number, accuracy = 1): Move => ({ name, type, power, accuracy });

// Each type's moves, from light and sure to heavy and risky.
const TYPE_MOVES: Record<BattleType, Move[]> = {
  Normal: [move("Quick Strike", "Normal", 45), move("Headlong Rush", "Normal", 60), move("Stampede", "Normal", 80, 0.9), move("Mega Stomp", "Normal", 90, 0.85)],
  Fire: [move("Spark Flick", "Fire", 45), move("Flame Lash", "Fire", 60), move("Heat Surge", "Fire", 80, 0.9), move("Blaze Burst", "Fire", 90, 0.85)],
  Water: [move("Water Jet", "Water", 45), move("Wave Crash", "Water", 60), move("Riptide", "Water", 80, 0.9), move("Tidal Slam", "Water", 90, 0.85)],
  Electric: [move("Static Zap", "Electric", 45), move("Volt Dash", "Electric", 60), move("Thunder Jolt", "Electric", 80, 0.9), move("Storm Strike", "Electric", 90, 0.85)],
  Grass: [move("Leaf Flick", "Grass", 45), move("Vine Lash", "Grass", 60), move("Seed Storm", "Grass", 80, 0.9), move("Root Crush", "Grass", 90, 0.85)],
  Ice: [move("Frost Nip", "Ice", 45), move("Ice Shard Toss", "Ice", 60), move("Snow Squall", "Ice", 80, 0.9), move("Glacier Slam", "Ice", 90, 0.85)],
  Fighting: [move("Jab", "Fighting", 45), move("Power Kick", "Fighting", 60), move("Body Throw", "Fighting", 80, 0.9), move("Mighty Blow", "Fighting", 90, 0.85)],
  Poison: [move("Toxic Spit", "Poison", 45), move("Venom Fang", "Poison", 60), move("Poison Mist", "Poison", 80, 0.9), move("Venom Burst", "Poison", 90, 0.85)],
  Ground: [move("Dust Kick", "Ground", 45), move("Dig Strike", "Ground", 60), move("Mud Bomb", "Ground", 80, 0.9), move("Quake Stomp", "Ground", 90, 0.85)],
  Flying: [move("Wing Flick", "Flying", 45), move("Sky Swoop", "Flying", 60), move("Tailwind Strike", "Flying", 80, 0.9), move("Hurricane Dive", "Flying", 90, 0.85)],
  Psychic: [move("Mind Poke", "Psychic", 45), move("Psy Pulse", "Psychic", 60), move("Brain Wave", "Psychic", 80, 0.9), move("Mind Crush", "Psychic", 90, 0.85)],
  Bug: [move("Swarm Nip", "Bug", 45), move("Stinger Jab", "Bug", 60), move("Buzz Blitz", "Bug", 80, 0.9), move("Hive Rush", "Bug", 90, 0.85)],
  Rock: [move("Pebble Toss", "Rock", 45), move("Boulder Bash", "Rock", 60), move("Stone Storm", "Rock", 80, 0.9), move("Landslide", "Rock", 90, 0.85)],
  Ghost: [move("Spook", "Ghost", 45), move("Shadow Swipe", "Ghost", 60), move("Haunt", "Ghost", 80, 0.9), move("Phantom Strike", "Ghost", 90, 0.85)],
  Dragon: [move("Drake Snap", "Dragon", 45), move("Scale Rush", "Dragon", 60), move("Dragon Howl", "Dragon", 80, 0.9), move("Wyrm Fury", "Dragon", 90, 0.85)],
  Dark: [move("Sneak Bite", "Dark", 45), move("Night Swipe", "Dark", 60), move("Shadow Ambush", "Dark", 80, 0.9), move("Midnight Fang", "Dark", 90, 0.85)],
  Steel: [move("Iron Tap", "Steel", 45), move("Steel Bash", "Steel", 60), move("Iron Crush", "Steel", 80, 0.9), move("Titan Slam", "Steel", 90, 0.85)],
  Fairy: [move("Sparkle", "Fairy", 45), move("Charm Strike", "Fairy", 60), move("Pixie Burst", "Fairy", 80, 0.9), move("Moon Glow", "Fairy", 90, 0.85)],
};

// The moves an animal "just knows", by what kind of animal it is.
const NATURAL_MOVES: Record<string, Move[]> = {
  Mammal: [move("Bite", "Dark", 55), move("Pounce", "Normal", 60), move("Claw Swipe", "Normal", 55), move("Charge", "Fighting", 60, 0.95), move("Tail Whack", "Normal", 50)],
  Bird: [move("Peck", "Flying", 50), move("Wing Slap", "Flying", 55), move("Dive Bomb", "Flying", 70, 0.85), move("Screech Blast", "Normal", 55), move("Talon Grab", "Fighting", 60, 0.95)],
  Reptile: [move("Tail Lash", "Normal", 55), move("Scale Bash", "Rock", 55), move("Lunge Bite", "Dark", 60, 0.95), move("Coil Squeeze", "Fighting", 55)],
  Amphibian: [move("Tongue Lash", "Normal", 55), move("Splash Kick", "Water", 50), move("Slime Toss", "Poison", 55), move("Leap Strike", "Fighting", 60, 0.95)],
  Fish: [move("Fin Slap", "Water", 50), move("Bubble Burst", "Water", 55), move("Belly Flop", "Normal", 60, 0.95), move("Tail Splash", "Water", 55)],
  Mollusk: [move("Ink Cloud", "Dark", 55), move("Tentacle Wrap", "Water", 60), move("Sucker Grab", "Fighting", 55)],
};

// Each type's super move. At 150 power (other moves top out at 90), it hits far harder than anything
// else the animal knows, and it never misses.
export const SUPER_MOVE_POWER = 150;
const SUPER_MOVE_NAMES: Record<BattleType, string> = {
  Normal: "Wild Frenzy",
  Fire: "Firestorm Fury",
  Water: "Tsunami Crash",
  Electric: "Lightning Storm",
  Grass: "Jungle Wrath",
  Ice: "Blizzard Fury",
  Fighting: "Final Strike",
  Poison: "Toxic Torrent",
  Ground: "Earth Shatter",
  Flying: "Sky Tempest",
  Psychic: "Mind Storm",
  Bug: "Swarm Frenzy",
  Rock: "Rockfall Fury",
  Ghost: "Spirit Storm",
  Dragon: "Dragon Fury",
  Dark: "Eclipse Strike",
  Steel: "Titan Breaker",
  Fairy: "Starlight Burst",
};

export function superMove(type: BattleType): Move {
  return { name: SUPER_MOVE_NAMES[type], type, power: SUPER_MOVE_POWER, accuracy: 1, oncePerBattle: true };
}

// Each type's V move, the strongest move in the game.
export const V_MOVE_POWER = 250;
const V_MOVE_NAMES: Record<BattleType, string> = {
  Normal: "V-Rampage",
  Fire: "V-Inferno",
  Water: "V-Maelstrom",
  Electric: "V-Thunderclap",
  Grass: "V-Overgrowth",
  Ice: "V-Absolute Zero",
  Fighting: "V-Knockout",
  Poison: "V-Plague",
  Ground: "V-Earthquake",
  Flying: "V-Cyclone",
  Psychic: "V-Mindbreak",
  Bug: "V-Swarmstorm",
  Rock: "V-Meteor",
  Ghost: "V-Soulrend",
  Dragon: "V-Dragonfall",
  Dark: "V-Blackout",
  Steel: "V-Ironclad",
  Fairy: "V-Supernova",
};

export function vMove(type: BattleType): Move {
  return { name: V_MOVE_NAMES[type], type, power: V_MOVE_POWER, accuracy: 1, vMove: true };
}

// Plenty of health, so battles go back and forth (see MAX_HIT_SHARE in battle.ts).
export const MAX_HP = 250;
const SPEED_BY_RARITY: Record<string, number> = { Common: 40, Uncommon: 50, Rare: 60, Epic: 70, Legendary: 80 };

export interface BattleAnimal {
  animal: Animal;
  types: BattleType[];
  moves: Move[];
  speed: number;
  stage: Stage;
  // Apex Evolved (for the rest of this battle).
  apex: boolean;
  hasVMove: boolean;
  // Hearts of bond with its player, which set how strong its Apex form is.
  bond: number;
}

export interface BattleForm {
  stage?: Stage;
  apex?: boolean;
  // Whether it has a V Crystal, so knows its V move.
  vMove?: boolean;
  bond?: number;
}

// How much stronger an Apex move is than the ordinary move it comes from.
const APEX_MOVE_BONUS = 20;

// An Apex form's moves, replacing its ordinary ones: the strongest moves of its 3 types, made stronger.
function apexMoves(types: readonly BattleType[]): Move[] {
  const strongest = (type: BattleType, rank: number): Move => {
    const moves = [...TYPE_MOVES[type]].sort((first, second) => second.power - first.power);
    return { ...moves[rank], name: `Apex ${moves[rank].name}`, power: moves[rank].power + APEX_MOVE_BONUS };
  };
  return [strongest(types[0], 0), strongest(types[1], 0), strongest(types[2], 0), strongest(types[0], 1), strongest(types[1], 1)];
}

// A small number from an animal's id, so its picks are the same every battle.
function pickFrom<T>(items: T[], seed: number, count: number): T[] {
  const picked: T[] = [];
  for (let index = 0; picked.length < Math.min(count, items.length); index++) {
    const item = items[(seed * 7 + index * 13) % items.length];
    if (!picked.includes(item)) {
      picked.push(item);
    }
  }
  return picked;
}

export function typesOf(animal: Pick<Animal, "name">): BattleType[] {
  const listed = creatureNamed(animal.name)?.types ?? (animalTypes as Record<string, string[]>)[animal.name] ?? ["Normal"];
  return listed.filter((type): type is BattleType => (TYPES as readonly string[]).includes(type));
}

// An animal ready for battle. A full-grown adult knows 3 moves from its types (2 from its first and 1
// from its second, if it has two) and 2 natural moves; a baby knows its natural moves and its first type
// move, and learns the other type moves as it grows. Every animal also knows a super move of its (first)
// type, and a V move if it has a V Crystal. Speed comes from its rarity and stage. Apex Evolved, it's
// faster and may gain a type.
export function battleAnimal(animal: Animal, { stage = "adult", apex = false, vMove: knowsVMove = false, bond = 0 }: BattleForm = {}): BattleAnimal {
  const ownTypes = typesOf(animal);
  const seed = animal.taxonId;
  const typeMoves =
    ownTypes.length === 1
      ? pickFrom(TYPE_MOVES[ownTypes[0]], seed, 3)
      : [...pickFrom(TYPE_MOVES[ownTypes[0]], seed, 2), ...pickFrom(TYPE_MOVES[ownTypes[1]], seed + 1, 1)];
  const natural = pickFrom(NATURAL_MOVES[animal.animalGroup] ?? NATURAL_MOVES.Mammal, seed + 3, 2);
  const knownTypeMoves = typeMoves.slice(0, STAGE_MOVES[stage] - natural.length);
  const types = apex ? apexTypes(ownTypes, (attackers, defenders) => attackers.some((type) => effectiveness(type, defenders) > 0)) : ownTypes;
  // A creature (a night demon) fights with its own powers instead.
  const powers = creatureNamed(animal.name)?.powers;
  const ordinaryMoves = powers ?? [...knownTypeMoves, ...natural];
  const moves = [...(apex ? apexMoves(types) : ordinaryMoves), superMove(ownTypes[0])];
  if (knowsVMove) {
    moves.push(vMove(ownTypes[0]));
  }
  const speed = (SPEED_BY_RARITY[animal.rarity.name] ?? 50) + (seed % 15) + STAGE_SPEED[stage] + (apex ? APEX_SPEED : 0);
  return { animal, types, moves, speed, stage, apex, hasVMove: knowsVMove, bond };
}

// The name shown in battle: "Apex Red Fox", "Kid Red Fox", or just "Red Fox" for an adult.
export function battleName(battler: BattleAnimal): string {
  if (battler.apex) {
    return `Apex ${battler.animal.name}`;
  }
  return battler.stage === "adult" ? battler.animal.name : `${STAGE_NAMES[battler.stage]} ${battler.animal.name}`;
}
