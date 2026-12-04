// The story's cutscenes, from STORY.md: every line acted out. Each Gym Leader's backstory plays on its
// own set with the animal that changed their life; Professor Marsh and Kai have their scenes; and every
// Gym Leader and Kai react when you win or lose.
import type { BattleType } from "./battleData";
import type { CharacterLook } from "./characterLook";
import type { Actor, CastMember, Cutscene, Shot } from "./cutscene";
import type { Effect, SetId } from "./cutsceneSets";
import type { Gesture } from "./gestures";
import { KAI_BATTLES, MARSH_SCENES } from "./story";
import { GYM_STORIES, KAI, PROFESSOR_MARSH } from "./storyCharacters";
import type { VoiceProfile } from "./voice";

// Everyone's voice: a woman's or a man's, higher or lower, faster or slower, to suit them.
const VOICES: Record<string, VoiceProfile> = {
  Marsh: { body: "female", pitch: 0.95, rate: 0.95 },
  Kai: { body: "male", pitch: 1.15, rate: 1.12 },
  Normal: { body: "female", pitch: 1.05, rate: 1 },
  Fire: { body: "male", pitch: 0.85, rate: 1.1 },
  Water: { body: "female", pitch: 0.95, rate: 0.85 },
  Electric: { body: "male", pitch: 1.2, rate: 1.25 },
  Grass: { body: "female", pitch: 1.15, rate: 0.85 },
  Ice: { body: "female", pitch: 0.9, rate: 0.9 },
  Fighting: { body: "male", pitch: 0.7, rate: 0.85 },
  Poison: { body: "female", pitch: 0.9, rate: 1 },
  Ground: { body: "male", pitch: 0.85, rate: 0.9 },
  Flying: { body: "female", pitch: 1.1, rate: 1 },
  Psychic: { body: "female", pitch: 0.85, rate: 0.82 },
  Rock: { body: "male", pitch: 0.6, rate: 0.8 },
  Ghost: { body: "male", pitch: 1.1, rate: 0.95 },
  Dragon: { body: "male", pitch: 0.8, rate: 0.95 },
  Dark: { body: "female", pitch: 0.95, rate: 1.05 },
  Steel: { body: "female", pitch: 1, rate: 1.05 },
  Fairy: { body: "female", pitch: 1.4, rate: 1.15 },
};

type Vec3 = [number, number, number];

// Camera moves used again and again: a slow push in on someone's face, a wide shot of the set, and a
// low shot looking up (for big moments).
const closeUp = (x = 0, z = 0): Shot["camera"] => ({ from: [x + 1.4, 1.75, z + 3.4], to: [x + 0.7, 1.68, z + 2.6], look: [x, 1.5, z] });
const wide = (look: Vec3 = [0, 1, 0]): Shot["camera"] => ({ from: [0, 3.2, 10], to: [1.5, 2.6, 8], look });
const lowAngle = (x = 0, z = 0): Shot["camera"] => ({ from: [x - 2, 0.6, z + 4], to: [x - 1, 0.8, z + 3.4], look: [x, 1.7, z] });
const sweep = (look: Vec3 = [0, 1, 0]): Shot["camera"] => ({ from: [-7, 2.4, 6], to: [7, 2.6, 6], look });

const person = (name: string, look: CharacterLook, voice: VoiceProfile): CastMember => ({ kind: "person", name, look, voice });
const animal = (name: string, height = 1.1): CastMember => ({ kind: "animal", animal: name, height });

function shot(set: SetId, speaker: string | undefined, line: string | undefined, actors: Actor[], camera: Shot["camera"], effects: Effect[] = []): Shot {
  return { set, speaker, line, actors, camera, effects };
}

const at = (id: string, x: number, z: number, parts: Partial<Actor> = {}): Actor => ({ id, at: [x, z], ...parts });
const doing = (id: string, x: number, z: number, gesture: Gesture, parts: Partial<Actor> = {}): Actor => at(id, x, z, { gesture, ...parts });

