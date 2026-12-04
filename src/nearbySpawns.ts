// Keeps animals on the ground around the player, updating as they walk and as spawns expire. Each animal
// is an animated 3D model in its own colors that idles where it stands and gallops away once the player
// is close. Hovering an animal shows its rarity ring and name; tapping it opens its full card.
import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import {
  CanvasTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { lookFor } from "./animalLooks";
import { type AnimalModel, createAnimalModel, preloadAnimalModels } from "./animalModels";
import { isAlert, stepFleeing } from "./animalMovement";
import { addDragSpin } from "./animalSpin";
import { OUTDOOR_ANIMALS } from "./animals";
import { distanceInMeters, type LngLat } from "./geo";
import { STAGE_SIZE, stagedName } from "./growth";
import { showSpawnCard } from "./spawnCard";
import { type Spawn, spawnsNear, timeWindowAt } from "./spawnGenerator";
import { rotationForHeading, scenePosition, type ScreenPoint, type World3d } from "./world3d";

// Refresh the spawns once the player has walked this far, so new ones appear ahead of them.
const REFRESH_AFTER_METERS = 50;
const CHECK_FOR_NEW_SPAWNS_MS = 30_000;

// Animals are drawn bigger than life so they stand out from a distance, like Pokémon Go creatures.
// Bigger animals stand taller than small ones, up to a limit so whales and giraffes don't hide the map.
const SIZE_UP = 1.5;
const SMALLEST_METERS = 1.0;
const TALLEST_METERS = 2.4;
// Animals farther than this aren't animated, to save work; they're too small to notice.
const ANIMATE_WITHIN_METERS = 200;
// An animal is about this much longer than it is tall, for tapping.
const LENGTH_PER_HEIGHT = 1.2;

export function campusHeight(animal: { name: string; animalGroup: string }): number {
  return Math.min(TALLEST_METERS, Math.max(SMALLEST_METERS, lookFor(animal).heightMeters * SIZE_UP));
}

let shadowMaterial: MeshBasicMaterial | null = null;

// A soft dark circle on the ground, shared by every animal.
function groundShadowMaterial(): MeshBasicMaterial {
  if (shadowMaterial === null) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    // Without 2D drawing (some test environments), the shadow is simply left blank.
    const context = canvas.getContext("2d");
    if (context !== null) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, "rgba(0, 0, 0, 0.4)");
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    shadowMaterial = new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false });
  }
  return shadowMaterial;
}

function spawnName(spawn: Spawn): string {
  return stagedName(spawn.animal.name, spawn.stage);
}

// The animal's name on its rarity color, floating above it while hovered.
function nameTag(spawn: Spawn): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = spawn.animal.rarity.color;
    context.fillRect(0, 0, 320, 64);
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (let size = 32; size >= 16; size -= 2) {
      context.font = `bold ${size}px system-ui, -apple-system, sans-serif`;
      if (context.measureText(spawnName(spawn)).width <= 300) {
        break;
      }
    }
    context.fillText(spawnName(spawn), 160, 34);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const tag = new Mesh(new PlaneGeometry(2, 0.4), new MeshBasicMaterial({ map: texture, side: DoubleSide, transparent: true, depthTest: false }));
  tag.rotation.order = "YXZ";
  tag.renderOrder = 10;
  return tag;
}

function flatOnGround(mesh: Mesh, height: number): Mesh {
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  return mesh;
}

interface AnimalBody {
  // Stands on the map, scaled with the view.
  root: Group;
  // Turns toward where the animal faces, and shrinks into a ball when caught.
  holder: Group;
  ring: Mesh;
  tag: Mesh;
  heightMeters: number;
  model: AnimalModel | null;
  dispose(): void;
}

