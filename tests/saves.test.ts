// @vitest-environment jsdom
// Behavior tests for what the game remembers: the player's character (face, build, height) and story
// mode across a reload and across signing in on another device, whether the character creator still
// needs to open, and whether voices are muted.
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentSave, useSave } from "../src/account";
import { hasSavedLook, saveLook, savedLook } from "../src/characterLook";
import { createSavedGame } from "../src/savedGame";
import { areVoicesMuted, setVoicesMuted, speak } from "../src/voice";

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

describe("the player's character and story", () => {
  const myLook = { ...savedLook(), body: "female" as const, build: "athletic" as const, face: 424242, height: 1.12 };

  it("keeps their face, build, height, and story mode after closing and reopening the game", () => {
    saveLook(myLook);
    createSavedGame().setStoryMode("story");
    // Reopening reads everything fresh from storage.
    const look = savedLook();
    expect([look.face, look.build, look.height, look.body]).toEqual([424242, "athletic", 1.12, "female"]);
    expect(createSavedGame().storyMode()).toBe("story");
  });

  it("brings them back on another device after signing in", () => {
    saveLook(myLook);
    const game = createSavedGame();
    game.setStoryMode("story");
    game.markSceneSeen("welcome");
    game.earnBadge("Water");
    // What goes up to the server, as the server would send it back.
    const fromServer = JSON.parse(JSON.stringify(currentSave()));
    // A different device: nothing saved, then signing in.
    window.localStorage.clear();
    expect(savedLook().face).not.toBe(424242);
    useSave(fromServer, "Ansh");
    const look = savedLook();
    expect([look.face, look.build, look.height]).toEqual([424242, "athletic", 1.12]);
    const restored = createSavedGame();
    expect(restored.storyMode()).toBe("story");
    expect(restored.scenesSeen()).toEqual(["welcome"]);
    expect(restored.badges()).toEqual(["Water"]);
  });
});

describe("the character creator at the start", () => {
  it("opens for a brand-new player, and not again once they've pressed Done", () => {
    expect(hasSavedLook()).toBe(false);
    // Done saves the look shown, even if nothing was changed.
    saveLook(savedLook());
    expect(hasSavedLook()).toBe(true);
  });

  it("doesn't open for a returning player signing in on a new device", () => {
    saveLook({ ...savedLook(), face: 777 });
    const fromServer = JSON.parse(JSON.stringify(currentSave()));
    window.localStorage.clear();
    expect(hasSavedLook()).toBe(false);
    useSave(fromServer, "Ansh");
    expect(hasSavedLook()).toBe(true);
    expect(savedLook().face).toBe(777);
  });

  it("opens for a brand-new account that has no save yet", () => {
    useSave(null, "New player");
    expect(hasSavedLook()).toBe(false);
  });
});

describe("dorm fridges", () => {
  it("give Illini Balls once a day per room, and never more than a player can carry", () => {
    const game = createSavedGame();
    expect(game.openFridge("Weston Hall 214", "2026-11-16")).toBe(true);
    expect(game.addBalls(2)).toBe(8);
    expect(game.openFridge("Weston Hall 214", "2026-11-16")).toBe(false);
    expect(game.openFridge("Weston Hall 216", "2026-11-16")).toBe(true);
    expect(game.openFridge("Weston Hall 214", "2026-11-17")).toBe(true);
    // Remembered after a reload.
    expect(createSavedGame().openFridge("Weston Hall 216", "2026-11-16")).toBe(false);
    expect(game.addBalls(500)).toBe(99);
  });
});

describe("voices", () => {
  it("remember being muted, and unmuted, after a reload", () => {
    expect(areVoicesMuted()).toBe(false);
    setVoicesMuted(true);
    expect(window.localStorage.getItem("wildlifeGo.voicesMuted")).toBe("true");
    expect(areVoicesMuted()).toBe(true);
    setVoicesMuted(false);
    expect(areVoicesMuted()).toBe(false);
  });

  it("still move a muted scene on after about the time it takes to read the line", async () => {
    vi.useFakeTimers();
    setVoicesMuted(true);
    let finished = false;
    void speak("Here, take this. It's a Heartstone.", { body: "female", pitch: 1, rate: 1 }).then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(1000);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(finished).toBe(true);
  });

  it("move scenes on even where the browser can't speak at all", async () => {
    vi.useFakeTimers();
    let finished = false;
    void speak("Start by catching a few animals.", { body: "female", pitch: 1, rate: 1 }).then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(5000);
    expect(finished).toBe(true);
  });
});
