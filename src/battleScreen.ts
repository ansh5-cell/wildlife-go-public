// The battle dimension: a screen away from campus where the player and a trainer battle, 1-on-1 up to
// 6-on-6. The player picks the size and their first animal, both sides send out their first at the same
// time, and each turn the player picks one of their animal's 5 moves or switches. When one faints, the
// player chooses the next from all their animals. The opponent is a bot.
import type { Animal } from "./animals";
import type { CharacterLook } from "./characterLook";
import {
  type Action,
  activeFighter,
  apexFormOf,
  placeBattleground,
  canApex,
  sideCanUse,
  type Fighter,
  type BattleEvent,
  type BattleState,
  chooseBotAction,
  faintedCount,
  mirrorEvent,
  mirrorState,
  LARGEST_BATTLE,
  needsReplacement,
  otherSide,
  playTurn,
  sendOut,
  type Side,
  type SideName,
  SMALLEST_BATTLE,
  startTeamBattle,
  type TeamMember,
  usableFighters,
} from "./battle";
import { battleAnimal, battleName, type BattleType, MAX_HP, type Move, TYPES } from "./battleData";
import { STADIUM_WEATHER, stadiumSummary } from "./stadiumWeather";
import { type BattlegroundId, battlegroundById } from "./battlegrounds";
import { apexPower, heartsText, type Stage, STAGE_NAMES } from "./growth";
import { type BattleStage, createBattleStage } from "./battleStage";
import { TYPE_COLORS, typeBadges } from "./typeBadges";

// How long each line of the battle stays up; slow enough to follow who did what.
const STEP_MS = 1300;
// How long the health number takes to count down after a hit.
const HP_COUNT_MS = 700;
const FLASH_MS = 500;


function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  if (text !== undefined) {
    created.textContent = text;
  }
  return created;
}

function button(className: string, text: string): HTMLButtonElement {
  const made = element("button", className, text);
  made.type = "button";
  return made;
}

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// A white flash, for moving between campus and the battle dimension.
async function flash(): Promise<void> {
  const flashCover = element("div", "dimension-flash");
  document.body.append(flashCover);
  await wait(FLASH_MS);
  flashCover.classList.add("is-fading");
  setTimeout(() => flashCover.remove(), FLASH_MS);
}