// Each Gym Leader's story, line by line: where it happens, what they do, and the animal in it.
interface GymScript {
  animal: string;
  animalHeight?: number;
  shots: (lines: string[]) => Shot[];
}

const GYM_SCRIPTS: Record<string, GymScript> = {
  Normal: {
    animal: "Eastern Gray Squirrel",
    animalHeight: 0.5,
    shots: ([first, second, third]) => [
      shot("gymFront", "leader", first, [doing("leader", 0, 0, "talk")], closeUp()),
      shot("quad", "leader", second, [doing("leader", 0, 0, "cry"), at("animal", 4, 2, { to: [1, 0.6], faceToward: "leader" })], wide([0.5, 0.8, 0])),
      shot("quad", "leader", third, [doing("leader", 0, 0, "cheer", { facing: 20 }), at("animal", 1.2, 0.6, { animalAction: "attack" })], lowAngle(), ["confetti"]),
    ],
  },
  Fire: {
    animal: "Red Fox",
    animalHeight: 0.8,
    shots: ([first, second, third]) => [
      shot("lab", "leader", first, [at("leader", 0, 0, { motion: "Working", facing: 180 }), at("partner", -2, -0.5, { motion: "Working", facing: 180 })], { from: [2.5, 2, 4], to: [1.5, 1.8, 3.2], look: [0, 1.2, -1] }, ["sparks"]),
      shot("lab", "leader", second, [doing("leader", 2.5, 1.5, "shiver", { facing: 200 }), at("partner", -1, -1.5, { motion: "Death" }), at("animal", 4, 3, { to: [-0.6, -1.2] })], wide([0, 1, -1]), ["fire", "smoke"]),
      shot("lab", "leader", third, [doing("leader", 0, 0.5, "flex"), at("animal", 1.2, 0.8, { facing: 0 })], lowAngle(0, 0.5), ["fire"]),
    ],
  },
  Water: {
    animal: "Humpback Whale",
    animalHeight: 3,
    shots: ([first, second, third]) => [
      shot("lake", "leader", first, [doing("leader", 0, 0, "talk")], closeUp()),
      shot("lake", "leader", second, [doing("leader", 0, -8, "shiver", { y: -0.9, facing: 180 }), at("animal", 1, -11, { y: -1.6, animalAction: "walk" })], { from: [6, 4, 2], to: [4, 3, -1], look: [0, 0, -9] }, ["rain", "splash"]),
      shot("lake", "leader", third, [doing("leader", 0, -1, "lookAround", { facing: 180 })], { from: [0, 1.6, 4], to: [0, 1.8, 2.5], look: [0, 1, -20] }, ["sunrise"]),
    ],
  },
  Electric: {
    animal: "Common Raccoon",
    animalHeight: 0.6,
    shots: ([first, second, third]) => [
      shot("workshop", "leader", first, [at("leader", 0, -0.8, { motion: "Working", facing: 180 })], { from: [2.4, 2, 3], to: [1.4, 1.8, 2.2], look: [0, 1.2, -1.5] }),
      shot("workshop", "leader", second, [doing("leader", -2, 1, "cheer", { facing: 120 }), at("animal", 2.6, -1.6, { animalAction: "attack", faceToward: "leader" })], wide([0, 1, -1]), ["lightning", "sparks"]),
      shot("workshop", "leader", third, [doing("leader", 0, 0, "talk"), at("animal", 1, 0.6, { faceToward: "leader" })], closeUp()),
    ],
  },
  Grass: {
    animal: "Eastern Cottontail",
    animalHeight: 0.45,
    shots: ([first, second, third]) => [
      shot("farm", "leader", first, [doing("leader", 0, 0, "cry")], closeUp(), ["dust"]),
      shot("farm", "leader", second, [doing("leader", -1, 0, "kneel", { facing: 60 }), at("animal", 3, 1, { to: [0.2, 0.4] })], wide([0, 0.6, 0]), ["growGrass"]),
      shot("farm", "leader", third, [at("leader", -3, 2, { to: [3, -2], motion: "Walk" }), at("animal", -2, 2.6, { to: [4, -1.4] })], sweep([0, 0.8, 0]), ["growGrass", "leaves"]),
    ],
  },
  Ice: {
    animal: "Arctic Fox",
    animalHeight: 0.6,
    shots: ([first, second, third]) => [
      shot("whiteout", "leader", first, [doing("leader", 0, 0, "crossArms")], closeUp(), ["snow"]),
      shot("whiteout", "leader", second, [doing("leader", 0, 0, "kneel", { facing: 30 }), at("animal", 0.7, 0.5, { faceToward: "leader" })], { from: [3, 1.4, 3], to: [2, 1.2, 2.2], look: [0.3, 0.6, 0] }, ["whiteout"]),
      shot("whiteout", "leader", third, [doing("leader", 0, 0, "nod"), at("animal", 0.9, 0.4)], lowAngle(), ["sunrise", "snow"]),
    ],
  },
  Fighting: {
    animal: "Gray Wolf",
    animalHeight: 1,
    shots: ([first, second, third]) => [
      shot("rehab", "leader", first, [doing("leader", 0, 0, "flex")], lowAngle()),
      shot("rehab", "leader", second, [doing("leader", 0, 0, "kneel", { facing: 40 }), at("animal", 1.6, 0.8, { animalAction: "attack", faceToward: "leader" })], wide([0, 0.8, 0])),
      shot("rehab", "leader", third, [doing("leader", 0, 0, "bow"), at("animal", 1.2, 0.4)], closeUp()),
    ],
  },
  Poison: {
    animal: "Dyeing Poison Dart Frog",
    animalHeight: 0.35,
    shots: ([first, second, third]) => [
      shot("venomLab", "leader", first, [doing("leader", 0, 0, "crossArms")], closeUp()),
      shot("venomLab", "leader", second, [doing("leader", 0, -1.8, "think", { facing: 180 }), at("animal", 0, -4, { y: 1.1, facing: 0 })], { from: [1.5, 1.9, 1], to: [0.6, 1.6, -0.6], look: [0, 1.2, -4] }),
      shot("venomLab", "leader", third, [doing("leader", 0, 0, "shrug")], closeUp()),
    ],
  },
  Ground: {
    animal: "European Badger",
    animalHeight: 0.6,
    shots: ([first, second, third]) => [
      shot("badlands", "leader", first, [doing("leader", 0, 0, "talk")], closeUp(), ["dust"]),
      shot("badlands", "leader", second, [doing("leader", 0, 0, "cry", { y: -0.9 }), at("animal", 1.2, 0.8, { animalAction: "attack", faceToward: "leader" })], wide([0, 0.4, 0]), ["dust"]),
      shot("badlands", "leader", third, [doing("leader", 0, 0, "lookAround"), at("animal", 1, 0.6)], sweep([0, 1, 0])),
    ],
  },
  Flying: {
    animal: "Bald Eagle",
    animalHeight: 0.9,
    shots: ([first, second, third]) => [
      shot("rooftop", "leader", first, [doing("leader", 0, 0, "talk")], closeUp(), ["night", "stars"]),
      shot("rooftop", "leader", second, [doing("leader", 0, 2, "kneel", { facing: 20 }), at("animal", 3, -2, { to: [1, 2.2], y: 0.3 })], wide([0, 0.8, 1.5]), ["night", "stars"]),
      shot("rooftop", "leader", third, [doing("leader", 0, 2, "lookUp", { facing: 180 }), at("animal", 1, 2.2)], { from: [0, 1.4, 6], to: [0, 1.6, 4.5], look: [0, 3, -30] }, ["sunrise"]),
    ],
  },
  Psychic: {
    animal: "Great Horned Owl",
    animalHeight: 0.6,
    shots: ([first, second, third]) => [
      shot("mindspace", "leader", first, [doing("leader", 0, 0, "think")], closeUp(), ["glowOrbs"]),
      shot("mindspace", "leader", second, [doing("leader", -1, 0, "lookUp", { facing: 40 }), at("animal", 1.2, 0, { y: 1.4, faceToward: "leader" })], sweep([0, 1.2, 0]), ["glowOrbs"]),
      shot("mindspace", "leader", third, [doing("leader", 0, 0, "nod"), at("animal", 0.9, 0.3, { y: 1.6 })], closeUp(), ["glowOrbs"]),
    ],
  },
  Rock: {
    animal: "Brown Bear",
    animalHeight: 1.4,
    shots: ([first, second, third]) => [
      shot("quarry", "leader", first, [doing("leader", 0, 0, "crossArms")], lowAngle()),
      shot("quarry", "leader", second, [doing("leader", 0, 0, "lookAround")], sweep([0, 1.4, 0]), ["dust"]),
      shot("quarry", "leader", third, [doing("leader", 0, 0, "flex"), at("animal", 2.2, -1.5, { faceToward: "leader" })], wide([1, 1, -0.5])),
    ],
  },
  Ghost: {
    animal: "Little Brown Bat",
    animalHeight: 0.3,
    shots: ([first, second, third]) => [
      shot("concertHall", "leader", first, [doing("leader", 0, 1, "lookAround")], closeUp(0, 1), ["night"]),
      shot("concertHall", "leader", second, [at("leader", -1.5, -0.3, { motion: "Working", facing: 180 })], { from: [2, 2, 3], to: [1, 1.8, 2], look: [-1.5, 1, -1.5] }, ["night", "notes", "glowEyes"]),
      shot("concertHall", "leader", third, [doing("leader", 0, 1, "laugh"), at("animal", 0.6, 1, { y: 1.9, animalAction: "walk" })], closeUp(0, 1), ["notes"]),
    ],
  },
  Dragon: {
    animal: "Komodo Dragon",
    animalHeight: 0.7,
    shots: ([first, second, third]) => [
      shot("theater", "leader", first, [doing("leader", 0, 0, "cheer")], lowAngle(), ["spotlight"]),
      shot("zoo", "leader", second, [doing("leader", 0, 4, "point", { facing: 180 }), at("animal", -3, -1, { to: [2, -2], animalAction: "walk" })], { from: [2, 2, 8], to: [1, 1.8, 7], look: [0, 0.6, 0] }),
      shot("theater", "leader", third, [doing("leader", -0.8, 0, "bow"), at("animal", 1, 0.2, { facing: 0 })], wide([0, 1, 0]), ["spotlight", "confetti"]),
    ],
  },
  Dark: {
    animal: "Jaguar",
    animalHeight: 0.9,
    shots: ([first, second, third]) => [
      shot("darkStreet", "leader", first, [doing("leader", 0, 0, "crossArms")], closeUp(), ["night"]),
      shot("darkStreet", "leader", second, [doing("leader", 0, 0, "shiver")], wide([0, 1, -1]), ["night", "glowEyes"]),
      shot("darkStreet", "leader", third, [at("leader", -3, 2, { to: [2, -1], motion: "Walk" }), at("animal", -2.2, 2.8, { to: [2.8, -0.2], animalAction: "walk" })], sweep([0, 1, 0]), ["night"]),
    ],
  },
  Steel: {
    animal: "Temminck's Ground Pangolin",
    animalHeight: 0.5,
    shots: ([first, second, third]) => [
      shot("workshop", "leader", first, [at("leader", 0, -0.8, { motion: "Working", facing: 180 })], { from: [2.4, 2, 3], to: [1.4, 1.8, 2.2], look: [0, 1.2, -1.5] }, ["sparks"]),
      shot("hailField", "leader", second, [doing("leader", -2.5, 2, "lookUp", { facing: 120 }), at("animal", 3, -1, { to: [-1, 0.5], animalAction: "walk" })], wide([0, 0.6, 0]), ["hail"]),
      shot("workshop", "leader", third, [doing("leader", 0, 0, "nod")], closeUp()),
    ],
  },
  Fairy: {
    animal: "American Robin",
    animalHeight: 0.35,
    shots: ([first, second, third]) => [
      shot("recital", "leader", first, [doing("leader", 0, 0, "wave")], closeUp(), ["spotlight"]),
      shot("recital", "leader", second, [doing("leader", 0, -1, "shiver", { facing: 0 }), at("animal", 2.5, 2, { to: [1.4, -2.4], y: 1.25 })], wide([0.5, 1.1, -1.5]), ["spotlight", "notes"]),
      shot("recital", "leader", third, [doing("leader", 0, 0, "cheer"), at("animal", 0.6, 0.2, { y: 2.1 })], lowAngle(), ["notes", "confetti"]),
    ],
  },
};

