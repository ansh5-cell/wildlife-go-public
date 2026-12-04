// The dorm viewer (localhost:5173/dorms.html): any residence hall's floors, drawn by the game's own code
// (interior3d.ts, dormInterior.ts, dormResidents.ts), so what's here is what the game shows inside.
// Pick a hall and a floor; look down from above or stand in the hallway; drag to look around. Not part
// of the game.
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { loadCampusMap } from "./campusMap";
import { DORM_FLOOR_HEIGHT_METERS, DORM_FLOORS } from "./dormLayout";
import { createDormResidents, type DormResidents } from "./dormResidents";
import { createInterior, type Interior } from "./interior3d";
import { staircaseFor } from "./stairs";
import { upperFloorsOf } from "./upperFloors";
import { scenePosition, type World3d } from "./world3d";

const style = document.createElement("style");
style.textContent = `
  body { margin: 0; overflow: hidden; background: #cfd8e0; font-family: system-ui, sans-serif; }
  canvas { display: block; width: 100vw; height: 100vh; touch-action: none; }
  .bar { position: fixed; left: 0; right: 0; bottom: 0; display: flex; gap: 6px; padding: 8px; overflow-x: auto; background: rgba(0,0,0,.55); }
  .bar button, .bar select { flex-shrink: 0; min-height: 36px; padding: 4px 12px; border: none; border-radius: 999px; background: rgba(255,255,255,.18); color: #fff; font: inherit; font-size: 14px; cursor: pointer; }
  .bar button[aria-pressed="true"] { background: #e84a27; }
  .note { position: fixed; top: 10px; left: 10px; right: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(19,41,75,.85); color: #fff; font-size: 14px; }
`;
document.head.append(style);

async function start(): Promise<void> {
  const campus = await loadCampusMap();
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const note = document.createElement("div");
  note.className = "note";
  document.body.append(note);
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.background = new Color(0xcfd8e0);
  scene.add(new HemisphereLight(0xffffff, 0x667788, 2.2));
  const sun = new DirectionalLight(0xffffff, 1.2);
  sun.position.set(30, 80, 40);
  scene.add(sun);
  const camera = new PerspectiveCamera(55, 1, 0.05, 2000);

  // The few parts of the game's 3D world that the inside of a building needs.
  const frameCallbacks = new Set<(seconds: number) => void>();
  const world = {
    scene,
    camera,
    onFrame: (callback: (seconds: number) => void) => {
      frameCallbacks.add(callback);
      return () => frameCallbacks.delete(callback);
    },
    objectScale: () => 1,
  } as unknown as World3d;

  const halls = campus.data.buildings.features.map((building) => building.properties.id).filter((id) => campus.isDorm(id));
  halls.sort((first, second) => (campus.buildingName(first) ?? "").localeCompare(campus.buildingName(second) ?? ""));
  let hall = halls.find((id) => campus.buildingName(id) === new URLSearchParams(location.search).get("hall")) ?? halls.find((id) => campus.buildingName(id) === "Weston Hall") ?? halls[0];
  let floor = 1;
  let isHallwayView = false;
  let turn = 0;
  let interior: Interior | null = null;
  let residents: DormResidents | null = null;
  let middle = new Vector3();
  let span = 40;

  function show(): void {
    interior?.dispose();
    residents?.dispose();
    const stairs = staircaseFor(campus, hall);
    interior = createInterior(world, campus, hall, () => (turn * 180) / Math.PI, stairs, upperFloorsOf(campus, hall));
    const outline = campus.buildingOutline(hall).map((corner) => scenePosition(corner));
    const xs = outline.map((point) => point.x);
    const zs = outline.map((point) => point.z);
    middle = new Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2);
    span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const height = (floor - 1) * DORM_FLOOR_HEIGHT_METERS;
    // From above, the floors over this one are cut away and walls are low; in the hallway, it's enclosed.
    interior.setCutaway(!isHallwayView, height);
    if (interior.dorm !== null) {
      residents = createDormResidents(world, interior.dorm, [0, ...upperFloorsOf(campus, hall)], hall, () => (turn * 180) / Math.PI, campus.buildingName(hall) ?? "");
      // The roommates of the rooms around the middle of the main hallway.
      const [from, to] = interior.dorm.hallway;
      residents.update(floor, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]);
      const count = interior.dorm.rooms.filter((room) => room.floor === floor && room.kind === "room").length;
      note.textContent = `${campus.buildingName(hall)} · Floor ${floor}: ${count} rooms (${floor}01 and up), a boys' and a girls' bathroom, and a lounge. Drag to look around.`;
    } else {
      note.textContent = `${campus.buildingName(hall)}: no dorm layout fits this building.`;
    }
  }

  const bar = document.createElement("div");
  bar.className = "bar";
  const picker = document.createElement("select");
  halls.forEach((id) => picker.append(new Option(campus.buildingName(id) ?? "Hall", String(id))));
  picker.value = String(hall);
  picker.addEventListener("change", () => {
    hall = Number(picker.value);
    show();
  });
  bar.append(picker);
  const floorButtons: HTMLButtonElement[] = [];
  for (let number = 1; number <= DORM_FLOORS; number++) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `Floor ${number}`;
    button.addEventListener("click", () => {
      floor = number;
      floorButtons.forEach((each, index) => each.setAttribute("aria-pressed", String(index + 1 === floor)));
      show();
    });
    floorButtons.push(button);
    bar.append(button);
  }
  floorButtons[0].setAttribute("aria-pressed", "true");
  const viewButton = document.createElement("button");
  viewButton.type = "button";
  viewButton.textContent = "Hallway view";
  viewButton.addEventListener("click", () => {
    isHallwayView = !isHallwayView;
    viewButton.textContent = isHallwayView ? "Bird's-eye view" : "Hallway view";
    show();
  });
  bar.append(viewButton);
  document.body.append(bar);

  let lastX: number | null = null;
  canvas.addEventListener("pointerdown", (event) => (lastX = event.clientX));
  canvas.addEventListener("pointermove", (event) => {
    if (lastX !== null) {
      turn += (event.clientX - lastX) * 0.008;
      lastX = event.clientX;
    }
  });
  canvas.addEventListener("pointerup", () => (lastX = null));

  show();
  let last = performance.now();
  const frame = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 0.1);
    last = now;
    frameCallbacks.forEach((callback) => callback(seconds));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    const height = (floor - 1) * DORM_FLOOR_HEIGHT_METERS;
    if (isHallwayView && interior?.dorm) {
      // Standing a little way down the main hallway (past the resident who walks it), at eye level,
      // turning with the drag.
      const [from, to] = interior.dorm.hallway.map((end) => scenePosition(end, height + 1.7));
      const standing = from.clone().lerp(to, 0.3);
      const ahead = to.clone().sub(from).normalize().applyAxisAngle(new Vector3(0, 1, 0), turn);
      camera.position.copy(standing);
      camera.lookAt(standing.clone().add(ahead));
    } else {
      const radius = span * 0.75;
      camera.position.set(middle.x + Math.sin(turn) * radius * 0.5, height + span * 0.9, middle.z + Math.cos(turn) * radius * 0.5);
      camera.lookAt(middle.x, height, middle.z);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void start();
