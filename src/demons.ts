// Night demons (Ansh's idea, mixing in a demon-hunting story): once a player has won the championship,
// demons come out on campus at night. Each has a random Night Art, a power that gives it its types and
// its strength. They wander, and when they sense a player nearby they hunt them down and attack; the
// player picks one of their animals, which fights the demon itself, right there on the map. Demons have
// no animals: they fight with the powers of their Night Art. Walls don't stop them, so they follow the
// player into buildings and up to any floor. All the demons and their powers are the game's own.
import type { Animal } from "./animals";
import type { TeamMember } from "./battle";
import type { BattleType, Move } from "./battleData";
import { type CharacterLook, DEFAULT_LOOK } from "./characterLook";
import { addCreature } from "./creatures";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { rarityForWorldSightings } from "./rarity";

// Night is 8 pm to 6 am, by the player's own clock.
export const NIGHT_STARTS_HOUR = 20;
export const NIGHT_ENDS_HOUR = 6;
// How many demons are out around the player at once, and how far away they appear.
export const DEMONS_AT_ONCE = 3;
const APPEAR_FROM_METERS = 50;
const APPEAR_TO_METERS = 110;
// A demon senses a player this close and hunts them; it attacks once it's this close, leaving room for
// the player's animal to fight it in between.
export const SENSE_METERS = 45;
export const ATTACK_METERS = 6;
const WANDER_SPEED = 0.9;
const HUNT_SPEED = 2.4;
// How fast a hunting demon rises (or sinks) to the player's floor, in meters a second.
const CLIMB_SPEED = 1.5;

export interface NightArt {
  name: string;
  types: [BattleType, BattleType];
  // What it does, for the warning when a demon attacks.
  line: string;
  // Whether it carries a V move (the strongest Night Arts).
  vMove: boolean;
  // The 4 powers it fights with, from light and sure to heavy and risky.
  powers: Move[];
}

// A Night Art's powers: two of each of its types, a little stronger than an animal's moves.
function powers(types: [BattleType, BattleType], names: [string, string, string, string]): Move[] {
  return [
    { name: names[0], type: types[0], power: 55, accuracy: 1 },
    { name: names[1], type: types[1], power: 70, accuracy: 1 },
    { name: names[2], type: types[0], power: 85, accuracy: 0.9 },
    { name: names[3], type: types[1], power: 95, accuracy: 0.85 },
  ];
}

function nightArt(name: string, types: [BattleType, BattleType], line: string, vMove: boolean, powerNames: [string, string, string, string]): NightArt {
  return { name, types, line, vMove, powers: powers(types, powerNames) };
}

export const NIGHT_ARTS: NightArt[] = [
  nightArt("Ember Lash", ["Fire", "Dark"], "Whips of black fire crack around it.", true, ["Cinder Whip", "Ash Smother", "Black Flame Lash", "Pyre of Night"]),
  nightArt("Frost Breath", ["Ice", "Ghost"], "Its breath freezes the air in a white cloud.", false, ["Rime Breath", "Wailing Chill", "Glacier Fang", "Frozen Soul"]),
  nightArt("Shadow Step", ["Ghost", "Dark"], "It melts into the dark and appears behind you.", true, ["Shade Swipe", "Behind You", "Phantom Rend", "Vanishing Strike"]),
  nightArt("Storm Howl", ["Electric", "Dark"], "Lightning crawls across its back when it howls.", false, ["Static Snarl", "Thunder Dark", "Howling Bolt", "Blackout Storm"]),
  nightArt("Thorn Bloom", ["Poison", "Grass"], "Poisoned thorns burst from the ground where it walks.", false, ["Venom Prick", "Bramble Bind", "Toxic Bloom", "Thornfield"]),
  nightArt("Stone Hide", ["Rock", "Steel"], "Its skin hardens into armor that blades can't scratch.", true, ["Gravel Fist", "Iron Hide Slam", "Boulder Crush", "Ironclad Hammer"]),
  nightArt("Mind Fog", ["Psychic", "Dark"], "A red fog fills your head with whispers.", false, ["Whisper", "Red Fog", "Mind Spike", "Nightmare"]),
  nightArt("Riptide Grip", ["Water", "Fighting"], "Black water coils around its arms like ropes.", false, ["Black Water Jab", "Coiling Grip", "Undertow", "Drowning Throw"]),
];

const DEMON_NAMES = ["Hollowmaw", "Ashgrin", "Veilclaw", "Mirefang", "Duskwretch", "Gloomhorn", "Cinderjaw", "Nightrend", "Grimveil", "Sorrowtusk"];

export interface Demon {
  id: string;
  name: string;
  art: NightArt;
  // The demon itself in battle, fighting with its Night Art's powers.
  creature: Animal;
  // How it looks walking the campus.
  look: CharacterLook;
  location: LngLat;
  // How high above the ground it is: it climbs to the player's floor while hunting them.
  height: number;
  // Where it's wandering to.
  wanderTo: LngLat;
}