// The animal that made a Gym Leader a trainer of their type, and how tall it's shown.
export function gymStoryAnimal(type: BattleType): { name: string; height: number } {
  const script = GYM_SCRIPTS[type];
  return { name: script.animal, height: script.animalHeight ?? 1.1 };
}

// A Gym Leader's backstory, acted out, then their challenge.
export function gymBackstory(type: BattleType, name: string): Cutscene {
  const story = GYM_STORIES[type];
  const script = GYM_SCRIPTS[type];
  return {
    cast: {
      leader: person(name, story.look, VOICES[type]),
      animal: animal(script.animal, script.animalHeight),
      partner: person("Lab partner", { ...story.look, top: "longsleeve", topColor: "#ffffff", signature: "none" }, VOICES[type]),
    },
    shots: script.shots(story.intro),
  };
}

// A Gym Leader's reaction after the battle: a cheer for the challenger, or a taunt.
export function gymReaction(type: BattleType, name: string, playerWon: boolean): Cutscene {
  const story = GYM_STORIES[type];
  const gesture: Gesture = playerWon ? (type === "Fighting" ? "bow" : "nod") : type === "Fighting" ? "bow" : "laugh";
  return {
    cast: { leader: person(name, story.look, VOICES[type]) },
    shots: [shot("gymFront", "leader", playerWon ? story.win : story.lose, [doing("leader", 0, 0, gesture)], closeUp())],
  };
}

