// The player's progress, saved in this browser (and on the server when signed in): Illini Balls, the
// animals they've caught and how grown up each is, the trainers they've battled (who don't come back),
// and what they've earned from type trainers.
import { type BattleType, TYPES } from "./battleData";
import { type Growth, isStage, type Stage, stagedName, STAGES, type TypeRecord, V_REST_BATTLES } from "./growth";


// The player starts with this many balls, and the Illini Center restocks back up to it.
export const STARTING_BALLS = 6;
// The most balls a player can carry (the server refuses saves with more).
export const MOST_BALLS = 99;

export const BALLS_KEY = "wildlifeGo.illiniBalls";
export const COLLECTION_KEY = "wildlifeGo.collection";
export const BATTLED_KEY = "wildlifeGo.battledTrainers";
export const GROWTH_KEY = "wildlifeGo.growth";
export const REWARDS_KEY = "wildlifeGo.rewards";
export const JOURNAL_KEY = "wildlifeGo.journal";

// What the journal counts.
export type StatName =
  | "battlesWon"
  | "battlesLost"
  | "trainersBeaten"
  | "playersBeaten"
  | "knockouts"
  | "apexEvolutions"
  | "vMovesUsed"
  | "superMovesUsed"
  | "grownUp"
  | "ballsThrown"
  | "restocks"
  | "buildingsEntered"
  | "busRides"
  | "metersWalked";

export interface ActivityEntry {
  text: string;
  at: string;
}

// The journal keeps this many recent activities, newest first.
const MAX_ACTIVITY = 50;

// Stones, crystals, and wins against each type's trainers.
interface Rewards {
  apexStones: number[];
  vCrystals: number[];
  types: Partial<Record<BattleType, TypeRecord>>;
  // Battles to sit out before the V move is ready again.
  vRest: number;
  // Bond points by animal.
  bond: Record<string, number>;
  // Gym badges earned, by type, with when.
  badges: Partial<Record<BattleType, string>>;
  // How many championship matches the current run has won, and when each title was won.
  championshipRound: number;
  championshipTitles: string[];
  // Story mode or free play (null until the player chooses), story scenes seen, and Gym Leaders met.
  storyMode: "story" | "free" | null;
  scenesSeen: string[];
  met: string[];
  // Dorm fridges opened, by room (like "Weston Hall 214"), with the day.
  fridges: Record<string, string>;
}

export interface CaughtAnimal {
  // Which spawn on the map it was, so the same animal doesn't appear again.
  spawnId: string;
  taxonId: number;
  name: string;
  caughtAt: string;
  // Its stage when caught (catches from before stages existed were adults).
  stage?: Stage;
}

