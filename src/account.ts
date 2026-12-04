// Signing in and keeping the player's game on the server, so their animals follow them to any phone or
// laptop. When the game opens, it asks the server which sign-in methods are on; if there's no server (for
// example, plain `npm run dev` without the server running), the game plays offline on this device as
// before. A new account starts fresh: 6 balls and 0 animals.
import { cleanLook, LOOK_KEY } from "./characterLook";
import { CHOSEN_KEY } from "./playerAnimal";
import { BALLS_KEY, BATTLED_KEY, COLLECTION_KEY, GROWTH_KEY, JOURNAL_KEY, REWARDS_KEY, STARTING_BALLS } from "./savedGame";
import { flashStatus } from "./statusBanner";

const SESSION_KEY = "wildlifeGo.session";
const NAME_KEY = "wildlifeGo.playerName";
// Everything a save holds, kept in this browser's storage while playing.
const GAME_KEYS = [BALLS_KEY, COLLECTION_KEY, BATTLED_KEY, LOOK_KEY, CHOSEN_KEY, GROWTH_KEY, REWARDS_KEY, JOURNAL_KEY];
const SYNC_EVERY_MS = 5000;
const CONFIG_TIMEOUT_MS = 4000;

export interface Account {
  session: string;
  // True the first time this account plays.
  isNew: boolean;
}

interface ServerConfig {
  googleClientId: string | null;
  testSignIn: boolean;
}

interface SavedOnServer {
  name: string;
  look: unknown;
  balls: number;
  collection: unknown[];
  battled: string[];
  playerAnimal: number | null;
  // How grown up each animal is, and stones, crystals, and type trainer wins.
  progress?: { growth?: unknown; rewards?: unknown; journal?: unknown };
}

