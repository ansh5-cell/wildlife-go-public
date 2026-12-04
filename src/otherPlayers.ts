// Other real players on campus. The game keeps a live connection to the server, tells it where this
// player is and how they look, and draws everyone the server says is within 200 m, walking where they
// walk, with their name over their head. Walk up to one (outdoors, on the ground) and both of you are
// asked "Battle?"; when you both say yes, you battle each other in the battle dimension, just like a
// bot trainer.
import { type AnimationAction, AnimationMixer, Group, type Mesh, Vector3 } from "three";
import type { Account } from "./account";
import { playerName } from "./account";
import { askToBattle, runBattle } from "./battleScreen";
import { cleanLook, dressPerson, savedLook } from "./characterLook";
import { findAction, loadHumanModel, personFromModel } from "./explorer3d";
import { distanceInMeters, type LngLat } from "./geo";
import { type OtherPlayer, PLAYER_CHALLENGE_METERS, placeOf, type PlayerPlace, type ToGame, type ToServer } from "./onlineProtocol";
import type { Motion } from "./playerCharacter";
import { BattleInbox, remoteOpponent } from "./remoteOpponent";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { battleChoices, playerTeamOptions } from "./trainerBattles";
import { nameTag } from "./trainerBots";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Places are sent at most this often while moving.
const SEND_EVERY_MS = 200;
// How often to check whether someone is close enough to ask, even when nobody is moving (for example,
// right after the character creator closes).
const CHECK_EVERY_MS = 500;
// Walking this far away from a player you said no to lets them ask again.
const ASK_AGAIN_AFTER_METERS = 20;
const NAME_TAG_HEIGHT_METERS = 2.2;
const RETRY_FIRST_MS = 1000;
const RETRY_MOST_MS = 30_000;

interface Drawn {
  player: OtherPlayer;
  body: Group;
  tag: Mesh;
  mixer: AnimationMixer | null;
  actions: Partial<Record<string, AnimationAction>>;
  current: AnimationAction | null;
  // Where they're drawn, gliding toward where they really are so they don't jump between updates.
  shown: Vector3;
}

export interface OtherPlayers {
  // This player's own place, called whenever they move.
  place(location: LngLat, heading: number, motion: Motion, elevation: number, canBattle: boolean): void;
  // Tells everyone nearby this player's new look or name.
  refreshLook(): void;
}

export interface OtherPlayersOptions {
  world: World3d;
  account: Account;
  game: SavedGame;
  cameraBearing: () => number;
}

