// The people showroom (localhost:5173/showcase.html): today's look beside the anime trainer look (see
// animeLook.ts) on the same person, lit like a studio and alive (breathing and blinking). Buttons play
// every motion and gesture; drag to spin. Not part of the game.
import {
  NeutralToneMapping,
  AnimationMixer,
  CircleGeometry,
  Color,
  DirectionalLight,
  type Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { addDragSpin } from "./animalSpin";
import { type CharacterLook, dressPerson, randomLook } from "./characterLook";
import { findAction, loadHumanModel, personFromModel } from "./explorer3d";
import { applyGesture, type Gesture } from "./gestures";
import { GYM_STORIES, KAI, PROFESSOR_MARSH } from "./storyCharacters";

type Motion = "Idle" | "Walk" | "Run" | "Jump" | "Punch" | "Working";

const PEOPLE: [string, CharacterLook][] = [
  ["Harper (Normal)", GYM_STORIES.Normal.look],
  ["A campus trainer", randomLook(31337, "female")],
  ["Another trainer", randomLook(90210, "male")],
  ["Professor Marsh", PROFESSOR_MARSH.look],
  ["Kai", KAI.look],
  ["Ignacio (Fire)", GYM_STORIES.Fire.look],
  ["Celeste (Fairy)", GYM_STORIES.Fairy.look],
  ["Bruno (Fighting)", GYM_STORIES.Fighting.look],
];

const style = document.createElement("style");
style.textContent = `
  body { margin: 0; overflow: hidden; background: #1b2230; font-family: system-ui, sans-serif; color: #fff; }
  canvas { display: block; width: 100vw; height: 100vh; touch-action: none; }
  .labels { position: fixed; top: 12px; left: 0; right: 0; display: flex; justify-content: space-around; pointer-events: none; }
  .labels span { padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.45); font-weight: 700; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 6px; padding: 8px; overflow-x: auto; background: rgba(0,0,0,.5); }
  .bar button, .bar select { flex-shrink: 0; min-height: 36px; padding: 4px 12px; font-size: 14px; border: none; border-radius: 999px; background: rgba(255,255,255,.14); color: #fff; font: inherit; cursor: pointer; }
  .bar button[aria-pressed="true"] { background: #e84a27; }
`;
document.head.append(style);

async function start(): Promise<void> {
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const labels = document.createElement("div");
  labels.className = "labels";
  labels.innerHTML = "<span>Before</span><span>Anime (everyone now)</span>";
  document.body.append(labels);

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  scene.background = new Color(0x1b2230);
  // Soft studio reflections, made in code (no downloaded image).
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new HemisphereLight(0xffffff, 0x445566, 0.8));
  const key = new DirectionalLight(0xfff1e0, 1.6);
  key.position.set(2.5, 4, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  key.shadow.camera.left = -3;
  key.shadow.camera.right = 3;
  key.shadow.camera.top = 3;
  key.shadow.camera.bottom = -1;
  scene.add(key);
  const rim = new DirectionalLight(0x9ab8ff, 1.2);
  rim.position.set(-3, 2.5, -3);
  scene.add(rim);
  const floor = new Mesh(new CircleGeometry(4, 64), new MeshStandardMaterial({ color: 0x2c3646, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new PerspectiveCamera(30, 1, 0.05, 50);
  const target = new Vector3();

  const model = await loadHumanModel();
  let people: { root: Group; mixer: AnimationMixer; isBest: boolean }[] = [];
  let motion: Motion = "Idle";
  let gesture: Gesture = "none";
  let turn = 0;
  let isCloseUp = false;
  let blinkAt = 2;

  function build(look: CharacterLook): void {
    people.forEach((person) => scene.remove(person.root));
    people = [false, true].map((isBest) => {
      const root = personFromModel(model);
      root.scale.multiplyScalar(look.height);
      scene.add(root);
      dressPerson(root, look, { classic: !isBest });
      root.traverse((child: Object3D) => (child.castShadow = true));
      root.position.x = isBest ? 0.55 : -0.55;
      const mixer = new AnimationMixer(root);
      findAction(mixer, root, motion).play();
      return { root, mixer, isBest };
    });
  }

  function play(next: Motion): void {
    motion = next;
    people.forEach((person) => {
      person.mixer.stopAllAction();
      findAction(person.mixer, person.root, next).reset().play();
    });
  }

  const bar = document.createElement("div");
  bar.className = "bar";
  const picker = document.createElement("select");
  PEOPLE.forEach(([name], index) => picker.append(new Option(name, String(index))));
  picker.addEventListener("change", () => build(PEOPLE[Number(picker.value)][1]));
  bar.append(picker);
  const buttons: HTMLButtonElement[] = [];
  const button = (label: string, onClick: () => void) => {
    const made = document.createElement("button");
    made.type = "button";
    made.textContent = label;
    made.addEventListener("click", () => {
      buttons.forEach((each) => each.setAttribute("aria-pressed", "false"));
      made.setAttribute("aria-pressed", "true");
      onClick();
    });
    buttons.push(made);
    bar.append(made);
  };
  (["Idle", "Walk", "Run", "Jump", "Punch"] as Motion[]).forEach((name) => button(name, () => ((gesture = "none"), play(name))));
  (["wave", "talk", "cheer", "think", "bow", "flex"] as Gesture[]).forEach((name) => button(name[0].toUpperCase() + name.slice(1), () => ((gesture = name), play("Idle"))));
  const closeUp = document.createElement("button");
  closeUp.type = "button";
  closeUp.textContent = "Face close-up";
  closeUp.addEventListener("click", () => {
    isCloseUp = !isCloseUp;
    closeUp.setAttribute("aria-pressed", String(isCloseUp));
  });
  bar.append(closeUp);
  document.body.append(bar);
  addDragSpin(canvas, { onSpin: (radians) => (turn += radians) });

  build(PEOPLE[0][1]);
  let last = performance.now();
  let time = 0;
  const frame = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += seconds;
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Shifted up so the button bar at the bottom doesn't cover anyone's feet.
    camera.setViewOffset(width, height, 0, 30, width, height);
    // Both people in view, wide or tall screen.
    const distance = isCloseUp ? 1.6 : Math.max(5, 5 * (1.3 / camera.aspect));
    camera.position.set(0, isCloseUp ? 1.55 : 1.05, distance);
    target.set(0, isCloseUp ? 1.52 : 0.95, 0);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    const blinking = time > blinkAt && time < blinkAt + 0.13;
    if (time > blinkAt + 0.13) {
      blinkAt = time + 2 + Math.random() * 3;
    }
    for (const person of people) {
      person.mixer.update(seconds);
      applyGesture(person.root, gesture, time, 1);
      person.root.rotation.y = turn;
      if (person.isBest) {
        // Alive: breathing, and a blink every few seconds.
        person.root.getObjectByName("Spine2")?.scale.setScalar(1 + Math.sin(time * 2.2) * 0.012);
        person.root.traverse((child) => {
          if (child.name === "faceEye") {
            child.scale.y = blinking ? 0.12 : 1;
          }
        });
      }
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void start();
