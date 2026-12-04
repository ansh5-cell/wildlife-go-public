// The journal: a "dex for everything else", opened from a button above the Dex. It shows how many Apex
// Stones and V Crystals the player has, how many more trainers of each type each one takes, whether the
// V move is rested, their stats, and what they've done lately.
import { bearingBetween } from "./animalMovement";
import { ANIMALS } from "./animals";
import type { BattleType } from "./battleData";
import { dexEntries } from "./dex";
import { compassWord, distanceInMeters, type LngLat } from "./geo";
import { BOND_POINTS_PER_HEART, heartsFor, heartsText, MAX_HEARTS, WINS_PER_CRYSTAL, WINS_PER_STONE } from "./growth";
import { badgeEmblem } from "./badges";
import { canEnterChampionship, CHAMPIONSHIP_BUILDING, stageInSentence } from "./championship";
import { GYM_LEADERS, GYM_SIZE } from "./gyms";
import { showGymLineup } from "./gymLineup";
import { playCutscene } from "./cutscene";
import { gymBackstory, meetKaiScene, welcomeScene } from "./cutsceneScripts";
import { savedLook } from "./characterLook";
import { CHAPTERS, chapterOf } from "./story";
import { gymCharacter, KAI, PROFESSOR_MARSH } from "./storyCharacters";
import { offerReward, waitingRewards } from "./rewards";
import type { SavedGame, StatName } from "./savedGame";
import { minutesUntilNewTrainers, type Trainer, TRAINER_SEARCH_METERS, trainerTitle, TRAINER_TYPES } from "./trainerBots";
import { TYPE_COLORS } from "./typeBadges";

// How many more wins against a type's trainers until its next Apex Stone and V Crystal.
export function trainersStillNeeded(wins: number): { stone: number; crystal: number } {
  return { stone: WINS_PER_STONE - (wins % WINS_PER_STONE), crystal: WINS_PER_CRYSTAL - (wins % WINS_PER_CRYSTAL) };
}

// What the journal needs from the campus to say where trainers are.
export interface TrainerDirections {
  playerLocation(): LngLat | null;
  findTrainers(): Map<BattleType, Trainer>;
  // The Gym Leaders, where they stand.
  gymLeaders(): Trainer[];
  championshipHost(): Trainer | null;
  // The name of a building near a spot, to say where a trainer is.
  placeNear(location: LngLat): string | null;
  guideTo(trainer: Trainer): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  if (text !== undefined) {
    created.textContent = text;
  }
  return created;
}

function closeJournal(): void {
  document.querySelector(".journal-screen")?.remove();
  document.removeEventListener("keydown", closeOnEscape);
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape" && document.querySelector(".challenge-backdrop") === null) {
    closeJournal();
  }
}

function section(title: string): HTMLElement {
  const part = element("section", "journal-section");
  part.append(element("h3", "journal-section-title", title));
  return part;
}

// Story mode or free play: in the story, the chapters and the current goal, and everyone met so far,
// whose stories can be heard again.
function storySection(game: SavedGame, controls?: StoryControls, directions?: TrainerDirections): HTMLElement {
  const isStory = game.storyMode() === "story";
  const part = section(isStory ? "Story mode" : "Free play");
  const switchTo = element("button", "journal-guide", isStory ? "Switch to free play" : "Switch to story mode");
  switchTo.type = "button";
  switchTo.addEventListener("click", () => {
    controls?.setMode(isStory ? "free" : "story");
    showJournal(game, directions, controls);
  });
  if (!isStory) {
    part.append(element("p", "journal-note", "No story scenes: explore, catch, and battle however you like."), switchTo);
    return part;
  }
  const progress = { animals: dexEntries(game.collection()).length, badges: game.badges().length, isChampion: game.championshipTitles().length > 0 };
  const current = chapterOf(progress);
  const list = element("ol", "journal-chapters");
  CHAPTERS.forEach((chapter, index) => {
    const number = index + 1;
    const row = element("li", `journal-chapter${number < current ? " is-done" : number === current ? " is-current" : ""}`);
    row.append(element("span", "journal-chapter-name", `${number < current ? "✓ " : ""}Chapter ${number}: ${chapter.name}`));
    if (number === current) {
      row.append(element("span", "journal-note", `Goal: ${chapter.goal}`));
    }
    list.append(row);
  });
  part.append(current > CHAPTERS.length ? element("p", "journal-note", "You finished the story! Keep catching, and defend your title.") : element("p", "journal-note", `Chapter ${current} of ${CHAPTERS.length}`), list);
  // Everyone met so far, to hear their story again.
  const seen = game.scenesSeen();
  const people = [
    ...(seen.includes("welcome") ? [{ person: PROFESSOR_MARSH, scene: () => welcomeScene(savedLook()) }] : []),
    ...(seen.includes("meetKai") ? [{ person: KAI, scene: () => meetKaiScene(savedLook()) }] : []),
    ...GYM_LEADERS.filter((gym) => game.hasMet(gym.type)).map((gym) => ({ person: gymCharacter(gym.type, gym.name), scene: () => gymBackstory(gym.type, gym.name) })),
  ];
  if (people.length > 0) {
    part.append(element("p", "journal-note", "People you've met:"));
    const met = element("div", "journal-met");
    for (const { person, scene } of people) {
      const again = element("button", "journal-person", `${person.name} · ${person.title}`);
      again.type = "button";
      again.style.setProperty("--person-color", person.color);
      again.addEventListener("click", () => void playCutscene(scene()));
      met.append(again);
    }
    part.append(met);
  }
  part.append(switchTo);
  return part;
}

