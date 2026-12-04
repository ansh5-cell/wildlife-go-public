// The Shortcuts menu: one button in the game that jumps to any part of it (Shreyas and Nihan's room, the
// night demons, the championship, the viewers), so the one game link reaches everything without playing
// for hours first, for showing classmates or recording the video. Each shortcut opens the game at a
// starting point; the championship ones play on a practice copy of the save.
export interface Shortcut {
  label: string;
  // What it does, in a few words.
  detail: string;
  // Where it goes, from the game's own address.
  href: string;
}

export const SHORTCUTS: Shortcut[] = [
  { label: "Your game", detail: "Back to normal play, where you left off", href: "./" },
  { label: "Shreyas & Nihan", detail: "Their dorm room, Townsend Hall 474", href: "./?visit=Townsend%20Hall%20474" },
  { label: "Outside Townsend Hall", detail: "Start at the hall's door", href: "./?visit=Townsend%20Hall" },
  { label: "Night demons", detail: "Bring the demons out right now", href: "./?demons" },
  { label: "Demons at Townsend", detail: "Outside Townsend Hall, demons out", href: "./?visit=Townsend%20Hall&demons" },
  { label: "Championship", detail: "Round 1, on a practice copy of your save", href: "./?championship" },
  { label: "Championship final", detail: "Just the final, on a practice copy", href: "./?championship=final" },
  { label: "Kid, teen, adult", detail: "See every animal at each stage", href: "./growth.html" },
  { label: "Dorm viewer", detail: "Any residence hall, floor by floor", href: "./dorms.html" },
];

// The shortcut this page was opened with, if any (the normal game counts as "Your game").
export function currentShortcut(search: string, path: string): Shortcut {
  const here = `./${path.replace(/^.*\//, "")}${search}`;
  return SHORTCUTS.find((shortcut) => decodeURIComponent(shortcut.href) === decodeURIComponent(here)) ?? SHORTCUTS[0];
}

function openShortcuts(): void {
  const backdrop = document.createElement("div");
  backdrop.className = "challenge-backdrop";
  const card = document.createElement("section");
  card.className = "challenge-card shortcuts-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-label", "Shortcuts");
  const title = document.createElement("h2");
  title.className = "challenge-title";
  title.textContent = "Shortcuts";
  const intro = document.createElement("p");
  intro.className = "shortcuts-intro";
  intro.textContent = "Jump to any part of the game.";
  const list = document.createElement("div");
  list.className = "shortcuts-list";
  const here = currentShortcut(window.location.search, window.location.pathname);
  for (const shortcut of SHORTCUTS) {
    const link = document.createElement("a");
    link.className = "shortcut";
    link.href = shortcut.href;
    if (shortcut === here) {
      link.setAttribute("aria-current", "page");
    }
    const label = document.createElement("strong");
    label.textContent = shortcut.label;
    const detail = document.createElement("span");
    detail.textContent = shortcut === here ? `${shortcut.detail} · you're here` : shortcut.detail;
    link.append(label, detail);
    // Shows the tap right away; the page then loads the shortcut.
    link.addEventListener("click", () => link.classList.add("is-going"));
    list.append(link);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.className = "primary-button";
  close.textContent = "Close";
  const closeMenu = () => backdrop.remove();
  close.addEventListener("click", closeMenu);
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeMenu();
    }
  });
  card.append(title, intro, list, close);
  backdrop.append(card);
  document.body.append(backdrop);
  close.focus();
}

export function addShortcutsButton(): void {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "shortcuts-button";
  button.textContent = "Shortcuts";
  button.setAttribute("aria-label", "Shortcuts: jump to any part of the game");
  button.addEventListener("click", openShortcuts);
  document.body.append(button);
}
