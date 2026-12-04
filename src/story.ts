// Story mode, from STORY.md: the chapters of the player's journey, and the scenes that play as they get
// there. Scenes play in order, each once: Professor Marsh's welcome, meeting Kai, Marsh pointing to the
// first gym, Kai's battles at the 1st, 6th, and 12th badge, Marsh's clue and reveal, Kai waiting outside
// the championship, and the ending.
export interface StoryProgress {
  // Species caught.
  animals: number;
  badges: number;
  isChampion: boolean;
}

export const CHAPTERS = [
  { name: "Move-In Day", goal: "Catch 3 animals" },
  { name: "The First Gym", goal: "Earn your 1st badge" },
  { name: "Rising Trainer", goal: "Reach 6 badges" },
  { name: "Campus Legend", goal: "Reach 12 badges" },
  { name: "The Last Gyms", goal: "Earn all 17 badges" },
  { name: "The Championship", goal: "Win the World Championship" },
] as const;

// The chapter the player is in, from 1 (7 once the story is complete).
export function chapterOf({ animals, badges, isChampion }: StoryProgress): number {
  if (animals < 3) {
    return 1;
  }
  if (badges < 1) {
    return 2;
  }
  if (badges < 6) {
    return 3;
  }
  if (badges < 12) {
    return 4;
  }
  if (badges < 17) {
    return 5;
  }
  return isChampion ? 7 : 6;
}

export type SceneId =
  | "welcome"
  | "meetKai"
  | "firstGym"
  | "kaiBattle1"
  | "marshClue"
  | "kaiBattle2"
  | "kaiBattle3"
  | "marshReveal"
  | "kaiFinal"
  | "ending";

// When each scene can play. Kai's final battle is left out: it waits outside the State Farm Center.
const SCENE_ORDER: { id: SceneId; when: (progress: StoryProgress) => boolean }[] = [
  { id: "welcome", when: () => true },
  { id: "meetKai", when: () => true },
  { id: "firstGym", when: ({ animals }) => animals >= 3 },
  { id: "kaiBattle1", when: ({ badges }) => badges >= 1 },
  { id: "marshClue", when: ({ badges }) => badges >= 3 },
  { id: "kaiBattle2", when: ({ badges }) => badges >= 6 },
  { id: "kaiBattle3", when: ({ badges }) => badges >= 12 },
  { id: "marshReveal", when: ({ badges }) => badges >= 17 },
  { id: "ending", when: ({ isChampion }) => isChampion },
];

export function nextScene(progress: StoryProgress, seen: readonly string[]): SceneId | null {
  return SCENE_ORDER.find((scene) => !seen.includes(scene.id) && scene.when(progress))?.id ?? null;
}

// Milestone scenes a player who starts the story partway through has already passed, so they aren't
// replayed all at once (the welcome and meeting Kai still play).
export function scenesAlreadyPast(progress: StoryProgress): SceneId[] {
  return SCENE_ORDER.filter((scene) => scene.id !== "welcome" && scene.id !== "meetKai" && scene.id !== "ending" && scene.when(progress)).map((scene) => scene.id);
}

// Kai's battles: how big, how strong, and what Kai says before and after.
export const KAI_BATTLES: Record<"kaiBattle1" | "kaiBattle2" | "kaiBattle3" | "kaiFinal", { size: number; strength: number; before: string[]; win: string; lose: string }> = {
  kaiBattle1: {
    size: 3,
    strength: 0,
    before: ["You got a badge already?! Okay. Okay okay okay.", "Battle me. Right now. Three on three. Let's go!"],
    win: "No way. NO WAY. ...Okay, that was actually really good. Next time, though!",
    lose: "YES! Roommate rules: winner gets the top bunk. I'm kidding. Mostly.",
  },
  kaiBattle2: {
    size: 3,
    strength: 2,
    before: ["Six badges? I've been training every night since you beat me. Every. Night.", "Show me what you've got!"],
    win: "How do you keep DOING that? ...Teach me sometime?",
    lose: "Ha! Told you I've been training. Don't get comfortable!",
  },
  kaiBattle3: {
    size: 6,
    strength: 4,
    before: ["Twelve badges. People on campus are starting to talk about you.", "They talk about me too, you know. Full teams this time. Six on six."],
    win: "...You're really good. Like, actually. I'm glad you're my roommate.",
    lose: "Still got it! But you're close. Scary close.",
  },
  kaiFinal: {
    size: 6,
    strength: 6,
    before: [
      "I knew you'd come. Every badge. The whole campus knows your name.",
      "But you're not getting in there without going through me first. One last battle. Everything we've got.",
    ],
    win: "...Go win it. For both of us. And then you're buying pizza.",
    lose: "I... I actually won? Okay. Go in there anyway. You earned it more than anyone.",
  },
};

// What Professor Marsh says at her scenes.
export const MARSH_SCENES: Record<"firstGym" | "marshClue" | "marshReveal" | "ending", string[]> = {
  firstGym: [
    "Three animals already! You're a natural.",
    "There are seventeen Gym Leaders on campus, one for every type. Each one has a story, and a badge for anyone who can beat them three on three.",
    "Open your Journal. It shows where every gym is. Go earn your first badge.",
  ],
  marshClue: [
    "Three badges. I've been tracking the appearances, and I noticed something.",
    "Every time you form a strong bond with an animal, more animals appear nearby. It's like they're... following you.",
    "Keep going. I need more data. And more badges wouldn't hurt.",
  ],
  marshReveal: [
    "Every badge. Seventeen. I knew it.",
    "Here's what I found: the animals appear wherever a truly strong bond is formed. Not just yours. Every trainer's.",
    "But the strongest bonds on this campus? They're all yours. The championship is at the State Farm Center. Go.",
  ],
  ending: [
    "World Champion. I'm so proud of you.",
    "I promised you the truth, so here it is. The animals came to campus because of you. Your bond with them called them here, from all over the world.",
    "And they're not leaving. Neither are you, I hope. There's a whole world of animals still out there. Keep catching them all.",
  ],
};
