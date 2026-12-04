// Bot trainers walking around campus, each with a team of 6 animals (they bring as many as the battle needs), ready to battle. Like animal spawns,
// they're placed by squares of the map and the time, so everyone nearby sees the same ones. A trainer
// the player has battled is gone for good.
import { type AnimationMixer, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import { type Animal, OUTDOOR_ANIMALS } from "./animals";
import { type Body, type CharacterLook, dressPerson, randomLook } from "./characterLook";
import { LARGEST_BATTLE } from "./battle";
import { type BattleType, TYPES, typesOf } from "./battleData";
import type { Stage } from "./growth";
import { TYPE_COLORS } from "./typeBadges";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { pickAnimal } from "./spawnGenerator";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Each square is roughly 130 m on a side, and about half of them have a trainer: around 12 nearby.
const CELL_LATITUDE_DEGREES = 0.0012;
const CELL_LONGITUDE_DEGREES = 0.0016;
const TRAINER_CHANCE_PER_CELL = 0.5;
export const TRAINER_RADIUS_METERS = 400;
// How far the journal looks for the next trainer of each type.
export const TRAINER_SEARCH_METERS = 2500;
// Trainers stay in place for this long before a new set appears.
const TRAINER_LIFETIME_MS = 30 * 60 * 1000;
// Every trainer in range is drawn, so they can be spotted from afar.
const DRAW_WITHIN_METERS = 400;
// A marker floats this high above each trainer, so they stand out from far away, over their name tag.
const MARKER_HEIGHT_METERS = 3.4;
const NAME_TAG_HEIGHT_METERS = 2.2;
// How far the name tag slides out from under the marker when looking straight down.
const NAME_TAG_SLIDE_METERS = 1;
// Each trainer strolls around a small loop of this size, this fast.
const LOOP_RADIUS_METERS = 4;
const LOOP_SECONDS = 20;

// The trainers, each written as a man or a woman, so they look it.
export const TRAINER_NAMES: [string, Body][] = [
  ["Jordan", "male"], ["Priya", "female"], ["Marcus", "male"], ["Sofia", "female"], ["Wei", "male"],
  ["Aisha", "female"], ["Diego", "male"], ["Hannah", "female"], ["Kenji", "male"], ["Zara", "female"],
  ["Omar", "male"], ["Lucy", "female"], ["Mateo", "male"], ["Grace", "female"], ["Ravi", "male"],
  ["Nina", "female"], ["Tyler", "male"], ["Mei", "female"], ["Andre", "male"], ["Leah", "female"],
];

export interface Trainer {
  id: string;
  name: string;
  // The middle of the loop they walk around.
  home: LngLat;
  team: Animal[];
  // How they look: everything from hair to shoes, different for every trainer.
  look: CharacterLook;
  // A type trainer's type (all or most of their team is that type), or null for an ordinary trainer.
  type: BattleType | null;
  // Each team animal's stage.
  stages: Stage[];
  // For a Gym Leader, the building they stand outside.
  gym?: string;
  // The Championship Host, who lets players into the championship.
  host?: boolean;
}

// About a third of trainers are type trainers. Their types are the ones with enough campus animals to
// make a team (no Bug trainers: the game has almost no bugs).
const TYPE_TRAINER_CHANCE = 0.35;
export const TRAINER_TYPES = TYPES.filter((type) => OUTDOOR_ANIMALS.filter((animal) => typesOf(animal).includes(type)).length >= 3);

// "Fire Trainer Maya", or "Trainer Jordan".
export function trainerTitle(trainer: Pick<Trainer, "name" | "type" | "gym" | "host">): string {
  if (trainer.host === true) {
    return `Championship Host ${trainer.name}`;
  }
  if (trainer.gym !== undefined && trainer.type !== null) {
    return `${trainer.type} Gym Leader ${trainer.name}`;
  }
  return trainer.type === null ? `Trainer ${trainer.name}` : `${trainer.type} Trainer ${trainer.name}`;
}

// mulberry32, the same seeded random number generator as the animal spawns.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Trainers within reach of a spot, outdoors only (isOpenGround), with 3 different animals each.
export function trainersNear(center: LngLat, time: number, isOpenGround: (location: LngLat) => boolean, radiusMeters = TRAINER_RADIUS_METERS): Trainer[] {
  const timeWindow = trainerWindowAt(time);
  const metersPerDegreeLongitude = 111_320 * Math.cos((center[1] * Math.PI) / 180);
  const reachX = Math.ceil(radiusMeters / (CELL_LONGITUDE_DEGREES * metersPerDegreeLongitude));
  const reachY = Math.ceil(radiusMeters / (CELL_LATITUDE_DEGREES * 111_320));
  const centerX = Math.floor(center[0] / CELL_LONGITUDE_DEGREES);
  const centerY = Math.floor(center[1] / CELL_LATITUDE_DEGREES);
  const trainers: Trainer[] = [];
  for (let cellX = centerX - reachX; cellX <= centerX + reachX; cellX++) {
    for (let cellY = centerY - reachY; cellY <= centerY + reachY; cellY++) {
      const random = seededRandom(Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663) ^ Math.imul(timeWindow, 83492791));
      if (random() >= TRAINER_CHANCE_PER_CELL) {
        continue;
      }
      let home: LngLat | null = null;
      for (let attempt = 0; attempt < 6 && home === null; attempt++) {
        const candidate: LngLat = [(cellX + random()) * CELL_LONGITUDE_DEGREES, (cellY + random()) * CELL_LATITUDE_DEGREES];
        // The whole loop they walk has to be outdoors.
        const loopIsOpen = [0, 90, 180, 270].every((bearing) => isOpenGround(pointInDirection(candidate, bearing, LOOP_RADIUS_METERS)));
        if (isOpenGround(candidate) && loopIsOpen) {
          home = candidate;
        }
      }
      if (home === null || distanceInMeters(center, home) > radiusMeters) {
        continue;
      }
      const type = random() < TYPE_TRAINER_CHANCE ? TRAINER_TYPES[Math.floor(random() * TRAINER_TYPES.length)] : null;
      // A type trainer brings every animal of their type they can, then fills out the team.
      const ofType = type === null ? [] : OUTDOOR_ANIMALS.filter((animal) => typesOf(animal).includes(type));
      const team: Animal[] = [];
      while (team.length < LARGEST_BATTLE) {
        const pool = team.length < ofType.length && ofType.some((animal) => !team.includes(animal)) ? ofType : OUTDOOR_ANIMALS;
        const pick = pickAnimal(pool, random());
        if (!team.includes(pick)) {
          team.push(pick);
        }
      }
      // Type trainers' animals are all grown; others bring some kids.
      const stages = team.map((): Stage => (type === null && random() < 0.35 ? "kid" : "adult"));
      const [name, body] = TRAINER_NAMES[Math.floor(random() * TRAINER_NAMES.length)];
      trainers.push({
        id: `trainer:${cellX}:${cellY}:${timeWindow}`,
        name,
        home,
        team,
        look: randomLook(Math.floor(random() * 2 ** 31), body),
        type,
        stages,
      });
    }
  }
  return trainers;
}