// The badge case: every Gym Leader, whether their badge is earned, and the way to their gym.
function badgesSection(game: SavedGame, directions?: TrainerDirections): HTMLElement {
  const earned = game.badges();
  const part = section(`Gym badges: ${earned.length} of ${GYM_LEADERS.length}`);
  part.append(
    element(
      "p",
      "journal-note",
      earned.length === GYM_LEADERS.length
        ? "You have every badge, so you qualify for the championship!"
        : `Beat each Gym Leader ${GYM_SIZE}v${GYM_SIZE} in their type's stadium, with ${GYM_SIZE} animals you caught. Every badge qualifies you for the championship.`,
    ),
  );
  const here = directions?.playerLocation() ?? null;
  const leaders = directions?.gymLeaders() ?? [];
  // Every Gym Leader in 3D, to see what they look like before meeting them.
  const lineup = element("button", "journal-guide", "See all the Gym Leaders");
  lineup.type = "button";
  lineup.addEventListener("click", () => showGymLineup());
  part.append(lineup);
  const list = element("ul", "journal-badges");
  for (const [gymIndex, gym] of GYM_LEADERS.entries()) {
    const hasBadge = game.hasBadge(gym.type);
    const row = element("li", "journal-badge");
    const leader = leaders.find((each) => each.type === gym.type);
    const words = element("div", "journal-badge-words");
    words.append(element("span", "journal-type-name", `${gym.type} Gym Leader ${gym.name}`), element("span", "journal-note", gym.building));
    if (here !== null && leader !== undefined) {
      words.append(element("span", "journal-note", `${Math.round(distanceInMeters(here, leader.home))} m ${compassWord(bearingBetween(here, leader.home))}`));
    }
    const see = element("button", "journal-guide", "See");
    see.type = "button";
    see.setAttribute("aria-label", `See ${gym.name}`);
    see.addEventListener("click", () => showGymLineup(gymIndex));
    row.append(badgeEmblem(gym.type, hasBadge), words, see);
    if (!hasBadge && leader !== undefined && directions !== undefined) {
      const guide = element("button", "journal-guide", "Guide me");
      guide.type = "button";
      guide.addEventListener("click", () => {
        closeJournal();
        directions.guideTo(leader);
      });
      row.append(guide);
    }
    list.append(row);
  }
  part.append(list);
  return part;
}

// The championship: whether the player qualifies, how far the current run has got, and titles won.
function championshipSection(game: SavedGame, directions?: TrainerDirections): HTMLElement {
  const titles = game.championshipTitles();
  const part = section(titles.length > 0 ? `🏆 World Champion × ${titles.length}` : "World Championship");
  const entry = canEnterChampionship(game);
  const round = game.championshipRound();
  part.append(
    element(
      "p",
      "journal-note",
      !entry.canEnter
        ? entry.reason
        : round > 0
          ? `Your run is in progress: ${stageInSentence(round)} is next.`
          : `You qualify! See the Championship Host outside the ${CHAMPIONSHIP_BUILDING}: 4 rounds of 3v3, then a quarterfinal, semifinal, and final, all 6v6.`,
    ),
  );
  for (const won of titles) {
    part.append(element("p", "journal-note", `🏆 Won on ${new Date(won).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`));
  }
  const host = directions?.championshipHost() ?? null;
  if (entry.canEnter && host !== null && directions !== undefined) {
    const guide = element("button", "journal-guide", "Guide me to the Championship Host");
    guide.type = "button";
    guide.addEventListener("click", () => {
      closeJournal();
      directions.guideTo(host);
    });
    part.append(guide);
  }
  return part;
}