export interface SavedGame {
  balls(): number;
  // Uses one ball for a throw. Returns false when there are none left.
  useBall(): boolean;
  // Refills to 6 balls at the Illini Center, only once every ball is used. Returns whether it did.
  restock(): boolean;
  // Adds balls (from a dorm fridge), up to the most a player can carry; returns how many they have.
  addBalls(count: number): number;
  // A dorm room's fridge can be opened once a day; returns false if it was already opened today.
  openFridge(room: string, today: string): boolean;
  collection(): readonly CaughtAnimal[];
  hasCaught(spawnId: string): boolean;
  addCaught(animal: CaughtAnimal): void;
  // Hears every change to the number of balls. Returns a function that stops listening.
  onBallsChange(listener: (balls: number) => void): () => void;
  // Hears every new catch.
  onCollectionChange(listener: () => void): void;
  hasBattled(trainerId: string): boolean;
  addBattled(trainerId: string): void;
  // How grown up a caught species is, or null if it isn't caught.
  growthOf(taxonId: number): Growth | null;
  setGrowth(taxonId: number, growth: Growth): void;
  hasApexStone(taxonId: number): boolean;
  hasVCrystal(taxonId: number): boolean;
  // Wins against a type's trainers, and the stones and crystals already given out for them.
  typeRecord(type: BattleType): TypeRecord;
  addTypeWin(type: BattleType): TypeRecord;
  giveApexStone(type: BattleType, taxonId: number): void;
  giveVCrystal(type: BattleType, taxonId: number): void;
  // Whether the V move is rested and ready this battle.
  isVReady(): boolean;
  // After each battle: a V move used means 2 battles' rest; otherwise one battle of rest is done.
  finishBattle(usedVMove: boolean): void;
  // Battles left before the V move is ready again.
  vRestLeft(): number;
  // Story mode or free play (null until chosen), story scenes seen, and Gym Leaders met (by type).
  storyMode(): "story" | "free" | null;
  setStoryMode(mode: "story" | "free"): void;
  scenesSeen(): readonly string[];
  markSceneSeen(scene: string): void;
  hasMet(who: string): boolean;
  markMet(who: string): void;
  // The current championship run: matches won so far (0 when not in a run), and titles won.
  championshipRound(): number;
  setChampionshipRound(round: number): void;
  championshipTitles(): readonly string[];
  addChampionshipTitle(): void;
  // Gym badges.
  hasBadge(type: BattleType): boolean;
  earnBadge(type: BattleType): void;
  badges(): BattleType[];
  // How close this player and an animal are: points earned by its moves in battle.
  bondPoints(taxonId: number): number;
  addBond(taxonId: number, points: number): void;
  // The journal's counts and recent activity.
  stat(name: StatName): number;
  addStat(name: StatName, amount?: number): void;
  activity(): readonly ActivityEntry[];
  logActivity(text: string): void;
}

const STAGE_ORDER = (stage: Stage) => STAGES.indexOf(stage);

// The saved journal, keeping only counts that are numbers and activity that's readable.
function cleanJournal(input: unknown): { stats: Partial<Record<StatName, number>>; activity: ActivityEntry[] } {
  const saved = typeof input === "object" && input !== null ? (input as { stats?: unknown; activity?: unknown }) : {};
  const stats: Partial<Record<StatName, number>> = {};
  for (const [name, value] of Object.entries(typeof saved.stats === "object" && saved.stats !== null ? saved.stats : {})) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      stats[name as StatName] = value;
    }
  }
  const activity = (Array.isArray(saved.activity) ? saved.activity : [])
    .filter((entry): entry is ActivityEntry => typeof entry?.text === "string" && typeof entry?.at === "string")
    .slice(0, MAX_ACTIVITY);
  return { stats, activity };
}

// Saved rewards, with anything missing or the wrong shape (from an old or broken save) put right.
function cleanRewards(input: unknown): Rewards {
  const saved = typeof input === "object" && input !== null ? (input as Partial<Rewards>) : {};
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter((id): id is number => Number.isInteger(id)) : []);
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
  const types: Rewards["types"] = {};
  for (const [type, record] of Object.entries(typeof saved.types === "object" && saved.types !== null ? saved.types : {})) {
    if ((TYPES as readonly string[]).includes(type) && typeof record === "object" && record !== null) {
      types[type as BattleType] = { wins: count(record.wins), stonesGiven: count(record.stonesGiven), crystalsGiven: count(record.crystalsGiven) };
    }
  }
  const bond: Record<string, number> = {};
  for (const [taxonId, points] of Object.entries(typeof saved.bond === "object" && saved.bond !== null ? saved.bond : {})) {
    bond[taxonId] = count(points);
  }
  const badges: Rewards["badges"] = {};
  for (const [type, earnedAt] of Object.entries(typeof saved.badges === "object" && saved.badges !== null ? saved.badges : {})) {
    if ((TYPES as readonly string[]).includes(type) && typeof earnedAt === "string") {
      badges[type as BattleType] = earnedAt;
    }
  }
  const titles = Array.isArray(saved.championshipTitles) ? saved.championshipTitles.filter((title): title is string => typeof title === "string") : [];
  const strings = (list: unknown) => (Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : []);
  return {
    apexStones: ids(saved.apexStones),
    vCrystals: ids(saved.vCrystals),
    types,
    vRest: count(saved.vRest),
    bond,
    badges,
    championshipRound: count(saved.championshipRound),
    championshipTitles: titles,
    storyMode: saved.storyMode === "story" || saved.storyMode === "free" ? saved.storyMode : null,
    scenesSeen: strings(saved.scenesSeen),
    met: strings(saved.met),
    fridges: Object.fromEntries(
      Object.entries(typeof saved.fridges === "object" && saved.fridges !== null ? saved.fridges : {}).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    ),
  };
}

