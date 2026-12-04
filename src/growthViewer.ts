// The growing-up viewer (localhost:5173/growth.html): an animal as a kid, a teen, and an adult side by
// side, drawn by the game's own code (animalModels.ts and stageLook.ts) at their battle sizes. Pick an
// animal; drag to spin. Not part of the game.
import { Color, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import { ANIMALS } from "./animals";
import { addDragSpin } from "./animalSpin";
import { STAGE_NAMES, STAGE_SIZE, STAGES } from "./growth";

const ADULT_HEIGHT = 1.4;
const APART = 2.1;

const style = document.createElement("style");
style.textContent = `
  body { margin: 0; overflow: hidden; background: #dfe8d8; font-family: system-ui, sans-serif; }
  canvas { display: block; width: 100vw; height: 100vh; touch-action: none; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 6px; padding: 8px; background: rgba(0,0,0,.55); }
  .bar select { min-height: 36px; padding: 4px 12px; border: none; border-radius: 999px; font: inherit; font-size: 14px; }
  .labels { position: fixed; top: 10px; left: 0; right: 0; display: flex; justify-content: space-around; color: #13294b; font-weight: 700; font-size: 18px; }
`;
document.head.append(style);

const canvas = document.createElement("canvas");
document.body.append(canvas);
const labels = document.createElement("div");
labels.className = "labels";
labels.innerHTML = STAGES.map((stage) => `<span>${STAGE_NAMES[stage]}</span>`).join("");
document.body.append(labels);
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new Scene();
scene.background = new Color(0xdfe8d8);
scene.add(new HemisphereLight(0xffffff, 0x8a9a8a, 2));
const sun = new DirectionalLight(0xffffff, 1.6);
sun.position.set(2, 4, 3);
scene.add(sun);
const camera = new PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 3, 13);
camera.lookAt(0, 0.6, 0);

let models: AnimalModel[] = [];
const spinners = STAGES.map((_, index) => {
  const spinner = new Group();
  spinner.position.x = (index - 1) * APART;
  spinner.rotation.y = -0.7;
  scene.add(spinner);
  return spinner;
});
addDragSpin(canvas, { onSpin: (radians) => spinners.forEach((spinner) => (spinner.rotation.y += radians)) });

const picker = document.createElement("select");
const outdoor = [...ANIMALS].sort((first, second) => first.name.localeCompare(second.name));
outdoor.forEach((animal) => picker.append(new Option(animal.name, String(animal.taxonId))));
const chosen = new URLSearchParams(location.search).get("animal");
picker.value = String((outdoor.find((animal) => animal.name === chosen) ?? outdoor.find((animal) => animal.name === "Red Fox") ?? outdoor[0]).taxonId);
const bar = document.createElement("div");
bar.className = "bar";
bar.append(picker);
document.body.append(bar);

async function show(): Promise<void> {
  models.forEach((model) => {
    model.root.removeFromParent();
    model.dispose();
  });
  const animal = outdoor.find((each) => String(each.taxonId) === picker.value) ?? outdoor[0];
  models = await Promise.all(STAGES.map((stage) => createAnimalModel(animal, ADULT_HEIGHT * STAGE_SIZE[stage], stage)));
  models.forEach((model, index) => spinners[index].add(model.root));
}
picker.addEventListener("change", () => void show());
void show();

let last = performance.now();
const frame = (now: number) => {
  const seconds = Math.min((now - last) / 1000, 0.1);
  last = now;
  models.forEach((model) => model.update(seconds));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