function createAnimalBody(spawn: Spawn): AnimalBody {
  const heightMeters = campusHeight(spawn.animal) * STAGE_SIZE[spawn.stage];
  const root = new Group();
  root.position.copy(scenePosition(spawn.location));
  const footprint = heightMeters * LENGTH_PER_HEIGHT;
  const shadow = flatOnGround(new Mesh(new PlaneGeometry(footprint * 1.3, footprint * 1.3), groundShadowMaterial()), 0.01);
  const ringMaterial = new MeshBasicMaterial({ color: spawn.animal.rarity.color, side: DoubleSide });
  const ring = flatOnGround(new Mesh(new RingGeometry(footprint * 0.55, footprint * 0.7, 48), ringMaterial), 0.03);
  ring.visible = false;
  const tag = nameTag(spawn);
  tag.position.y = heightMeters + 0.6 + (lookFor(spawn.animal).model === "Eagle" ? 1 : 0);
  tag.visible = false;
  const holder = new Group();
  // Each animal starts facing its own way.
  holder.rotation.y = Math.random() * Math.PI * 2;
  root.add(shadow, ring, holder, tag);

  const body: AnimalBody = {
    root,
    holder,
    ring,
    tag,
    heightMeters,
    model: null,
    dispose() {
      body.model?.dispose();
      for (const mesh of [shadow, ring, tag]) {
        mesh.geometry.dispose();
      }
      ringMaterial.dispose();
      (tag.material as MeshBasicMaterial).map?.dispose();
      (tag.material as MeshBasicMaterial).dispose();
    },
  };
  let isDisposed = false;
  const dispose = body.dispose;
  body.dispose = () => {
    isDisposed = true;
    dispose();
  };
  createAnimalModel(spawn.animal, heightMeters, spawn.stage)
    .then((model) => {
      if (isDisposed) {
        model.dispose();
        return;
      }
      body.model = model;
      holder.add(model.root);
    })
    .catch(() => {
      // Without its model the animal is still there to hover, tap, and catch: its shadow shows where.
    });
  return body;
}

export interface AnimalOnScreen {
  center: ScreenPoint | null;
  // Half the animal's width and height on screen, in pixels.
  halfSize: number;
  halfHeight: number;
}

// Which animal, if any, is under a tap or the mouse: the closest one that covers the point.
export function animalUnderTap(tap: { x: number; y: number }, animals: AnimalOnScreen[]): number | null {
  let hit: number | null = null;
  let hitDepth = Infinity;
  animals.forEach(({ center, halfSize, halfHeight }, index) => {
    if (center === null) {
      return;
    }
    const isInside = Math.abs(tap.x - center.x) <= halfSize && Math.abs(tap.y - center.y) <= halfHeight;
    if (isInside && center.depth < hitDepth) {
      hit = index;
      hitDepth = center.depth;
    }
  });
  return hit;
}

export interface SpawnFinder {
  // Call with each new player location.
  update(playerLocation: LngLat): void;
  // The closest animal within reach, or null. isReachable can rule some out, like animals on the
  // other side of a wall.
  nearestWithin(location: LngLat, meters: number, isReachable?: (spawnLocation: LngLat) => boolean): Spawn | null;
  // Where an animal is on screen, for aiming throws.
  animalOnScreen(spawnId: string): AnimalOnScreen | null;
  // The middle of an animal's body in the 3D world, and the ground beneath it.
  animalCenter(spawnId: string): Vector3 | null;
  groundUnder(spawnId: string): Vector3 | null;
  // Shrinks an animal into a ball (0) or shows it fully (1).
  setAnimalSize(spawnId: string, size: number): void;
  // Stops an animal running, once a ball has hit it.
  freeze(spawnId: string): void;
  // Takes a caught animal off the map for good.
  remove(spawnId: string): void;
  // Shows the indoor animals of the building the player just walked into (or none, outdoors).
  // They run around only inside that building.
  setIndoorSpawns(spawns: Spawn[], isInsideBuilding: (location: LngLat) => boolean): void;
}

export interface SpawnFinderOptions {
  // Keeps animals out of places the player can't reach, like inside buildings.
  isOpenGround?: (location: LngLat) => boolean;
  // Animals the player already caught don't come back.
  isCaught?: (spawnId: string) => boolean;
  now?: () => number;
}

