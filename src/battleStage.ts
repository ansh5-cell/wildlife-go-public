// The battlefield: a 3D arena where the animals fight, inspired by the anime. Each side's trainer throws
// an Illini Ball that bursts into light and the animal appears; attacks lunge forward and send an effect
// by type across the field; hits knock the target back with a red flash and a camera shake; fainted
// animals topple and fade. The camera sweeps in, sways while you choose, and pushes in on each attack.
import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  Color,
  ConeGeometry,
  Group,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  RingGeometry,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { SideName } from "./battle";
import type { BattleAnimal, BattleType } from "./battleData";
import { apexSize, STAGE_SIZE } from "./growth";
import { addDragSpin, shortestTurn } from "./animalSpin";
import { TYPE_COLORS } from "./typeBadges";
import { lookFor } from "./animalLooks";
import { type CharacterLook, DEFAULT_LOOK, dressPerson } from "./characterLook";
import { battlegroundObject, buildArena, buildBattleground } from "./battleArenas";
import type { BattlegroundId } from "./battlegrounds";
import { performMove, returnHome, type StageTools } from "./battleChoreography";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { BALL_RADIUS_METERS, createIlliniBall } from "./illiniBall";

// Where each side's animal and trainer stand, facing each other across the field.
const SPOTS: Record<SideName, Vector3> = { player: new Vector3(-3, 0, 3), bot: new Vector3(3, 0, -3) };
const TRAINER_SPOTS: Record<SideName, Vector3> = { player: new Vector3(-6, 0, 6.5), bot: new Vector3(6, 0, -6.5) };
// The usual camera: over the player's shoulder, the opponent across the field, like the anime.
const HOME_CAMERA = new Vector3(-7.5, 4.6, 8.8);
const HOME_TARGET = new Vector3(0.8, 0.2, -0.8);
// Animals are shown bigger than life, so even a mouse reads from across the field.
const BATTLE_SCALE = 1.4;
const SMALLEST_METERS = 1.1;
const BALL_SIZE_METERS = 0.3;
// How much slower than their written times the battle animations play.
const ANIMATION_PACE = 1.5;
const UP = new Vector3(0, 1, 0);
// How far apart two partners stand on the opponent's side.
const PARTNER_APART_METERS = 2.2;

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const easeIn = (t: number) => t * t * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export interface BattleStage {
  // Plays the opening: the camera sweeps in, both trainers throw, and both first animals appear at once.
  open(playerAnimal: BattleAnimal, botAnimal: BattleAnimal): Promise<void>;
  // On a battleground, the scenery reacts to a hit: crashing onto a side's animal, landing in front of
  // it as cover, or (cover) breaking apart as it blocks an attack.
  scenery(side: SideName, kind: "crash" | "cover" | "blocked", object?: number): Promise<void>;
  // While the player chooses, dragging the field circles the camera around their animal; turning this off
  // brings the camera back.
  setLooking(isLooking: boolean): void;
  // A side's trainer sends out an animal (at the start, after a switch, or after a faint).
  sendOut(side: SideName, animal: BattleAnimal): Promise<void>;
  // The animal out on a side grows up or Apex Evolves: it glows, then bursts into its new form.
  transform(side: SideName, animal: BattleAnimal): Promise<void>;
  // Acts out a move up to the moment it lands; hit or dodge follows.
  attack(side: SideName, moveType: BattleType, moveName: string, power: number, byApex?: boolean): Promise<void>;
  // A blow lands: the action freezes for an instant, the damage pops up over the animal, and it reels.
  hit(side: SideName, multiplier: number, damage?: number): Promise<void>;
  dodge(side: SideName): Promise<void>;
  // A knockout plays in slow motion, close up.
  faint(side: SideName): Promise<void>;
  dispose(): void;
}

// Turns an animal to face a spot. Turning comes before tilting (rotation order YXZ), so facing across
// the field is a plain turn, and the tilts and rolls of attacks (which reset rotation.z) can't flip it
// upside down.
export function turnToFace(object: Object3D, target: Vector3): void {
  object.rotation.order = "YXZ";
  object.lookAt(target.x, object.position.y, target.z);
}

