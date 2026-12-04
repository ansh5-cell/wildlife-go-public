// The dex: every species the player has caught, as a grid of cards, opened from a book button in the
// top-right corner. Tapping a card shows that animal's details.
import { type Animal, ANIMALS } from "./animals";
import { GROW_AT, heartsFor, heartsText, nextStage, STAGE_NAMES } from "./growth";
import { offerReward, waitingRewards } from "./rewards";
import type { CaughtAnimal, SavedGame } from "./savedGame";
import { showDexEntryCard } from "./spawnCard";

export interface DexEntry {
  animal: Animal;
  timesCaught: number;
  firstCaughtAt: Date;
}

// One entry per species, in the order they were first caught.
export function dexEntries(collection: readonly CaughtAnimal[], animals: readonly Animal[] = ANIMALS): DexEntry[] {
  const entries = new Map<number, DexEntry>();
  for (const caught of collection) {
    const existing = entries.get(caught.taxonId);
    if (existing !== undefined) {
      existing.timesCaught += 1;
      continue;
    }
    // An animal removed from the game since it was caught is skipped.
    const animal = animals.find((candidate) => candidate.taxonId === caught.taxonId);
    if (animal !== undefined) {
      entries.set(caught.taxonId, { animal, timesCaught: 1, firstCaughtAt: new Date(caught.caughtAt) });
    }
  }
  return [...entries.values()].sort((first, second) => first.firstCaughtAt.getTime() - second.firstCaughtAt.getTime());
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  if (text !== undefined) {
    created.textContent = text;
  }
  return created;
}

function closeDex(): void {
  document.querySelector(".dex-screen")?.remove();
  document.removeEventListener("keydown", closeDexOnEscape);
}

function closeDexOnEscape(event: KeyboardEvent): void {
  // Escape closes an open animal page first, then the dex.
  if (event.key === "Escape" && document.querySelector(".spawn-card-backdrop") === null) {
    closeDex();
  }
}

// An animal's stage, growth, and what it holds, as lines for its page.
function growthLines(game: SavedGame, animal: Animal): string[] {
  const growth = game.growthOf(animal.taxonId);
  const lines: string[] = [];
  if (growth !== null) {
    const next = nextStage(growth.stage);
    lines.push(
      next === null || growth.stage === "adult"
        ? `${STAGE_NAMES[growth.stage]}: fully grown`
        : `${STAGE_NAMES[growth.stage]}: ${growth.points} of ${GROW_AT[growth.stage]} growth points to become ${next === "adult" ? "an adult" : "a teen"} (1 per move in battle)`,
    );
  }
  if (growth !== null) {
    lines.push(`Bond: ${heartsText(heartsFor(game.bondPoints(animal.taxonId)))} (grows with every move it makes in battle)`);
  }
  if (game.hasApexStone(animal.taxonId)) {
    lines.push("◆ Holds an Apex Stone: your Heartstone can Apex Evolve it once per battle");
  }
  if (game.hasVCrystal(animal.taxonId)) {
    lines.push("V Holds a V Crystal: knows its V move");
  }
  return lines;
}

function dexCard(game: SavedGame, entry: DexEntry, number: number): HTMLLIElement {
  const { animal } = entry;
  const item = element("li", "dex-item");
  const card = element("button", "dex-card");
  card.type = "button";
  card.style.setProperty("--rarity-color", animal.rarity.color);
  card.setAttribute("aria-label", `${animal.name}, ${animal.rarity.name}, caught ${entry.timesCaught} times. Show details.`);

  const photo = element("img", "dex-card-photo");
  photo.src = animal.thumbnailUrl;
  photo.alt = "";
  photo.loading = "lazy";
  card.append(element("span", "dex-card-number", `#${number}`), photo, element("span", "dex-card-name", animal.name));
  card.append(element("span", "dex-card-rarity", animal.rarity.name));
  if (entry.timesCaught > 1) {
    card.append(element("span", "dex-card-count", `× ${entry.timesCaught}`));
  }
  const stage = game.growthOf(animal.taxonId)?.stage ?? "adult";
  const tags = [stage === "adult" ? "" : STAGE_NAMES[stage], game.hasApexStone(animal.taxonId) ? "◆" : "", game.hasVCrystal(animal.taxonId) ? "V" : ""].filter(Boolean);
  if (tags.length > 0) {
    card.append(element("span", "dex-card-tags", tags.join(" ")));
  }
  card.addEventListener("click", () => showDexEntryCard(animal, entry.timesCaught, entry.firstCaughtAt, growthLines(game, animal), game.growthOf(animal.taxonId)?.stage ?? "adult"));
  item.append(card);
  return item;
}

export function showDex(game: SavedGame): void {
  closeDex();
  const entries = dexEntries(game.collection());

  const screen = element("section", "dex-screen");
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-labelledby", "dex-title");

  const header = element("header", "dex-header");
  const title = element("h2", "dex-title", "Your Dex");
  title.id = "dex-title";
  const progress = element("p", "dex-progress", `${entries.length} of ${ANIMALS.length} species caught`);
  const closeButton = element("button", "dex-close", "Close");
  closeButton.type = "button";
  closeButton.addEventListener("click", closeDex);
  header.append(title, progress, closeButton);
  screen.append(header);

  // Stones and crystals earned from type trainers that haven't been given to an animal yet.
  const waiting = waitingRewards(game);
  if (waiting.length > 0) {
    const rewards = element("div", "dex-rewards");
    rewards.append(element("p", "dex-rewards-title", "Rewards waiting for an animal"));
    for (const { type, kind } of waiting) {
      const give = element("button", "secondary-button", `Give your ${type} ${kind === "stone" ? "Apex Stone" : "V Crystal"}`);
      give.type = "button";
      give.addEventListener("click", async () => {
        await offerReward(game, type, kind);
        showDex(game);
      });
      rewards.append(give);
    }
    screen.append(rewards);
  }

  if (entries.length === 0) {
    screen.append(
      element("p", "dex-empty", "No animals yet. Walk up to an animal on the map and swipe an Illini Ball at it to catch it!"),
    );
  } else {
    const grid = element("ul", "dex-grid");
    grid.append(...entries.map((entry, index) => dexCard(game, entry, index + 1)));
    screen.append(grid);
  }

  document.addEventListener("keydown", closeDexOnEscape);
  document.body.append(screen);
  closeButton.focus();
}

// The book button in the top-right corner, with a badge counting the species caught.
export function addDexButton(game: SavedGame): void {
  const button = element("button", "dex-button");
  button.type = "button";
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5a1.5 1.5 0 0 0 0 3H20v0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 4.5v15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="13" cy="9.5" r="3" fill="currentColor"/></svg>`;
  const badge = element("span", "dex-badge");
  button.append(element("span", "dex-button-label", "Dex"), badge);

  function showCount(): void {
    const species = dexEntries(game.collection()).length;
    badge.textContent = String(species);
    badge.hidden = species === 0;
    button.setAttribute("aria-label", `Open your dex: ${species} species caught`);
  }
  showCount();
  game.onCollectionChange(showCount);

  button.addEventListener("click", () => showDex(game));
  document.body.append(button);
}
