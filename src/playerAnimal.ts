// Playing as one of your animals on campus, just for fun. Pick any animal you've caught and it takes
// your explorer's place: the same controls walk, run, and jump it, it can do physical moves (a bite, a
// pounce, a charge, a spin) on a button or the F key, and Q switches between it and your explorer.
// Catching and trainer battles work the same either way; battles still happen in the stadium.
import { Group } from "three";
import type { Animal } from "./animals";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import { battleAnimal } from "./battleData";
import { dexEntries } from "./dex";
import type { Explorer3d } from "./explorer3d";
import type { LngLat } from "./geo";
import { campusHeight } from "./nearbySpawns";
import type { Motion } from "./playerCharacter";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { typeBadges } from "./typeBadges";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

export const CHOSEN_KEY = "wildlifeGo.playerAnimal";

// The fun moves, in turn on each press, and how long each lasts.
export const CAMPUS_MOVES = ["bite", "pounce", "charge", "spin"] as const;
export type CampusMove = (typeof CAMPUS_MOVES)[number];
const MOVE_SECONDS: Record<CampusMove, number> = { bite: 0.45, pounce: 0.7, charge: 0.6, spin: 0.55 };

// Where the animal is pushed during a move: forward along its heading (meters), up (meters), and how
// far it has spun (turns), at a moment from 0 to 1 through the move.
export function moveOffset(move: CampusMove, progress: number, size: number): { forward: number; up: number; spin: number } {
  const arc = Math.sin(progress * Math.PI);
  switch (move) {
    case "bite":
      // Rear back, then snap forward.
      return { forward: progress < 0.4 ? -0.3 * size * (progress / 0.4) : size * 0.8 * Math.sin(((progress - 0.4) / 0.6) * Math.PI), up: arc * 0.2 * size, spin: 0 };
    case "pounce":
      return { forward: arc * 2 * size, up: arc * 1.4 * size, spin: 0 };
    case "charge":
      return { forward: arc * 3 * size, up: Math.abs(Math.sin(progress * Math.PI * 4)) * 0.15 * size, spin: 0 };
    case "spin":
      return { forward: 0, up: arc * 0.3 * size, spin: progress };
  }
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface PlayerAnimal {
  isActive(): boolean;
  // Q: switches between the explorer and the chosen animal (asks which one, the first time).
  toggle(): void;
  // Opens the list of caught animals to pick a different one.
  choose(): void;
  place(location: LngLat, heading: number, elevation: number, hopMeters: number): void;
  setMotion(motion: Motion): void;
  // Does the next fun move.
  attack(): void;
}

export interface PlayerAnimalOptions {
  world: World3d;
  game: SavedGame;
  explorer: Explorer3d;
  // Tells the caller the animal changed, so it redraws the player where they stand.
  onSwitch: () => void;
}

export function createPlayerAnimal({ world, game, explorer, onSwitch }: PlayerAnimalOptions): PlayerAnimal {
  const holder = new Group();
  holder.visible = false;
  world.scene.add(holder);
  let model: AnimalModel | null = null;
  let modelOf: number | null = null;
  let isActive = false;
  let motion: Motion = "standing";
  let placed = { location: [0, 0] as LngLat, heading: 0, elevation: 0, hop: 0 };
  let move: { name: CampusMove; seconds: number } | null = null;
  let nextMove = 0;

  const caught = () => dexEntries(game.collection()).map((entry) => entry.animal);
  const chosen = (): Animal | null => {
    const taxonId = Number(storage()?.getItem(CHOSEN_KEY));
    return caught().find((animal) => animal.taxonId === taxonId) ?? null;
  };

  function draw(): void {
    const position = scenePosition(placed.location);
    const scale = world.objectScale();
    const size = model?.heightMeters ?? 1;
    const offset = move === null ? { forward: 0, up: 0, spin: 0 } : moveOffset(move.name, move.seconds / MOVE_SECONDS[move.name], size);
    const radians = (placed.heading * Math.PI) / 180;
    holder.position.set(
      position.x + Math.sin(radians) * offset.forward * scale,
      placed.elevation + (placed.hop + offset.up) * scale,
      position.z - Math.cos(radians) * offset.forward * scale,
    );
    holder.rotation.y = rotationForHeading(placed.heading) + offset.spin * Math.PI * 2;
    holder.scale.setScalar(scale);
  }

  world.onFrame((seconds) => {
    if (!isActive || model === null) {
      return;
    }
    if (move !== null) {
      move.seconds += seconds;
      if (move.seconds >= MOVE_SECONDS[move.name]) {
        move = null;
        model.play(motionAction());
      }
    }
    model.update(seconds);
    draw();
  });

  function motionAction() {
    return motion === "running" ? "run" : motion === "walking" ? "walk" : "idle";
  }

  async function become(animal: Animal): Promise<void> {
    storage()?.setItem(CHOSEN_KEY, String(animal.taxonId));
    if (modelOf !== animal.taxonId) {
      try {
        const next = await createAnimalModel(animal, campusHeight(animal));
        model?.dispose();
        holder.clear();
        holder.add(next.root);
        model = next;
        modelOf = animal.taxonId;
      } catch {
        flashStatus(`Couldn't load the ${animal.name}. Check your internet connection and try again.`, 4000);
        return;
      }
    }
    isActive = true;
    holder.visible = true;
    explorer.setVisible(false);
    showButtons();
    model?.play(motionAction());
    draw();
    onSwitch();
    flashStatus(`You're playing as your ${animal.name}! Press Q to switch back.`, 3000);
  }

  function beYourself(): void {
    isActive = false;
    holder.visible = false;
    explorer.setVisible(true);
    showButtons();
    onSwitch();
  }

  // The Animal button (pick one, or switch) and, while playing as an animal, the Attack button.
  const animalButton = document.createElement("button");
  animalButton.type = "button";
  animalButton.className = "play-animal-button";
  animalButton.addEventListener("click", () => {
    if (isActive || chosen() === null) {
      choose();
    } else {
      void become(chosen() as Animal);
    }
  });
  const attackButton = document.createElement("button");
  attackButton.type = "button";
  attackButton.className = "animal-attack-button";
  attackButton.textContent = "Attack";
  attackButton.setAttribute("aria-label", "Attack (F)");
  attackButton.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    attack();
  });
  document.body.append(animalButton, attackButton);

  function showButtons(): void {
    animalButton.textContent = isActive ? "Animal ✓ (Q)" : "Animal (Q)";
    animalButton.setAttribute("aria-label", isActive ? "Change or stop playing as your animal" : "Play as one of your animals");
    attackButton.hidden = !isActive;
  }
  showButtons();

  // Q switches, F attacks; not while typing, in a pop-up, or in a battle.
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isBusy =
      event.repeat ||
      target instanceof HTMLInputElement ||
      (target instanceof Element && target.closest('[aria-modal="true"]') !== null) ||
      document.body.classList.contains("in-battle");
    if (isBusy) {
      return;
    }
    if (event.code === "KeyQ") {
      toggle();
    } else if (event.code === "KeyF") {
      attack();
    }
  });

  // A list of every species caught, to pick one to play as.
  function choose(): void {
    const animals = caught();
    if (animals.length === 0) {
      flashStatus("Catch an animal first, then you can play as it!", 3500);
      return;
    }
    document.querySelector(".animal-picker-backdrop")?.remove();
    const backdrop = document.createElement("div");
    backdrop.className = "animal-picker-backdrop";
    const panel = document.createElement("section");
    panel.className = "animal-picker";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Choose an animal to play as");
    const title = document.createElement("h2");
    title.textContent = "Play as an animal";
    const hint = document.createElement("p");
    hint.textContent = "Walk, run, and jump as your animal. Press Q to switch between it and you.";
    const grid = document.createElement("div");
    grid.className = "team-grid";
    const close = () => backdrop.remove();
    for (const animal of animals) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "team-card";
      card.style.setProperty("--rarity-color", animal.rarity.color);
      const photo = document.createElement("img");
      photo.className = "team-card-photo";
      photo.src = animal.thumbnailUrl;
      photo.alt = "";
      const name = document.createElement("span");
      name.className = "team-card-name";
      name.textContent = animal.name;
      card.append(photo, name, typeBadges(battleAnimal(animal).types));
      card.addEventListener("click", () => {
        close();
        void become(animal);
      });
      grid.append(card);
    }
    const yourself = document.createElement("button");
    yourself.type = "button";
    yourself.className = "secondary-button";
    yourself.textContent = isActive ? "Play as yourself" : "Cancel";
    yourself.addEventListener("click", () => {
      close();
      if (isActive) {
        beYourself();
      }
    });
    panel.append(title, hint, grid, yourself);
    backdrop.append(panel);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) {
        close();
      }
    });
    document.body.append(backdrop);
  }

  function toggle(): void {
    if (isActive) {
      beYourself();
      return;
    }
    const animal = chosen();
    if (animal === null) {
      choose();
    } else {
      void become(animal);
    }
  }

  function attack(): void {
    if (!isActive || model === null || move !== null) {
      return;
    }
    move = { name: CAMPUS_MOVES[nextMove % CAMPUS_MOVES.length], seconds: 0 };
    nextMove++;
    model.play("attack");
  }

  return {
    isActive: () => isActive,
    toggle,
    choose,
    place(location, heading, elevation, hopMeters) {
      placed = { location, heading, elevation, hop: hopMeters };
      if (isActive) {
        draw();
      }
    },
    setMotion(next) {
      const before = motionAction();
      motion = next;
      if (isActive && move === null && motionAction() !== before) {
        model?.play(motionAction());
      }
    },
    attack,
  };
}