// Move-in day: Professor Marsh sees you calm a strange animal on the Quad, and gives you a Heartstone.
export function welcomeScene(playerLook: CharacterLook): Cutscene {
  const [first, second, third, fourth, fifth] = PROFESSOR_MARSH.intro;
  return {
    cast: {
      marsh: person(PROFESSOR_MARSH.name, PROFESSOR_MARSH.look, VOICES.Marsh),
      you: person("You", playerLook, VOICES.Kai),
      lemur: animal("Ring-tailed Lemur", 0.7),
    },
    shots: [
      { set: "quad", seconds: 3, actors: [at("lemur", -6, 2, { to: [0.6, 0.4] }), doing("you", 0, 0, "kneel", { facing: -60 })], camera: sweep([0, 0.7, 0]), effects: ["leaves"] },
      shot("quad", "marsh", first, [at("marsh", 4, -3, { to: [2.2, -1.2], motion: "Walk" }), doing("you", 0, 0, "kneel", { facing: -60 }), at("lemur", 0.6, 0.4, { faceToward: "you" })], wide([1, 1, -0.5])),
      shot("quad", "marsh", second, [doing("marsh", 2.2, -1.2, "talk", { faceToward: "you" }), at("you", 0, 0, { faceToward: "marsh" }), at("lemur", 0.6, 0.6)], closeUp(2.2, -1.2)),
      shot("quad", "marsh", third, [doing("marsh", 2.2, -1.2, "point", { faceToward: "lemur" }), at("you", 0, 0, { faceToward: "marsh" }), at("lemur", 0.7, 0.7, { animalAction: "attack" })], wide([1, 1, 0])),
      shot("quad", "marsh", fourth, [doing("marsh", 0.8, -0.4, "point", { faceToward: "you" }), at("you", 0, 0.4, { faceToward: "marsh" })], { from: [2.6, 1.6, 2.6], to: [1.8, 1.4, 1.8], look: [0.4, 1.2, 0] }, ["heartstone"]),
      shot("quad", "marsh", fifth, [doing("marsh", 1.2, -1, "wave"), doing("you", 0, 0.4, "cheer", { faceToward: "marsh" })], lowAngle(0.6, -0.3), ["leaves"]),
    ],
  };
}