// Which set of trainers is out at a moment in time; a new set comes out every 30 minutes.
export function trainerWindowAt(time: number): number {
  return Math.floor(time / TRAINER_LIFETIME_MS);
}

// Whole minutes until the next set of trainers comes out.
export function minutesUntilNewTrainers(time: number): number {
  return Math.ceil((TRAINER_LIFETIME_MS - (time % TRAINER_LIFETIME_MS)) / 60_000);
}

// The closest trainer of each type that the player hasn't battled yet.
export function nearestTrainersByType(
  center: LngLat,
  time: number,
  isOpenGround: (location: LngLat) => boolean,
  isGone: (trainerId: string) => boolean,
): Map<BattleType, Trainer> {
  const nearest = new Map<BattleType, Trainer>();
  const closestFirst = trainersNear(center, time, isOpenGround, TRAINER_SEARCH_METERS)
    .filter((trainer) => trainer.type !== null && !isGone(trainer.id))
    .sort((first, second) => distanceInMeters(center, first.home) - distanceInMeters(center, second.home));
  for (const trainer of closestFirst) {
    if (trainer.type !== null && !nearest.has(trainer.type)) {
      nearest.set(trainer.type, trainer);
    }
  }
  return nearest;
}

// Where a trainer is on their loop at a moment in time.
export function trainerSpot(trainer: Trainer, time: number): { location: LngLat; heading: number } {
  const angle = ((time / 1000 / LOOP_SECONDS) * 360 + (trainer.home[0] * 1e6) % 360) % 360;
  return { location: pointInDirection(trainer.home, angle, LOOP_RADIUS_METERS), heading: angle + 90 };
}

