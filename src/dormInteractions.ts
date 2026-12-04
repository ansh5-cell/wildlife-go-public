// Things to do in a dorm room: walk up to a roommate to talk (and battle them; Ansh's friends Shreyas and
// Nihan have a whole conversation, with voices), to the mini-fridge to grab Illini Balls (once a day per
// room), or to a bed to sit down. Whatever is within reach shows a button,
// like a door's Open button.
import { OUTDOOR_ANIMALS } from "./animals";
import { askToBattle, botTeamOpponent, runBattle } from "./battleScreen";
import { savedLook } from "./characterLook";
import { campusSurpriseFor, campusTeamFor } from "./difficulty";
import { type FriendRoom, friendRoomOf, friendTeam } from "./dormFriends";
import type { DormLayout, DormRoom } from "./dormLayout";
import type { Resident } from "./dormResidents";
import { distanceInMeters, type LngLat } from "./geo";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { battleChoices, playerTeamOptions } from "./trainerBattles";
import { speak, stopSpeaking } from "./voice";

// How close the player stands to something to use it.
export const REACH_METERS = 1.4;
export const FRIDGE_BALLS = 2;

export type Interaction =
  | { kind: "talk"; resident: Resident }
  | { kind: "fridge"; room: DormRoom }
  | { kind: "bed"; room: DormRoom; bed: LngLat };

// The closest thing within reach on the player's floor, or null.
export function interactionNear(layout: DormLayout, floor: number, player: LngLat, residents: { resident: Resident; location: LngLat }[]): Interaction | null {
  const options: { interaction: Interaction; distance: number }[] = residents.map(({ resident, location }) => ({ interaction: { kind: "talk", resident }, distance: distanceInMeters(player, location) }));
  for (const room of layout.rooms) {
    if (room.floor !== floor || room.furniture === null) {
      continue;
    }
    options.push({ interaction: { kind: "fridge", room }, distance: distanceInMeters(player, room.furniture.fridge) });
    for (const bed of room.furniture.beds) {
      options.push({ interaction: { kind: "bed", room, bed }, distance: distanceInMeters(player, bed) });
    }
  }
  const closest = options.filter(({ distance }) => distance <= REACH_METERS).sort((first, second) => first.distance - second.distance)[0];
  return closest?.interaction ?? null;
}

export function interactionLabel(interaction: Interaction): string {
  switch (interaction.kind) {
    case "talk":
      return `Talk to ${interaction.resident.name}`;
    case "fridge":
      return `Open the fridge · Room ${interaction.room.label}`;
    case "bed":
      return "Sit on the bed";
  }
}

// What a roommate says: hi, with something about their day, the same thing each visit.
export function roommateLine(resident: Resident): string {
  const animal = OUTDOOR_ANIMALS[resident.seed % OUTDOOR_ANIMALS.length].name;
  const lines = [
    `Hey, I'm ${resident.name}! I just saw a ${animal} on my way back from class.`,
    `Oh hi! I'm ${resident.name}. My roommate keeps leaving the fridge open.`,
    `${resident.name} here. I've been training all week. My ${animal} is ready for anyone.`,
    `Welcome to the floor! I'm ${resident.name}. The lounge is the best place to study, trust me.`,
    `I'm ${resident.name}. Have you checked the Quad today? I heard there's a rare one out there.`,
  ];
  return lines[resident.seed % lines.length];
}

// A roommate's team: animals from around campus, the same each visit.
function roommateTeam(resident: Resident) {
  return Array.from({ length: 6 }, (_, index) => OUTDOOR_ANIMALS[(resident.seed * 7 + index * 13) % OUTDOOR_ANIMALS.length]);
}

export interface DormInteractionsOptions {
  game: SavedGame;
  // The hall's name, for remembering which fridges were opened.
  hallName: () => string;
  // Sits the player on a bed, facing a way.
  onSit: (spot: LngLat, heading: number) => void;
  today?: () => string;
}

export interface DormInteractions {
  update(layout: DormLayout | null, floor: number, player: LngLat, residents: { resident: Resident; location: LngLat }[]): void;
  dispose(): void;
}

