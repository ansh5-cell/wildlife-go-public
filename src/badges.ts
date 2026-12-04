// Gym badges: the emblem for each type, and the moment a new one is earned.
import type { BattleType } from "./battleData";
import { TYPE_COLORS } from "./typeBadges";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

// A badge: a shield in the type's color with its first letter, or gray until earned.
export function badgeEmblem(type: BattleType, isEarned: boolean): HTMLElement {
  const emblem = element("span", `badge-emblem${isEarned ? " is-earned" : ""}`, type.slice(0, 1));
  emblem.style.setProperty("--badge-color", TYPE_COLORS[type]);
  emblem.setAttribute("aria-label", `${type} badge${isEarned ? "" : " (not earned yet)"}`);
  return emblem;
}

// The celebration for winning the championship.
export function showChampionCrowned(titles: number): Promise<void> {
  return new Promise((resolve) => {
    const backdrop = element("div", "challenge-backdrop");
    const card = element("section", "challenge-card badge-card champion-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "You are World Champion");
    const close = element("button", "primary-button", "I'm the champion!");
    close.type = "button";
    close.addEventListener("click", () => {
      backdrop.remove();
      resolve();
    });
    card.append(
      element("p", "champion-trophy", "🏆"),
      element("h2", "challenge-title", "You're the World Champion!"),
      element("p", "challenge-question", titles === 1 ? "You won the final. Your title is saved in your Journal." : `That's ${titles} championship titles!`),
      close,
    );
    backdrop.append(card);
    document.body.append(backdrop);
    close.focus();
  });
}

// The celebration for a new badge. Resolves when the player closes it.
export function showBadgeEarned(type: BattleType, earned: number, total: number): Promise<void> {
  return new Promise((resolve) => {
    const backdrop = element("div", "challenge-backdrop");
    const card = element("section", "challenge-card badge-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", `You earned the ${type} badge`);
    const emblem = badgeEmblem(type, true);
    emblem.classList.add("is-big");
    const isComplete = earned >= total;
    const close = element("button", "primary-button", isComplete ? "Amazing!" : "Awesome!");
    close.type = "button";
    close.addEventListener("click", () => {
      backdrop.remove();
      resolve();
    });
    card.append(
      emblem,
      element("h2", "challenge-title", `You earned the ${type} badge!`),
      element("p", "challenge-question", isComplete ? `That's all ${total} badges. You qualify for the championship!` : `${earned} of ${total} badges. Your Journal shows where the other Gym Leaders are.`),
      close,
    );
    backdrop.append(card);
    document.body.append(backdrop);
    close.focus();
  });
}
