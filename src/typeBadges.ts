// Colored badges for an animal's battle types, shown on battle screens and animal cards.
import type { BattleType } from "./battleData";

// A color for each type, for move buttons and type badges.
export const TYPE_COLORS: Record<BattleType, string> = {
  Normal: "#9a9a7a", Fire: "#e8622c", Water: "#3f7fe0", Electric: "#e8c22c", Grass: "#4caa48", Ice: "#6cc8d8",
  Fighting: "#b8382e", Poison: "#9244a8", Ground: "#c89a4a", Flying: "#8c9ae8", Psychic: "#e8548c", Bug: "#98b02a",
  Rock: "#b09a48", Ghost: "#6a5498", Dragon: "#6a3ce8", Dark: "#5a4a40", Steel: "#9a9ab8", Fairy: "#e898c8",
};

export function typeBadges(types: BattleType[]): HTMLElement {
  const badges = document.createElement("span");
  badges.className = "type-badges";
  for (const type of types) {
    const badge = document.createElement("span");
    badge.className = "type-badge";
    badge.textContent = type;
    badge.style.background = TYPE_COLORS[type];
    badges.append(badge);
  }
  return badges;
}