// Asks whether to battle a trainer or player the player just met. Resolves to their answer; the card can
// also be closed from outside (for example, when the other player walks away) by aborting `cancel`.
export function askToBattle(
  titleText: string,
  cancel?: AbortSignal,
  questionText = "Battle? You'll pick how many animals each side gets, from 1 to 6.",
): Promise<boolean> {
  return new Promise((resolve) => {
    const backdrop = element("div", "challenge-backdrop");
    const card = element("section", "challenge-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "challenge-title");
    const title = element("h2", "challenge-title", titleText);
    title.id = "challenge-title";
    const question = element("p", "challenge-question", questionText);
    const yes = button("primary-button", "Yes, battle!");
    const no = button("secondary-button challenge-no", "No thanks");
    const answer = (isYes: boolean) => {
      backdrop.remove();
      resolve(isYes);
    };
    yes.addEventListener("click", () => answer(true));
    cancel?.addEventListener("abort", () => answer(false));
    no.addEventListener("click", () => answer(false));
    const actions = element("div", "challenge-actions");
    actions.append(no, yes);
    card.append(title, question, actions);
    backdrop.append(card);
    document.body.append(backdrop);
    yes.focus();
  });
}

// The first choice in the battle dimension: how many animals each side gets, 1-on-1 up to 6-on-6.
function pickSize(screen: HTMLElement): Promise<number> {
  return new Promise((resolve) => {
    const panel = element("section", "battle-panel size-pick");
    const heading = element("h2", "battle-panel-title", "How big a battle?");
    const hint = element("p", "battle-panel-hint", "Each side gets this many animals. Lose them all and you lose.");
    const sizes = element("div", "size-grid");
    for (let size = SMALLEST_BATTLE; size <= LARGEST_BATTLE; size++) {
      const choice = button("size-choice", `${size}v${size}`);
      choice.addEventListener("click", () => {
        panel.remove();
        resolve(size);
      });
      sizes.append(choice);
    }
    panel.append(heading, hint, sizes);
    screen.append(panel);
  });
}

// What each arena looks like, in a few words, for its card.
export const ARENA_DESCRIPTIONS: Record<BattleType, string> = {
  Normal: "An open grass field ringed by trees",
  Fire: "Glowing lava cracks and floating embers",
  Water: "Rivers and pools across the field",
  Electric: "Humming power pylons crackling with sparks",
  Grass: "Tall grass, bushes, and wildflowers",
  Ice: "Snowfield with ice spikes",
  Fighting: "A dojo floor with a ring",
  Poison: "A bubbling purple swamp",
  Ground: "Desert sand and mesas",
  Flying: "A high plateau among the clouds",
  Psychic: "Floating glowing orbs under a violet sky",
  Bug: "Forest floor with giant leaves and logs",
  Rock: "A rocky canyon of boulders",
  Ghost: "A foggy graveyard at night",
  Dragon: "Purple crystal spires",
  Dark: "A moonlit field of dead trees",
  Steel: "Metal plates and silver pillars",
  Fairy: "Pink meadow of glowing flowers",
};

// After the size: which arena to battle in. Moves of its type hit harder there, and animals of its type
// are tougher.
function pickArena(screen: HTMLElement): Promise<BattleType> {
  return new Promise((resolve) => {
    const panel = element("section", "battle-panel arena-pick");
    const heading = element("h2", "battle-panel-title", "Choose an arena");
    const hint = element("p", "battle-panel-hint", "Each stadium has its own weather: some moves get stronger and others weaker, and animals of its type are tougher.");
    const grid = element("div", "arena-grid");
    for (const type of TYPES) {
      const card = button("arena-card", "");
      card.style.setProperty("--arena-color", TYPE_COLORS[type]);
      card.append(
        element("span", "arena-card-name", `${type} stadium`),
        element("span", "arena-card-detail", ARENA_DESCRIPTIONS[type]),
        element("span", "arena-card-weather", STADIUM_WEATHER[type].name),
      );
      card.addEventListener("click", () => {
        panel.remove();
        resolve(type);
      });
      grid.append(card);
    }
    panel.append(heading, hint, grid);
    screen.append(panel);
  });
}

interface AnimalOption {
  animal: Animal;
  isLoaner: boolean;
  detail?: string;
  // Its stage and what it holds, shown as small tags.
  tags?: string[];
}

// The player's animals as cards to tap, to send one out. Resolves to the chosen option's position, or
// null for Back.
function pickAnimal(container: HTMLElement, options: AnimalOption[], allowBack: boolean): Promise<number | null> {
  return new Promise((resolve) => {
    const grid = element("div", "team-grid");
    options.forEach(({ animal, isLoaner, detail, tags }, index) => {
      const card = button("team-card", "");
      card.style.setProperty("--rarity-color", animal.rarity.color);
      const photo = element("img", "team-card-photo");
      photo.src = animal.thumbnailUrl;
      photo.alt = "";
      card.append(photo, element("span", "team-card-name", animal.name), typeBadges(battleAnimal(animal).types));
      if (detail !== undefined) {
        card.append(element("span", "team-card-detail", detail));
      }
      if (isLoaner) {
        card.append(element("span", "team-card-loaner", "Loaner"));
      }
      for (const tag of tags ?? []) {
        card.append(element("span", "team-card-tag", tag));
      }
      card.addEventListener("click", () => {
        grid.remove();
        back.remove();
        resolve(index);
      });
      grid.append(card);
    });
    const back = button("battle-choice battle-choice-back", "Back");
    back.addEventListener("click", () => {
      grid.remove();
      back.remove();
      resolve(null);
    });
    container.append(grid);
    if (allowBack) {
      container.append(back);
    }
  });
}

interface Slot {
  root: HTMLElement;
  photo: HTMLImageElement;
  name: HTMLElement;
  badges: HTMLElement;
  hpFill: HTMLElement;
  // A pale strip behind the health that drains a moment later, showing how much a hit took.
  hpLost: HTMLElement;
  hpText: HTMLElement;
  // The health the text shows right now, counting toward the real number.
  hpCounted: number;
  countFrame: number;
  team: HTMLElement;
}

function makeSlot(side: SideName): Slot {
  const root = element("div", `battle-slot battle-slot-${side}`);
  const photo = element("img", "battle-photo");
  photo.alt = "";
  const info = element("div", "battle-info");
  const name = element("div", "battle-name");
  const badges = element("div", "battle-types");
  const bar = element("div", "hp-bar");
  const hpFill = element("div", "hp-fill");
  const hpLost = element("div", "hp-lost");
  bar.append(hpLost, hpFill);
  const hpText = element("div", "hp-text");
  const team = element("div", "battle-team-dots");
  info.append(name, badges, bar, hpText, team);
  root.append(photo, info);
  return { root, photo, name, badges, hpFill, hpLost, hpText, team, hpCounted: MAX_HP, countFrame: 0 };
}

function showFighter(slot: Slot, state: BattleState, side: SideName, index: number, hp?: number): void {
  const fighter = state[side].fighters[index];
  const health = hp ?? fighter.hp;
  slot.photo.src = fighter.battler.animal.photoUrl;
  slot.photo.alt = fighter.battler.animal.name;
  slot.name.textContent = battleName(fighter.battler);
  slot.root.classList.toggle("is-apex", fighter.battler.apex);
  slot.badges.replaceChildren(typeBadges(fighter.battler.types));
  setHealth(slot, health, false);
  // One dot per animal this side may use, gray for each that has fainted.
  const fainted = faintedCount(state[side]);
  slot.team.replaceChildren(...Array.from({ length: state[side].limit }, (_, dot) => element("span", dot < fainted ? "team-dot is-out" : "team-dot")));
}

// Shows an animal's health. A hit drains the bar smoothly, counts the number down, and leaves a pale
// strip that catches up a moment later; a new animal just shows its health.
function setHealth(slot: Slot, hp: number, isDrain = true): void {
  const share = hp / MAX_HP;
  slot.hpFill.style.width = `${share * 100}%`;
  slot.hpFill.style.background = share > 0.5 ? "#3fa34d" : share > 0.2 ? "#e8c22c" : "#d8432c";
  slot.hpLost.classList.toggle("is-instant", !isDrain);
  slot.hpLost.style.width = `${share * 100}%`;
  cancelAnimationFrame(slot.countFrame);
  if (!isDrain) {
    slot.hpCounted = hp;
    slot.hpText.textContent = `${hp} / ${MAX_HP} HP`;
    return;
  }
  const from = slot.hpCounted;
  const started = performance.now();
  const count = (now: number) => {
    const progress = Math.min(1, (now - started) / HP_COUNT_MS);
    slot.hpCounted = Math.round(from + (hp - from) * progress);
    slot.hpText.textContent = `${slot.hpCounted} / ${MAX_HP} HP`;
    if (progress < 1) {
      slot.countFrame = requestAnimationFrame(count);
    }
  };
  slot.countFrame = requestAnimationFrame(count);
}

// Who the player battles: a bot trainer on campus, or a friend in another game. Either way the screens
// are the same; the opponent settles the size, brings its animals, and chooses its moves.
export interface BattleOpponent {
  // Shown on the banner and the result, like "Trainer Jordan" or a friend's name.
  name: string;
  // A partner playing together with the opponent (two friends against the player), standing beside them.
  partnerLook?: CharacterLook;
  // Who calls each of the opponent's moves, in turn (like two friends taking turns).
  callers?: string[];
  // How the opponent looks, so they look the same on the battlefield as on campus.
  look?: CharacterLook;
  // Whether this player's side is the one the rules run from (always, against a bot).
  isFirst: boolean;
  // A bot sends out its next animal by itself; a friend chooses.
  choosesOwnNext: boolean;
  // The battle size and arena: picked here (pickHere) or by the other player.
  settleSize(pickHere: () => Promise<number>): Promise<number>;
  // A stadium type, or null for a neutral field (the championship).
  settleArena(pickHere: () => Promise<BattleType>): Promise<BattleType | null>;
  // On a neutral field, the real-life place the battle happens in.
  battleground?: BattlegroundId;
  // In a stadium, how strong its weather and home advantage are (1, full, unless a Gym Leader's is
  // milder for a player early on; see difficulty.ts).
  arenaStrength?: number;
  // Shares this player's animals (with their stages, stones, and crystals), first pick, and whether their
  // V move is rested; resolves to the opponent's.
  meet(size: number, mine: TeamMember[], myFirst: number, myVReady: boolean): Promise<{ theirs: TeamMember[]; theirFirst: number; theirVReady: boolean }>;
  // Shares this player's action for a turn (rules side up) and resolves to the opponent's.
  exchange(turn: number, state: BattleState, mine: Action): Promise<Action>;
  // The dice rolls for a turn, the same in both games.
  random(turn: number): () => number;
  // After a faint: shares this player's next animal, or resolves to the opponent's.
  sendNext(turn: number, index: number): void;
  theirNext(turn: number): Promise<number>;
  // The battle is over (or abandoned).
  finish(): void;
}

// A bot trainer: brings its first `size` animals, sends them out in order, and picks its best move.
export function botOpponent(trainerTitle: string, team: Animal[], look?: CharacterLook, stages: Stage[] = []): BattleOpponent {
  return botTeamOpponent(
    trainerTitle,
    team.map((animal, index) => ({ animal, stage: stages[index] ?? "adult", growth: null, apexStone: false, vCrystal: false, bond: 0 })),
    look,
  );
}

// A bot trainer with a team of its own (stages, Apex Stones, V Crystals), how often it picks a random
// move instead of its best (a beginner often, an expert rarely), and, in its stadium, how strong the
// stadium is. It Apex Evolves the first chance it gets.
export function botTeamOpponent(trainerTitle: string, members: TeamMember[], look?: CharacterLook, { surprise, arenaStrength }: { surprise?: number; arenaStrength?: number } = {}): BattleOpponent {
  return {
    name: trainerTitle,
    look,
    isFirst: true,
    choosesOwnNext: false,
    arenaStrength,
    settleSize: (pickHere) => pickHere(),
    settleArena: (pickHere) => pickHere(),
    meet: async (size) => {
      const theirs = members.slice(0, size);
      return { theirs, theirFirst: 0, theirVReady: theirs.some((member) => member.vCrystal) };
    },
    exchange: async (_turn, state) => {
      const action = chooseBotAction(state, Math.random, surprise);
      return action.kind === "move" && canApex(state.bot) ? { ...action, apex: true } : action;
    },
    random: () => Math.random,
    sendNext: () => {},
    theirNext: async () => 0,
    finish: () => {},
  };
}

export interface BattleOptions {
  opponent: BattleOpponent;
  // The animals the player can choose from for a battle of a given size, and which are loaners.
  choicesFor: (size: number) => { choices: Animal[]; loanerIds: Set<number> };
  // How the player looks, standing behind their animal.
  playerLook?: CharacterLook;
  // Each of the player's animals as it comes to battle: stage, growth, stone, crystal. Without it, every
  // animal is a grown adult with nothing extra.
  teamMember?: (animal: Animal, isLoaner: boolean) => TeamMember;
  // Whether the player's V move is rested and ready.
  vReady?: boolean;
  // Hears how the player's animals ended the battle (to keep their growth) and whether a V move was used.
  onFinished?: (result: { fighters: Fighter[]; usedVMove: boolean; usedApex: boolean; usedSuperMove: boolean; knockouts: number }) => void;
  // A fight right where the player is on the campus map, instead of in the battle dimension.
  onMap?: OnMapBattle;
}

export interface OnMapBattle {
  // Acts the fight out on the map.
  stage: BattleStage;
  // What the animal picker says, and the first line once the fight starts.
  pickTitle: string;
  pickHint: string;
  intro: string;
}

const grownAdult = (animal: Animal): TeamMember => ({ animal, stage: "adult", growth: null, apexStone: false, vCrystal: false, bond: 0 });

// The small tags on an animal's card: its stage (unless grown), and its stone and crystal.
function memberTags(member: TeamMember | undefined): string[] {
  if (member === undefined) {
    return [];
  }
  return [
    ...(member.stage === "adult" ? [] : [STAGE_NAMES[member.stage]]),
    ...(member.bond > 0 ? [heartsText(member.bond)] : []),
    ...(member.apexStone ? ["◆ Apex Stone"] : []),
    ...(member.vCrystal ? ["V Crystal"] : []),
  ];
}

// The 3D battlefield, or null where the browser can't draw 3D (the battle still works, with photos).
function tryStage(screen: HTMLElement, arena: BattleType, looks: { player?: CharacterLook; bot?: CharacterLook; botPartner?: CharacterLook }, battleground?: BattlegroundId): BattleStage | null {
  try {
    const stage = createBattleStage(screen, arena, looks, battleground);
    screen.classList.add("has-stage");
    return stage;
  } catch {
    return null;
  }
}

// Runs a whole battle in the battle dimension and resolves to the winner once the player heads back, or to
// "left" if they pause it with Exit and then end it.
// How a battle ended: a side won, or the player paused it with Exit and ended it.
export type BattleOutcome = SideName | "left";

export async function runBattle({ opponent, choicesFor, playerLook, teamMember = grownAdult, vReady = false, onFinished, onMap }: BattleOptions): Promise<BattleOutcome> {
  document.body.classList.add("in-battle");
  if (onMap === undefined) {
    void flash();
  }
  const screen = element("section", onMap === undefined ? "battle-dimension" : "battle-dimension battle-on-map");
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-label", `Battle against ${opponent.name}`);
  screen.append(element("p", "battle-banner", `Battle vs. ${opponent.name}`));
  document.body.append(screen);

  // Exit, at any point: the battle pauses and the player is back on campus, with a bar to Resume it right
  // where it was, or End it for good (no winner, and nothing from it counts). Ansh, 2026-12-01: "so I can
  // leave and show more around", then "resume will show up so I can go back and finish the paused game".
  let hasLeft = false;
  // The battlefield, once it's built, to close it on End battle.
  const inUse: { stage: BattleStage | null } = { stage: null };
  const exitButton = button("battle-exit-button", "Exit");
  exitButton.setAttribute("aria-label", "Exit to campus: pause the battle");
  screen.append(exitButton);
  const leaving = new Promise<"left">((resolve) => {
    exitButton.addEventListener("click", () => void pause(() => resolve("left")));
  });

  // Hides the battle (it waits, untouched) and shows the Resume bar on campus.
  async function pause(endForGood: () => void): Promise<void> {
    if (onMap === undefined) {
      await flash();
    }
    screen.classList.add("is-paused");
    document.body.classList.remove("in-battle");
    const bar = element("section", "paused-battle-bar");
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Paused battle");
    const resume = button("primary-button", "Resume battle");
    const end = button("paused-battle-end", "End battle");
    bar.append(element("p", "paused-battle-text", `Battle vs. ${opponent.name} paused`), resume, end);
    document.body.append(bar);
    resume.focus();
    resume.addEventListener("click", async () => {
      bar.remove();
      if (onMap === undefined) {
        await flash();
      }
      document.body.classList.add("in-battle");
      screen.classList.remove("is-paused");
    });
    end.addEventListener("click", () => {
      bar.remove();
      endForGood();
    });
  }

  async function fight(): Promise<BattleOutcome> {
    // Rules run from the first player's side; "me" is which side this player is there.
    const me: SideName = opponent.isFirst ? "player" : "bot";
    const them = otherSide(me);
    const view = (canonical: BattleState) => (me === "player" ? canonical : mirrorState(canonical));
    const seen = (event: BattleEvent) => (me === "player" ? event : mirrorEvent(event));

    // Choose the size (or wait for the other player to), then the first animal.
    const waiting = element("section", "battle-panel");
    waiting.append(element("h2", "battle-panel-title", "Getting ready…"), element("p", "battle-panel-hint", `${opponent.name} is choosing the battle size.`));
    // Shown only while the other player picks; this player's own size picker covers it.
    screen.append(waiting);
    // Settling the size, arena, and first animals; a friend can leave partway through.
    const setUp = async () => {
      const size = await opponent.settleSize(() => pickSize(screen));
      waiting.querySelector(".battle-panel-hint")?.replaceChildren(`${opponent.name} is choosing the arena.`);
      const arena = await opponent.settleArena(() => pickArena(screen));
      waiting.remove();
      const { choices, loanerIds } = choicesFor(size);
      const firstPanel = element("section", "battle-panel team-pick");
      firstPanel.append(
        element("h2", "battle-panel-title", onMap?.pickTitle ?? "Choose your first animal"),
        element("p", "battle-panel-hint", onMap?.pickHint ?? `${size}v${size}: when one faints, you'll choose your next from all of yours.`),
      );
      screen.append(firstPanel);
      const team = choices.map((animal) => teamMember(animal, loanerIds.has(animal.taxonId)));
      const first = (await pickAnimal(firstPanel, team.map((member) => ({ animal: member.animal, isLoaner: loanerIds.has(member.animal.taxonId), tags: memberTags(member) })), false)) ?? 0;
      firstPanel.replaceChildren(element("h2", "battle-panel-title", "Ready!"), element("p", "battle-panel-hint", `Waiting for ${opponent.name}…`));
      const { theirs, theirFirst, theirVReady } = await opponent.meet(size, team, first, vReady);
      firstPanel.remove();
      return { size, arena, team, loanerIds, first, theirs, theirFirst, theirVReady };
    };
    const ready = await setUp().catch(() => null);
    if (ready === null) {
      opponent.finish();
      screen.querySelectorAll(".battle-panel").forEach((panel) => panel.remove());
      return showResult(screen, `${opponent.name} left the battle.`, "Their game closed or lost its connection, so the battle is over.", "player", onMap !== undefined);
    }
    const { size, arena, team, loanerIds, first, theirs, theirFirst, theirVReady } = ready;
    let state =
      me === "player"
        ? startTeamBattle(team, theirs, size, { player: first, bot: theirFirst }, arena, { player: vReady, bot: theirVReady })
        : startTeamBattle(theirs, team, size, { player: theirFirst, bot: first }, arena, { player: theirVReady, bot: vReady });
    state.arenaStrength = opponent.arenaStrength;

    const botSlot = makeSlot("bot");
    const playerSlot = makeSlot("player");
    const log = element("p", "battle-log");
    log.setAttribute("role", "status");
    const controls = element("div", "battle-controls");
    screen.append(botSlot.root, playerSlot.root, log, controls);
    // Each trainer stands behind their own animal; the battlefield is always seen from this player's side.
    if (arena === null && opponent.battleground !== undefined) {
      placeBattleground(state, opponent.battleground);
    }
    if (onMap !== undefined) {
      screen.classList.add("has-stage");
    }
    const stage = onMap?.stage ?? tryStage(screen, arena ?? "Normal", { player: playerLook, bot: opponent.look, botPartner: opponent.partnerLook }, state.battleground);
    inUse.stage = stage;

    function showBoth(): void {
      const shown = view(state);
      showFighter(playerSlot, shown, "player", shown.player.active);
      showFighter(botSlot, shown, "bot", shown.bot.active);
    }

    // Both sides send out their first animal at the same time.
    showBoth();
    log.textContent = `You sent out ${battleName(activeFighter(view(state).player).battler)}! ${opponent.name} sent out ${battleName(activeFighter(view(state).bot).battler)}!`;
    if (stage === null) {
      await wait(STEP_MS * 1.5);
    } else {
      await stage.open(activeFighter(view(state).player).battler, activeFighter(view(state).bot).battler);
      await wait(STEP_MS / 2);
    }
    // The arena's rule, once, at the start.
    const ground = arena === null && opponent.battleground !== undefined ? battlegroundById(opponent.battleground) : null;
    log.textContent =
      onMap !== undefined
        ? onMap.intro
        : ground !== null
          ? `${ground.name}: ${ground.intro} No type is helped here.`
          : arena === null
            ? "A neutral field: no stadium type helps either side."
            : stadiumSummary(arena);
    await wait(STEP_MS * 2);

    // Plays a turn's events one at a time: log lines, then the battlefield acts each one out (send-outs,
    // attacks, hits that drain health, dodges, and faints).
    // How many of the opponent's moves have been called, so callers take turns.
    let movesCalled = 0;
    const opponentSide = me === "player" ? "bot" : "player";
    async function playEvents(events: BattleEvent[], before: BattleState): Promise<void> {
      let shown = before;
      // The health each bar shows right now, as the turn plays out.
      const hpShown: Record<SideName, number> = { player: activeFighter(before.player).hp, bot: activeFighter(before.bot).hp };
      for (const event of events) {
        // Two opponents take turns calling their moves.
        const caller = event.usedBy === opponentSide && opponent.callers !== undefined && opponent.callers.length > 0 ? opponent.callers[movesCalled++ % opponent.callers.length] : null;
        log.textContent = caller === null ? event.text : `${caller}: "${event.moveName ?? "Go"}!" ${event.text}`;
        if (event.sentOut !== undefined) {
          const { side, index } = event.sentOut;
          shown = { ...shown, [side]: { ...shown[side], active: index } };
          hpShown[side] = shown[side].fighters[index].hp;
          showFighter(side === "player" ? playerSlot : botSlot, shown, side, index, hpShown[side]);
          await stage?.sendOut(side, shown[side].fighters[index].battler);
        }
        if (event.usedBy !== undefined && event.moveType !== undefined) {
          await stage?.attack(event.usedBy, event.moveType, event.moveName ?? "", event.movePower ?? 50, event.byApex === true);
        }
        if (event.missed !== undefined) {
          await stage?.dodge(event.missed);
        }
        if (event.chaos !== undefined) {
          await stage?.scenery(event.chaos.side, event.chaos.kind, event.chaos.object);
        }
        if (event.hitSide !== undefined && event.hpAfter !== undefined) {
          const slot = event.hitSide === "player" ? playerSlot : botSlot;
          slot.root.classList.remove("is-hit");
          void slot.root.offsetWidth;
          slot.root.classList.add("is-hit");
          const damage = hpShown[event.hitSide] - event.hpAfter;
          setHealth(slot, event.hpAfter);
          hpShown[event.hitSide] = event.hpAfter;
          await stage?.hit(event.hitSide, event.multiplier ?? 1, damage);
        }
        if (event.fainted !== undefined) {
          await stage?.faint(event.fainted);
        }
        // Growing up or Apex Evolving: the animal glows, changes, and the new name and types show.
        const changedSide = event.grew?.side ?? event.apexed;
        if (changedSide !== undefined) {
          const index = shown[changedSide].active;
          const changed = view(state)[changedSide].fighters[index].battler;
          await stage?.transform(changedSide, changed);
          const fighters = shown[changedSide].fighters.map((fighter, at) => (at === index ? { ...fighter, battler: changed } : fighter));
          shown = { ...shown, [changedSide]: { ...shown[changedSide], fighters } };
          showFighter(changedSide === "player" ? playerSlot : botSlot, shown, changedSide, index, hpShown[changedSide]);
        }
        await wait(stage === null ? STEP_MS : STEP_MS / 2);
      }
    }

    function chooseFrom(options: { label: string; detail?: string; color?: string; disabled?: boolean; isSuper?: boolean }[], allowBack: boolean): Promise<number | null> {
      return new Promise((resolve) => {
        controls.replaceChildren();
        options.forEach((option, index) => {
          const choice = button("battle-choice", "");
          choice.append(element("span", "battle-choice-label", option.label));
          if (option.detail !== undefined) {
            choice.append(element("span", "battle-choice-detail", option.detail));
          }
          if (option.color !== undefined) {
            choice.style.setProperty("--choice-color", option.color);
          }
          choice.disabled = option.disabled ?? false;
          choice.classList.toggle("is-super", option.isSuper ?? false);
          choice.addEventListener("click", () => resolve(index));
          controls.append(choice);
        });
        if (allowBack) {
          const back = button("battle-choice battle-choice-back", "Back");
          back.addEventListener("click", () => resolve(null));
          controls.append(back);
        }
      });
    }

    // This player's animals that could come out now (not the one already out), as cards.
    async function chooseNext(allowBack: boolean): Promise<number | null> {
      const mySide = view(state).player;
      const indexes = usableFighters(mySide).filter((index) => index !== mySide.active || activeFighter(mySide).hp <= 0);
      const options = indexes.map((index) => {
        const fighter = mySide.fighters[index];
        return {
          animal: fighter.battler.animal,
          isLoaner: loanerIds.has(fighter.battler.animal.taxonId),
          detail: mySide.used.includes(index) ? `${fighter.hp} HP` : undefined,
          tags: memberTags(team[index]),
        };
      });
      controls.replaceChildren();
      const picked = await pickAnimal(controls, options, allowBack);
      return picked === null ? null : indexes[picked];
    }

    // What a move's button says under its name.
    function moveDetail(side: Side, move: Move): string {
      if (move.vMove) {
        if (side.usedVMove) {
          return "Used this battle";
        }
        return side.vReady ? `${move.type} · ${move.power} · Once per battle, then rests 2 battles` : "Resting: ready after your next battles";
      }
      if (move.oncePerBattle) {
        return sideCanUse(side, move) ? `${move.type} · ${move.power} · Once per battle, whole team` : "Your team used its super move";
      }
      return `${move.type} · ${move.power}`;
    }

    // A reminder that the field can be dragged, shown only while choosing.
    const lookHint = element("p", "battle-look-hint", "Drag the field to look all around your animal");
    lookHint.hidden = true;
    if (stage !== null && onMap === undefined) {
      screen.append(lookHint);
    }

    // This player's turn, with the camera free to circle their animal while they choose.
    async function playerAction(): Promise<Action> {
      stage?.setLooking(true);
      lookHint.hidden = false;
      const action = await chooseAction();
      stage?.setLooking(false);
      lookHint.hidden = true;
      return action;
    }

    // A move (Apex Evolving first, if they choose), or a switch (with Back to return to the moves).
    async function chooseAction(): Promise<Action> {
      let apexArmed = false;
      for (;;) {
        const mySide = view(state).player;
        const mover = activeFighter(mySide).battler;
        // Armed to Apex Evolve, the choice is from the moves of its Apex form.
        const moves = apexArmed ? apexFormOf(mover).moves : mover.moves;
        const moveOptions = moves.map((move) => ({
          label: move.oncePerBattle ? `★ ${move.name}` : move.name,
          detail: moveDetail(mySide, move),
          color: TYPE_COLORS[move.type],
          disabled: !sideCanUse(mySide, move),
          isSuper: move.oncePerBattle === true || move.vMove === true,
        }));
        const apexOption = canApex(mySide)
          ? [
              {
                label: apexArmed ? "◆ Apex Evolving!" : "◆ Apex Evolve",
                detail: apexArmed
                  ? "Now pick an Apex move · tap again to cancel"
                  : `Bond ${heartsText(mover.bond)} · +${Math.round((apexPower(mover.bond) - 1) * 100)}% power · once per battle`,
                color: "#f5c542",
                isSuper: apexArmed,
              },
            ]
          : [];
        const canSwitch = usableFighters(mySide).length > 1;
        log.textContent = apexArmed ? `${mover.animal.name} will Apex Evolve! Pick its move.` : `What will ${battleName(mover)} do?`;
        const picked = await chooseFrom([...moveOptions, ...apexOption, { label: "Switch", detail: "Send out another", disabled: !canSwitch || apexArmed }], false);
        if (picked !== null && picked < moves.length) {
          return apexArmed ? { kind: "move", move: picked, apex: true } : { kind: "move", move: picked };
        }
        if (picked !== null && apexOption.length > 0 && picked === moves.length) {
          apexArmed = !apexArmed;
          continue;
        }
        log.textContent = "Which animal do you want to send out?";
        const to = await chooseNext(true);
        if (to !== null) {
          return { kind: "switch", to };
        }
      }
    }

    // A new animal came out on one side (as this player sees it).
    async function announceSendOut(side: SideName): Promise<void> {
      showBoth();
      const fighter = activeFighter(view(state)[side]);
      log.textContent = side === "player" ? `You sent out ${battleName(fighter.battler)}!` : `${opponent.name} sent out ${battleName(fighter.battler)}!`;
      await stage?.sendOut(side, fighter.battler);
      await wait(STEP_MS);
    }

    let opponentLeft = false;
    try {
      for (let turn = 0; state.winner === null; turn++) {
        const action = await playerAction();
        controls.replaceChildren();
        if (opponent.choosesOwnNext) {
          log.textContent = `Waiting for ${opponent.name}…`;
        }
        const theirAction = await opponent.exchange(turn, state, action);
        const before = view(state);
        const [firstAction, secondAction] = me === "player" ? [action, theirAction] : [theirAction, action];
        const result = playTurn(state, firstAction, secondAction, opponent.random(turn), !opponent.choosesOwnNext);
        state = result.state;
        await playEvents(result.events.map(seen), before);
        showBoth();
        // After a faint, each side picks its next animal: this player here, a friend in their game.
        if (needsReplacement(state, me)) {
          log.textContent = "Choose your next animal!";
          const next = (await chooseNext(false)) ?? usableFighters(state[me])[0];
          controls.replaceChildren();
          opponent.sendNext(turn, next);
          state = sendOut(state, next, me);
          await announceSendOut("player");
        }
        if (opponent.choosesOwnNext && needsReplacement(state, them)) {
          controls.replaceChildren();
          log.textContent = `Waiting for ${opponent.name} to choose…`;
          const theirPick = await opponent.theirNext(turn);
          const usable = usableFighters(state[them]);
          state = sendOut(state, usable.includes(theirPick) ? theirPick : usable[0], them);
          await announceSendOut("bot");
        }
      }
    } catch {
      // A friend closed their game or lost their connection.
      opponentLeft = true;
    }
    // Left partway through with Exit: nothing from this battle counts (see below).
    if (hasLeft) {
      return "left";
    }
    opponent.finish();
    const mySideAtEnd = view(state).player;
    onFinished?.({
      fighters: mySideAtEnd.fighters,
      usedVMove: mySideAtEnd.usedVMove === true,
      usedApex: mySideAtEnd.usedApex === true,
      usedSuperMove: mySideAtEnd.usedSuperMove === true,
      knockouts: faintedCount(view(state).bot),
    });

    // The result, then back to campus.
    const winner: SideName = opponentLeft ? "player" : (view(state).winner ?? "bot");
    const title = opponentLeft ? `${opponent.name} left the battle.` : winner === "player" ? "You won!" : `${opponent.name} won!`;
    const hint = opponentLeft
      ? "Their game closed or lost its connection, so the battle is over."
      : winner === "player"
        ? "Great battling! Your team wins."
        : "Your team gave it their all. Try again!";
    controls.replaceChildren();
    const result = await showResult(screen, title, hint, winner, onMap !== undefined);
    stage?.dispose();
    return result;

  }

  const outcome = await Promise.race([fight().catch((): BattleOutcome => "left"), leaving]);
  if (outcome === "left") {
    hasLeft = true;
    opponent.finish();
    inUse.stage?.dispose();
    screen.remove();
    document.body.classList.remove("in-battle");
  }
  return outcome;
}

// The result panel; after Back to campus, the battle dimension closes (a fight on the map just ends).
async function showResult(screen: HTMLElement, title: string, hint: string, winner: SideName, isOnMap = false): Promise<SideName> {
  // The battle is over, so there's nothing left to exit.
  screen.querySelector(".battle-exit-button")?.remove();
  const result = element("section", "battle-panel battle-result");
  result.append(element("h2", "battle-panel-title", title), element("p", "battle-panel-hint", hint));
  const back = button("primary-button", isOnMap ? "Keep exploring" : "Back to campus");
  result.append(back);
  screen.append(result);
  back.focus();
  await new Promise((resolve) => back.addEventListener("click", resolve, { once: true }));
  if (!isOnMap) {
    await flash();
  }
  screen.remove();
  document.body.classList.remove("in-battle");
  return winner;
}