export function createSpawnFinder(
  map: MapLibreMap,
  world: World3d,
  { isOpenGround = () => true, isCaught = () => false, now = Date.now }: SpawnFinderOptions = {},
): SpawnFinder {
  let playerLocation: LngLat | null = null;
  let lastRefreshCenter: LngLat | null = null;
  let lastRefreshWindow: number | null = null;
  // Animals stay put while their spawn lasts, so they don't flicker when the player moves.
  // Each one remembers where it has run to.
  interface ShownAnimal {
    spawn: Spawn;
    body: AnimalBody;
    location: LngLat;
    // How long it has been running, for its zigzag.
    runningSeconds: number;
    isFrozen: boolean;
    // Indoor animals stay inside their building; outdoor ones stay out of buildings.
    isIndoor: boolean;
    isOpenGround: (location: LngLat) => boolean;
  }
  const shown = new Map<string, ShownAnimal>();
  let hoveredId: string | null = null;

  function removeAnimal(spawnId: string): void {
    const entry = shown.get(spawnId);
    if (entry !== undefined) {
      world.scene.remove(entry.body.root);
      entry.body.dispose();
      shown.delete(spawnId);
    }
  }

  function refresh(center: LngLat): void {
    const time = now();
    lastRefreshCenter = center;
    lastRefreshWindow = timeWindowAt(time);
    const spawns = spawnsNear(center, time, OUTDOOR_ANIMALS, isOpenGround).filter((spawn) => !isCaught(spawn.id));
    const currentIds = new Set(spawns.map((spawn) => spawn.id));

    for (const [spawnId, animal] of shown) {
      if (!animal.isIndoor && !currentIds.has(spawnId)) {
        removeAnimal(spawnId);
      }
    }
    preloadAnimalModels(spawns.map((spawn) => spawn.animal));
    for (const spawn of spawns) {
      addAnimal(spawn, false, isOpenGround);
    }
  }

  function addAnimal(spawn: Spawn, isIndoor: boolean, openGround: (location: LngLat) => boolean): void {
    if (shown.has(spawn.id)) {
      return;
    }
    const body = createAnimalBody(spawn);
    world.scene.add(body.root);
    // A random start to each animal's zigzag, so they don't all run in step.
    shown.set(spawn.id, {
      spawn,
      body,
      location: spawn.location,
      runningSeconds: Math.random() * 10,
      isFrozen: false,
      isIndoor,
      isOpenGround: openGround,
    });
  }

  function middleOf(body: AnimalBody): Vector3 {
    const scale = body.root.scale.y * body.holder.scale.y;
    return body.root.position.clone().add(new Vector3(0, (body.heightMeters / 2) * scale, 0));
  }

  function animalOnScreen(body: AnimalBody): AnimalOnScreen {
    // Sideways and up on screen, from the animal's middle.
    const sideways = (map.getBearing() + 90) * (Math.PI / 180);
    const center = middleOf(body);
    const scale = body.root.scale.x * body.holder.scale.x;
    const halfLength = ((body.heightMeters * LENGTH_PER_HEIGHT) / 2) * scale;
    const halfHeight = (body.heightMeters / 2) * scale;
    const centerOnScreen = world.screenPosition(center);
    const sideOnScreen = world.screenPosition(center.clone().add(new Vector3(Math.sin(sideways) * halfLength, 0, -Math.cos(sideways) * halfLength)));
    const topOnScreen = world.screenPosition(center.clone().add(new Vector3(0, halfHeight, 0)));
    const distance = (point: ScreenPoint | null) =>
      centerOnScreen === null || point === null ? 0 : Math.hypot(point.x - centerOnScreen.x, point.y - centerOnScreen.y);
    // Seen from straight above, an animal is about as long as it is wide on screen.
    const sideSize = distance(sideOnScreen);
    return { center: centerOnScreen, halfSize: sideSize, halfHeight: Math.max(distance(topOnScreen), sideSize * 0.6) };
  }

  function setHovered(spawnId: string | null): void {
    if (spawnId === hoveredId) {
      return;
    }
    const old = hoveredId === null ? undefined : shown.get(hoveredId);
    if (old !== undefined) {
      old.body.ring.visible = old.body.tag.visible = false;
    }
    hoveredId = spawnId;
    const hovered = spawnId === null ? undefined : shown.get(spawnId);
    if (hovered !== undefined) {
      hovered.body.ring.visible = hovered.body.tag.visible = true;
    }
    map.getCanvas().style.cursor = spawnId === null ? "" : "pointer";
  }

  function animalAt(point: { x: number; y: number }): ShownAnimal | null {
    const entries = [...shown.values()];
    const hit = animalUnderTap(
      point,
      entries.map(({ body }) => animalOnScreen(body)),
    );
    return hit === null ? null : entries[hit];
  }

  // Every frame: animals with the player close by gallop away, facing where they run; the rest stand
  // and idle. Name tags turn toward the camera.
  world.onFrame((seconds) => {
    const facingCamera = rotationForHeading(map.getBearing() + 180);
    const tiltBack = -((90 - map.getPitch()) * Math.PI) / 180;
    const scale = world.objectScale();
    for (const animal of shown.values()) {
      const { body } = animal;
      const isRunning = !animal.isFrozen && animal !== spinning && playerLocation !== null && isAlert(animal.location, playerLocation);
      if (isRunning && playerLocation !== null) {
        animal.runningSeconds += seconds;
        const from = body.root.position.clone();
        animal.location = stepFleeing(
          animal.location,
          playerLocation,
          animal.spawn.animal.rarity,
          animal.runningSeconds,
          seconds,
          animal.isOpenGround,
        );
        body.root.position.copy(scenePosition(animal.location));
        const step = body.root.position.clone().sub(from);
        if (step.lengthSq() > 1e-8) {
          body.holder.rotation.y = Math.atan2(step.x, step.z);
        }
      }
      const isNearby = playerLocation === null || distanceInMeters(animal.location, playerLocation) <= ANIMATE_WITHIN_METERS;
      if (body.model !== null && isNearby) {
        body.model.play(isRunning ? "run" : "idle");
        body.model.update(seconds);
      }
      body.tag.rotation.y = facingCamera;
      body.tag.rotation.x = tiltBack;
      body.root.scale.setScalar(scale);
    }
  });

  // Dragging sideways on an animal spins it to see it from every side (and holds it still meanwhile).
  // This takes over from the 360 view's camera drag, which works anywhere else.
  let spinning: ShownAnimal | null = null;
  let spunBeforeClick = false;
  const pointOnMap = (event: PointerEvent) => {
    const box = map.getCanvas().getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  addDragSpin(map.getCanvas(), {
    takesOver: true,
    canStart: (event) => {
      spinning = animalAt(pointOnMap(event));
      spunBeforeClick = false;
      return spinning !== null;
    },
    onSpin: (radians) => {
      if (spinning !== null) {
        spinning.body.holder.rotation.y += radians;
        spunBeforeClick = true;
      }
    },
    onEnd: () => {
      spinning = null;
    },
  });

  // Hovering an animal shows its ring and name; tapping it opens its details.
  map.on("mousemove", (event: MapMouseEvent) => setHovered(animalAt(event.point)?.spawn.id ?? null));
  map.on("click", (event: MapMouseEvent) => {
    // The end of a spin isn't a tap.
    if (spunBeforeClick) {
      spunBeforeClick = false;
      return;
    }
    const animal = animalAt(event.point);
    if (animal !== null) {
      showSpawnCard({ ...animal.spawn, location: animal.location }, playerLocation);
    }
  });

  // Spawns expire on a timer even when the player stands still.
  setInterval(() => {
    if (playerLocation !== null && timeWindowAt(now()) !== lastRefreshWindow) {
      refresh(playerLocation);
    }
  }, CHECK_FOR_NEW_SPAWNS_MS);

  return {
    update(newLocation) {
      playerLocation = newLocation;
      if (lastRefreshCenter === null || distanceInMeters(lastRefreshCenter, newLocation) > REFRESH_AFTER_METERS) {
        refresh(newLocation);
      }
    },
    nearestWithin(location, meters, isReachable = () => true) {
      let nearest: Spawn | null = null;
      let nearestDistance = meters;
      for (const animal of shown.values()) {
        const distance = distanceInMeters(location, animal.location);
        if (distance <= nearestDistance && isReachable(animal.location)) {
          nearest = { ...animal.spawn, location: animal.location };
          nearestDistance = distance;
        }
      }
      return nearest;
    },
    animalOnScreen(spawnId) {
      const entry = shown.get(spawnId);
      return entry === undefined ? null : animalOnScreen(entry.body);
    },
    animalCenter(spawnId) {
      const entry = shown.get(spawnId);
      return entry === undefined ? null : middleOf(entry.body);
    },
    groundUnder(spawnId) {
      return shown.get(spawnId)?.body.root.position.clone() ?? null;
    },
    setAnimalSize(spawnId, size) {
      shown.get(spawnId)?.body.holder.scale.setScalar(Math.max(size, 0.001));
    },
    freeze(spawnId) {
      const animal = shown.get(spawnId);
      if (animal !== undefined) {
        animal.isFrozen = true;
      }
    },
    remove: removeAnimal,
    setIndoorSpawns(spawns, isInsideBuilding) {
      for (const [spawnId, animal] of shown) {
        if (animal.isIndoor) {
          removeAnimal(spawnId);
        }
      }
      spawns.filter((spawn) => !isCaught(spawn.id)).forEach((spawn) => addAnimal(spawn, true, isInsideBuilding));
    },
  };
}
