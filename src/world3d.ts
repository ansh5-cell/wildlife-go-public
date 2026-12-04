// A three.js scene drawn inside the map, so characters and animals are real 3D objects standing on
// the ground: they shrink with distance, cast shadows, and buildings can hide them.
// Scene units are meters around a fixed origin on campus: x points east, y up, and z south.
import { type CustomLayerInterface, type Map as MapLibreMap, MercatorCoordinate } from "maplibre-gl";
import { AmbientLight, Camera, DirectionalLight, Matrix4, Scene, Vector3, WebGLRenderer } from "three";
import type { LngLat } from "./geo";
import { MAIN_QUAD } from "./realLocation";

const ORIGIN = MercatorCoordinate.fromLngLat(MAIN_QUAD, 0);
const METERS_TO_MERCATOR = ORIGIN.meterInMercatorCoordinateUnits();

// Turns scene meters into the map's world coordinates (Mercator), where the map's camera matrix applies.
const SCENE_TO_MAP = new Matrix4()
  .makeTranslation(ORIGIN.x, ORIGIN.y, ORIGIN.z)
  .scale(new Vector3(METERS_TO_MERCATOR, -METERS_TO_MERCATOR, METERS_TO_MERCATOR))
  .multiply(new Matrix4().makeRotationX(Math.PI / 2));

// Where a place on the map is in the scene, in meters from the origin.
export function scenePosition(location: LngLat, metersUp = 0): Vector3 {
  const point = MercatorCoordinate.fromLngLat(location, 0);
  return new Vector3(
    (point.x - ORIGIN.x) / METERS_TO_MERCATOR,
    metersUp,
    (point.y - ORIGIN.y) / METERS_TO_MERCATOR,
  );
}

// The rotation that turns something facing south in the scene (+z) to face a compass heading.
export function rotationForHeading(headingDegrees: number): number {
  return Math.PI - (headingDegrees * Math.PI) / 180;
}

export interface ScreenPoint {
  x: number;
  y: number;
  // Distance into the screen; smaller is closer to the camera.
  depth: number;
}

export interface World3d {
  scene: Scene;
  // Runs before every frame is drawn, for animations. Returns a function that stops it.
  onFrame(callback: (seconds: number) => void): () => void;
  // Where a point in the scene appears on screen, in pixels, or null if it's behind the camera.
  screenPosition(point: Vector3): ScreenPoint | null;
  // How much bigger than life characters and animals are drawn, so they stay visible from far above.
  objectScale(): number;
  setObjectScale(scale: number): void;
}

// How quickly characters and animals grow or shrink to a new size; it settles in about half a second.
const RESCALE_PER_SECOND = 8;

export function addWorld3d(map: MapLibreMap): World3d {
  const scene = new Scene();
  scene.add(new AmbientLight(0xffffff, 1.6));
  const sun = new DirectionalLight(0xffffff, 1.8);
  sun.position.set(-40, 80, 30);
  scene.add(sun);

  const camera = new Camera();
  let frameCallbacks: ((seconds: number) => void)[] = [];
  let objectScale = 1;
  let targetObjectScale = 1;
  let renderer: WebGLRenderer | null = null;
  let lastFrameTime = performance.now();

  const layer: CustomLayerInterface = {
    id: "world-3d",
    type: "custom",
    renderingMode: "3d",
    onAdd(_map, gl) {
      renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
      // MapLibre clears the screen itself; three.js only draws on top.
      renderer.autoClear = false;
    },
    render(_gl, options) {
      if (renderer === null) {
        return;
      }
      const now = performance.now();
      const seconds = Math.min((now - lastFrameTime) / 1000, 0.1);
      lastFrameTime = now;
      objectScale += (targetObjectScale - objectScale) * Math.min(1, RESCALE_PER_SECOND * seconds);
      frameCallbacks.forEach((callback) => callback(seconds));

      // mainMatrix projects the map's 0–1 world coordinates (the ones MercatorCoordinate uses) to the screen.
      camera.projectionMatrix = new Matrix4().fromArray(options.defaultProjectionData.mainMatrix).multiply(SCENE_TO_MAP);
      renderer.resetState();
      renderer.render(scene, camera);
      // Keep drawing so animations play even while the camera is still.
      map.triggerRepaint();
    },
  };
  map.addLayer(layer);

  return {
    scene,
    onFrame(callback) {
      frameCallbacks.push(callback);
      return () => {
        frameCallbacks = frameCallbacks.filter((existing) => existing !== callback);
      };
    },
    objectScale: () => objectScale,
    setObjectScale(scale) {
      targetObjectScale = scale;
    },
    screenPosition(point) {
      const matrix = camera.projectionMatrix.elements;
      const w = matrix[3] * point.x + matrix[7] * point.y + matrix[11] * point.z + matrix[15];
      if (w <= 0) {
        return null;
      }
      const clip = point.clone().applyMatrix4(camera.projectionMatrix);
      const canvas = map.getCanvas();
      return {
        x: ((clip.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - clip.y) / 2) * canvas.clientHeight,
        depth: clip.z,
      };
    },
  };
}
