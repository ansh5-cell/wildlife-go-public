// Giving out what type trainers reward: after enough wins against one type's trainers, the player picks
// which of their animals of that type gets the Apex Stone or V Crystal. If they have none of that type
// yet, the reward waits in the Dex until they catch one.
import type { Animal } from "./animals";
import { type BattleType, TYPES, typesOf } from "./battleData";
import { dexEntries } from "./dex";
import { earnedCrystals, earnedStones } from "./growth";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { TYPE_COLORS, typeBadges } from "./typeBadges";

export type RewardKind = "stone" | "crystal";

const REWARD_NAMES: Record<RewardKind, string> = { stone: "Apex Stone", crystal: "V Crystal" };
const REWARD_HINTS: Record<RewardKind, string> = {
  stone: "In battle, your Heartstone can answer the animal holding it, and it Apex Evolves: a new design, new moves, and 3 types, until it faints or the battle ends. The stronger your bond, the stronger its Apex form.",
  crystal: "The animal holding it learns a V move, the strongest move in the game: once per battle, then 2 battles' rest.",
};

// Rewards earned but not given out yet, by type.
export function waitingRewards(game: SavedGame): { type: BattleType; kind: RewardKind }[] {
  return TYPES.flatMap((type) => {
    const record = game.typeRecord(type);
    return [
      ...Array.from({ length: earnedStones(record) }, () => ({ type, kind: "stone" as const })),
      ...Array.from({ length: earnedCrystals(record) }, () => ({ type, kind: "crystal" as const })),
    ];
  });
}

// The player's animals of a type that don't already hold this reward.
export function rewardCandidates(game: SavedGame, type: BattleType, kind: RewardKind): Animal[] {
  return dexEntries(game.collection())
    .map((entry) => entry.animal)
    .filter((animal) => typesOf(animal).includes(type) && !(kind === "stone" ? game.hasApexStone(animal.taxonId) : game.hasVCrystal(animal.taxonId)));
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

// Shows one earned reward and lets the player choose who gets it. Resolves once they choose or close.
export function offerReward(game: SavedGame, type: BattleType, kind: RewardKind): Promise<void> {
  return new Promise((resolve) => {
    const name = `${type} ${REWARD_NAMES[kind]}`;
    const backdrop = element("div", "challenge-backdrop");
    const panel = element("section", "challenge-card reward-card");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", `You earned a ${name}`);
    panel.style.setProperty("--reward-color", TYPE_COLORS[type]);
    panel.append(element("p", "reward-gem", kind === "stone" ? "◆" : "V"), element("h2", "challenge-title", `You earned a ${name}!`));
    panel.append(element("p", "challenge-question", REWARD_HINTS[kind]));
    const close = () => {
      backdrop.remove();
      resolve();
    };
    const candidates = rewardCandidates(game, type, kind);
    if (candidates.length === 0) {
      panel.append(element("p", "challenge-question", `You don't have a ${type} animal for it yet. Catch one, then give it this from your Dex.`));
    } else {
      panel.append(element("p", "challenge-question", `Which of your ${type} animals gets it?`));
      const grid = element("div", "team-grid");
      for (const animal of candidates) {
        const card = element("button", "team-card");
        card.type = "button";
        card.style.setProperty("--rarity-color", animal.rarity.color);
        const photo = element("img", "team-card-photo");
        photo.src = animal.thumbnailUrl;
        photo.alt = "";
        card.append(photo, element("span", "team-card-name", animal.name), typeBadges(typesOf(animal)));
        card.addEventListener("click", () => {
          if (kind === "stone") {
            game.giveApexStone(type, animal.taxonId);
          } else {
            game.giveVCrystal(type, animal.taxonId);
          }
          game.logActivity(`Gave the ${name} to your ${animal.name}`);
          flashStatus(`Your ${animal.name} now holds the ${name}!`, 4000);
          close();
        });
        grid.append(card);
      }
      panel.append(grid);
    }
    const later = element("button", "secondary-button", candidates.length === 0 ? "OK" : "Decide later");
    later.type = "button";
    later.addEventListener("click", close);
    panel.append(later);
    backdrop.append(panel);
    document.body.append(backdrop);
    later.focus();
  });
}

// Offers every reward of a type that's waiting, one after another.
export async function offerWaitingRewards(game: SavedGame, type: BattleType): Promise<void> {
  for (const reward of waitingRewards(game).filter((waiting) => waiting.type === type)) {
    await offerReward(game, reward.type, reward.kind);
  }
}
