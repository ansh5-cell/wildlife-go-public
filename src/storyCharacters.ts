// The story's people, from STORY.md: Professor Marsh, your roommate and rival Kai, and the 17 Gym
// Leaders, each with a look of their own, a signature piece, and what they say: how they became a
// trainer of their type when you first meet, and a line when you win or lose.
import type { BattleType } from "./battleData";
import { type CharacterLook, DEFAULT_LOOK } from "./characterLook";
import { TYPE_COLORS } from "./typeBadges";

export interface StoryCharacter {
  name: string;
  // Shown under their name, like "Fire Gym Leader" or "Your roommate".
  title: string;
  // The color of their name banner.
  color: string;
  look: CharacterLook;
  // What they say when you first meet.
  intro: string[];
  win?: string;
  lose?: string;
}

const look = (parts: Partial<CharacterLook>): CharacterLook => ({ ...DEFAULT_LOOK, ...parts });

export const PROFESSOR_MARSH: StoryCharacter = {
  name: "Professor Elena Marsh",
  title: "Wildlife professor",
  color: "#4a6a3a",
  look: look({
    body: "female",
    skin: "#e0a878",
    hairStyle: "bun",
    hairColor: "#c8c8cc",
    glasses: "round",
    top: "longsleeve",
    topColor: "#5a6a3a",
    bottom: "pants",
    bottomColor: "#c8b080",
    shoes: "boots",
    shoeColor: "#6a4228",
    backpack: true,
    backpackColor: "#a88a60",
    height: 0.96,
    build: "average",
    face: 1201,
  }),
  intro: [
    "Oh! Oh, you didn't even flinch. Do you know how rare that is?",
    "I'm Professor Marsh. I study animals. Thirty years, six continents. And something very strange is happening on this campus.",
    "Animals from all over the world have started appearing here. Nobody knows why. But you just walked right up to one like it was an old friend.",
    "Here, take this. It's a Heartstone. It answers the bond between a trainer and an animal. I think you're going to need it.",
    "Start by catching a few animals. Three should do. Then come find out what you can really do.",
  ],
};

export const KAI: StoryCharacter = {
  name: "Kai",
  title: "Your roommate and rival",
  color: "#e84a27",
  look: look({
    body: "male",
    skin: "#c68650",
    hairStyle: "spiky",
    hairColor: "#1c1410",
    hat: "cap",
    hatColor: "#13294b",
    top: "longsleeve",
    topColor: "#e8742a",
    bottom: "pants",
    bottomColor: "#292929",
    shoes: "sneakers",
    shoeColor: "#c8302e",
    signature: "emblem",
    signatureColor: "#f5c542",
    height: 1.03,
    build: "athletic",
    face: 1302,
  }),
  intro: [
    "Wait, wait, wait. Marsh gave YOU a Heartstone? On move-in day?",
    "I'm Kai. Your roommate. I've been watching championship battles since I was six, on a phone with a cracked screen.",
    "I came here for one thing: to be World Champion before I graduate.",
    "Okay. Okay, cool. Totally fine. ...Battle me. Right now. Well, after you catch some animals. Then battle me.",
  ],
};

// What each Gym Leader says: their story when you first meet, and when you win or lose.
interface GymLines {
  intro: string[];
  win: string;
  lose: string;
  look: CharacterLook;
}

