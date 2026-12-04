import { describe, expect, it } from "vitest";
import type { BattleType } from "../src/battleData";
import { ANIMALS } from "../src/animals";
import { cleanLook } from "../src/characterLook";
import type { Cutscene } from "../src/cutscene";
import { gymBackstory, gymReaction, kaiChallenge, kaiReaction, marshScene, meetKaiScene, welcomeScene } from "../src/cutsceneScripts";
import { KAI_BATTLES, MARSH_SCENES } from "../src/story";
import { GYM_STORIES, KAI, PROFESSOR_MARSH } from "../src/storyCharacters";

const spoken = (cutscene: Cutscene) => cutscene.shots.flatMap((shot) => (shot.line === undefined ? [] : [shot.line]));
const look = cleanLook({});

function everyCutscene(): Cutscene[] {
  const gyms = Object.keys(GYM_STORIES).flatMap((type) => [
    gymBackstory(type as BattleType, "Leader"),
    gymReaction(type as BattleType, "Leader", true),
    gymReaction(type as BattleType, "Leader", false),
  ]);
  const kai = Object.keys(KAI_BATTLES).flatMap((battle) => {
    const id = battle as keyof typeof KAI_BATTLES;
    return [kaiChallenge(id), kaiReaction(id, true), kaiReaction(id, false)];
  });
  const marsh = Object.keys(MARSH_SCENES).map((scene) => marshScene(scene as keyof typeof MARSH_SCENES));
  return [welcomeScene(look), meetKaiScene(look), ...gyms, ...kai, ...marsh];
}

describe("story cutscenes", () => {
  it("speak every line of every Gym Leader's backstory, in order", () => {
    for (const [type, story] of Object.entries(GYM_STORIES)) {
      expect(spoken(gymBackstory(type as BattleType, "Leader")), type).toEqual(story.intro);
    }
  });

  it("speak every line of Professor Marsh's and Kai's scenes", () => {
    expect(spoken(welcomeScene(look))).toEqual(PROFESSOR_MARSH.intro);
    expect(spoken(meetKaiScene(look))).toEqual(KAI.intro);
    for (const [scene, lines] of Object.entries(MARSH_SCENES)) {
      expect(spoken(marshScene(scene as keyof typeof MARSH_SCENES))).toEqual(lines);
    }
    for (const [battle, script] of Object.entries(KAI_BATTLES)) {
      expect(spoken(kaiChallenge(battle as keyof typeof KAI_BATTLES))).toEqual(script.before);
    }
  });

  it("only cast animals that are in the game", () => {
    const names = new Set(ANIMALS.map((animal) => animal.name));
    for (const cutscene of everyCutscene()) {
      for (const member of Object.values(cutscene.cast)) {
        if (member.kind === "animal") {
          expect(names.has(member.animal), member.animal).toBe(true);
        }
      }
    }
  });

  it("only put actors on screen who are in the cast", () => {
    for (const cutscene of everyCutscene()) {
      for (const shot of cutscene.shots) {
        for (const actor of shot.actors) {
          expect(cutscene.cast[actor.id], actor.id).toBeDefined();
        }
      }
    }
  });
});
