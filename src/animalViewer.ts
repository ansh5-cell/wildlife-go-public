// A 3D look at one animal on its card: drag sideways to spin it all the way around. Where the browser
// can't draw 3D, or the model won't load, the card just goes without it.
import { Box3, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import type { Animal } from "./animals";
import { addDragSpin } from "./animalSpin";
import { type Stage, STAGE_SIZE } from "./growth";

const ADULT_HEIGHT = 1.6;
// Starts turned a little, so it doesn't begin straight on.
const STARTING_ANGLE = -0.7;

export function startAnimalViewer(canvas: HTMLCanvasElement, animal: Animal, stage: Stage, onFail: () => void): () => void {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    onFail();
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.add(new HemisphereLight(0xffffff, 0x8a9a8a, 2));
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  const spinner = new Group();
  spinner.rotation.y = STARTING_ANGLE;
  scene.add(spinner);
  addDragSpin(canvas, { onSpin: (radians) => (spinner.rotation.y += radians) });

  let model: AnimalModel | null = null;
  let running = true;
  createAnimalModel(animal, ADULT_HEIGHT * STAGE_SIZE[stage], stage)
    .then((loaded) => {
      if (!running) {
        loaded.dispose();
        return;
      }
      model = loaded;
      spinner.add(loaded.root);
      // Frame it so it fits at every angle, with the whole body in view as it turns.
      const size = new Box3().setFromObject(loaded.root).getSize(new Vector3());
      const reach = Math.max(Math.hypot(size.x, size.z) / 2, size.y / 2, 0.5);
      camera.position.set(0, size.y / 2 + reach * 0.5, reach * 3.8);
      camera.lookAt(0, size.y / 2, 0);
    })
    .catch(onFail);

  let last = performance.now();
  const frame = (now: number) => {
    if (!running) {
      return;
    }
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    const width = canvas.clientWidth || 200;
    const height = canvas.clientHeight || 200;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    model?.update(seconds);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return () => {
    running = false;
    model?.dispose();
    // Browsers allow only so many 3D canvases, so each card gives its own back.
    renderer.forceContextLoss();
    renderer.dispose();
  };
}
