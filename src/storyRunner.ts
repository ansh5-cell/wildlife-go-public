// Runs story mode: plays each scene from STORY.md once, when the player gets there (and nothing else is
// on screen), including Kai's battles. Kai's last battle happens when the player first walks up to the
// Championship Host.
import { botOpponent, runBattle } from "./battleScreen";
import { savedLook } from "./characterLook";
import { championshipOpponent } from "./championship";
import { dexEntries } from "./dex";
import { playCutscene } from "./cutscene";
import { kaiChallenge, kaiReaction, marshScene, meetKaiScene, welcomeScene } from "./cutsceneScripts";
import { chooseStoryMode } from "./dialogue";
import type { SavedGame } from "./savedGame";
import { KAI_BATTLES, nextScene, type SceneId, scenesAlreadyPast, type StoryProgress } from "./story";
import { KAI } from "./storyCharacters";
import { playerTeamOptions } from "./trainerBattles";

export interface StoryRunner {
  // After the character creator: asks story or free play (the first time), then starts the story.
  begin(): Promise<void>;
  // Plays the next scene if one is due and nothing else is on screen.
  check(): void;
  // Kai's last battle, outside the State Farm Center (once, in story mode).
  beforeChampionship(): Promise<void>;
  // Switches between story mode and free play.
  setMode(mode: "story" | "free"): void;
}

export function createStoryRunner(game: SavedGame): StoryRunner {
  let isPlaying = false;
  const progress = (): StoryProgress => ({ animals: dexEntries(game.collection()).length, badges: game.badges().length, isChampion: game.championshipTitles().length > 0 });
  const somethingOnScreen = () => document.body.classList.contains("in-battle") || document.querySelector("[aria-modal='true']") !== null;

  // A battle with Kai; says whether it was played to the end (not left with Exit).
  async function kaiBattle(scene: keyof typeof KAI_BATTLES): Promise<boolean> {
    const battle = KAI_BATTLES[scene];
    await playCutscene(kaiChallenge(scene));
    const animals = dexEntries(game.collection()).map((entry) => entry.animal);
    const size = animals.length >= battle.size ? battle.size : Math.min(3, animals.length);
    const team = championshipOpponent(battle.strength, 4242 + battle.strength).team;
    const winner = await runBattle({
      opponent: { ...botOpponent("Rival Kai", team, KAI.look, team.map(() => "adult")), settleSize: async () => size, settleArena: async () => null },
      choicesFor: () => ({ choices: animals, loanerIds: new Set() }),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
    });
    // Left with Exit: Kai waits, and the battle comes up again later.
    if (winner === "left") {
      return false;
    }
    game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
    game.logActivity(winner === "player" ? "Beat your rival Kai" : "Lost to your rival Kai");
    await playCutscene(kaiReaction(scene, winner === "player"));
    return true;
  }

  async function play(scene: SceneId): Promise<void> {
    if (scene === "welcome") {
      await playCutscene(welcomeScene(savedLook()));
    } else if (scene === "meetKai") {
      await playCutscene(meetKaiScene(savedLook()));
    } else if (scene === "kaiBattle1" || scene === "kaiBattle2" || scene === "kaiBattle3" || scene === "kaiFinal") {
      if (!(await kaiBattle(scene))) {
        return;
      }
    } else {
      await playCutscene(marshScene(scene));
    }
    game.markSceneSeen(scene);
  }

  function check(): void {
    if (isPlaying || game.storyMode() !== "story" || somethingOnScreen()) {
      return;
    }
    const scene = nextScene(progress(), game.scenesSeen());
    if (scene === null) {
      return;
    }
    isPlaying = true;
    void play(scene).finally(() => {
      isPlaying = false;
    });
  }

  function setMode(mode: "story" | "free"): void {
    game.setStoryMode(mode);
    if (mode === "story") {
      // Joining the story partway through skips the milestones already passed.
      scenesAlreadyPast(progress()).forEach((scene) => game.markSceneSeen(scene));
    }
  }

  return {
    async begin() {
      if (game.storyMode() === null) {
        setMode(await chooseStoryMode());
      }
      check();
    },
    check,
    async beforeChampionship() {
      if (game.storyMode() !== "story" || game.scenesSeen().includes("kaiFinal")) {
        return;
      }
      isPlaying = true;
      try {
        await play("kaiFinal");
      } finally {
        isPlaying = false;
      }
    },
    setMode,
  };
}