export const GYM_STORIES: Record<string, GymLines> = {
  Normal: {
    look: look({ body: "female", hairStyle: "short", hairColor: "#7c5823", top: "longsleeve", topColor: "#f0e6d0", bottom: "skirt", bottomColor: "#8a5a3a", shoes: "sneakers", shoeColor: "#4a2e1a", signature: "pin", signatureColor: "#f5c542" }),
    intro: [
      "I'm Harper. Everyone thinks Normal is boring.",
      "I was the kid nobody picked for teams, so I trained the animals nobody picked either.",
      "Turns out ordinary is just another word for underestimated.",
    ],
    win: "Not bad. Not normal, either.",
    lose: "Don't feel bad. Everyone underestimates me.",
  },
  Fire: {
    look: look({ body: "male", skin: "#c68650", hairStyle: "spiky", hairColor: "#c8302e", top: "sleeveless", topColor: "#292929", bottom: "pants", bottomColor: "#292929", shoes: "boots", shoeColor: "#292929", signature: "cape", signatureColor: "#e84a27" }),
    intro: [
      "I'm Ignacio! I was a chemistry major. One lab, one mistake, one VERY big fire.",
      "A wild animal ran into the flames and pulled my lab partner out.",
      "Since that day, I've trained with the creatures brave enough to stand in the heat!",
    ],
    win: "HA! You burned brighter than me today!",
    lose: "Too hot to handle? Come back when you're fireproof.",
  },
  Water: {
    look: look({ body: "female", hairStyle: "ponytail", hairColor: "#2a9a9a", top: "hoodie", topColor: "#1560bd", bottom: "shorts", bottomColor: "#73a7c4", shoes: "sneakers", shoeColor: "#ffffff", signature: "pendant", signatureColor: "#3ad0e8" }),
    intro: [
      "Hey. I'm Marina. I grew up on Lake Michigan and swam before I could walk.",
      "One summer I got caught in a riptide, and something under the water pushed me back to shore. I never saw what it was.",
      "I've been training with water animals ever since. Hoping to meet it again.",
    ],
    win: "You went with the flow. Respect.",
    lose: "Water always wins in the end. Keep swimming.",
  },
  Electric: {
    look: look({ body: "male", hairStyle: "curly", hairColor: "#e8d080", glasses: "round", top: "hoodie", topColor: "#f5c542", bottom: "pants", bottomColor: "#292929", shoes: "sneakers", shoeColor: "#f5c542", signature: "emblem", signatureColor: "#fff200" }),
    intro: [
      "Oh! Hi! I'm Theo. I build robots. Built, I mean. Past tense.",
      "An animal chewed through my senior project's power cable and lit up the whole lab like a Christmas tree.",
      "I wasn't even mad. That was the coolest thing I'd ever seen. Now I study the real experts in electricity!",
    ],
    win: "Shocking. Literally. Okay, that was a bad joke.",
    lose: "Your circuit's not complete yet. Recharge and come back!",
  },
  Grass: {
    look: look({ body: "female", skin: "#8d5a35", hairStyle: "braids", hairColor: "#2f7d4f", top: "dress", topColor: "#7ac05a", bottom: "skirt", bottomColor: "#7ac05a", shoes: "boots", shoeColor: "#8a5a3a", signature: "leafCrown", signatureColor: "#ff8ad8" }),
    intro: [
      "Hello... I'm Ivy. My grandmother's farm was dying in a drought.",
      "I sat in the dust and cried, and a little animal sat next to me. Where it walked, the grass grew back.",
      "I followed it for a whole summer. I've been following animals like it ever since.",
    ],
    win: "You've grown so much. I can feel it.",
    lose: "Every seed needs time. Come back when you've bloomed.",
  },
  Ice: {
    look: look({ body: "female", skin: "#ffe0c2", hairStyle: "bun", hairColor: "#e8d080", top: "hoodie", topColor: "#73a7c4", bottom: "pants", bottomColor: "#ffffff", shoes: "boots", shoeColor: "#ffffff", signature: "scarf", signatureColor: "#ffffff" }),
    intro: [
      "Freya. I'm from northern Minnesota. Thirty below is a normal Tuesday.",
      "One winter I got lost in a whiteout, and an animal kept me warm until morning.",
      "People think Ice trainers are cold. We just know what it means to survive.",
    ],
    win: "...Good. That was good.",
    lose: "Too cold for you. Layer up and try again.",
  },
  Fighting: {
    look: look({ body: "male", skin: "#5c3a24", hairStyle: "bald", top: "sleeveless", topColor: "#c8302e", bottom: "shorts", bottomColor: "#292929", shoes: "barefoot", signature: "sash", signatureColor: "#292929", height: 1.08 }),
    intro: [
      "I am Bruno. I was a wrestler. Undefeated.",
      "Then I hurt my knee and lost everything I was. An animal at the rehab center would not let me quit. Every day, it pushed me to stand up again.",
      "Fighting isn't about winning. It's about getting back up.",
    ],
    win: "(bows) You fought with honor. Take your badge.",
    lose: "(bows) Get back up. That's the whole lesson.",
  },
  Poison: {
    look: look({ body: "female", hairStyle: "long", hairColor: "#8a2ad0", glasses: "sunglasses", top: "longsleeve", topColor: "#6a2a9a", bottom: "pants", bottomColor: "#2a4a1a", shoes: "boots", shoeColor: "#7ad04a", signature: "emblem", signatureColor: "#7ad04a" }),
    intro: [
      "Viola. Everyone's scared of poisonous animals.",
      "I was scared of everything, until I spent a summer at a venom research lab. The animals there weren't monsters. They were just misunderstood.",
      "Like me, honestly.",
    ],
    win: "Hm. You're tougher than you look. That's... annoying.",
    lose: "Don't worry. The first sting always hurts the most.",
  },
  Ground: {
    look: look({ body: "male", skin: "#e0a878", hairStyle: "short", hairColor: "#c8902a", hat: "cowboy", hatColor: "#8a5a3a", top: "tshirt", topColor: "#c8b080", bottom: "shorts", bottomColor: "#8a5a3a", shoes: "boots", shoeColor: "#6a4228", signature: "hammer", signatureColor: "#8a8a92" }),
    intro: [
      "Howdy. Name's Dusty. I'm a geologist.",
      "I was diggin' for fossils in the Badlands when the ground gave way under me. An animal dug me out with its bare claws.",
      "Now I study the ground, and the creatures that know it better than I ever will.",
    ],
    win: "Well, you dug deep for that one.",
    lose: "Gotta have a solid foundation first, partner.",
  },
  Flying: {
    look: look({ body: "female", hairStyle: "short", hairColor: "#9ab8e8", top: "longsleeve", topColor: "#8a5a3a", bottom: "pants", bottomColor: "#ffffff", shoes: "boots", shoeColor: "#4a2e1a", signature: "goggles", signatureColor: "#c8902a" }),
    intro: [
      "I'm Skye. I wanted to be a pilot, but I failed the eye test.",
      "I sat on the Observatory roof that night, ready to give up, and an eagle landed right next to me. It stayed until sunrise.",
      "I don't need a plane to fly.",
    ],
    win: "You soared today. I'm proud of you.",
    lose: "Keep your eyes on the sky. You'll get there.",
  },
  Psychic: {
    look: look({ body: "female", skin: "#c68650", hairStyle: "long", hairColor: "#1c1410", top: "longsleeve", topColor: "#c050a8", bottom: "pants", bottomColor: "#292929", shoes: "boots", shoeColor: "#292929", earrings: "hoops", metal: "silver", signature: "pendant", signatureColor: "#b04aff" }),
    intro: [
      "I'm Sabrina. I knew you'd come today.",
      "I always knew things before they happened. Doctors called it anxiety. Then I met an animal that knew things too, and I realized I wasn't broken. I was listening.",
      "I came here to understand the mind. I stayed for the animals.",
    ],
    win: "I knew you'd win. I just didn't want to believe it.",
    lose: "I saw this coming. Next time, you'll see it too.",
  },
  Rock: {
    look: look({ body: "male", skin: "#8d5a35", hairStyle: "short", hairColor: "#1c1410", hat: "beanie", hatColor: "#8a8a92", top: "longsleeve", topColor: "#6a6a72", bottom: "pants", bottomColor: "#1560bd", shoes: "boots", shoeColor: "#4a2e1a", signature: "stoneNecklace", signatureColor: "#c8a060", height: 1.1 }),
    intro: ["Flint.", "Grew up in a quarry town. Rocks don't move. Rocks don't quit. Neither do I.", "An animal lived in that quarry for a hundred years. I wanted to be like it."],
    win: "...Solid.",
    lose: "Stand firm. Then come back.",
  },
  Ghost: {
    look: look({ body: "male", skin: "#ffe0c2", hairStyle: "short", hairColor: "#e8e8f0", hat: "tophat", hatColor: "#2a1a3a", top: "longsleeve", topColor: "#c8c0e8", bottom: "pants", bottomColor: "#4a3a6a", shoes: "boots", shoeColor: "#2a1a3a", signature: "lantern", signatureColor: "#a0b0ff" }),
    intro: [
      "Oh! You startled me. I'm Morty. Smith Memorial is haunted. Everyone says so.",
      "I used to practice piano here at midnight, and one night something started playing along.",
      "Turns out it wasn't a ghost. Just a very shy animal that loved music. We've been a duet ever since.",
    ],
    win: "You gave me chills. The good kind.",
    lose: "Boo! ...Sorry. I always wanted to say that.",
  },
  Dragon: {
    look: look({ body: "male", skin: "#e0a878", hairStyle: "spiky", hairColor: "#1d6b5a", top: "longsleeve", topColor: "#1d6b5a", bottom: "pants", bottomColor: "#3a2a1a", shoes: "boots", shoeColor: "#3a2a1a", signature: "cape", signatureColor: "#7a3ad0" }),
    intro: [
      "Welcome, challenger, to my stage! I am Drake.",
      "I was an actor. I played the dragon in every school play, and I was magnificent. Then I saw a real Komodo dragon at a zoo.",
      "I realized I'd been playing a part when I could be living one. The stage is mine. The dragons are my co-stars!",
    ],
    win: "Bravo! A standing ovation for the challenger!",
    lose: "The audience wanted a better ending. Rewrite it.",
  },
  Dark: {
    look: look({ body: "female", skin: "#f6c79d", hairStyle: "long", hairColor: "#1c1410", top: "longsleeve", topColor: "#292929", bottom: "pants", bottomColor: "#13294b", shoes: "boots", shoeColor: "#292929", signature: "mask", signatureColor: "#c8302e" }),
    intro: [
      "Boo. Didn't see me there, did you? I'm Raven.",
      "I used to hate the dark. Then one night the power went out, and an animal with glowing eyes walked me all the way home.",
      "It wasn't scary. It was protecting me. Now I'm the one in the shadows.",
    ],
    win: "You saw through my tricks. Not many can.",
    lose: "Lights out. Better luck next time.",
  },
  Steel: {
    look: look({ body: "female", skin: "#8d5a35", hairStyle: "ponytail", hairColor: "#1c1410", top: "longsleeve", topColor: "#b8b8c0", bottom: "pants", bottomColor: "#5a5a62", shoes: "boots", shoeColor: "#8a8a92", ring: true, metal: "silver", signature: "visor", signatureColor: "#9ad8ff" }),
    intro: [
      "Jasmine. I'm an engineer. I build things that don't break.",
      "But the strongest thing I've ever seen wasn't something I built. It was a pangolin that walked through a hailstorm without a scratch.",
      "Nature figured out armor before we did.",
    ],
    win: "Precise. Strong. You've earned this.",
    lose: "Your team has some weak points. Reinforce them.",
  },
  Fairy: {
    look: look({ body: "female", hairStyle: "curly", hairColor: "#ff8ad8", top: "dress", topColor: "#ffd0f0", bottom: "skirt", bottomColor: "#ffd0f0", shoes: "boots", shoeColor: "#ffffff", earrings: "studs", signature: "wingClips", signatureColor: "#fff0ff" }),
    intro: [
      "Hiii! I'm Celeste! La la la!",
      "I used to have terrible stage fright. Then at my first recital, a tiny bird landed on the piano and sang with me. The whole room went quiet.",
      "Now every song I sing, the animals sing with me!",
    ],
    win: "La la la! That was beautiful!",
    lose: "Every song needs practice. Sing with me again soon!",
  },
};