// The dorm: meeting your roommate Kai, who can't believe you got a Heartstone.
export function meetKaiScene(playerLook: CharacterLook): Cutscene {
  const [first, second, third, fourth] = KAI.intro;
  return {
    cast: { kai: person(KAI.name, KAI.look, VOICES.Kai), you: person("You", playerLook, VOICES.Kai) },
    shots: [
      shot("dorm", "kai", first, [doing("kai", 1, -1, "point", { faceToward: "you" }), at("you", -1, 1.2, { faceToward: "kai" })], wide([0, 1.2, 0])),
      shot("dorm", "kai", second, [doing("kai", 1, -1, "talk", { faceToward: "you" }), at("you", -1, 1.2, { faceToward: "kai" })], closeUp(1, -1)),
      shot("dorm", "kai", third, [doing("kai", 1, -1, "flex"), at("you", -1, 1.2, { faceToward: "kai" })], lowAngle(1, -1)),
      shot("dorm", "kai", fourth, [doing("kai", 0.4, -0.4, "point", { faceToward: "you" }), doing("you", -1, 1.2, "shrug", { faceToward: "kai" })], wide([0, 1.2, 0])),
    ],
  };
}

// Professor Marsh's later scenes.
export function marshScene(scene: keyof typeof MARSH_SCENES): Cutscene {
  const lines = MARSH_SCENES[scene];
  const set: SetId = scene === "ending" ? "stateFarm" : scene === "marshReveal" ? "quad" : "quad";
  const gestures: Gesture[] = scene === "ending" ? ["cheer", "talk", "wave"] : scene === "marshReveal" ? ["nod", "talk", "point"] : scene === "marshClue" ? ["think", "talk", "point"] : ["cheer", "talk", "point"];
  const effects: Effect[] = scene === "ending" ? ["night", "confetti"] : [];
  return {
    cast: { marsh: person(PROFESSOR_MARSH.name, PROFESSOR_MARSH.look, VOICES.Marsh) },
    shots: lines.map((line, index) => shot(set, "marsh", line, [doing("marsh", 0, 0, gestures[index % gestures.length])], index % 2 === 0 ? closeUp() : lowAngle(), effects)),
  };
}