// The stones and crystals the player holds, and which animals hold them.
function holdingsSection(game: SavedGame, directions?: TrainerDirections): HTMLElement {
  const part = section("Apex Stones and V Crystals");
  const heartstone = element("p", "journal-heartstone", "◆ Your Heartstone");
  heartstone.append(element("span", "journal-note", "It answers an animal's heart in battle. An animal holding its Apex Stone can Apex Evolve, and the stronger your bond, the stronger its Apex form."));
  part.append(heartstone);
  const animals = dexEntries(game.collection()).map((entry) => entry.animal);
  const withStone = animals.filter((animal) => game.hasApexStone(animal.taxonId));
  const withCrystal = animals.filter((animal) => game.hasVCrystal(animal.taxonId));
  const counts = element("div", "journal-counts");
  const count = (className: string, symbol: string, number: number, label: string) => {
    const box = element("div", `journal-count ${className}`);
    box.append(element("span", "journal-count-number", `${symbol} ${number}`), element("span", "journal-count-label", label));
    return box;
  };
  counts.append(count("journal-apex-count", "◆", withStone.length, "Apex Stones"), count("journal-v-count", "V", withCrystal.length, "V Crystals"));
  part.append(counts);
  if (withStone.length > 0) {
    part.append(element("p", "journal-note", `◆ Holding Apex Stones: ${withStone.map((animal) => animal.name).join(", ")}`));
  }
  if (withCrystal.length > 0) {
    part.append(element("p", "journal-note", `V Holding V Crystals: ${withCrystal.map((animal) => animal.name).join(", ")}`));
    const rest = game.vRestLeft();
    part.append(element("p", "journal-note", rest === 0 ? "Your V move is ready." : `Your V move is resting: ready after ${rest} more ${rest === 1 ? "battle" : "battles"}.`));
  }
  for (const { type, kind } of waitingRewards(game)) {
    const give = element("button", "primary-button journal-give", `Give your ${type} ${kind === "stone" ? "Apex Stone" : "V Crystal"}`);
    give.type = "button";
    give.addEventListener("click", async () => {
      await offerReward(game, type, kind);
      showJournal(game, directions);
    });
    part.append(give);
  }
  return part;
}

// Each type's trainers: wins so far and how many more for each reward, the types you've started first.
function trainersSection(game: SavedGame, directions?: TrainerDirections): HTMLElement {
  const part = section("Trainers to beat");
  part.append(element("p", "journal-note", `Find trainers with a colored marker. Every ${WINS_PER_STONE} wins against a type earns an Apex Stone, and every ${WINS_PER_CRYSTAL} a V Crystal.`));
  const here = directions?.playerLocation() ?? null;
  const nearest = here === null ? null : directions?.findTrainers();
  if (nearest !== undefined && nearest !== null) {
    part.append(element("p", "journal-note", `New trainers come out in ${minutesUntilNewTrainers(Date.now())} minutes, so these spots change then.`));
  }
  const rows = element("ul", "journal-types");
  const byWins = [...TRAINER_TYPES].sort((first, second) => game.typeRecord(second).wins - game.typeRecord(first).wins);
  for (const type of byWins) {
    const { wins } = game.typeRecord(type);
    const { stone, crystal } = trainersStillNeeded(wins);
    const row = element("li", "journal-type");
    row.style.setProperty("--type-color", TYPE_COLORS[type]);
    row.append(
      element("span", "journal-type-name", type),
      element("span", "journal-type-wins", `${wins} ${wins === 1 ? "win" : "wins"}`),
      element("span", "journal-type-need", `${stone} more for an Apex Stone`),
      element("span", "journal-type-need", `${crystal} more for a V Crystal`),
    );
    if (directions !== undefined) {
      row.append(whereTrainerIs(type, here, nearest?.get(type), directions));
    }
    rows.append(row);
  }
  part.append(rows);
  return part;
}

// Where the next trainer of a type is, with a button to be guided there.
function whereTrainerIs(type: BattleType, here: LngLat | null, trainer: Trainer | undefined, directions: TrainerDirections): HTMLElement {
  const where = element("div", "journal-where");
  if (here === null) {
    where.textContent = "Finding your location…";
    return where;
  }
  if (trainer === undefined) {
    where.textContent = `No ${type} trainers left within ${TRAINER_SEARCH_METERS / 1000} km. New ones come out soon.`;
    return where;
  }
  const place = directions.placeNear(trainer.home);
  const away = `${Math.round(distanceInMeters(here, trainer.home))} m ${compassWord(bearingBetween(here, trainer.home))}`;
  where.append(element("span", "journal-where-text", `${trainerTitle(trainer)}: ${away}${place === null ? "" : `, near ${place}`}`));
  const guide = element("button", "journal-guide", "Guide me");
  guide.type = "button";
  guide.addEventListener("click", () => {
    closeJournal();
    directions.guideTo(trainer);
  });
  where.append(guide);
  return where;
}

