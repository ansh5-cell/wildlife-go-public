// Cutscenes: the story acted out. A cutscene is a list of shots; each shot is one line of the story,
// spoken aloud in the speaker's voice, on its own set (a chemistry lab, a frozen field, a theater
// stage...), with the characters and animals acting it out (walking, running, gesturing), effects (fire,
// rain, snow, lightning...), and a moving camera. Letterbox bars, subtitles, and a fade between shots
// make it feel like a film. Tap to go to the next shot, Skip to end it, and the speaker button mutes
// voices.
import { AnimationMixer, DirectionalLight, type Group, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import { type Animal, ANIMALS } from "./animals";
import { type CharacterLook, dressPerson } from "./characterLook";
import { buildSet, type Effect, type SetId, startEffects } from "./cutsceneSets";
import { findAction, loadHumanModel, personFromModel } from "./explorer3d";
import { applyGesture, type Gesture } from "./gestures";
import { areVoicesMuted, readingSeconds, setVoicesMuted, speak, stopSpeaking, type VoiceProfile } from "./voice";

export type Motion = "Idle" | "Walk" | "Run" | "Jump" | "Punch" | "Working" | "Death";

export type CastMember =
  | { kind: "person"; name: string; look: CharacterLook; voice: VoiceProfile }
  | { kind: "animal"; animal: string; height: number };

export interface Actor {
  // Who, from the cast.
  id: string;
  // Where they stand at the start of the shot, and (to walk or run) at the end, as [x, z] in meters.
  at: [number, number];
  to?: [number, number];
  // The way they face, in degrees (0 faces the camera's usual side, +z), or toward another actor.
  facing?: number;
  faceToward?: string;
  // A person's motion and gesture, or an animal's action.
  motion?: Motion;
  gesture?: Gesture;
  animalAction?: "idle" | "walk" | "run" | "attack" | "hit";
  // Lifted off the ground (meters), for climbing, floating, or hiding underwater (negative).
  y?: number;
  // Hidden for the shot (to bring someone on later).
  hidden?: boolean;
}

export interface Shot {
  set: SetId;
  // What's said, and by whom (from the cast). A shot with no line lasts `seconds`.
  speaker?: string;
  line?: string;
  seconds?: number;
  actors: Actor[];
  // The camera moves from `from` to `to` during the shot, looking at `look` (then `lookTo`).
  camera: { from: [number, number, number]; to?: [number, number, number]; look: [number, number, number]; lookTo?: [number, number, number] };
  effects?: Effect[];
}

export interface Cutscene {
  cast: Record<string, CastMember>;
  shots: Shot[];
}

// The camera's view (degrees, top to bottom), and the narrowest screen shape it keeps the whole width of.
const FOV = 40;
const FRAMED_ASPECT = 0.8;
const FADE_MS = 300;
const SHORTEST_SHOT_SECONDS = 2;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const smooth = (t: number) => t * t * (3 - 2 * t);

interface Performer {
  root: Group;
  update(seconds: number, time: number): void;
  setAction(actor: Actor): void;
  dispose(): void;
}

async function personPerformer(look: CharacterLook): Promise<Performer> {
  const person = personFromModel(await loadHumanModel());
  dressPerson(person, look);
  person.scale.multiplyScalar(look.height);
  const mixer = new AnimationMixer(person);
  let current: ReturnType<typeof findAction> | null = null;
  let gesture: Gesture = "none";
  let gestureWeight = 0;
  return {
    root: person,
    setAction(actor) {
      const next = findAction(mixer, person, actor.motion ?? "Idle");
      if (next !== current) {
        next.reset().play();
        current?.crossFadeTo(next, 0.25, false);
        current = next;
      }
      gesture = actor.gesture ?? "none";
      gestureWeight = 0;
    },
    update(seconds, time) {
      mixer.update(seconds);
      gestureWeight = Math.min(1, gestureWeight + seconds * 4);
      applyGesture(person, gesture, time, gestureWeight);
    },
    dispose() {
      mixer.stopAllAction();
    },
  };
}

async function animalPerformer(name: string, height: number): Promise<Performer> {
  const animal: Animal = ANIMALS.find((each) => each.name === name) ?? ANIMALS[0];
  const model: AnimalModel = await createAnimalModel(animal, height);
  return {
    root: model.root as Group,
    setAction(actor) {
      model.play(actor.animalAction ?? (actor.to === undefined ? "idle" : "run"));
    },
    update(seconds) {
      model.update(seconds);
    },
    dispose() {
      model.dispose();
    },
  };
}

// Plays a cutscene. Resolves when it ends (or is skipped).
export async function playCutscene(cutscene: Cutscene): Promise<void> {
  const overlay = element("section", "cutscene");
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Story scene");
  const canvas = element("canvas", "cutscene-canvas");
  const fade = element("div", "cutscene-fade");
  const subtitle = element("div", "cutscene-subtitle");
  const speakerName = element("span", "cutscene-speaker");
  const words = element("p", "cutscene-words");
  subtitle.append(speakerName, words);
  const controls = element("div", "cutscene-controls");
  const mute = element("button", "cutscene-button");
  mute.type = "button";
  const showMute = () => {
    mute.textContent = areVoicesMuted() ? "🔇 Voices off" : "🔊 Voices on";
  };
  showMute();
  const skip = element("button", "cutscene-button", "Skip ⏭");
  skip.type = "button";
  controls.append(mute, skip);
  const loading = element("p", "cutscene-loading", "Loading the scene…");
  overlay.append(canvas, element("div", "cutscene-bar is-top"), element("div", "cutscene-bar is-bottom"), subtitle, controls, fade, loading);
  document.body.append(overlay);
  fade.classList.add("is-black");

  let renderer: WebGLRenderer | null = null;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  } catch {
    renderer = null;
  }

  // Everyone in the cast, loaded before the first shot.
  const performers = new Map<string, Performer>();
  await Promise.all(
    Object.entries(cutscene.cast).map(async ([id, member]) => {
      try {
        performers.set(id, member.kind === "person" ? await personPerformer(member.look) : await animalPerformer(member.animal, member.height));
      } catch {
        // Someone who can't load just isn't in the scene.
      }
    }),
  );
  loading.remove();

  let isSkipped = false;
  let advance: () => void = () => {};
  skip.addEventListener("click", (event) => {
    event.stopPropagation();
    isSkipped = true;
    stopSpeaking();
    advance();
  });
  mute.addEventListener("click", (event) => {
    event.stopPropagation();
    setVoicesMuted(!areVoicesMuted());
    showMute();
  });
  overlay.addEventListener("click", () => {
    stopSpeaking();
    advance();
  });
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      stopSpeaking();
      advance();
    } else if (event.key === "Escape") {
      isSkipped = true;
      stopSpeaking();
      advance();
    }
  };
  document.addEventListener("keydown", onKey);

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 400);
  let scene = new Scene();
  let running = true;
  let shotTime = 0;
  let shotSeconds = SHORTEST_SHOT_SECONDS;
  let currentShot: Shot | null = null;
  let updateEffects: (seconds: number) => void = () => {};
  let last = performance.now();
  let clock = 0;
  const lookAt = new Vector3();

  const frame = (now: number) => {
    if (!running) {
      return;
    }
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    clock += seconds;
    shotTime += seconds;
    if (renderer !== null && currentShot !== null) {
      const width = canvas.clientWidth || window.innerWidth;
      const height = canvas.clientHeight || window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // The shots are framed for a wide screen; on a tall phone screen the view widens so the people and
      // animals beside the speaker stay in the shot.
      camera.fov = camera.aspect >= FRAMED_ASPECT ? FOV : (2 * Math.atan((Math.tan((FOV * Math.PI) / 360) * FRAMED_ASPECT) / camera.aspect) * 180) / Math.PI;
      camera.updateProjectionMatrix();
      const progress = smooth(Math.min(1, shotTime / shotSeconds));
      const { from, to, look, lookTo } = currentShot.camera;
      const end = to ?? from;
      camera.position.set(from[0] + (end[0] - from[0]) * progress, from[1] + (end[1] - from[1]) * progress, from[2] + (end[2] - from[2]) * progress);
      const lookEnd = lookTo ?? look;
      lookAt.set(look[0] + (lookEnd[0] - look[0]) * progress, look[1] + (lookEnd[1] - look[1]) * progress, look[2] + (lookEnd[2] - look[2]) * progress);
      camera.lookAt(lookAt);
      // Actors walking or running move across the shot.
      const moveProgress = Math.min(1, shotTime / Math.max(1, shotSeconds * 0.8));
      for (const actor of currentShot.actors) {
        const performer = performers.get(actor.id);
        if (performer === undefined || actor.hidden === true) {
          continue;
        }
        if (actor.to !== undefined) {
          performer.root.position.set(actor.at[0] + (actor.to[0] - actor.at[0]) * moveProgress, actor.y ?? 0, actor.at[1] + (actor.to[1] - actor.at[1]) * moveProgress);
        }
        performer.update(seconds, clock);
      }
      updateEffects(seconds);
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  for (const shot of cutscene.shots) {
    if (isSkipped) {
      break;
    }
    // A fresh set for the shot, with everyone placed and doing their part.
    scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x556655, 1.6));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(-6, 12, 8);
    scene.add(sun);
    buildSet(scene, shot.set);
    updateEffects = startEffects(scene, shot.effects ?? []);
    for (const actor of shot.actors) {
      const performer = performers.get(actor.id);
      if (performer === undefined || actor.hidden === true) {
        continue;
      }
      performer.root.removeFromParent();
      performer.root.position.set(actor.at[0], actor.y ?? 0, actor.at[1]);
      const target = actor.faceToward === undefined ? undefined : shot.actors.find((other) => other.id === actor.faceToward);
      const heading =
        target !== undefined
          ? Math.atan2(target.at[0] - actor.at[0], target.at[1] - actor.at[1])
          : actor.to !== undefined
            ? Math.atan2(actor.to[0] - actor.at[0], actor.to[1] - actor.at[1])
            : ((actor.facing ?? 0) * Math.PI) / 180;
      performer.root.rotation.set(0, heading, 0);
      performer.setAction(actor);
      scene.add(performer.root);
    }
    const speaker = shot.speaker === undefined ? undefined : cutscene.cast[shot.speaker];
    speakerName.textContent = speaker?.kind === "person" ? speaker.name : "";
    words.textContent = shot.line ?? "";
    subtitle.hidden = shot.line === undefined;
    // Each new line slides in again.
    subtitle.classList.add("is-new");
    void subtitle.offsetWidth;
    subtitle.classList.remove("is-new");
    shotSeconds = Math.max(SHORTEST_SHOT_SECONDS, shot.seconds ?? (shot.line === undefined ? SHORTEST_SHOT_SECONDS : readingSeconds(shot.line)));
    shotTime = 0;
    currentShot = shot;
    fade.classList.remove("is-black");
    // The shot lasts as long as its line is being said (or its set time), or until the player taps.
    const tapped = new Promise<void>((resolve) => {
      advance = resolve;
    });
    const spoken = shot.line !== undefined && speaker?.kind === "person" ? speak(shot.line, speaker.voice) : wait(shotSeconds * 1000);
    await Promise.race([Promise.all([spoken, wait(SHORTEST_SHOT_SECONDS * 1000)]), tapped]);
    fade.classList.add("is-black");
    await wait(FADE_MS);
  }

  running = false;
  stopSpeaking();
  document.removeEventListener("keydown", onKey);
  for (const performer of performers.values()) {
    performer.dispose();
  }
  renderer?.forceContextLoss();
  renderer?.dispose();
  overlay.remove();
}