export function createDormInteractions({ game, hallName, onSit, today = () => new Date().toISOString().slice(0, 10) }: DormInteractionsOptions): DormInteractions {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "open-door-button";
  button.hidden = true;
  document.body.append(button);
  let current: Interaction | null = null;
  let isBusy = false;

  async function talk(resident: Resident): Promise<void> {
    // Ansh's friends talk together, back and forth, before offering a battle.
    const friendRoom = resident.isFriend === true ? friendRoomOf(hallName(), resident.room) : undefined;
    let wantsToBattle: boolean;
    if (friendRoom !== undefined) {
      await converse(friendRoom);
      const [first, second] = friendRoom.friends;
      wantsToBattle = await askToBattle(`${first.name} & ${second.name} · Room ${friendRoom.room}`, undefined, `"So, battle?"`);
    } else {
      const title = `${resident.name} · ${resident.room === "Lounge" ? "Lounge" : `Room ${resident.room}`}`;
      wantsToBattle = await askToBattle(title, undefined, `"${roommateLine(resident)}" Want to battle?`);
    }
    if (!wantsToBattle) {
      return;
    }
    const badges = game.badges().length;
    const opponentName = friendRoom === undefined ? `Roommate ${resident.name}` : `${friendRoom.friends[0].name} & ${friendRoom.friends[1].name}`;
    // Ansh's friends battle together, 2 against 1: both stand on the field and take turns calling moves
    // for one animal at a time, with their best team, and never a random move.
    const opponent =
      friendRoom === undefined
        ? botTeamOpponent(opponentName, campusTeamFor(roommateTeam(resident), badges), resident.look, { surprise: campusSurpriseFor(badges) })
        : { ...botTeamOpponent(opponentName, friendTeam(friendRoom), friendRoom.friends[0].look, { surprise: 0 }), partnerLook: friendRoom.friends[1].look, callers: friendRoom.friends.map((friend) => friend.name) };
    const winner = await runBattle({
      opponent,
      choicesFor: (size) => battleChoices(game, size),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
    });
    if (winner === "left") {
      flashStatus(`You left the battle with ${resident.isFriend === true ? opponentName : resident.name}.`, 3000);
      return;
    }
    game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
    game.logActivity(winner === "player" ? `Beat ${opponentName}` : `Lost to ${opponentName}`);
    flashStatus(winner === "player" ? `You beat ${resident.name}! "Rematch soon, okay?"` : `${resident.name} won this time. "Come back anytime!"`, 4000);
  }

  // A conversation card: each line with who's saying it, spoken in their voice; Next goes on.
  function converse(friendRoom: FriendRoom): Promise<void> {
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "challenge-backdrop";
      const card = document.createElement("section");
      card.className = "challenge-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-modal", "true");
      const speaker = document.createElement("h2");
      speaker.className = "challenge-title";
      const words = document.createElement("p");
      words.className = "challenge-question";
      words.setAttribute("aria-live", "polite");
      const next = document.createElement("button");
      next.type = "button";
      next.className = "primary-button";
      const actions = document.createElement("div");
      actions.className = "challenge-actions";
      actions.append(next);
      card.append(speaker, words, actions);
      backdrop.append(card);
      document.body.append(backdrop);
      let line = 0;
      const show = () => {
        const { speaker: who, text } = friendRoom.conversation[line];
        const friend = friendRoom.friends[who];
        speaker.textContent = friend.name;
        words.textContent = `"${text}"`;
        next.textContent = line < friendRoom.conversation.length - 1 ? "Next ▶" : "Continue";
        void speak(text, friend.voice);
        next.focus();
      };
      next.addEventListener("click", () => {
        stopSpeaking();
        line++;
        if (line >= friendRoom.conversation.length) {
          backdrop.remove();
          resolve();
        } else {
          show();
        }
      });
      show();
    });
  }

  function openFridge(room: DormRoom): void {
    if (!game.openFridge(`${hallName()} ${room.label}`, today())) {
      flashStatus("Someone already raided this fridge today. Check back tomorrow!", 3500);
      return;
    }
    const balls = game.addBalls(FRIDGE_BALLS);
    flashStatus(`You found ${FRIDGE_BALLS} Illini Balls in the fridge! You have ${balls} now.`, 3500);
  }

  button.addEventListener("click", () => {
    const interaction = current;
    if (interaction === null || isBusy) {
      return;
    }
    button.hidden = true;
    if (interaction.kind === "fridge") {
      openFridge(interaction.room);
      return;
    }
    if (interaction.kind === "bed") {
      // Sitting on the edge of the bed, facing into the room.
      const edge: LngLat = [interaction.bed[0] + (interaction.room.middle[0] - interaction.bed[0]) * 0.35, interaction.bed[1] + (interaction.room.middle[1] - interaction.bed[1]) * 0.35];
      const east = (interaction.room.middle[0] - interaction.bed[0]) * Math.cos((edge[1] * Math.PI) / 180);
      const north = interaction.room.middle[1] - interaction.bed[1];
      onSit(edge, (Math.atan2(east, north) * 180) / Math.PI);
      return;
    }
    isBusy = true;
    void talk(interaction.resident).finally(() => (isBusy = false));
  });

  return {
    update(layout, floor, player, residents) {
      current = layout === null || isBusy || document.querySelector(".challenge-backdrop") !== null ? null : interactionNear(layout, floor, player, residents);
      button.hidden = current === null;
      if (current !== null) {
        button.textContent = interactionLabel(current);
      }
    },
    dispose() {
      button.remove();
    },
  };
}