export function isNight(date: Date): boolean {
  const hour = date.getHours();
  return hour >= NIGHT_STARTS_HOUR || hour < NIGHT_ENDS_HOUR;
}

// Demons come out for players who've won the championship (or anyone, on the ?demons test link).
export function demonsAreOut(date: Date, championshipTitles: number, isTestLink = false): boolean {
  return isTestLink || (championshipTitles > 0 && isNight(date));
}

// A steady random number from a seed, so a demon's parts fit together.
function pick<T>(list: readonly T[], seed: number): T {
  return list[Math.abs(Math.floor(seed)) % list.length];
}

// A new demon near the player, from a random number (each demon different).
export function makeDemon(seed: number, near: LngLat, random: () => number = Math.random): Demon {
  const art = pick(NIGHT_ARTS, seed * 7 + 3);
  const name = pick(DEMON_NAMES, seed * 13 + 1);
  const creatureName = `Demon ${name}`;
  addCreature(creatureName, { types: art.types, powers: art.powers });
  const creature: Animal = {
    taxonId: -1000 - seed,
    name: creatureName,
    scientificName: "Daemon noctis",
    animalGroup: "Mammal",
    nativeTo: "The night",
    fact: `A demon of the night. Its Night Art, ${art.name}: ${art.line}`,
    isLocal: false,
    habitat: "outdoor",
    worldSightings: 1,
    thumbnailUrl: "",
    photoUrl: "",
    photoCredit: "",
    rarity: rarityForWorldSightings(1),
  };
  const location = pointInDirection(near, random() * 360, APPEAR_FROM_METERS + random() * (APPEAR_TO_METERS - APPEAR_FROM_METERS));
  return {
    id: `demon-${seed}`,
    name,
    art,
    creature,
    look: demonLook(art, seed),
    location,
    height: 0,
    wanderTo: pointInDirection(location, random() * 360, 15),
  };
}

// A demon walking campus: gray or ashen skin, wild white or black hair, dark tattered clothes, and the
// gear of its Night Art's first type (horns, flames, frost...).
function demonLook(art: NightArt, seed: number): CharacterLook {
  return {
    ...DEFAULT_LOOK,
    body: seed % 3 === 0 ? "female" : "male",
    height: 1.15 + (seed % 4) * 0.05,
    build: "athletic",
    face: 9000 + seed,
    skin: pick(["#8a8f9a", "#6e6a78", "#a89aa0", "#5c6670"], seed),
    hairStyle: pick<CharacterLook["hairStyle"]>(["long", "spiky", "curly"], seed),
    hairColor: pick(["#f2f2f2", "#141414", "#7a1020"], seed * 3),
    top: "hoodie",
    topColor: "#1a1420",
    bottom: "pants",
    bottomColor: "#2a1a1a",
    shoes: "boots",
    shoeColor: "#141414",
    gear: art.types[0],
  };
}

// The demon in battle, alone: no animals and no Apex Stone, just its powers, and a V move if its Night
// Art has one.
export function demonTeam(demon: Demon): TeamMember[] {
  return [{ animal: demon.creature, stage: "adult", growth: null, apexStone: false, vCrystal: demon.art.vMove, bond: 0 }];
}

// Moves a demon for one frame: hunting the player fast when it senses them (straight through walls, and
// rising to the player's floor), otherwise wandering on the ground. Says whether it's close enough to
// attack: near the player and on their floor.
export function moveDemon(
  demon: Demon,
  player: LngLat,
  seconds: number,
  random: () => number = Math.random,
  playerHeight = 0,
): { attacks: boolean; hunting: boolean } {
  const away = distanceInMeters(demon.location, player);
  const hunting = away <= SENSE_METERS;
  const toHeight = (hunting ? playerHeight : 0) - demon.height;
  demon.height += Math.sign(toHeight) * Math.min(Math.abs(toHeight), CLIMB_SPEED * seconds);
  const onPlayerFloor = Math.abs(demon.height - playerHeight) < 1;
  if (hunting && away <= ATTACK_METERS && onPlayerFloor) {
    return { attacks: true, hunting };
  }
  const target = hunting ? player : demon.wanderTo;
  const toTarget = distanceInMeters(demon.location, target);
  const step = Math.min(toTarget, (hunting ? HUNT_SPEED : WANDER_SPEED) * seconds);
  if (toTarget > 0.01) {
    const share = step / toTarget;
    demon.location = [demon.location[0] + (target[0] - demon.location[0]) * share, demon.location[1] + (target[1] - demon.location[1]) * share];
  }
  if (!hunting && toTarget < 1) {
    demon.wanderTo = pointInDirection(demon.location, random() * 360, 10 + random() * 15);
  }
  return { attacks: false, hunting };
}
