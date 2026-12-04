// Models of each real species, from Poly Pizza (most CC-BY, credited on each animal's card). Most don't
// come with animations, so they're moved as a whole: breathing while idle, bounding when running,
// swimming side to side, hovering and banking in flight, lunging to attack, flinching when hit, and
// rolling over when they faint. Models that do come with animations play those instead.
import { type AnimationAction, AnimationMixer, Box3, type Color, Group, LoopOnce, LoopRepeat, type Mesh, MeshToonMaterial, type Material, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { AnimalAction } from "./animalModels";
import { addOutlines, matchOutlines, OUTLINE_SHARE, toonGradient } from "./cartoonLook";
import type { BattleType } from "./battleData";
import type { Stage } from "./growth";
import SPECIES_MODELS from "./speciesModels.json";
import { dressForStage } from "./stageLook";

export type Motion = "walk" | "hop" | "fly" | "swim" | "slither";

export interface SpeciesModel {
  file: string;
  // Turns the model to face forward (+z), in degrees.
  yaw: number;
  motion: Motion;
  // For a close relative's model standing in for this species: the species' own color, painted over
  // the model while keeping its light and dark parts.
  tint?: string;
  // Keeps the model's printed pattern under the new color, like a lemur's ringed tail.
  keepPattern?: boolean;
  // Credit for the model.
  title: string;
  author: string;
  license: string;
  url: string;
}

export function speciesModelFor(name: string): SpeciesModel | null {
  return (SPECIES_MODELS as Record<string, SpeciesModel>)[name] ?? null;
}

interface LoadedSpecies {
  scene: Object3D;
  clips: Map<string, import("three").AnimationClip>;
  box: Box3;
}

const loads = new Map<string, Promise<LoadedSpecies>>();

export function loadSpecies(model: SpeciesModel): Promise<LoadedSpecies> {
  let loading = loads.get(model.file);
  if (loading === undefined) {
    // The models are compressed to download quickly, and unpacked here.
    loading = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/species/${model.file}`).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      return {
        scene: gltf.scene,
        clips: new Map(gltf.animations.map((clip) => [clip.name.replace(/^.*\|/, "").toLowerCase(), clip])),
        box: new Box3().setFromObject(gltf.scene),
      };
    });
    // A failed download can be tried again later.
    loading.catch(() => loads.delete(model.file));
    loads.set(model.file, loading);
  }
  return loading;
}

// How long each one-off move takes, in seconds.
const ONE_OFF_SECONDS: Partial<Record<AnimalAction, number>> = { attack: 0.6, hit: 0.45, death: 1.1 };
// Clip names that models with animations commonly use for each action.
const CLIP_NAMES: Record<AnimalAction, string[]> = {
  idle: ["idle", "idle_2", "eating"],
  walk: ["walk", "walking", "run", "swim", "swimming", "fly", "flying"],
  run: ["gallop", "run", "running", "walk", "walking", "swim", "swimming", "fly", "flying"],
  attack: ["attack", "attack_headbutt", "bite", "jump"],
  hit: ["idle_hitreact1", "hitreact", "hit"],
  death: ["death", "die", "dead"],
};
// Birds fly and sea animals swim this high above the ground, as a share of their height.
const HOVER_SHARE: Partial<Record<Motion, number>> = { fly: 0.8, swim: 0.35 };

const brightness = (color: Color) => color.r * 0.3 + color.g * 0.59 + color.b * 0.11;

// Paints every material in one color, each as much lighter or darker than the model's average as it
// was before, so markings like a mask or stripes still show.
function repaint(materials: MeshToonMaterial[], tint: string, keepPattern: boolean): void {
  const average = materials.reduce((sum, material) => sum + brightness(material.color), 0) / Math.max(materials.length, 1);
  for (const material of materials) {
    const share = brightness(material.color) / Math.max(average, 0.001);
    material.color.set(tint).multiplyScalar(Math.min(1.5, Math.max(0.15, share)));
    // A printed pattern usually belongs to the other species, so it goes.
    if (!keepPattern) {
      material.map = null;
    }
  }
}

export interface SpeciesBody {
  // Holds the posed model; the caller places and turns it.
  root: Group;
  materials: MeshToonMaterial[];
  play(action: AnimalAction): number;
  has(action: AnimalAction): boolean;
  update(seconds: number): void;
  dispose(): void;
}

// The species' model, drawn displayHeight meters tall, facing +z with its feet (or belly) at y = 0.
export function speciesBody(model: SpeciesModel, loaded: LoadedSpecies, displayHeight: number, stage: Stage = "adult", types: readonly BattleType[] = []): SpeciesBody {
  const body = cloneSkinned(loaded.scene);
  const size = loaded.box.getSize(new Vector3());
  const center = loaded.box.getCenter(new Vector3());
  // Sized by height, but long, low animals (otters, snakes, crocodiles) by part of their length, so
  // they don't stretch across the map.
  const scale = displayHeight / Math.max(size.y, Math.max(size.x, size.z) * 0.45, 0.0001);
  // Center the model over its feet, then size and turn it.
  const centered = new Group();
  body.position.set(-center.x, -loaded.box.min.y, -center.z);
  centered.add(body);
  centered.scale.setScalar(scale);
  centered.rotation.y = (model.yaw * Math.PI) / 180;
  // The pose group is what moves: bobbing, tilting, and rolling over.
  const pose = new Group();
  pose.add(centered);
  const hover = (HOVER_SHARE[model.motion] ?? 0) * displayHeight;
  pose.position.y = hover;
  const root = new Group();
  root.add(pose);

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
        color: source.color?.clone(),
        map: source.map ?? null,
        vertexColors: source.vertexColors ?? false,
        side: original.side,
        gradientMap: toonGradient(),
      });
      materials.push(material);
      return material;
    });
    mesh.material = Array.isArray(mesh.material) ? own : own[0];
  });

  if (model.tint !== undefined) {
    repaint(materials, model.tint, model.keepPattern ?? false);
  }
  const stageGeometry = dressForStage(root, materials, stage, types);
  const outlines = addOutlines(root, displayHeight * OUTLINE_SHARE, (mesh) => mesh.userData.noOutline === true);

  // The model's own animations, where it has them.
  const mixer = new AnimationMixer(body);
  const clips = new Map<AnimalAction, AnimationAction>();
  for (const [action, names] of Object.entries(CLIP_NAMES) as [AnimalAction, string[]][]) {
    const clip = names.map((name) => loaded.clips.get(name)).find((each) => each !== undefined);
    if (clip !== undefined) {
      clips.set(action, mixer.clipAction(clip));
    }
  }

  let action: AnimalAction = "idle";
  let actionSeconds = 0;
  let clock = Math.random() * 10;
  let playing: AnimationAction | null = null;

  function play(next: AnimalAction): number {
    const isLooping = next === "idle" || next === "walk" || next === "run";
    if (next === action && isLooping) {
      return 0;
    }
    action = next;
    actionSeconds = 0;
    const clip = clips.get(next);
    if (clip !== undefined) {
      clip.reset().setLoop(isLooping ? LoopRepeat : LoopOnce, isLooping ? Infinity : 1);
      clip.clampWhenFinished = next === "death";
      clip.play();
      if (playing !== null && playing !== clip) {
        clip.crossFadeFrom(playing, 0.2, false);
      }
      playing = clip;
    }
    return isLooping ? 0 : (ONE_OFF_SECONDS[next] ?? 0.5);
  }

  // Moves the whole model for each action, on top of any animation of its own.
  function applyPose(seconds: number): void {
    clock += seconds;
    actionSeconds += seconds;
    const h = displayHeight;
    const flies = model.motion === "fly";
    const swims = model.motion === "swim" || model.motion === "slither";
    pose.position.set(0, hover, 0);
    pose.rotation.set(0, 0, 0);
    pose.scale.set(1, 1, 1);
    const fast = action === "run" ? 1.8 : 1;
    if (action === "idle") {
      // Breathing, or hovering and drifting, and now and then glancing one way, then the other, and
      // dipping its head to sniff.
      pose.scale.y = 1 + 0.025 * Math.sin(clock * 2.6);
      if (!swims) {
        pose.rotation.y = Math.tanh(3 * Math.sin(clock * 0.45)) * 0.3;
        pose.rotation.x = Math.max(0, Math.sin(clock * 0.7)) ** 8 * 0.14;
      }
      if (flies) {
        pose.position.y += Math.sin(clock * 2) * 0.08 * h;
        pose.rotation.z = Math.sin(clock * 1.3) * 0.08;
      }
      if (swims) {
        pose.rotation.y = Math.sin(clock * 2.2) * 0.12;
      }
    } else if (action === "walk" || action === "run") {
      const step = clock * 5 * fast;
      if (swims) {
        pose.rotation.y = Math.sin(step) * 0.3;
      } else if (flies) {
        pose.position.y += Math.sin(step * 0.6) * 0.15 * h;
        pose.rotation.z = Math.sin(step * 0.3) * 0.25;
        pose.rotation.x = 0.15;
      } else {
        // Bounding along, rocking forward and back.
        const bounce = model.motion === "hop" ? 0.35 : 0.1;
        pose.position.y += Math.abs(Math.sin(step)) * bounce * h;
        pose.rotation.x = Math.sin(step * 2) * 0.12;
      }
    } else if (action === "attack") {
      // Rear back, then snap forward.
      const progress = Math.min(1, actionSeconds / (ONE_OFF_SECONDS.attack ?? 0.6));
      pose.rotation.x = progress < 0.4 ? -0.5 * (progress / 0.4) : -0.5 + 0.9 * Math.sin(((progress - 0.4) / 0.6) * Math.PI);
      pose.position.y += Math.sin(progress * Math.PI) * 0.15 * h;
      if (progress >= 1) {
        play("idle");
      }
    } else if (action === "hit") {
      const progress = Math.min(1, actionSeconds / (ONE_OFF_SECONDS.hit ?? 0.45));
      pose.rotation.z = Math.sin(progress * Math.PI * 4) * 0.25 * (1 - progress);
      pose.rotation.x = -Math.sin(progress * Math.PI) * 0.25;
      if (progress >= 1) {
        play("idle");
      }
    } else if (action === "death") {
      // Roll onto its side and settle (birds and fish drop to the ground first).
      const progress = Math.min(1, actionSeconds / (ONE_OFF_SECONDS.death ?? 1.1));
      const eased = 1 - (1 - progress) ** 3;
      pose.rotation.z = eased * (Math.PI / 2);
      pose.position.y = hover * (1 - eased) + eased * 0.25 * h;
    }
  }

  return {
    root,
    materials,
    play,
    // Every action is acted out, with or without a clip.
    has: () => true,
    update(seconds) {
      mixer.update(seconds);
      applyPose(seconds);
      matchOutlines(outlines, materials[0]);
    },
    dispose() {
      mixer.stopAllAction();
      for (const material of [...materials, ...outlines]) {
        material.dispose();
      }
      stageGeometry.forEach((geometry) => geometry.dispose());
    },
  };
}
