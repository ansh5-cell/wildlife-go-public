// Animated 3D animals, shared by the campus and battles. Each animal gets its model from animalLooks,
// painted in its own colors and sized like the real animal (bigger than life, so small ones stay
// visible), with animations played by what they mean: idle, walk, run, attack, hit, and death.
import {
  type AnimationAction,
  AnimationMixer,
  Box3,
  Color,
  Group,
  LoopOnce,
  LoopRepeat,
  type Material,
  type Mesh,
  MeshToonMaterial,
  type Object3D,
  Vector3,
} from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { type AnimalLook, lookFor, type ModelName } from "./animalLooks";
import { addOutlines, matchOutlines, OUTLINE_SHARE, toonGradient } from "./cartoonLook";
import { typesOf } from "./battleData";
import type { Stage } from "./growth";
import { loadSpecies, speciesBody, speciesModelFor } from "./speciesModels";
import { dressForStage } from "./stageLook";

export type AnimalAction = "idle" | "walk" | "run" | "attack" | "hit" | "death";

interface ModelInfo {
  file: string;
  // Clip names for each action; missing ones are acted out by moving the whole animal.
  clips: Partial<Record<AnimalAction, string>>;
  // Which materials take the animal's body, light, and dark colors.
  main: string[];
  light: string[];
  dark: string[];
  horns?: string[];
  // Turns the model to face forward (+z).
  turn: number;
}

const HOOVED_CLIPS = { idle: "Idle", walk: "Walk", run: "Gallop", attack: "Attack_Headbutt", hit: "Idle_HitReact1", death: "Death" };
const PAW_CLIPS = { idle: "Idle", walk: "Walk", run: "Gallop", attack: "Attack", hit: "Idle_HitReact1", death: "Death" };
const GLTF_COLORS = { main: ["Main"], light: ["Main_Light"], dark: ["Main_Dark", "Black", "Nose", "Hair"] };

const MODELS: Record<ModelName, ModelInfo> = {
  Fox: { file: "Fox.glb", clips: PAW_CLIPS, ...GLTF_COLORS, turn: 0 },
  Wolf: { file: "Wolf.glb", clips: PAW_CLIPS, ...GLTF_COLORS, turn: 0 },
  Shiba: { file: "Shiba.glb", clips: PAW_CLIPS, ...GLTF_COLORS, turn: 0 },
  Deer: { file: "Deer.glb", clips: HOOVED_CLIPS, ...GLTF_COLORS, turn: 0 },
  Stag: { file: "Stag.glb", clips: HOOVED_CLIPS, main: ["Material"], light: ["Material.003"], dark: ["Material.010"], turn: 0 },
  Alpaca: { file: "Alpaca.glb", clips: HOOVED_CLIPS, ...GLTF_COLORS, turn: 0 },
  Bull: { file: "Bull.glb", clips: HOOVED_CLIPS, ...GLTF_COLORS, horns: ["Horns"], turn: 0 },
  Donkey: { file: "Donkey.glb", clips: HOOVED_CLIPS, ...GLTF_COLORS, turn: 0 },
  Cat: { file: "Cat.fbx", clips: { idle: "Idle", walk: "Walking", run: "Walking" }, main: ["Grey"], light: ["White"], dark: [], turn: -Math.PI / 2 },
  Zebra: { file: "Zebra.fbx", clips: { idle: "Idle", walk: "Walk", run: "Run", attack: "Jump", death: "Death" }, main: [], light: [], dark: [], turn: 0 },
  Pig: { file: "Pig.fbx", clips: { idle: "Idle", walk: "Jump", run: "Jump", attack: "Jump" }, main: ["Material.003"], light: [], dark: ["Material"], turn: 0 },
  Pug: { file: "Pug.fbx", clips: { idle: "Idle", walk: "Jump", run: "Jump", attack: "Jump" }, main: ["Beige"], light: [], dark: ["Brown"], turn: 0 },
  Eagle: { file: "Eagle.fbx", clips: { idle: "Flying", walk: "Flying", run: "Flying" }, main: ["Wings"], light: ["Head"], dark: ["Beak", "Claws"], turn: 0 },
  Piranha: { file: "Piranha.fbx", clips: { idle: "Swimming", walk: "Swimming", run: "Swimming", attack: "Bite" }, main: ["Brown"], light: ["LightYellow"], dark: [], turn: 0 },
};

// Birds fly and fish swim a little above the ground, and birds spread wide enough to see.
const HOVER_METERS: Partial<Record<ModelName, number>> = { Eagle: 1.0, Piranha: 0.5 };
const WIDER: Partial<Record<ModelName, number>> = { Eagle: 1.6 };

interface LoadedModel {
  scene: Object3D;
  clips: Map<string, import("three").AnimationClip>;
  height: number;
}

const loads = new Map<ModelName, Promise<LoadedModel>>();

function load(model: ModelName): Promise<LoadedModel> {
  let loading = loads.get(model);
  if (loading === undefined) {
    const url = `${import.meta.env.BASE_URL}models/animals/${MODELS[model].file}`;
    loading = (
      url.endsWith(".fbx")
        ? new FBXLoader().loadAsync(url).then((group) => ({ scene: group as Object3D, animations: group.animations }))
        : new GLTFLoader().loadAsync(url).then((gltf) => ({ scene: gltf.scene as Object3D, animations: gltf.animations }))
    ).then(({ scene, animations }) => {
      scene.updateMatrixWorld(true);
      return {
        scene,
        clips: new Map(animations.map((clip) => [clip.name.replace(/^.*\|/, ""), clip])),
        height: new Box3().setFromObject(scene).getSize(new Vector3()).y,
      };
    });
    // A failed download can be tried again later.
    loading.catch(() => loads.delete(model));
    loads.set(model, loading);
  }
  return loading;
}

