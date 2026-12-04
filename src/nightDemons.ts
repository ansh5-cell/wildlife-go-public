// The night demons on campus (see demons.ts for their rules): drawn as tall, ashen figures with their
// Night Art's gear and a red glow at their feet, wandering, then running at the player when they sense
// them, through walls and up to the player's floor. When one gets close it attacks: the player's animals
// pop up to pick from, and the one picked fights the demon right there on the map. Beaten, the demon
// crumbles; if it wins, it fades back into the night.
// Test link: localhost:5173/?demons brings them out any time, even before the championship.
import { type AnimationMixer, CircleGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { bearingBetween } from "./animalMovement";
import { botTeamOpponent, runBattle } from "./battleScreen";
import { dressPerson, savedLook } from "./characterLook";
import { DEMONS_AT_ONCE, type Demon, demonsAreOut, demonTeam, makeDemon, moveDemon } from "./demons";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { distanceInMeters, type LngLat } from "./geo";
import { createMapBattleStage } from "./mapBattleStage";
import type { SavedGame } from "./savedGame";
import { flashStatus, showStatus } from "./statusBanner";
import { battleChoices, playerTeamOptions } from "./trainerBattles";
import { nameTag } from "./trainerBots";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Demons further than this from the player leave, and new ones come.
const LEAVE_METERS = 250;
// After a demon battle, a little while before the next demon can attack.
const REST_AFTER_BATTLE_MS = 45_000;
const NAME_TAG_HEIGHT_METERS = 2.5;
// How bright the warning glow at a hunting demon's feet is, and at a wandering one's.
const HUNTING_GLOW = 0.75;
const WANDERING_GLOW = 0.35;

export interface NightDemonsOptions {
  world: World3d;
  game: SavedGame;
  // How high the player is (an upper floor or a roof), so demons can climb to them.
  playerHeight: () => number;
  isTestLink?: boolean;
  now?: () => Date;
}

interface Shown {
  demon: Demon;
  group: Group;
  // What moves in a fight (the demon and its glow), inside the group that walks it around.
  body: Group;
  glow: Mesh;
  mixer: AnimationMixer | null;
  isHunting: boolean;
}

// Another pop-up or battle is on screen, so a demon waits its turn.
function isPlayerBusy(): boolean {
  return document.body.classList.contains("in-battle") || document.querySelector("[aria-modal='true']") !== null;
}

export function createNightDemons({ world, game, playerHeight, isTestLink = false, now = () => new Date() }: NightDemonsOptions): (location: LngLat) => void {
  const shown = new Map<string, Shown>();
  let player: LngLat | null = null;
  let isFighting = false;
  let restUntil = 0;
  let wasOut = false;
  let nextSeed = Math.floor(Math.random() * 1000);

  function remove(id: string): void {
    const entry = shown.get(id);
    if (entry === undefined) {
      return;
    }
    world.scene.remove(entry.group);
    entry.mixer?.stopAllAction();
    shown.delete(id);
  }

  async function draw(demon: Demon): Promise<void> {
    const group = new Group();
    const body = new Group();
    const glow = new Mesh(new CircleGeometry(0.9, 24), new MeshBasicMaterial({ color: 0xc8102e, transparent: true, opacity: WANDERING_GLOW, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.03;
    const tag = nameTag(`Demon ${demon.name} · ${demon.art.name}`);
    tag.position.y = NAME_TAG_HEIGHT_METERS;
    body.add(glow);
    group.add(body, tag);
    world.scene.add(group);
    const entry: Shown = { demon, group, body, glow, mixer: null, isHunting: false };
    shown.set(demon.id, entry);
    try {
      const person = personFromModel(await loadHumanModel());
      dressPerson(person, demon.look);
      person.scale.multiplyScalar(demon.look.height);
      body.add(person);
      entry.mixer = playAnimation(person, "Walk");
    } catch {
      // The glow and name still show where it is.
    }
  }

  async function attack(entry: Shown, playerAt: LngLat): Promise<void> {
    const { demon } = entry;
    isFighting = true;
    entry.group.rotation.y = rotationForHeading(bearingBetween(demon.location, playerAt));
    entry.mixer?.stopAllAction();
    flashStatus(`Demon ${demon.name} attacks! ${demon.art.line}`, 3500);
    const opponent = {
      ...botTeamOpponent(`Demon ${demon.name}`, demonTeam(demon), demon.look, { surprise: 0.15 }),
      // One of your animals against the demon, right here.
      settleSize: async () => 1,
      settleArena: async () => null,
    };
    const stage = createMapBattleStage({
      world,
      player: { location: playerAt, height: playerHeight() },
      foe: { location: demon.location, height: demon.height, body: entry.body, glow: entry.glow.material as MeshBasicMaterial },
    });
    const winner = await runBattle({
      opponent,
      choicesFor: (size) => battleChoices(game, size),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
      onMap: {
        stage,
        pickTitle: `Demon ${demon.name} attacks!`,
        pickHint: `${demon.art.line} Pick an animal to fight it with its ${demon.art.name}.`,
        intro: `Demon ${demon.name} uses the Night Art ${demon.art.name}! ${demon.art.line}`,
      },
    });
    remove(demon.id);
    restUntil = Date.now() + REST_AFTER_BATTLE_MS;
    if (winner === "left") {
      flashStatus(`You escaped from Demon ${demon.name}. It slinks back into the dark.`, 4000);
    } else if (winner === "player") {
      game.addStat("battlesWon");
      game.logActivity(`Defeated Demon ${demon.name}`);
      flashStatus(`You defeated Demon ${demon.name}! It crumbles into ash.`, 4000);
    } else {
      game.addStat("battlesLost");
      game.logActivity(`Driven off by Demon ${demon.name}`);
      flashStatus(`Demon ${demon.name} laughs and fades back into the night...`, 4000);
    }
    isFighting = false;
  }

  world.onFrame((seconds) => {
    if (player === null) {
      return;
    }
    const scale = world.objectScale();
    for (const entry of shown.values()) {
      const { demon } = entry;
      const before = demon.location;
      const { attacks, hunting } = isFighting ? { attacks: false, hunting: false } : moveDemon(demon, player, seconds, Math.random, playerHeight());
      entry.isHunting = hunting;
      (entry.glow.material as MeshBasicMaterial).opacity = hunting ? HUNTING_GLOW : WANDERING_GLOW;
      const position = scenePosition(demon.location, demon.height);
      entry.group.position.set(position.x, position.y, position.z);
      entry.group.scale.setScalar(scale);
      if (distanceInMeters(before, demon.location) > 0.001) {
        entry.group.rotation.y = rotationForHeading(bearingBetween(before, demon.location));
      }
      entry.mixer?.update(seconds * (hunting ? 1.8 : 1));
      if (attacks && !isFighting && Date.now() >= restUntil && !isPlayerBusy()) {
        void attack(entry, player);
      }
    }
  });

  return (location) => {
    player = location;
    const isOut = demonsAreOut(now(), game.championshipTitles().length, isTestLink);
    if (isOut && !wasOut) {
      showStatus(isTestLink ? "Demon test: demons are out right now. Watch for the red glow." : "Night has fallen. Demons are out on campus. Watch for the red glow.");
    }
    wasOut = isOut;
    for (const [id, entry] of shown) {
      if (!isOut || (!isFighting && distanceInMeters(entry.demon.location, location) > LEAVE_METERS)) {
        remove(id);
      }
    }
    while (isOut && shown.size < DEMONS_AT_ONCE) {
      void draw(makeDemon(nextSeed++, location));
    }
  };
}
