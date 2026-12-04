// How each move is acted out on the battlefield. Contact moves have the attacker cross the field and
// physically hit the other animal; shot moves have it charge up where it stands and fire something.
import type { BattleType } from "./battleData";

export type ContactStyle =
  // Runs straight through the target, head down.
  | "charge"
  // Rears back and snaps its jaws shut on the target.
  | "bite"
  // A burst of quick strikes.
  | "flurry"
  // Spins to whip a tail, vine, or wing across the target.
  | "spin"
  // Leaps high and crashes down on top of the target.
  | "slam"
  // Grabs the target and squeezes, shaking it, then throws it down.
  | "grab"
  // Vanishes, reappears behind the target, and strikes.
  | "ambush"
  // Burrows underground and bursts up under the target.
  | "dig";

export type ShotStyle =
  // A ball of energy (or spit, or a bubble) flies straight across.
  | "projectile"
  // Something heavy thrown in a high arc.
  | "lob"
  // A steady beam from the attacker to the target.
  | "beam"
  // Rings of sound, mist, or a shockwave roll across the field.
  | "wave"
  // Lightning, rocks, seeds, or snow come down on the target from the sky.
  | "sky"
  // The target is lifted into the air by the mind, then slammed down.
  | "lift";

export type MoveStyle = { kind: "contact"; style: ContactStyle } | { kind: "shot"; style: ShotStyle };

const contact = (style: ContactStyle): MoveStyle => ({ kind: "contact", style });
const shot = (style: ShotStyle): MoveStyle => ({ kind: "shot", style });

const STYLES: Record<string, MoveStyle> = {
  // Normal
  "Quick Strike": contact("flurry"),
  "Headlong Rush": contact("charge"),
  Stampede: contact("charge"),
  "Mega Stomp": contact("slam"),
  // Fire
  "Spark Flick": shot("projectile"),
  "Flame Lash": contact("spin"),
  "Heat Surge": shot("beam"),
  "Blaze Burst": shot("projectile"),
  // Water
  "Water Jet": shot("beam"),
  "Wave Crash": shot("wave"),
  Riptide: shot("wave"),
  "Tidal Slam": contact("slam"),
  // Electric
  "Static Zap": shot("beam"),
  "Volt Dash": contact("charge"),
  "Thunder Jolt": shot("sky"),
  "Storm Strike": contact("flurry"),
  // Grass
  "Leaf Flick": shot("projectile"),
  "Vine Lash": contact("spin"),
  "Seed Storm": shot("sky"),
  "Root Crush": contact("slam"),
  // Ice
  "Frost Nip": contact("bite"),
  "Ice Shard Toss": shot("lob"),
  "Snow Squall": shot("sky"),
  "Glacier Slam": contact("slam"),
  // Fighting
  Jab: contact("flurry"),
  "Power Kick": contact("spin"),
  "Body Throw": contact("grab"),
  "Mighty Blow": contact("charge"),
  // Poison
  "Toxic Spit": shot("projectile"),
  "Venom Fang": contact("bite"),
  "Poison Mist": shot("wave"),
  "Venom Burst": shot("projectile"),
  // Ground
  "Dust Kick": contact("spin"),
  "Dig Strike": contact("dig"),
  "Mud Bomb": shot("lob"),
  "Quake Stomp": shot("wave"),
  // Flying
  "Wing Flick": shot("projectile"),
  "Sky Swoop": contact("slam"),
  "Tailwind Strike": contact("charge"),
  "Hurricane Dive": contact("slam"),
  // Psychic
  "Mind Poke": shot("projectile"),
  "Psy Pulse": shot("beam"),
  "Brain Wave": shot("wave"),
  "Mind Crush": shot("lift"),
  // Bug
  "Swarm Nip": contact("flurry"),
  "Stinger Jab": contact("bite"),
  "Buzz Blitz": contact("flurry"),
  "Hive Rush": contact("charge"),
  // Rock
  "Pebble Toss": shot("lob"),
  "Boulder Bash": contact("charge"),
  "Stone Storm": shot("sky"),
  Landslide: shot("sky"),
  // Ghost
  Spook: contact("ambush"),
  "Shadow Swipe": contact("flurry"),
  Haunt: shot("wave"),
  "Phantom Strike": contact("ambush"),
  // Dragon
  "Drake Snap": contact("bite"),
  "Scale Rush": contact("charge"),
  "Dragon Howl": shot("wave"),
  "Wyrm Fury": contact("flurry"),
  // Dark
  "Sneak Bite": contact("ambush"),
  "Night Swipe": contact("flurry"),
  "Shadow Ambush": contact("ambush"),
  "Midnight Fang": contact("bite"),
  // Steel
  "Iron Tap": contact("flurry"),
  "Steel Bash": contact("charge"),
  "Iron Crush": contact("slam"),
  "Titan Slam": contact("slam"),
  // Fairy
  Sparkle: shot("projectile"),
  "Charm Strike": contact("flurry"),
  "Pixie Burst": shot("projectile"),
  "Moon Glow": shot("beam"),
  // Each animal group's own moves.
  Bite: contact("bite"),
  Pounce: contact("slam"),
  "Claw Swipe": contact("flurry"),
  Charge: contact("charge"),
  "Tail Whack": contact("spin"),
  Peck: contact("flurry"),
  "Wing Slap": contact("spin"),
  "Dive Bomb": contact("slam"),
  "Screech Blast": shot("wave"),
  "Talon Grab": contact("grab"),
  "Tail Lash": contact("spin"),
  "Scale Bash": contact("charge"),
  "Lunge Bite": contact("bite"),
  "Coil Squeeze": contact("grab"),
  "Tongue Lash": contact("spin"),
  "Splash Kick": contact("spin"),
  "Slime Toss": shot("lob"),
  "Leap Strike": contact("slam"),
  "Fin Slap": contact("spin"),
  "Bubble Burst": shot("projectile"),
  "Belly Flop": contact("slam"),
  "Tail Splash": shot("wave"),
  "Ink Cloud": shot("wave"),
  "Tentacle Wrap": contact("grab"),
  "Sucker Grab": contact("grab"),
  // Super moves, one per type.
  "Wild Frenzy": contact("flurry"),
  "Firestorm Fury": shot("projectile"),
  "Tsunami Crash": shot("wave"),
  "Lightning Storm": shot("sky"),
  "Jungle Wrath": shot("sky"),
  "Blizzard Fury": shot("sky"),
  "Final Strike": contact("charge"),
  "Toxic Torrent": shot("beam"),
  "Earth Shatter": shot("wave"),
  "Sky Tempest": contact("slam"),
  "Mind Storm": shot("lift"),
  "Swarm Frenzy": contact("flurry"),
  "Rockfall Fury": shot("sky"),
  "Spirit Storm": contact("ambush"),
  "Dragon Fury": shot("projectile"),
  "Eclipse Strike": contact("ambush"),
  "Titan Breaker": contact("slam"),
  "Starlight Burst": shot("beam"),
};

// Types whose unknown moves are more likely shots than blows.
const SHOOTING_TYPES: BattleType[] = ["Fire", "Water", "Electric", "Ice", "Psychic", "Fairy", "Poison"];

export function moveStyle(name: string, type: BattleType): MoveStyle {
  // An Apex move is acted out like the ordinary move it comes from.
  return STYLES[name.replace(/^Apex /, "")] ?? (SHOOTING_TYPES.includes(type) ? shot("projectile") : contact("charge"));
}

// Every move with its own style, for tests.
export function styledMoveNames(): string[] {
  return Object.keys(STYLES);
}