const markerMaterials = new Map<string, MeshBasicMaterial>();

// The battle marker: a circle saying VS, floating over a trainer's head: orange for ordinary trainers,
// their type's color for a type trainer.
function battleMarker(color = "#e84a27", label = "VS"): Mesh {
  const known = markerMaterials.get(`${color}:${label}`);
  const material = known ?? (() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context !== null) {
      context.fillStyle = color;
      context.beginPath();
      context.arc(64, 64, 58, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = 8;
      context.strokeStyle = "#ffffff";
      context.stroke();
      context.fillStyle = "#ffffff";
      context.font = `bold ${label.length > 2 ? 38 : 52}px system-ui, -apple-system, sans-serif`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(label, 64, 68);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return new MeshBasicMaterial({ map: texture, side: DoubleSide, transparent: true });
  })();
  markerMaterials.set(`${color}:${label}`, material);
  return new Mesh(new PlaneGeometry(1.2, 1.2), material);
}

// A name tag to float over a person's head.
export function nameTag(text: string): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = "rgba(19, 41, 75, 0.9)";
    context.fillRect(0, 0, 256, 64);
    context.fillStyle = "#f5c542";
    context.font = "bold 30px system-ui, -apple-system, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 33, 244);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(1.6, 0.4), new MeshBasicMaterial({ map: texture, side: DoubleSide, transparent: true }));
}

export interface TrainerBots {
  // Call with each new player location; adds and removes nearby trainers.
  update(playerLocation: LngLat): void;
  // The closest trainer within a distance, or null.
  nearestWithin(location: LngLat, meters: number): Trainer | null;
  // Takes a trainer away for good, after a battle.
  remove(trainerId: string): void;
}

export interface TrainerBotsOptions {
  world: World3d;
  isOpenGround: (location: LngLat) => boolean;
  isGone: (trainerId: string) => boolean;
  cameraBearing: () => number;
  // How far the camera tilts from straight down, so markers can lean back to face it (0 in Top view).
  cameraPitch: () => number;
  // Gym Leaders: always at their buildings, never gone.
  gymLeaders?: Trainer[];
  now?: () => number;
}