export function createBattleStage(
  container: HTMLElement,
  arena: BattleType,
  looks: { player?: CharacterLook; bot?: CharacterLook; botPartner?: CharacterLook } = {},
  battleground?: BattlegroundId,
): BattleStage {
  const canvas = document.createElement("canvas");
  canvas.className = "battle-stage";
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    throw new Error("This browser can't draw the 3D battlefield", { cause: error });
  }
  container.prepend(canvas);
  // A colored wash over the battlefield when a blow lands.
  const tint = document.createElement("div");
  tint.className = "battle-tint";
  canvas.after(tint);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 200);
  camera.position.copy(HOME_CAMERA);
  const cameraTarget = HOME_TARGET.clone();
  scene.add(new HemisphereLight(0xffffff, 0x4a7a3a, 1.6));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(-10, 20, 8);
  scene.add(sun);
  const turnScenery = battleground === undefined ? buildArena(scene, arena, Object.values(SPOTS)) : buildBattleground(scene, battleground, Object.values(SPOTS));
  // The objects standing beside each side's animal on a battleground, and a fallen one lying in front of
  // an animal as cover, until it blocks an attack.
  const objects: Record<SideName, Object3D[]> = { player: [], bot: [] };
  const cover: Partial<Record<SideName, Object3D>> = {};
  if (battleground !== undefined) {
    for (const side of ["player", "bot"] as SideName[]) {
      const spot = SPOTS[side];
      const toward = SPOTS[side === "player" ? "bot" : "player"].clone().sub(spot).normalize();
      const sideways = new Vector3(toward.z, 0, -toward.x);
      for (const offset of [2.8, -2.8]) {
        const object = battlegroundObject(battleground);
        object.position.copy(spot).addScaledVector(sideways, offset).addScaledVector(toward, 0.3);
        object.rotation.order = "YXZ";
        scene.add(object);
        objects[side].push(object);
      }
    }
  }

  // Animations are tracked by small update functions run every frame until they say they're done.
  const updates = new Set<(seconds: number) => boolean>();
  const fighters: Partial<Record<SideName, AnimalModel>> = {};
  // Each side's trainer, and on the opponent's side, a partner standing beside them (two friends playing
  // together).
  const trainers: Partial<Record<SideName | "botPartner", { root: Object3D; mixer: AnimationMixer }>> = {};
  let shake = 0;
  let sway = 0;
  // How fast time runs on the field: below 1 for slow motion, near 0 for the freeze when a blow lands.
  let timeScale = 1;
  let isFocused = false;
  let running = true;
  let last = performance.now();
  // How far the player has circled the camera around their animal.
  let lookAngle = 0;
  let isLooking = false;
  addDragSpin(canvas, {
    canStart: () => isLooking && !isFocused,
    onSpin: (radians) => {
      lookAngle -= radians;
    },
  });

  // The log and menu cover the bottom of the screen, so the view is shifted up to keep both animals
  // in the open part above them.
  let coveredHeight = -1;
  function resize(): void {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const log = container.querySelector(".battle-log");
    coveredHeight = log === null ? 0 : Math.max(0, height - log.getBoundingClientRect().top);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, 0, coveredHeight * 0.55, width, height);
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  function frame(now: number): void {
    if (!running) {
      return;
    }
    const seconds = Math.min((now - last) / 1000, 0.1) * timeScale;
    last = now;
    const log = container.querySelector(".battle-log");
    if (log !== null && Math.abs(container.clientHeight - log.getBoundingClientRect().top - coveredHeight) > 20) {
      resize();
    }
    turnScenery(seconds);
    for (const update of [...updates]) {
      if (update(seconds)) {
        updates.delete(update);
      }
    }
    for (const fighter of Object.values(fighters)) {
      fighter?.update(seconds);
    }
    for (const trainer of Object.values(trainers)) {
      trainer?.mixer.update(seconds);
    }
    // A gentle sway while choosing, so the field feels alive.
    sway += seconds;
    const swayOffset = isFocused ? new Vector3() : new Vector3(Math.sin(sway * 0.3) * 0.6, Math.sin(sway * 0.2) * 0.2, 0);
    const shakeOffset = new Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0);
    shake = Math.max(0, shake - seconds * 2.5);
    if (!isLooking && lookAngle !== 0) {
      lookAngle = Math.abs(lookAngle) < 0.01 ? 0 : lookAngle * Math.exp(-seconds * 6);
    }
    const restingPosition = camera.position.clone();
    camera.position.add(swayOffset).add(shakeOffset);
    // Circled around the player's animal, and turned to look at it the farther around it goes.
    const animalSpot = SPOTS.player;
    camera.position.sub(animalSpot).applyAxisAngle(UP, lookAngle).add(animalSpot);
    camera.lookAt(cameraTarget.clone().lerp(new Vector3(animalSpot.x, 1, animalSpot.z), Math.min(1, Math.abs(lookAngle) / 0.6)));
    renderer.render(scene, camera);
    camera.position.copy(restingPosition);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Runs an animation for a while, calling step with progress from 0 to 1. Every animation plays at
  // ANIMATION_PACE, so the battle is slow enough to follow.
  function animate(seconds: number, step: (progress: number) => void): Promise<void> {
    const duration = seconds * ANIMATION_PACE;
    return new Promise((resolve) => {
      let elapsed = 0;
      updates.add((delta) => {
        elapsed += delta;
        const progress = Math.min(1, elapsed / duration);
        step(progress);
        if (progress >= 1) {
          resolve();
          return true;
        }
        return false;
      });
    });
  }

  function moveCamera(to: Vector3, lookAt: Vector3, seconds: number): Promise<void> {
    const fromPosition = camera.position.clone();
    const fromTarget = cameraTarget.clone();
    return animate(seconds, (progress) => {
      const t = easeInOut(progress);
      camera.position.lerpVectors(fromPosition, to, t);
      cameraTarget.lerpVectors(fromTarget, lookAt, t);
    });
  }

  // Each trainer stands behind their animal; the opponent wears their own outfit from campus.
  // Each trainer stands behind their animal, looking just as they do on campus.
  async function placeTrainer(side: SideName, look?: CharacterLook, isPartner = false): Promise<void> {
    try {
      const person = personFromModel(await loadHumanModel());
      dressPerson(person, look ?? DEFAULT_LOOK);
      person.scale.multiplyScalar((look ?? DEFAULT_LOOK).height);
      person.position.copy(TRAINER_SPOTS[side]);
      if (isPartner) {
        // Beside the opponent, a little to their side.
        const across = SPOTS[side === "player" ? "bot" : "player"].clone().sub(TRAINER_SPOTS[side]).normalize();
        person.position.addScaledVector(new Vector3(-across.z, 0, across.x), PARTNER_APART_METERS);
      }
      person.lookAt(SPOTS[side === "player" ? "bot" : "player"]);
      scene.add(person);
      trainers[isPartner ? "botPartner" : side] = { root: person, mixer: playAnimation(person, "Idle") };
    } catch {
      // The battle works without the trainers standing there.
    }
  }

  // The steady glow of each Apex animal's body, which hit flashes return to.
  const apexGlow = new Map<AnimalModel, Color>();

  // An animal at its stage's size; an Apex animal is bigger still, with a glowing aura of its type.
  async function makeFighter(battler: BattleAnimal, side: SideName): Promise<AnimalModel> {
    const { animal } = battler;
    const height = Math.max(SMALLEST_METERS, lookFor(animal).heightMeters * BATTLE_SCALE) * STAGE_SIZE[battler.stage] * (battler.apex ? apexSize(battler.bond) : 1);
    const fighter = await createAnimalModel(animal, height, battler.stage);
    if (battler.apex) {
      // Measured here, before it's placed and turned, so its pieces sit right on its body.
      addApexDesign(fighter, battler.types, height);
      addApexAura(fighter, battler.types[0], height);
    }
    fighter.root.position.copy(SPOTS[side]);
    turnToFace(fighter.root, SPOTS[side === "player" ? "bot" : "player"]);
    return fighter;
  }

  // The Apex animal's new design: its body takes on its newest type's color, with a gold crown over its
  // head, spikes down its back in its second type's color, and armor on its shoulders in its third's.
  function addApexDesign(fighter: AnimalModel, types: readonly BattleType[], height: number): void {
    const body = new Box3().setFromObject(fighter.root);
    const [accent, armor] = [new Color(TYPE_COLORS[types[1]]), new Color(TYPE_COLORS[types[2]])];
    for (const material of fighter.materials) {
      material.color.lerp(armor, 0.35);
    }
    const piece = (geometry: ConeGeometry | SphereGeometry, color: Color | number) => {
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
      fighter.root.add(mesh);
      return mesh;
    };
    const headZ = body.max.z * 0.7;
    const top = body.max.y;
    const crownRadius = height * 0.13;
    for (let point = 0; point < 5; point++) {
      const angle = (point / 5) * Math.PI * 2;
      const spike = piece(new ConeGeometry(height * 0.045, height * 0.2, 6), 0xffd23a);
      spike.position.set(Math.cos(angle) * crownRadius, top + height * 0.1, headZ + Math.sin(angle) * crownRadius);
    }
    const spikes = 5;
    for (let spikeNumber = 0; spikeNumber < spikes; spikeNumber++) {
      const along = spikeNumber / (spikes - 1);
      const spike = piece(new ConeGeometry(height * 0.06, height * (0.24 - along * 0.1), 6), accent);
      spike.position.set(0, top * 0.92 - along * top * 0.12, headZ * 0.7 + (body.min.z * 0.85 - headZ * 0.7) * along);
      spike.rotation.x = -0.5;
    }
    for (const side of [-1, 1]) {
      const plate = piece(new SphereGeometry(height * 0.17, 12, 8), armor);
      plate.scale.set(0.45, 0.85, 1.1);
      plate.position.set(side * body.max.x * 0.85, top * 0.62, headZ * 0.45);
    }
  }

  // Two glowing rings turning at the Apex animal's feet, a soft glow over its body, and sparks rising
  // around it, all in its type's color.
  function addApexAura(fighter: AnimalModel, type: BattleType, height: number): void {
    const color = new Color(TYPE_COLORS[type]);
    const bodyGlow = color.clone().multiplyScalar(0.25);
    apexGlow.set(fighter, bodyGlow);
    for (const material of fighter.materials) {
      material.emissive.copy(bodyGlow);
    }
    const glow = (geometry: RingGeometry | SphereGeometry, opacity: number) =>
      new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }));
    const width = Math.max(1, height * 0.9);
    const rings = [glow(new RingGeometry(width * 0.7, width * 0.85, 48), 0.8), glow(new RingGeometry(width * 0.95, width * 1.02, 48), 0.5)];
    rings.forEach((ring, index) => {
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05 + index * 0.02;
    });
    const sparks = Array.from({ length: 10 }, () => glow(new SphereGeometry(0.06, 8, 6), 0.9));
    const aura = new Group();
    aura.add(...rings, ...sparks);
    fighter.root.add(aura);
    let time = 0;
    updates.add((delta) => {
      if (aura.parent === null) {
        return true;
      }
      time += delta;
      rings[0].rotation.z = time * 1.5;
      rings[1].rotation.z = -time;
      sparks.forEach((spark, index) => {
        const angle = (index / sparks.length) * Math.PI * 2 + time;
        const rise = (time * 0.6 + index * 0.37) % 1;
        spark.position.set(Math.cos(angle) * width * 0.8, rise * height * 1.2, Math.sin(angle) * width * 0.8);
        (spark.material as MeshBasicMaterial).opacity = 0.9 * (1 - rise);
      });
      return false;
    });
  }

  // A burst of light, like an animal coming out of its ball.
  function lightBurst(at: Vector3, color = 0xffffff): Promise<void> {
    const sphere = new Mesh(new SphereGeometry(0.5, 20, 14), new MeshBasicMaterial({ color, transparent: true, blending: AdditiveBlending }));
    sphere.position.copy(at).setY(0.8);
    scene.add(sphere);
    return animate(0.5, (progress) => {
      sphere.scale.setScalar(0.3 + progress * 3.2);
      (sphere.material as MeshBasicMaterial).opacity = 1 - progress;
    }).then(() => {
      scene.remove(sphere);
      sphere.geometry.dispose();
    });
  }

  async function throwBall(side: SideName): Promise<void> {
    const ball = createIlliniBall();
    // About the size of a softball in the trainer's hand.
    ball.scale.setScalar(BALL_SIZE_METERS / (2 * BALL_RADIUS_METERS));
    const from = TRAINER_SPOTS[side].clone().setY(1.6);
    const to = SPOTS[side].clone().setY(0.5);
    scene.add(ball);
    await animate(0.55, (progress) => {
      ball.position.lerpVectors(from, to, progress);
      // The player's own throw arcs low, so it doesn't pass right in front of the camera.
      ball.position.y += Math.sin(progress * Math.PI) * (side === "player" ? 0.8 : 2.2);
      ball.rotation.x += 0.3;
    });
    scene.remove(ball);
  }

  async function sendOut(side: SideName, animal: BattleAnimal): Promise<void> {
    const loading = makeFighter(animal, side);
    const old = fighters[side];
    if (old !== undefined) {
      // The trainer calls the old animal back in a flash of red light.
      await animate(0.3, (progress) => old.root.scale.setScalar(1 - progress));
      scene.remove(old.root);
    }
    await throwBall(side);
    const fighter = await loading;
    fighter.root.scale.setScalar(0.01);
    scene.add(fighter.root);
    fighters[side] = fighter;
    void lightBurst(SPOTS[side]);
    await animate(0.45, (progress) => fighter.root.scale.setScalar(Math.max(0.01, easeOut(progress) * (1 + 0.15 * Math.sin(progress * Math.PI)))));
  }

  async function transform(side: SideName, battler: BattleAnimal): Promise<void> {
    const old = fighters[side];
    const loading = makeFighter(battler, side);
    const color = battler.apex ? Number.parseInt(TYPE_COLORS[battler.types[0]].slice(1), 16) : 0xffffff;
    isFocused = true;
    await moveCamera(SPOTS[side].clone().add(new Vector3(side === "player" ? -3 : 3, 2.2, side === "player" ? 3.5 : -3.5)), SPOTS[side].clone().setY(1), 0.5);
    if (old !== undefined) {
      // It glows brighter and brighter, pulsing.
      const white = new Color(0xffffff);
      await animate(1.1, (progress) => {
        for (const material of old.materials) {
          material.emissive.copy(white).multiplyScalar(progress);
        }
        old.root.scale.setScalar(1 + Math.sin(progress * Math.PI * 6) * 0.06 * progress);
      });
    }
    const fresh = await loading;
    if (old !== undefined) {
      scene.remove(old.root);
      old.dispose();
    }
    scene.add(fresh.root);
    fighters[side] = fresh;
    tools.flashScreen(color, 0.6);
    shake = 0.5;
    void lightBurst(SPOTS[side], color);
    await animate(0.5, (progress) => fresh.root.scale.setScalar(0.85 + 0.15 * easeOut(progress) + 0.1 * Math.sin(progress * Math.PI)));
    await wait(400);
    isFocused = false;
    await moveCamera(HOME_CAMERA, HOME_TARGET, 0.5);
  }

  async function scenery(side: SideName, kind: "crash" | "cover" | "blocked", objectNumber = 0): Promise<void> {
    if (battleground === undefined) {
      return;
    }
    const spot = SPOTS[side];
    const toward = SPOTS[side === "player" ? "bot" : "player"].clone().sub(spot).normalize();
    if (kind === "blocked") {
      // The fallen object takes the hit and breaks apart.
      const piece = cover[side];
      if (piece === undefined) {
        return;
      }
      delete cover[side];
      shake = 0.4;
      void lightBurst(piece.position.clone(), 0xffffff);
      const startScale = piece.scale.x;
      await animate(0.5, (progress) => piece.scale.setScalar(Math.max(0.01, startScale * (1 - easeOut(progress)))));
      scene.remove(piece);
      return;
    }
    const object = objects[side][objectNumber];
    if (object === undefined) {
      return;
    }
    // The stray attack strikes it: a flash where it hits, and it shudders.
    const struckAt = object.position.clone().setY(2.5);
    void lightBurst(struckAt, 0xffd23a);
    shake = 0.3;
    const base = object.position.clone();
    await animate(0.35, (progress) => object.position.copy(base).add(new Vector3(Math.sin(progress * Math.PI * 10) * 0.12 * (1 - progress), 0, 0)));
    object.position.copy(base);
    // Then it topples: onto the animal, or across the ground just in front of it.
    const fallsToward = kind === "crash" ? spot.clone() : spot.clone().addScaledVector(toward, 1.8);
    object.lookAt(fallsToward.x, base.y, fallsToward.z);
    const upright = object.quaternion.clone();
    await animate(0.55, (progress) => {
      object.quaternion.copy(upright);
      object.rotateX(easeIn(progress) * (Math.PI / 2 - 0.08));
    });
    shake = kind === "crash" ? 0.7 : 0.4;
    void lightBurst(fallsToward.clone(), 0xffffff);
    if (kind === "cover") {
      cover[side] = object;
      return;
    }
    // A crashed object rolls off and fades away, so it doesn't cover the animal.
    await wait(300);
    const meshes: Mesh[] = [];
    object.traverse((child) => {
      if ((child as Mesh).isMesh) {
        meshes.push(child as Mesh);
      }
    });
    const materials = meshes.map((mesh) => mesh.material as MeshBasicMaterial);
    materials.forEach((material) => (material.transparent = true));
    await animate(0.5, (progress) => materials.forEach((material) => (material.opacity = 1 - progress)));
    scene.remove(object);
  }

  const tools: StageTools = {
    scene,
    animate,
    moveCamera,
    shake: (amount) => {
      shake = Math.max(shake, amount);
    },
    flashScreen(color, strength) {
      tint.style.background = `#${color.toString(16).padStart(6, "0")}`;
      tint.style.transition = "none";
      tint.style.opacity = String(strength);
      requestAnimationFrame(() => {
        tint.style.transition = "opacity 0.35s ease-out";
        tint.style.opacity = "0";
      });
    },
    fighter: (side) => fighters[side],
    restingGlow: (fighter) => (fighter === undefined ? new Color(0x000000) : (apexGlow.get(fighter)?.clone() ?? new Color(0x000000))),
    home: (side) => SPOTS[side].clone(),
    homeCamera: HOME_CAMERA,
  };

  // The move, acted out up to the moment it lands.
  async function attack(side: SideName, moveType: BattleType, moveName: string, power: number, byApex = false): Promise<void> {
    isFocused = true;
    await performMove(tools, side, moveName, moveType, power, byApex);
  }

  // A number (and how effective the move was) that pops up over an animal and floats away.
  function popUpDamage(fighter: AnimalModel, damage: number, multiplier: number): void {
    const top = new Box3().setFromObject(fighter.root).max.y;
    const spot = fighter.root.position.clone().setY(top + 0.3).project(camera);
    const label = document.createElement("div");
    label.className = `battle-damage${multiplier >= 2 ? " is-super" : multiplier < 1 ? " is-weak" : ""}`;
    label.textContent = `-${damage}`;
    if (multiplier >= 2 || multiplier < 1) {
      const note = document.createElement("span");
      note.textContent = multiplier >= 2 ? "Super effective!" : "Not very effective";
      label.append(note);
    }
    label.style.left = `${((spot.x + 1) / 2) * 100}%`;
    label.style.top = `${((1 - spot.y) / 2) * 100}%`;
    container.append(label);
    label.addEventListener("animationend", () => label.remove());
  }

  // A ring of light that bursts out where a blow lands.
  function impactBurst(at: Vector3, color: Color, size: number): void {
    const ring = new Mesh(new RingGeometry(0.55, 0.8, 40), new MeshBasicMaterial({ color, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    ring.position.copy(at);
    ring.lookAt(camera.position);
    scene.add(ring);
    void animate(0.35, (progress) => {
      ring.scale.setScalar(0.3 + easeOut(progress) * size);
      (ring.material as MeshBasicMaterial).opacity = 1 - progress;
      if (progress >= 1) {
        scene.remove(ring);
        ring.geometry.dispose();
        (ring.material as MeshBasicMaterial).dispose();
      }
    });
  }

  async function hit(side: SideName, multiplier: number, damage?: number): Promise<void> {
    const fighter = fighters[side];
    if (fighter === undefined) {
      return;
    }
    // Hit-stop: everything freezes for a beat as the blow connects, longer for a super-effective one.
    timeScale = 0.02;
    const middle = fighter.root.position.clone().setY(new Box3().setFromObject(fighter.root).getCenter(new Vector3()).y);
    impactBurst(middle, multiplier >= 2 ? new Color(0xffb020) : new Color(0xffffff), multiplier >= 2 ? 4 : 2.6);
    if (damage !== undefined && damage > 0) {
      popUpDamage(fighter, damage, multiplier);
    }
    await wait(multiplier >= 2 ? 170 : 100);
    timeScale = 1;
    shake = multiplier >= 2 ? 0.9 : 0.4;
    const away = SPOTS[side].clone().sub(SPOTS[side === "player" ? "bot" : "player"]).normalize();
    const home = SPOTS[side].clone();
    const red = new Color(0xff2a2a);
    fighter.play("hit");
    // The attacker heads back to its spot while this one reels.
    const attackerReturns = returnHome(tools, side === "player" ? "bot" : "player");
    await animate(0.45, (progress) => {
      fighter.root.position.copy(home).addScaledVector(away, Math.sin(progress * Math.PI) * 0.6);
      const flash = Math.sin(progress * Math.PI * 4) > 0 ? 1 : 0;
      const base = apexGlow.get(fighter) ?? new Color(0x000000);
      for (const material of fighter.materials) {
        material.emissive.copy(red).multiplyScalar(flash * 0.7 * (1 - progress)).add(base);
      }
    });
    await attackerReturns;
    isFocused = false;
    await moveCamera(HOME_CAMERA, HOME_TARGET, 0.5);
  }

  async function dodge(side: SideName): Promise<void> {
    const fighter = fighters[side];
    if (fighter === undefined) {
      return;
    }
    const home = SPOTS[side].clone();
    const attackerReturns = returnHome(tools, side === "player" ? "bot" : "player");
    await animate(0.4, (progress) => {
      fighter.root.position.copy(home).add(new Vector3(Math.sin(progress * Math.PI) * 1.2, 0, Math.sin(progress * Math.PI) * -1.2));
    });
    await attackerReturns;
    isFocused = false;
    await moveCamera(HOME_CAMERA, HOME_TARGET, 0.5);
  }

  async function faint(side: SideName): Promise<void> {
    const fighter = fighters[side];
    if (fighter === undefined) {
      return;
    }
    // Slow motion, with the camera pushing in on the falling animal.
    const SLOW = 0.4;
    const toward = SPOTS[side].clone();
    const closeIn = camera.position.clone().lerp(toward, 0.45).setY(Math.max(1.6, camera.position.y * 0.6));
    timeScale = SLOW;
    isFocused = true;
    const pushIn = moveCamera(closeIn, toward.clone().setY(0.6), 0.5);
    if (fighter.has("death")) {
      await wait((Math.min(fighter.play("death"), 1.6) * 1000) / SLOW);
    } else {
      await animate(0.7, (progress) => {
        fighter.root.rotation.z = easeOut(progress) * (Math.PI / 2);
        fighter.root.position.y = -progress * 0.2;
      });
    }
    await pushIn;
    timeScale = 1;
    for (const material of fighter.materials) {
      material.transparent = true;
    }
    await animate(0.5, (progress) => {
      for (const material of fighter.materials) {
        material.opacity = 1 - progress;
      }
    });
    scene.remove(fighter.root);
    fighter.dispose();
    delete fighters[side];
    isFocused = false;
    await moveCamera(HOME_CAMERA, HOME_TARGET, 0.5);
  }

  return {
    async open(playerAnimal, botAnimal) {
      void placeTrainer("player", looks.player);
      void placeTrainer("bot", looks.bot);
      if (looks.botPartner !== undefined) {
        void placeTrainer("bot", looks.botPartner, true);
      }
      // Sweep in from high above the field.
      camera.position.set(0, 18, 22);
      cameraTarget.set(0, 0, 0);
      isFocused = true;
      await moveCamera(HOME_CAMERA, HOME_TARGET, 1.2);
      isFocused = false;
      await Promise.all([sendOut("player", playerAnimal), sendOut("bot", botAnimal)]);
    },
    scenery,
    setLooking(nowLooking) {
      isLooking = nowLooking;
      if (!nowLooking) {
        // Back the short way, even after several turns around.
        lookAngle = shortestTurn(lookAngle);
      }
    },
    sendOut,
    transform,
    attack,
    hit,
    dodge,
    faint,
    dispose() {
      running = false;
      window.removeEventListener("resize", resize);
      renderer.dispose();
      canvas.remove();
      tint.remove();
    },
  };
}
