import { describe, expect, it } from "vitest";
import { cleanLook } from "../src/characterLook";
import { GYM_LEADERS } from "../src/gyms";
import { createSavedGame } from "../src/savedGame";
import { CHAPTERS, chapterOf, nextScene, scenesAlreadyPast, type StoryProgress } from "../src/story";
import { GYM_STORIES, KAI, PROFESSOR_MARSH } from "../src/storyCharacters";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

const progress = (parts: Partial<StoryProgress>): StoryProgress => ({ animals: 0, badges: 0, isChampion: false, ...parts });

describe("the story", () => {
  it("has 6 chapters that follow the player's journey", () => {
    expect(CHAPTERS.map((chapter) => chapter.name)).toEqual(["Move-In Day", "The First Gym", "Rising Trainer", "Campus Legend", "The Last Gyms", "The Championship"]);
    expect(chapterOf(progress({}))).toBe(1);
    expect(chapterOf(progress({ animals: 3 }))).toBe(2);
    expect(chapterOf(progress({ animals: 3, badges: 1 }))).toBe(3);
    expect(chapterOf(progress({ animals: 6, badges: 6 }))).toBe(4);
    expect(chapterOf(progress({ animals: 6, badges: 12 }))).toBe(5);
    expect(chapterOf(progress({ animals: 6, badges: 17 }))).toBe(6);
    expect(chapterOf(progress({ animals: 6, badges: 17, isChampion: true }))).toBe(7);
  });

  it("plays its scenes in order as the player gets there", () => {
    const seen: string[] = [];
    const next = (at: StoryProgress) => nextScene(at, seen);
    expect(next(progress({}))).toBe("welcome");
    seen.push("welcome");
    expect(next(progress({}))).toBe("meetKai");
    seen.push("meetKai");
    expect(next(progress({ animals: 2 }))).toBeNull();
    expect(next(progress({ animals: 3 }))).toBe("firstGym");
    seen.push("firstGym");
    expect(next(progress({ animals: 3, badges: 1 }))).toBe("kaiBattle1");
    seen.push("kaiBattle1");
    expect(next(progress({ animals: 3, badges: 3 }))).toBe("marshClue");
    seen.push("marshClue");
    expect(next(progress({ animals: 6, badges: 6 }))).toBe("kaiBattle2");
    seen.push("kaiBattle2");
    expect(next(progress({ animals: 6, badges: 12 }))).toBe("kaiBattle3");
    seen.push("kaiBattle3");
    expect(next(progress({ animals: 6, badges: 17 }))).toBe("marshReveal");
    seen.push("marshReveal");
    // Kai's last battle waits outside the State Farm Center, so it never pops up on its own.
    expect(next(progress({ animals: 6, badges: 17 }))).toBeNull();
    expect(next(progress({ animals: 6, badges: 17, isChampion: true }))).toBe("ending");
  });

  it("starts a player who is already far along from where they are, without replaying old milestones", () => {
    const past = scenesAlreadyPast(progress({ animals: 8, badges: 7 }));
    expect(past).toEqual(expect.arrayContaining(["firstGym", "kaiBattle1", "marshClue", "kaiBattle2"]));
    expect(past).not.toContain("welcome");
    expect(past).not.toContain("kaiBattle3");
    expect(nextScene(progress({ animals: 8, badges: 7 }), past)).toBe("welcome");
  });

  it("gives every character a backstory and a stylish look", () => {
    for (const gym of GYM_LEADERS) {
      const story = GYM_STORIES[gym.type];
      expect(story.intro.length, gym.type).toBeGreaterThanOrEqual(2);
      expect(story.win && story.lose).toBeTruthy();
      expect(story.look.signature !== "none" || story.look.hat !== "none" || story.look.glasses !== "none", gym.type).toBe(true);
      // Every leader wears their own type's gear, on top of an outfit a player could pick.
      expect(story.look.gear, gym.type).toBe(gym.type);
      const { gear: _gear, sporty: _sporty, ...outfit } = story.look;
      expect(cleanLook(story.look)).toEqual(outfit);
    }
    for (const character of [PROFESSOR_MARSH, KAI]) {
      expect(character.intro.length).toBeGreaterThanOrEqual(3);
      expect(cleanLook(character.look)).toEqual(character.look);
    }
  });

  it("remembers story or free play, scenes seen, and characters met", () => {
    const storage = memoryStorage();
    const game = createSavedGame(storage);
    expect(game.storyMode()).toBeNull();
    game.setStoryMode("story");
    game.markSceneSeen("welcome");
    game.markMet("Fire");
    const reloaded = createSavedGame(storage);
    expect(reloaded.storyMode()).toBe("story");
    expect(reloaded.scenesSeen()).toEqual(["welcome"]);
    expect(reloaded.hasMet("Fire")).toBe(true);
    expect(reloaded.hasMet("Water")).toBe(false);
  });
});