// The browser's storage, or nothing if it's blocked (for example, in some private windows).
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(storage: Storage | null, key: string, fallback: T): T {
  try {
    const saved = storage?.getItem(key);
    return saved === null || saved === undefined ? fallback : (JSON.parse(saved) as T);
  } catch {
    return fallback;
  }
}

function writeJson(storage: Storage | null, key: string, value: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Progress just isn't kept after a reload when the browser refuses to save.
  }
}

export function createSavedGame(storage: Storage | null = browserStorage()): SavedGame {
  let balls = readJson<number>(storage, BALLS_KEY, STARTING_BALLS);
  const caught = readJson<CaughtAnimal[]>(storage, COLLECTION_KEY, []);
  const caughtSpawnIds = new Set(caught.map((animal) => animal.spawnId));
  const battled = new Set(readJson<string[]>(storage, BATTLED_KEY, []));
  const growth = readJson<Record<string, Growth>>(storage, GROWTH_KEY, {});
  const rewards = cleanRewards(readJson<unknown>(storage, REWARDS_KEY, {}));
  const saveRewards = () => writeJson(storage, REWARDS_KEY, rewards);
  const journal = cleanJournal(readJson<unknown>(storage, JOURNAL_KEY, {}));
  const saveJournal = () => writeJson(storage, JOURNAL_KEY, journal);
  const addStat = (name: StatName, amount = 1) => {
    journal.stats[name] = (journal.stats[name] ?? 0) + amount;
    saveJournal();
  };
  const logActivity = (text: string) => {
    journal.activity.unshift({ text, at: new Date().toISOString() });
    journal.activity.length = Math.min(journal.activity.length, MAX_ACTIVITY);
    saveJournal();
  };
  const recordOf = (type: BattleType): TypeRecord => (rewards.types[type] ??= { wins: 0, stonesGiven: 0, crystalsGiven: 0 });
  let listeners: ((balls: number) => void)[] = [];
  const collectionListeners: (() => void)[] = [];

  function setBalls(newCount: number): void {
    balls = newCount;
    writeJson(storage, BALLS_KEY, balls);
    listeners.forEach((listener) => listener(balls));
  }

  return {
    balls: () => balls,
    useBall() {
      if (balls <= 0) {
        return false;
      }
      setBalls(balls - 1);
      addStat("ballsThrown");
      return true;
    },
    restock() {
      if (balls > 0) {
        return false;
      }
      setBalls(STARTING_BALLS);
      addStat("restocks");
      return true;
    },
    addBalls(count) {
      setBalls(Math.min(MOST_BALLS, balls + Math.max(0, Math.floor(count))));
      return balls;
    },
    openFridge(room, today) {
      if (rewards.fridges[room] === today) {
        return false;
      }
      rewards.fridges[room] = today;
      saveRewards();
      return true;
    },
    collection: () => caught,
    hasCaught: (spawnId) => caughtSpawnIds.has(spawnId),
    addCaught(animal) {
      caught.push(animal);
      caughtSpawnIds.add(animal.spawnId);
      writeJson(storage, COLLECTION_KEY, caught);
      logActivity(`Caught a ${stagedName(animal.name, animal.stage ?? "adult").replace(/^(Kid|Teen) /, (stage) => stage.toLowerCase())}`);
      // Catching an older one of a species you have moves yours up to its stage.
      const known = growth[animal.taxonId];
      const stage = animal.stage ?? "adult";
      if (known === undefined || STAGE_ORDER(stage) > STAGE_ORDER(known.stage)) {
        growth[animal.taxonId] = { stage, points: 0 };
        writeJson(storage, GROWTH_KEY, growth);
      }
      collectionListeners.forEach((listener) => listener());
    },
    onBallsChange(listener) {
      listeners.push(listener);
      return () => {
        listeners = listeners.filter((existing) => existing !== listener);
      };
    },
    onCollectionChange(listener) {
      collectionListeners.push(listener);
    },
    hasBattled: (trainerId) => battled.has(trainerId),
    addBattled(trainerId) {
      battled.add(trainerId);
      writeJson(storage, BATTLED_KEY, [...battled]);
    },
    growthOf(taxonId) {
      if (!caught.some((animal) => animal.taxonId === taxonId)) {
        return null;
      }
      const known = growth[taxonId];
      return known !== undefined && isStage(known.stage) ? { stage: known.stage, points: Math.max(0, Number(known.points) || 0) } : { stage: "adult", points: 0 };
    },
    setGrowth(taxonId, grown) {
      growth[taxonId] = grown;
      writeJson(storage, GROWTH_KEY, growth);
    },
    hasApexStone: (taxonId) => rewards.apexStones.includes(taxonId),
    hasVCrystal: (taxonId) => rewards.vCrystals.includes(taxonId),
    typeRecord: (type) => ({ ...recordOf(type) }),
    addTypeWin(type) {
      recordOf(type).wins += 1;
      saveRewards();
      return { ...recordOf(type) };
    },
    giveApexStone(type, taxonId) {
      recordOf(type).stonesGiven += 1;
      rewards.apexStones.push(taxonId);
      saveRewards();
    },
    giveVCrystal(type, taxonId) {
      recordOf(type).crystalsGiven += 1;
      rewards.vCrystals.push(taxonId);
      saveRewards();
    },
    isVReady: () => rewards.vRest <= 0,
    finishBattle(usedVMove) {
      rewards.vRest = usedVMove ? V_REST_BATTLES : Math.max(0, rewards.vRest - 1);
      saveRewards();
    },
    vRestLeft: () => rewards.vRest,
    storyMode: () => rewards.storyMode,
    setStoryMode(mode) {
      rewards.storyMode = mode;
      saveRewards();
    },
    scenesSeen: () => rewards.scenesSeen,
    markSceneSeen(scene) {
      if (!rewards.scenesSeen.includes(scene)) {
        rewards.scenesSeen.push(scene);
        saveRewards();
      }
    },
    hasMet: (who) => rewards.met.includes(who),
    markMet(who) {
      if (!rewards.met.includes(who)) {
        rewards.met.push(who);
        saveRewards();
      }
    },
    championshipRound: () => rewards.championshipRound,
    setChampionshipRound(round) {
      rewards.championshipRound = round;
      saveRewards();
    },
    championshipTitles: () => rewards.championshipTitles,
    addChampionshipTitle() {
      rewards.championshipTitles.push(new Date().toISOString());
      saveRewards();
    },
    hasBadge: (type) => rewards.badges[type] !== undefined,
    earnBadge(type) {
      rewards.badges[type] ??= new Date().toISOString();
      saveRewards();
    },
    badges: () => TYPES.filter((type) => rewards.badges[type] !== undefined),
    bondPoints: (taxonId) => rewards.bond[taxonId] ?? 0,
    addBond(taxonId, points) {
      rewards.bond[taxonId] = (rewards.bond[taxonId] ?? 0) + points;
      saveRewards();
    },
    stat: (name) => journal.stats[name] ?? 0,
    addStat,
    activity: () => journal.activity,
    logActivity,
  };
}
