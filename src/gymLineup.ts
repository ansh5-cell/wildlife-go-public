// The Gym Leader lineup: every Gym Leader in 3D, one at a time, standing on a pedestal in their type's
// colors beside the animal from their story. Tap the arrows to go through all of them, and drag to spin
// them around. Opened from the Journal's badge case.
import { AnimationMixer, Color, CylinderGeometry, DirectionalLight, type Group, HemisphereLight, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { createAnimalModel, type AnimalModel } from "./animalModels";
import { ANIMALS } from "./animals";
import { addDragSpin } from "./animalSpin";
import { badgeEmblem } from "./badges";
import { dressPerson } from "./characterLook";
import { gymStoryAnimal } from "./cutsceneScripts";
import { findAction, loadHumanModel, personFromModel } from "./explorer3d";
import { GYM_LEADERS } from "./gyms";
import { GYM_STORIES } from "./storyCharacters";
import { TYPE_COLORS } from "./typeBadges";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) {
    made.textContent = text;
  }
  return made;
}

// The leader turns slowly on their own while nobody is spinning them.
const IDLE_TURN_PER_SECOND = 0.35;

export function showGymLineup(startAt = 0): void {
  const screen = element("section", "lineup");
  screen.setAttribute("role", "dialog");
  screen.setAttribute("aria-modal", "true");
  screen.setAttribute("aria-label", "Gym Leaders");
  const canvas = element("canvas", "lineup-canvas");
  const header = element("div", "lineup-header");
  const close = element("button", "lineup-close", "✕");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  header.append(element("h2", "lineup-title", "Gym Leaders"), close);
  const card = element("div", "lineup-card");
  const previous = element("button", "lineup-arrow", "◀");
  previous.type = "button";
  previous.setAttribute("aria-label", "Previous Gym Leader");
  const next = element("button", "lineup-arrow", "▶");
  next.type = "button";
  next.setAttribute("aria-label", "Next Gym Leader");
  const words = element("div", "lineup-words");
  card.append(previous, words, next);
  const hint = element("p", "lineup-hint", "Drag to spin them around · tap the arrows for the next leader");
  screen.append(canvas, header, hint, card);
  document.body.append(screen);

  let renderer: WebGLRenderer | null = null;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  } catch {
    hint.textContent = "This browser can't draw 3D, so only the names show.";
  }
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x445566, 2));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 4, 4);
  scene.add(sun);
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0, 1.35, 5.4);
  camera.lookAt(0, 1, 0);
  const pedestal = new Mesh(new CylinderGeometry(1.3, 1.4, 0.18, 40), new MeshLambertMaterial({ color: 0xffffff }));
  pedestal.position.y = -0.09;
  scene.add(pedestal);

  let index = ((startAt % GYM_LEADERS.length) + GYM_LEADERS.length) % GYM_LEADERS.length;
  let leader: { person: Group; mixer: AnimationMixer } | null = null;
  let partner: AnimalModel | null = null;
  let turn = 0;
  let isSpinning = false;
  // Each change of leader gets a number, so a slow load can't put the wrong leader on the pedestal.
  let showing = 0;

  function clearStage(): void {
    if (leader !== null) {
      scene.remove(leader.person);
      leader.mixer.stopAllAction();
      leader = null;
    }
    if (partner !== null) {
      scene.remove(partner.root);
      partner.dispose();
      partner = null;
    }
  }

  async function show(at: number): Promise<void> {
    index = (at + GYM_LEADERS.length) % GYM_LEADERS.length;
    const gym = GYM_LEADERS[index];
    const color = TYPE_COLORS[gym.type];
    screen.style.setProperty("--type-color", color);
    (pedestal.material as MeshLambertMaterial).color = new Color(color);
    words.replaceChildren(
      badgeEmblem(gym.type, true),
      element("span", "lineup-name", gym.name),
      element("span", "lineup-type", `${gym.type} Gym Leader`),
      element("span", "lineup-place", `${gym.building} · ${index + 1} of ${GYM_LEADERS.length}`),
    );
    words.classList.remove("is-new");
    void words.offsetWidth;
    words.classList.add("is-new");
    const ticket = ++showing;
    clearStage();
    turn = 0;
    const look = GYM_STORIES[gym.type].look;
    const storyAnimal = gymStoryAnimal(gym.type);
    const animal = ANIMALS.find((each) => each.name === storyAnimal.name) ?? ANIMALS[0];
    const [model, animalModel] = await Promise.all([loadHumanModel(), createAnimalModel(animal, Math.min(storyAnimal.height, 1.3))]);
    if (ticket !== showing) {
      animalModel.dispose();
      return;
    }
    const person = personFromModel(model);
    person.scale.multiplyScalar(look.height);
    scene.add(person);
    dressPerson(person, look);
    person.position.x = -0.35;
    const mixer = new AnimationMixer(person);
    findAction(mixer, person, "Idle").play();
    leader = { person, mixer };
    partner = animalModel;
    partner.root.position.set(0.75, 0, 0.35);
    partner.root.rotation.y = -0.5;
    partner.play("idle");
    scene.add(partner.root);
  }

  addDragSpin(canvas, {
    onSpin: (radians) => {
      isSpinning = true;
      turn += radians;
    },
    onEnd: () => (isSpinning = false),
  });
  previous.addEventListener("click", () => void show(index - 1));
  next.addEventListener("click", () => void show(index + 1));
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") {
      void show(index - 1);
    } else if (event.key === "ArrowRight") {
      void show(index + 1);
    } else if (event.key === "Escape") {
      finish();
    }
  };
  document.addEventListener("keydown", onKey);

  let running = true;
  let last = performance.now();
  const frame = (now: number) => {
    if (!running) {
      return;
    }
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!isSpinning) {
      turn += seconds * IDLE_TURN_PER_SECOND;
    }
    if (leader !== null) {
      leader.mixer.update(seconds);
      leader.person.rotation.y = turn;
    }
    partner?.update(seconds);
    if (renderer !== null) {
      const width = canvas.clientWidth || window.innerWidth;
      const height = canvas.clientHeight || window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // On a tall phone screen, step back so both the leader and their animal fit.
      camera.position.z = camera.aspect < 0.8 ? 5.4 * (0.8 / camera.aspect) * 0.85 : 5.4;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  function finish(): void {
    running = false;
    clearStage();
    document.removeEventListener("keydown", onKey);
    renderer?.forceContextLoss();
    renderer?.dispose();
    screen.remove();
  }
  close.addEventListener("click", finish);
  void show(index);
}