export function createTrainerBots({ world, isOpenGround, isGone, cameraBearing, cameraPitch, gymLeaders = [], now = Date.now }: TrainerBotsOptions): TrainerBots {
  const drawn = new Map<string, { trainer: Trainer; body: Group; mixer: AnimationMixer | null }>();
  // Dressing a person takes a moment, so trainers arriving together are dressed one per frame instead of
  // all at once, which would freeze the game.
  let lastTurn: Promise<void> = Promise.resolve();
  const dressingTurn = (): Promise<void> => {
    lastTurn = lastTurn.then(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    return lastTurn;
  };
  const removed = new Set<string>();
  let nearby: Trainer[] = [];
  let lastSearch: LngLat | null = null;

  async function draw(trainer: Trainer): Promise<void> {
    const body = new Group();
    drawn.set(trainer.id, { trainer, body, mixer: null });
    const tag = nameTag(trainerTitle(trainer));
    tag.position.y = NAME_TAG_HEIGHT_METERS;
    tag.name = "name-tag";
    const marker = battleMarker(trainer.type === null ? undefined : TYPE_COLORS[trainer.type], trainer.host === true ? "🏆" : trainer.gym === undefined ? "VS" : "GYM");
    marker.position.y = MARKER_HEIGHT_METERS;
    marker.name = "marker";
    body.add(tag, marker);
    world.scene.add(body);
    try {
      const model = await loadHumanModel();
      await dressingTurn();
      const person = personFromModel(model);
      dressPerson(person, trainer.look);
      person.scale.multiplyScalar(trainer.look.height);
      const entry = drawn.get(trainer.id);
      if (entry === undefined) {
        return;
      }
      entry.mixer = playAnimation(person, "Walk");
      body.add(person);
    } catch {
      // The name tag still shows if the person can't load.
    }
  }

  function erase(trainerId: string): void {
    const entry = drawn.get(trainerId);
    if (entry !== undefined) {
      world.scene.remove(entry.body);
      drawn.delete(trainerId);
    }
  }

  // Trainers walk their loops, grow with the view like the player and animals, and their name tags and
  // markers turn to face the camera (the marker also bobs, to catch the eye).
  world.onFrame((seconds) => {
    const time = now();
    const facingCamera = rotationForHeading(cameraBearing() + 180);
    // Lean back toward the camera too, so from straight above (Top view) the marker faces up, not edge-on.
    const tiltBack = -((90 - cameraPitch()) * Math.PI) / 180;
    const scale = world.objectScale();
    for (const { trainer, body, mixer } of drawn.values()) {
      const { location, heading } = trainerSpot(trainer, time);
      body.position.copy(scenePosition(location));
      body.scale.setScalar(scale);
      const person = body.children.find((child) => child.name !== "name-tag" && child.name !== "marker");
      if (person !== undefined) {
        person.rotation.y = rotationForHeading(heading);
      }
      for (const name of ["name-tag", "marker"]) {
        const label = body.getObjectByName(name);
        if (label !== undefined) {
          label.rotation.order = "YXZ";
          label.rotation.y = facingCamera;
          label.rotation.x = tiltBack;
        }
      }
      const marker = body.getObjectByName("marker");
      if (marker !== undefined) {
        marker.position.y = MARKER_HEIGHT_METERS + Math.sin(time / 300) * 0.15;
      }
      // Looking down, the name tag slides toward the bottom of the screen so the marker doesn't cover it.
      const tag = body.getObjectByName("name-tag");
      if (tag !== undefined) {
        const slide = NAME_TAG_SLIDE_METERS * (1 - cameraPitch() / 90);
        const towardCamera = ((cameraBearing() + 180) * Math.PI) / 180;
        tag.position.set(Math.sin(towardCamera) * slide, NAME_TAG_HEIGHT_METERS, -Math.cos(towardCamera) * slide);
      }
      mixer?.update(seconds);
    }
  });

  return {
    update(playerLocation) {
      if (lastSearch === null || distanceInMeters(lastSearch, playerLocation) > 60) {
        lastSearch = playerLocation;
        nearby = [
          ...trainersNear(playerLocation, now(), isOpenGround).filter((trainer) => !isGone(trainer.id) && !removed.has(trainer.id)),
          ...gymLeaders.filter((leader) => distanceInMeters(playerLocation, leader.home) <= TRAINER_RADIUS_METERS),
        ];
      }
      const time = now();
      const shouldDraw = new Set(
        nearby.filter((trainer) => distanceInMeters(playerLocation, trainerSpot(trainer, time).location) <= DRAW_WITHIN_METERS).map((trainer) => trainer.id),
      );
      for (const trainerId of [...drawn.keys()]) {
        if (!shouldDraw.has(trainerId)) {
          erase(trainerId);
        }
      }
      for (const trainer of nearby) {
        if (shouldDraw.has(trainer.id) && !drawn.has(trainer.id)) {
          void draw(trainer);
        }
      }
    },
    nearestWithin(location, meters) {
      const time = now();
      let nearest: Trainer | null = null;
      let nearestDistance = meters;
      for (const trainer of nearby) {
        const distance = distanceInMeters(location, trainerSpot(trainer, time).location);
        if (distance <= nearestDistance) {
          nearest = trainer;
          nearestDistance = distance;
        }
      }
      return nearest;
    },
    remove(trainerId) {
      removed.add(trainerId);
      nearby = nearby.filter((trainer) => trainer.id !== trainerId);
      erase(trainerId);
    },
  };
}
