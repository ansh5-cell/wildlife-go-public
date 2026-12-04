// Characters' voices, from the browser's built-in text-to-speech (every phone and browser has it, for
// free). Each character has their own voice: a woman's or a man's, higher or lower, faster or slower.
// The player can mute voices; the choice is remembered on this device.

export interface VoiceProfile {
  body: "female" | "male";
  // 1 is normal; higher sounds younger or brighter, lower sounds deeper.
  pitch: number;
  // 1 is normal speed.
  rate: number;
  // Voices to try first, by name (like "Rishi", an Indian English voice), before the usual ones.
  prefer?: string[];
}

const MUTED_KEY = "wildlifeGo.voicesMuted";
// Rough reading speed, for how long a line stays up when voices are muted or missing.
const SECONDS_PER_WORD = 0.32;
const SHORTEST_LINE_SECONDS = 2.2;
// How long to wait after cutting off one line before starting the next.
const CANCEL_GAP_MS = 120;

// Names of built-in voices that sound like women or men, best first, across iPhone, Mac, Windows, and
// Chrome.
const FEMALE_NAMES = ["Samantha", "Ava", "Allison", "Susan", "Victoria", "Karen", "Moira", "Tessa", "Zira", "Google US English", "Female"];
const MALE_NAMES = ["Daniel", "Alex", "Aaron", "Fred", "Tom", "Oliver", "Arthur", "David", "Mark", "Google UK English Male", "Male"];

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function areVoicesMuted(): boolean {
  return storage()?.getItem(MUTED_KEY) === "true";
}

export function setVoicesMuted(isMuted: boolean): void {
  storage()?.setItem(MUTED_KEY, String(isMuted));
  if (isMuted) {
    stopSpeaking();
  }
}

// Stage directions like "(bows)" are acted out, not read aloud.
export function spokenText(line: string): string {
  return line
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// How long a line takes to read, for when it isn't spoken.
export function readingSeconds(line: string): number {
  return Math.max(SHORTEST_LINE_SECONDS, spokenText(line).split(" ").length * SECONDS_PER_WORD);
}

function pickVoice(body: VoiceProfile["body"], prefer: string[] = []): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") {
    return null;
  }
  const english = speechSynthesis.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith("en"));
  for (const name of [...prefer, ...(body === "female" ? FEMALE_NAMES : MALE_NAMES)]) {
    const voice = english.find((candidate) => candidate.name.includes(name));
    if (voice !== undefined) {
      return voice;
    }
  }
  return english[0] ?? null;
}

// Browsers only let a page talk after the player has tapped it, and iPhones only after the page has
// spoken during a tap. Story scenes start on their own, so the first tap anywhere says a silent word to
// unlock speech for the rest of the visit.
let isUnlocked = false;
function unlockOnFirstTap(): void {
  if (typeof window === "undefined" || typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
    return;
  }
  const unlock = () => {
    if (isUnlocked) {
      return;
    }
    isUnlocked = true;
    const silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    speechSynthesis.speak(silent);
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  // Some browsers load their voices a moment after the page; asking early starts that.
  speechSynthesis.getVoices();
}
unlockOnFirstTap();

export function stopSpeaking(): void {
  if (typeof speechSynthesis !== "undefined") {
    speechSynthesis.cancel();
  }
}

// Speaks a line in a character's voice. Resolves when it's finished (or, muted or without speech, once
// it would have been read), so scenes can wait for each line.
export function speak(line: string, voice: VoiceProfile): Promise<void> {
  const text = spokenText(line);
  const fallback = readingSeconds(line) * 1000;
  if (areVoicesMuted() || typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined" || text === "") {
    return new Promise((resolve) => setTimeout(resolve, fallback));
  }
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const chosen = pickVoice(voice.body, voice.prefer);
    if (chosen !== null) {
      utterance.voice = chosen;
    }
    utterance.pitch = voice.pitch;
    utterance.rate = voice.rate;
    let isDone = false;
    const done = () => {
      if (!isDone) {
        isDone = true;
        resolve();
      }
    };
    utterance.addEventListener("end", done);
    utterance.addEventListener("error", done);
    // Some browsers never say they've finished; never wait much longer than the line should take.
    setTimeout(done, fallback * 2.5 + 2000);
    // Chrome drops a line spoken in the same moment as cancelling the last one, so cancel only when
    // something is still talking, and speak just after.
    const isBusy = speechSynthesis.speaking || speechSynthesis.pending;
    if (isBusy) {
      speechSynthesis.cancel();
    }
    setTimeout(
      () => {
        speechSynthesis.resume();
        speechSynthesis.speak(utterance);
      },
      isBusy ? CANCEL_GAP_MS : 0,
    );
  });
}