// Google's sign-in script, as much of it as the game uses.
interface GoogleSignIn {
  accounts: {
    id: {
      initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
      renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
    };
  };
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function playerName(): string {
  return storage()?.getItem(NAME_KEY) ?? "Explorer";
}

export function setPlayerName(name: string): void {
  storage()?.setItem(NAME_KEY, name);
}

async function fetchConfig(): Promise<ServerConfig | null> {
  try {
    const response = await fetch("/api/config", { signal: AbortSignal.timeout(CONFIG_TIMEOUT_MS) });
    return response.ok ? ((await response.json()) as ServerConfig) : null;
  } catch {
    return null;
  }
}

function loadGoogleScript(): Promise<GoogleSignIn> {
  return new Promise((resolve, reject) => {
    const existing = (window as unknown as { google?: GoogleSignIn }).google;
    if (existing !== undefined) {
      resolve(existing);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.addEventListener("load", () => resolve((window as unknown as { google: GoogleSignIn }).google));
    script.addEventListener("error", () => reject(new Error("Google sign-in didn't load")));
    document.head.append(script);
  });
}

async function postSignIn(body: { credential?: string; testName?: string }): Promise<{ session: string; suggestedName: string }> {
  const response = await fetch("/api/signin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const reply = (await response.json()) as { session?: string; suggestedName?: string; error?: string };
  if (!response.ok || reply.session === undefined) {
    throw new Error(reply.error ?? "Sign-in didn't go through. Try again.");
  }
  return { session: reply.session, suggestedName: reply.suggestedName ?? "Explorer" };
}

// The sign-in screen: Google's button, a test-player box while developing, and playing offline.
// Resolves to the new session and a suggested name, or null to play offline.
function showSignIn(config: ServerConfig): Promise<{ session: string; suggestedName: string } | null> {
  return new Promise((resolve) => {
    const screen = document.createElement("section");
    screen.className = "sign-in";
    screen.setAttribute("role", "dialog");
    screen.setAttribute("aria-modal", "true");
    screen.setAttribute("aria-labelledby", "sign-in-title");
    const card = document.createElement("div");
    card.className = "sign-in-card";
    const title = document.createElement("h1");
    title.id = "sign-in-title";
    title.textContent = "Wildlife Go";
    const intro = document.createElement("p");
    intro.textContent = "Sign in to keep your animals on any device and battle other players you meet on campus.";
    const error = document.createElement("p");
    error.className = "sign-in-error";
    error.setAttribute("role", "alert");
    card.append(title, intro);

    const finish = (result: { session: string; suggestedName: string } | null) => {
      screen.remove();
      resolve(result);
    };
    const tryIn = async (body: { credential?: string; testName?: string }) => {
      error.textContent = "Signing in…";
      try {
        finish(await postSignIn(body));
      } catch (problem) {
        error.textContent = problem instanceof Error ? problem.message : "Sign-in didn't go through. Try again.";
      }
    };

    if (config.googleClientId !== null) {
      const googleSpot = document.createElement("div");
      googleSpot.className = "sign-in-google";
      googleSpot.textContent = "Loading Google sign-in…";
      card.append(googleSpot);
      loadGoogleScript()
        .then((google) => {
          googleSpot.textContent = "";
          google.accounts.id.initialize({ client_id: config.googleClientId as string, callback: ({ credential }) => void tryIn({ credential }) });
          google.accounts.id.renderButton(googleSpot, { theme: "filled_blue", size: "large", shape: "pill", text: "signin_with" });
        })
        .catch(() => {
          googleSpot.textContent = "Couldn't load Google sign-in. Check your internet connection and reload.";
        });
    }
    if (config.testSignIn) {
      const testForm = document.createElement("form");
      testForm.className = "sign-in-test";
      const nameBox = document.createElement("input");
      nameBox.placeholder = "Test player name";
      nameBox.setAttribute("aria-label", "Test player name");
      nameBox.maxLength = 20;
      const go = document.createElement("button");
      go.type = "submit";
      go.className = "secondary-button";
      go.textContent = "Play as test player";
      testForm.append(nameBox, go);
      testForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (nameBox.value.trim() === "") {
          error.textContent = "Type a name for the test player first.";
          return;
        }
        void tryIn({ testName: nameBox.value });
      });
      card.append(testForm);
    }
    const offline = document.createElement("button");
    offline.type = "button";
    offline.className = "sign-in-offline";
    offline.textContent = "Play without signing in (this device only, no battles with players)";
    offline.addEventListener("click", () => finish(null));
    card.append(error, offline);
    screen.append(card);
    document.body.append(screen);
  });
}

// The save on the server, or "signed out" if the session is no longer good.
async function fetchSave(session: string): Promise<SavedOnServer | null | "signed out"> {
  const response = await fetch("/api/save", { headers: { authorization: `Bearer ${session}` } });
  if (response.status === 401) {
    return "signed out";
  }
  if (!response.ok) {
    throw new Error("Couldn't load your saved game.");
  }
  return ((await response.json()) as { save: SavedOnServer | null }).save;
}

// Puts a save into this browser's storage, where the rest of the game reads it; a new player gets a
// fresh start.
export function useSave(save: SavedOnServer | null, suggestedName: string): void {
  const local = storage();
  if (local === null) {
    return;
  }
  GAME_KEYS.forEach((key) => local.removeItem(key));
  if (save === null) {
    local.setItem(BALLS_KEY, String(STARTING_BALLS));
    local.setItem(NAME_KEY, suggestedName);
    return;
  }
  local.setItem(NAME_KEY, save.name);
  local.setItem(LOOK_KEY, JSON.stringify(cleanLook(save.look)));
  local.setItem(BALLS_KEY, String(save.balls));
  local.setItem(COLLECTION_KEY, JSON.stringify(save.collection));
  local.setItem(BATTLED_KEY, JSON.stringify(save.battled));
  if (save.playerAnimal !== null) {
    local.setItem(CHOSEN_KEY, String(save.playerAnimal));
  }
  if (save.progress?.growth !== undefined) {
    local.setItem(GROWTH_KEY, JSON.stringify(save.progress.growth));
  }
  if (save.progress?.journal !== undefined) {
    local.setItem(JOURNAL_KEY, JSON.stringify(save.progress.journal));
  }
  if (save.progress?.rewards !== undefined) {
    local.setItem(REWARDS_KEY, JSON.stringify(save.progress.rewards));
  }
}

// Signs the player in (showing the sign-in screen if needed) and loads their save. Resolves to null when
// the game should play offline.
export async function signInIfOnline(): Promise<Account | null> {
  const config = await fetchConfig();
  if (config === null) {
    return null;
  }
  let session = storage()?.getItem(SESSION_KEY) ?? null;
  let suggestedName = playerName();
  for (let attempt = 0; attempt < 3; attempt++) {
    if (session === null) {
      const signedIn = await showSignIn(config);
      if (signedIn === null) {
        return null;
      }
      ({ session, suggestedName } = signedIn);
      storage()?.setItem(SESSION_KEY, session);
    }
    try {
      const save = await fetchSave(session);
      if (save === "signed out") {
        storage()?.removeItem(SESSION_KEY);
        session = null;
        continue;
      }
      useSave(save, suggestedName);
      return { session, isNew: save === null };
    } catch {
      flashStatus("Couldn't reach the game server, so you're playing offline on this device.", 5000);
      return null;
    }
  }
  return null;
}

// The save sent to the server (also read by tests).
export function currentSave(): SavedOnServer {
  const read = <T>(key: string, fallback: T): T => {
    try {
      const saved = storage()?.getItem(key);
      return saved === null || saved === undefined ? fallback : (JSON.parse(saved) as T);
    } catch {
      return fallback;
    }
  };
  const chosen = Number(storage()?.getItem(CHOSEN_KEY));
  return {
    name: playerName(),
    look: read(LOOK_KEY, {}),
    balls: read(BALLS_KEY, STARTING_BALLS),
    collection: read(COLLECTION_KEY, []),
    battled: read(BATTLED_KEY, []),
    playerAnimal: Number.isInteger(chosen) && chosen > 0 ? chosen : null,
    progress: { growth: read(GROWTH_KEY, {}), rewards: read(REWARDS_KEY, {}), journal: read(JOURNAL_KEY, {}) },
  };
}

// Sends the save to the server whenever it changes (checked every few seconds, and when the game is
// put away), so nothing more than a few seconds of play is ever lost.
export function startCloudSync(account: Account): void {
  let lastSent = "";
  let warned = false;
  const sync = async (isLeaving = false) => {
    const body = JSON.stringify(currentSave());
    if (body === lastSent) {
      return;
    }
    try {
      const response = await fetch("/api/save", {
        method: "PUT",
        headers: { authorization: `Bearer ${account.session}`, "content-type": "application/json" },
        body,
        keepalive: isLeaving,
      });
      if (response.ok) {
        lastSent = body;
        warned = false;
      } else if (!warned) {
        warned = true;
        flashStatus(response.status === 401 ? "You've been signed out. Reload to sign in and keep saving." : "Couldn't save to the server. Still trying…", 5000);
      }
    } catch {
      // Offline for a moment; the next check tries again.
    }
  };
  void sync();
  setInterval(() => void sync(), SYNC_EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      void sync(true);
    }
  });
}

// Forgets the session on this device and starts over at the sign-in screen.
export function signOut(): void {
  storage()?.removeItem(SESSION_KEY);
  window.location.reload();
}