// Starts downloading models ahead of time, so animals appear quickly.
export function preloadAnimalModels(animals: { name: string; animalGroup: string }[]): void {
  for (const animal of animals) {
    const species = speciesModelFor(animal.name);
    void (species === null ? load(lookFor(animal).model) : loadSpecies(species)).catch(() => {});
  }
}

export interface AnimalModel {
  // Faces +z with its feet at y = 0.
  root: Group;
  look: AnimalLook;
  // How tall it's drawn, in meters (before any outside scaling).
  heightMeters: number;
  // Plays an action: looping for idle, walk, and run; once for the rest. Resolves to how long it
  // lasts in seconds, or 0 if this model has no clip for it.
  play(action: AnimalAction): number;
  has(action: AnimalAction): boolean;
  update(seconds: number): void;
  // Every material, for flashing red when hit or fading out.
  materials: MeshToonMaterial[];
  dispose(): void;
}

function paint(material: MeshToonMaterial, name: string, info: ModelInfo, look: AnimalLook): void {
  const [main, light, dark] = look.colors;
  if (info.main.includes(name) || (!look.hasHorns && info.horns?.includes(name))) {
    material.color.set(main);
  } else if (info.light.includes(name)) {
    material.color.set(light);
  } else if (info.dark.includes(name)) {
    material.color.set(dark);
  }
}

// The animal drawn at displayHeight meters tall (its body; birds and fish also hover), looking its age:
// each stage has its own design in its type colors (see stageLook.ts).
export async function createAnimalModel(animal: { name: string; animalGroup: string }, displayHeight: number, stage: Stage = "adult"): Promise<AnimalModel> {
  const look = lookFor(animal);
  // The real species' own model, where there is one.
  const species = speciesModelFor(animal.name);
  if (species !== null) {
    try {
      const body = speciesBody(species, await loadSpecies(species), displayHeight, stage, typesOf(animal));
      body.play("idle");
      return { ...body, look, heightMeters: displayHeight };
    } catch {
      // Without its own model, the animal falls back to the closest animated one.
    }
  }
  const info = MODELS[look.model];
  const loaded = await load(look.model);
  const body = cloneSkinned(loaded.scene);
  body.position.set(0, 0, 0);
  const scale = displayHeight / Math.max(loaded.height, 0.0001);
  body.scale.set(scale * (WIDER[look.model] ?? 1), scale * look.squash * (WIDER[look.model] ?? 1), scale * (WIDER[look.model] ?? 1));
  body.rotation.set(0, info.turn, 0);
  body.position.y = HOVER_METERS[look.model] ?? 0;

  // Every animal gets its own cartoon-shaded materials in its own colors.
  const materials: MeshToonMaterial[] = [];
  body.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) {
      return;
    }
    mesh.frustumCulled = false;
    const own = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((original: Material) => {
      const source = original as Material & { color?: Color; map?: MeshToonMaterial["map"]; vertexColors?: boolean };
      const material = new MeshToonMaterial({
        color: source.color?.clone() ?? new Color(0xffffff),
        map: source.map ?? null,
        vertexColors: source.vertexColors ?? false,
        gradientMap: toonGradient(),
      });
      paint(material, original.name, info, look);
      materials.push(material);
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? own : own[0];
  });

  const root = new Group();
  root.add(body);
  const stageGeometry = dressForStage(root, materials, stage, typesOf(animal));
  const outlines = addOutlines(root, displayHeight * OUTLINE_SHARE, (mesh) => mesh.userData.noOutline === true);
  const mixer = new AnimationMixer(body);
  const actions = new Map<AnimalAction, AnimationAction>();
  for (const [action, clipName] of Object.entries(info.clips) as [AnimalAction, string][]) {
    const clip = loaded.clips.get(clipName);
    if (clip !== undefined) {
      actions.set(action, mixer.clipAction(clip));
    }
  }
  let current: AnimationAction | null = null;

  function play(action: AnimalAction): number {
    const next = actions.get(action);
    if (next === undefined) {
      return 0;
    }
    const isLooping = action === "idle" || action === "walk" || action === "run";
    if (next === current && isLooping) {
      return next.getClip().duration;
    }
    next.reset();
    next.setLoop(isLooping ? LoopRepeat : LoopOnce, isLooping ? Infinity : 1);
    next.clampWhenFinished = action === "death";
    next.play();
    if (current !== null && current !== next) {
      next.crossFadeFrom(current, 0.2, false);
    }
    current = next;
    // One-off actions settle back into idle, except death.
    if (!isLooping && action !== "death") {
      const finished = (event: { action: AnimationAction }) => {
        if (event.action === next) {
          mixer.removeEventListener("finished", finished);
          if (current === next) {
            play("idle");
          }
        }
      };
      mixer.addEventListener("finished", finished);
    }
    return next.getClip().duration;
  }

  play("idle");
  // Start each animal at a different point in its idle, so a group doesn't move in step.
  mixer.update(Math.random() * 2);

  return {
    root,
    look,
    heightMeters: displayHeight,
    play,
    has: (action) => actions.has(action),
    update: (seconds) => {
      mixer.update(seconds);
      matchOutlines(outlines, materials[0]);
    },
    materials,
    dispose() {
      mixer.stopAllAction();
      for (const material of [...materials, ...outlines]) {
        material.dispose();
      }
      stageGeometry.forEach((geometry) => geometry.dispose());
    },
  };
}