// Kai's challenge before each of your battles with them, and their reaction after.
export function kaiChallenge(battle: keyof typeof KAI_BATTLES): Cutscene {
  const set: SetId = battle === "kaiFinal" ? "stateFarm" : battle === "kaiBattle1" ? "dorm" : "quad";
  const effects: Effect[] = battle === "kaiFinal" ? ["night"] : [];
  return {
    cast: { kai: person(KAI.name, KAI.look, VOICES.Kai) },
    shots: KAI_BATTLES[battle].before.map((line, index) => shot(set, "kai", line, [doing("kai", 0, 0, index === 0 ? "talk" : "point")], index === 0 ? closeUp() : lowAngle(), effects)),
  };
}

export function kaiReaction(battle: keyof typeof KAI_BATTLES, playerWon: boolean): Cutscene {
  const set: SetId = battle === "kaiFinal" ? "stateFarm" : battle === "kaiBattle1" ? "dorm" : "quad";
  return {
    cast: { kai: person(KAI.name, KAI.look, VOICES.Kai) },
    shots: [shot(set, "kai", playerWon ? KAI_BATTLES[battle].win : KAI_BATTLES[battle].lose, [doing("kai", 0, 0, playerWon ? "shrug" : "cheer")], closeUp(), battle === "kaiFinal" ? ["night"] : [])],
  };
}