export function createOtherPlayers({ world, account, game, cameraBearing }: OtherPlayersOptions): OtherPlayers {
  const drawn = new Map<string, Drawn>();
  let socket: WebSocket | null = null;
  let retryMs = RETRY_FIRST_MS;
  let myPlace: PlayerPlace | null = null;
  let lastSentAt = 0;
  let sendLater: ReturnType<typeof setTimeout> | null = null;
  // The open "Battle?" question (or "waiting for them"), and who it's about.
  let asking: { id: string; close: AbortController } | null = null;
  const declined = new Set<string>();
  // Set while in a battle with another player.
  let battleInbox: BattleInbox | null = null;
  let canBattleHere = false;
  // Players who have already said yes to battling this one.
  const askedBy = new Set<string>();

  function send(message: ToServer): void {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  function sendPlace(): void {
    if (myPlace === null) {
      return;
    }
    lastSentAt = Date.now();
    send({ type: "place", ...myPlace });
  }

  function sendHello(): void {
    send({ type: "hello", name: playerName(), look: savedLook() });
  }

  function connect(): void {
    const url = new URL("/api/world", window.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("session", account.session);
    const connection = new WebSocket(url);
    socket = connection;
    connection.addEventListener("open", () => {
      retryMs = RETRY_FIRST_MS;
      sendHello();
      sendPlace();
    });
    connection.addEventListener("message", (event) => {
      try {
        handle(JSON.parse(String(event.data)) as ToGame);
      } catch {
        // A message that isn't readable is skipped.
      }
    });
    connection.addEventListener("close", (event) => {
      socket = null;
      [...drawn.keys()].forEach(erase);
      battleInbox?.opponentLeft();
      closeQuestion();
      if (event.code === 4000) {
        flashStatus("You opened Wildlife Go somewhere else, so other players now show up there.", 6000);
        return;
      }
      setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, RETRY_MOST_MS);
    });
  }

  function handle(message: ToGame): void {
    switch (message.type) {
      case "player":
        show(message.player);
        break;
      case "gone":
        erase(message.id);
        if (asking?.id === message.id) {
          closeQuestion();
        }
        break;
      case "answer": {
        const other = drawn.get(message.from)?.player;
        if (message.yes) {
          askedBy.add(message.from);
          // The question is already open: now it says they want to battle.
          if (asking?.id === message.from && other !== undefined) {
            const title = document.querySelector(".challenge-title");
            if (title !== null && !title.textContent?.startsWith("Waiting")) {
              title.textContent = `${other.name} wants to battle!`;
            }
          }
        } else {
          askedBy.delete(message.from);
        }
        if (!message.yes && asking?.id === message.from) {
          closeQuestion();
          declined.add(message.from);
          flashStatus(`${other?.name ?? "They"} said no thanks.`, 3000);
        }
        break;
      }
      case "battleStart":
        askedBy.delete(message.opponent.id);
        closeQuestion();
        void battle(message.opponent, message.isFirst, message.seed);
        break;
      case "battle":
        battleInbox?.receive(message.message);
        break;
      case "opponentLeft":
        battleInbox?.opponentLeft();
        break;
      case "welcome":
        break;
    }
  }

  async function battle(opponent: OtherPlayer, isFirst: boolean, seed: number): Promise<void> {
    const inbox = new BattleInbox();
    battleInbox = inbox;
    const winner = await runBattle({
      opponent: remoteOpponent({
        name: opponent.name,
        look: cleanLook(opponent.look),
        isFirst,
        seed,
        inbox,
        send: (battleMessage) => send({ type: "battle", message: battleMessage }),
        onFinish: () => send({ type: "battleDone" }),
      }),
      choicesFor: (size) => battleChoices(game, size),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
    });
    battleInbox = null;
    if (winner === "left") {
      declined.add(opponent.id);
      flashStatus(`You left the battle with ${opponent.name}.`, 3000);
      return;
    }
    game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
    if (winner === "player") {
      game.addStat("playersBeaten");
    }
    game.logActivity(winner === "player" ? `Beat ${opponent.name}` : `Lost to ${opponent.name}`);
    // No battle question with them again until you walk apart.
    declined.add(opponent.id);
    flashStatus(winner === "player" ? `You beat ${opponent.name}!` : `${opponent.name} won this time. Catch more animals and try again!`, 4000);
  }

  function closeQuestion(): void {
    asking?.close.abort();
    asking = null;
  }

  // Asks this player whether to battle someone they just walked up to; on yes, waits for the other
  // player's answer (the server starts the battle once both say yes).
  async function ask(other: OtherPlayer): Promise<void> {
    const close = new AbortController();
    asking = { id: other.id, close };
    const theyAsked = askedBy.has(other.id);
    const yes = await askToBattle(
      theyAsked ? `${other.name} wants to battle!` : `${other.name} is here! Battle?`,
      close.signal,
      theyAsked
        ? `Say yes to battle ${other.name}. They'll pick how many animals each side gets and the arena.`
        : `If you both say yes, you battle. Whoever says yes first picks how many animals each side gets and the arena.`,
    );
    if (close.signal.aborted) {
      return;
    }
    send({ type: "answer", to: other.id, yes });
    if (!yes) {
      asking = null;
      declined.add(other.id);
      return;
    }
    // Waiting for their answer; Cancel takes back the yes.
    const waiting = document.createElement("div");
    waiting.className = "challenge-backdrop";
    const card = document.createElement("section");
    card.className = "challenge-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", `Waiting for ${other.name}`);
    const title = document.createElement("h2");
    title.className = "challenge-title";
    title.textContent = `Waiting for ${other.name} to say yes…`;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary-button";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => {
      send({ type: "answer", to: other.id, yes: false });
      declined.add(other.id);
      closeQuestion();
    });
    card.append(title, cancel);
    waiting.append(card);
    document.body.append(waiting);
    close.signal.addEventListener("abort", () => waiting.remove());
  }

  function checkForBattles(): void {
    if (myPlace === null) {
      return;
    }
    const here = placeOf(myPlace);
    for (const id of [...declined]) {
      const other = drawn.get(id)?.player;
      if (other === undefined || distanceInMeters(here, placeOf(other)) > ASK_AGAIN_AFTER_METERS) {
        declined.delete(id);
      }
    }
    if (asking !== null) {
      // They walked off while the question was open.
      const other = drawn.get(asking.id)?.player;
      if (other === undefined || distanceInMeters(here, placeOf(other)) > ASK_AGAIN_AFTER_METERS) {
        if (other !== undefined) {
          send({ type: "answer", to: other.id, yes: false });
        }
        closeQuestion();
      }
      return;
    }
    const isBusy = battleInbox !== null || document.body.classList.contains("in-battle") || document.querySelector(".challenge-backdrop, [aria-modal='true']") !== null;
    if (!canBattleHere || isBusy) {
      return;
    }
    for (const { player: other } of drawn.values()) {
      if (!other.battling && other.outdoors && !declined.has(other.id) && distanceInMeters(here, placeOf(other)) <= PLAYER_CHALLENGE_METERS) {
        void ask(other);
        return;
      }
    }
  }

  // Draws a player the first time, then keeps their details up to date.
  function show(player: OtherPlayer): void {
    const existing = drawn.get(player.id);
    if (existing !== undefined) {
      const lookChanged = JSON.stringify(existing.player.look) !== JSON.stringify(player.look);
      const tagChanged = existing.player.name !== player.name || existing.player.battling !== player.battling;
      existing.player = player;
      if (lookChanged) {
        const person = existing.body.getObjectByName("person");
        if (person !== undefined) {
          dressPerson(person as Group, cleanLook(player.look));
        }
      }
      if (tagChanged) {
        existing.body.remove(existing.tag);
        existing.tag = labelFor(player);
        existing.body.add(existing.tag);
      }
      return;
    }
    const body = new Group();
    const tag = labelFor(player);
    body.add(tag);
    const position = scenePosition(placeOf(player));
    const entry: Drawn = { player, body, tag, mixer: null, actions: {}, current: null, shown: new Vector3(position.x, player.elevation, position.z) };
    drawn.set(player.id, entry);
    world.scene.add(body);
    void loadHumanModel()
      .then((model) => {
        if (drawn.get(player.id) !== entry) {
          return;
        }
        const person = personFromModel(model);
        person.name = "person";
        const look = cleanLook(entry.player.look);
        dressPerson(person, look);
        person.scale.multiplyScalar(look.height);
        const mixer = new AnimationMixer(person);
        entry.mixer = mixer;
        entry.actions = { standing: findAction(mixer, person, "Idle"), walking: findAction(mixer, person, "Walk"), running: findAction(mixer, person, "Run") };
        body.add(person);
      })
      .catch(() => {
        // Their name tag still shows if the person can't load.
      });
  }

  function labelFor(player: OtherPlayer): Mesh {
    const tag = nameTag(player.battling ? `${player.name} ⚔ battling` : player.name);
    tag.position.y = NAME_TAG_HEIGHT_METERS;
    return tag;
  }

  function erase(id: string): void {
    const entry = drawn.get(id);
    if (entry !== undefined) {
      world.scene.remove(entry.body);
      drawn.delete(id);
    }
  }

  world.onFrame((seconds) => {
    const scale = world.objectScale();
    const facingCamera = rotationForHeading(cameraBearing() + 180);
    const glide = Math.min(1, seconds * 8);
    for (const entry of drawn.values()) {
      const target = scenePosition(placeOf(entry.player));
      entry.shown.lerp(new Vector3(target.x, entry.player.elevation, target.z), glide);
      entry.body.position.copy(entry.shown);
      entry.body.scale.setScalar(scale);
      const person = entry.body.getObjectByName("person");
      if (person !== undefined) {
        person.rotation.y = rotationForHeading(entry.player.heading);
      }
      entry.tag.rotation.y = facingCamera;
      const wanted = entry.actions[entry.player.motion] ?? entry.actions.standing ?? null;
      if (wanted !== null && wanted !== entry.current) {
        wanted.reset().play();
        entry.current?.crossFadeTo(wanted, 0.2, false);
        entry.current = wanted;
      }
      entry.mixer?.update(seconds);
    }
  });

  connect();
  setInterval(checkForBattles, CHECK_EVERY_MS);

  return {
    place(location, heading, motion, elevation, canBattle) {
      const next: PlayerPlace = {
        lng: location[0],
        lat: location[1],
        heading,
        motion: motion === "jumping" ? "standing" : motion,
        elevation,
        outdoors: canBattle,
      };
      const changed = JSON.stringify(next) !== JSON.stringify(myPlace);
      myPlace = next;
      if (changed) {
        const wait = SEND_EVERY_MS - (Date.now() - lastSentAt);
        if (wait <= 0) {
          sendPlace();
        } else if (sendLater === null) {
          sendLater = setTimeout(() => {
            sendLater = null;
            sendPlace();
          }, wait);
        }
      }
      canBattleHere = canBattle;
    },
    refreshLook: sendHello,
  };
}
