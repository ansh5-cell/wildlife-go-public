// Cards that slide up with an animal's details: when the player taps an animal on the map, and after
// they catch one.
import type { Animal } from "./animals";
import { typesOf } from "./battleData";
import { startAnimalViewer } from "./animalViewer";
import { distanceInMeters, type LngLat } from "./geo";
import { type Stage, STAGE_NAMES, stagedName } from "./growth";
import { speciesModelFor } from "./speciesModels";
import type { Spawn } from "./spawnGenerator";
import { typeBadges } from "./typeBadges";

export function distanceText(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters / 10) * 10} m away`;
  }
  return `${(meters / 1000).toFixed(1)} km away`;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  if (text !== undefined) {
    created.textContent = text;
  }
  return created;
}

// Stops the open card's 3D animal.
let stopViewer: () => void = () => {};

function closeSpawnCard(): void {
  stopViewer();
  stopViewer = () => {};
  document.querySelector(".spawn-card-backdrop")?.remove();
  document.removeEventListener("keydown", closeOnEscape);
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    closeSpawnCard();
  }
}

interface AnimalCardOptions {
  // A line above the name, such as "Congrats!"
  headline?: string;
  // The title, such as the animal's name or "You caught a Red Fox!"
  title: string;
  factLines: string[];
  buttonLabel: string;
  // How grown up it is, for the size of its 3D model.
  stage?: Stage;
}

// The card that slides up from the bottom with an animal's photo, rarity, facts, and photo credit.
// Text from iNaturalist is set with textContent, never as HTML, so it can't inject markup.
function showAnimalCard(animal: Animal, { headline, title, factLines, buttonLabel, stage = "adult" }: AnimalCardOptions): void {
  closeSpawnCard();

  const backdrop = element("div", "spawn-card-backdrop");
  const card = element("section", "spawn-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "spawn-card-name");
  card.style.setProperty("--rarity-color", animal.rarity.color);

  const photo = element("img", "spawn-card-photo");
  photo.src = animal.photoUrl;
  photo.alt = `Photo of a ${animal.name}`;

  const rarityBadge = element("span", "rarity-badge", animal.rarity.name);
  const name = element("h2", "spawn-card-name", title);
  name.id = "spawn-card-name";
  const scientificName = element("p", "spawn-card-scientific", animal.scientificName);

  const facts = element("ul", "spawn-card-facts");
  facts.append(...factLines.map((line) => element("li", "", line)));

  const funFact = element("p", "spawn-card-fun-fact", animal.fact);

  const credit = element("p", "spawn-card-credit", `Photo ${animal.photoCredit} · `);
  const learnMoreLink = element("a", "", "Learn more on iNaturalist");
  learnMoreLink.href = `https://www.inaturalist.org/taxa/${animal.taxonId}`;
  learnMoreLink.target = "_blank";
  learnMoreLink.rel = "noopener";
  credit.append(learnMoreLink);
  // The 3D model's maker, which its license asks for.
  const model = speciesModelFor(animal.name);
  if (model !== null) {
    credit.append(document.createElement("br"), "3D model: ");
    const modelLink = element("a", "", `${model.title} by ${model.author}`);
    modelLink.href = model.url;
    modelLink.target = "_blank";
    modelLink.rel = "noopener";
    credit.append(modelLink, ` (${model.license})`);
  }

  const closeButton = element("button", "primary-button", buttonLabel);
  closeButton.type = "button";
  closeButton.addEventListener("click", closeSpawnCard);

  if (headline !== undefined) {
    card.append(element("p", "spawn-card-headline", headline));
  }
  const badges = element("div", "spawn-card-badges");
  badges.append(rarityBadge, typeBadges(typesOf(animal)));
  // The photo beside a 3D model to drag and spin.
  const visuals = element("div", "spawn-card-visuals");
  const viewer = element("div", "spawn-card-viewer");
  const canvas = element("canvas", "spawn-card-canvas");
  canvas.setAttribute("aria-label", `3D model of a ${animal.name}. Drag sideways to spin it.`);
  viewer.append(canvas, element("span", "spawn-card-viewer-hint", "Drag to spin"));
  visuals.append(photo, viewer);
  card.append(visuals, badges, name, scientificName, facts, funFact, credit, closeButton);
  backdrop.append(card);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeSpawnCard();
    }
  });
  document.addEventListener("keydown", closeOnEscape);
  document.body.append(backdrop);
  stopViewer = startAnimalViewer(canvas, animal, stage, () => viewer.remove());
  closeButton.focus();
}

// The details of an animal on the map, opened by tapping its card.
export function showSpawnCard(spawn: Spawn, playerLocation: LngLat | null): void {
  const { animal } = spawn;
  const factLines = [`${STAGE_NAMES[spawn.stage]} · ${STAGE_HINTS[spawn.stage]}`, animal.animalGroup, `Native to ${animal.nativeTo}`];
  if (playerLocation !== null) {
    factLines.push(distanceText(distanceInMeters(playerLocation, spawn.location)));
  }
  showAnimalCard(animal, { title: stagedName(animal.name, spawn.stage), factLines, buttonLabel: "Close", stage: spawn.stage });
}

// What each stage means, on an animal's card.
const STAGE_HINTS: Record<Stage, string> = {
  baby: "small, knows 3 moves, grows up as it battles",
  kid: "knows 4 moves, grows up as it battles",
  adult: "fully grown, knows all its moves",
};

// The celebration after a successful catch.
export function showCaughtCard(animal: Animal, collectionSize: number, stage: Stage = "adult"): void {
  showAnimalCard(animal, {
    headline: "Congrats!",
    title: `You caught a ${stage === "adult" ? "" : `${STAGE_NAMES[stage].toLowerCase()} `}${animal.name}!`,
    factLines: [
      `${STAGE_NAMES[stage]} · ${STAGE_HINTS[stage]}`,
      `${animal.animalGroup} · native to ${animal.nativeTo}`,
      `Added to your collection (${collectionSize} caught so far)`,
    ],
    buttonLabel: "Awesome!",
    stage,
  });
}

function caughtDateText(date: Date): string {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// An animal's page in the dex.
export function showDexEntryCard(animal: Animal, timesCaught: number, firstCaughtAt: Date, extraLines: string[] = [], stage: Stage = "adult"): void {
  showAnimalCard(animal, {
    title: animal.name,
    factLines: [
      ...extraLines,
      `${animal.animalGroup} · native to ${animal.nativeTo}`,
      `Caught ${timesCaught === 1 ? "once" : `${timesCaught} times`} · first on ${caughtDateText(firstCaughtAt)}`,
    ],
    buttonLabel: "Back to dex",
    stage,
  });
}