const STAT_LINES: [string, StatName][] = [
  ["Battles won", "battlesWon"],
  ["Battles lost", "battlesLost"],
  ["Trainers beaten", "trainersBeaten"],
  ["Players beaten", "playersBeaten"],
  ["Animals knocked out", "knockouts"],
  ["Apex Evolutions", "apexEvolutions"],
  ["V moves used", "vMovesUsed"],
  ["Super moves used", "superMovesUsed"],
  ["Animals grown up", "grownUp"],
  ["Illini Balls thrown", "ballsThrown"],
  ["Restocks at the Illini Center", "restocks"],
  ["Buildings entered", "buildingsEntered"],
  ["Bus rides", "busRides"],
];

// How strong the player's bond is with each of their animals, strongest first.
function bondsSection(game: SavedGame): HTMLElement {
  const part = section("Your bonds");
  const animals = dexEntries(game.collection())
    .map((entry) => entry.animal)
    .sort((first, second) => game.bondPoints(second.taxonId) - game.bondPoints(first.taxonId));
  if (animals.length === 0) {
    part.append(element("p", "journal-note", "Catch an animal and battle with it to build a bond."));
    return part;
  }
  part.append(element("p", "journal-note", `An animal earns a heart every ${BOND_POINTS_PER_HEART} moves it makes in battle, up to ${MAX_HEARTS}.`));
  const list = element("ul", "journal-activity");
  for (const animal of animals) {
    const row = element("li", "");
    row.append(element("span", "journal-activity-text", animal.name), element("span", "journal-hearts", heartsText(heartsFor(game.bondPoints(animal.taxonId)))));
    list.append(row);
  }
  part.append(list);
  return part;
}

function statsSection(game: SavedGame): HTMLElement {
  const part = section("Your stats");
  const list = element("dl", "journal-stats");
  const line = (label: string, value: string) => {
    const row = element("div", "journal-stat");
    row.append(element("dt", "", label), element("dd", "", value));
    list.append(row);
  };
  line("Animals caught", String(game.collection().length));
  line("Species in your Dex", `${dexEntries(game.collection()).length} of ${ANIMALS.length}`);
  for (const [label, name] of STAT_LINES) {
    line(label, String(game.stat(name)));
  }
  const meters = game.stat("metersWalked");
  line("Distance traveled", meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`);
  part.append(list);
  return part;
}

function activitySection(game: SavedGame): HTMLElement {
  const part = section("Recent activity");
  const activity = game.activity();
  if (activity.length === 0) {
    part.append(element("p", "journal-note", "Nothing yet. Catch an animal or battle a trainer, and it'll show up here."));
    return part;
  }
  const list = element("ul", "journal-activity");
  for (const { text, at } of activity) {
    const row = element("li", "");
    row.append(element("span", "journal-activity-text", text), element("span", "journal-activity-date", new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" })));
    list.append(row);
  }
  part.append(list);
  return part;
}

// Story controls the journal can use: switching between story mode and free play.
export interface StoryControls {
  setMode(mode: "story" | "free"): void;
}

export function showJournal(game: SavedGame, directions?: TrainerDirections, controls?: StoryControls): void {
  closeJournal();
  const screen = element("section", "dex-screen journal-screen");
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-labelledby", "journal-title");
  const header = element("header", "dex-header");
  const title = element("h2", "dex-title", "Your Journal");
  title.id = "journal-title";
  const closeButton = element("button", "dex-close", "Close");
  closeButton.type = "button";
  closeButton.addEventListener("click", closeJournal);
  header.append(title, element("p", "dex-progress", "Everything you've done so far"), closeButton);
  const body = element("div", "journal-body");
  body.append(storySection(game, controls, directions), championshipSection(game, directions), badgesSection(game, directions), holdingsSection(game, directions), trainersSection(game, directions), bondsSection(game), statsSection(game), activitySection(game));
  screen.append(header, body);
  document.addEventListener("keydown", closeOnEscape);
  document.body.append(screen);
  closeButton.focus();
}

// The button above the Dex, with a badge when a stone or crystal is waiting to be given out.
export function addJournalButton(game: SavedGame, directions?: TrainerDirections, controls?: StoryControls): void {
  const button = element("button", "journal-button", "Journal");
  button.type = "button";
  button.setAttribute("aria-label", "Open your journal: stones, crystals, trainers to beat, and stats");
  button.addEventListener("click", () => showJournal(game, directions, controls));
  document.body.append(button);
}