// Each Gym Leader's build, height, and face, so no two stand or look alike: Bruno and Flint are big and
// tall, Celeste is small, Morty is tall and thin, Dusty is stocky...
const FIGURES: Record<string, Pick<CharacterLook, "build" | "height" | "face">> = {
  Normal: { build: "average", height: 0.97, face: 2101 },
  Fire: { build: "athletic", height: 1.06, face: 2202 },
  Water: { build: "athletic", height: 1.02, face: 2303 },
  Electric: { build: "slim", height: 0.94, face: 2404 },
  Grass: { build: "slim", height: 0.96, face: 2505 },
  Ice: { build: "average", height: 1.08, face: 2606 },
  Fighting: { build: "athletic", height: 1.13, face: 2707 },
  Poison: { build: "slim", height: 1.01, face: 2808 },
  Ground: { build: "stocky", height: 0.99, face: 2909 },
  Flying: { build: "slim", height: 0.98, face: 3010 },
  Psychic: { build: "slim", height: 1.04, face: 3111 },
  Rock: { build: "stocky", height: 1.14, face: 3212 },
  Ghost: { build: "slim", height: 1.1, face: 3313 },
  Dragon: { build: "athletic", height: 1.08, face: 3414 },
  Dark: { build: "average", height: 1.0, face: 3515 },
  Steel: { build: "athletic", height: 0.94, face: 3616 },
  Fairy: { build: "slim", height: 0.87, face: 3717 },
};

// Every Gym Leader wears their type's gear (flames, wings, horns...), so their type shows at a glance.
for (const [type, story] of Object.entries(GYM_STORIES)) {
  // Harper also wears sporty outfit layers, from when she tried the anime look first.
  story.look = { ...story.look, ...FIGURES[type], gear: type as BattleType, ...(type === "Normal" ? { sporty: true } : {}) };
}

// A Gym Leader as a story character, with their name and title.
export function gymCharacter(type: BattleType, name: string): StoryCharacter {
  const story = GYM_STORIES[type];
  return { name, title: `${type} Gym Leader`, color: TYPE_COLORS[type], look: story.look, intro: story.intro, win: story.win, lose: story.lose };
}
