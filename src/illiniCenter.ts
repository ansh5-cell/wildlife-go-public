// The Illini Center inside the Illini Union, the game's version of a Pokémon Center: a counter under a
// big sign with an attendant behind it. Walking up to the counter shows a Restock button, which fills
// the player back up to 6 Illini Balls once they've used every one.
import {
  type AnimationMixer,
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
} from "three";
import { bearingBetween } from "./animalMovement";
import type { CampusMap } from "./campusMap";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { ILLINI_BLUE, ILLINI_ORANGE } from "./illiniBall";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

export const ILLINI_CENTER_BUILDING = "Illini Union";
// How close to the counter the player has to stand to restock.
export const RESTOCK_WITHIN_METERS = 5;
const ATTENDANT_SKIN_URL = `${import.meta.env.BASE_URL}models/ClothedDarkSkin.png`;

export interface CounterSpot {
  location: LngLat;
  // The compass direction the counter faces: toward the building's first door.
  facing: number;
}

// The middle of the building if that's inside it; otherwise a few steps in from its first door.
export function counterSpot(campus: CampusMap, buildingId: number): CounterSpot | null {
  const outline = campus.buildingOutline(buildingId);
  const door = campus.doors.find((candidate) => candidate.buildingId === buildingId);
  if (outline.length === 0 || door === undefined) {
    return null;
  }
  const corners = outline.slice(0, -1);
  const middle: LngLat = [
    corners.reduce((sum, corner) => sum + corner[0], 0) / corners.length,
    corners.reduce((sum, corner) => sum + corner[1], 0) / corners.length,
  ];
  let location = middle;
  if (!campus.isInsideBuildingNumber(middle, buildingId)) {
    const inward = bearingBetween(door.location, middle);
    location = pointInDirection(door.location, inward, 8);
  }
  return { location, facing: bearingBetween(location, door.location) };
}

export function restockButtonText(balls: number): string {
  return balls === 0 ? "Restock Illini Balls" : `Come back when you're out of balls (${balls} left)`;
}

function signTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = ILLINI_BLUE;
    context.fillRect(0, 0, 1024, 256);
    context.fillStyle = ILLINI_ORANGE;
    context.fillRect(0, 216, 1024, 40);
    context.fillStyle = "#ffffff";
    context.font = "bold 120px system-ui, -apple-system, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("ILLINI CENTER", 512, 110, 960);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface IlliniCenter {
  update(playerLocation: LngLat): void;
  dispose(): void;
}

export async function createIlliniCenter(world: World3d, campus: CampusMap, buildingId: number, game: SavedGame): Promise<IlliniCenter | null> {
  const spot = counterSpot(campus, buildingId);
  if (spot === null) {
    return null;
  }
  const center = new Group();
  center.position.copy(scenePosition(spot.location));
  center.rotation.y = rotationForHeading(spot.facing);

  // The counter: orange front, white top.
  const counterFront = new Mesh(new BoxGeometry(4, 1.05, 0.9), new MeshLambertMaterial({ color: ILLINI_ORANGE }));
  counterFront.position.y = 0.525;
  const counterTop = new Mesh(new BoxGeometry(4.2, 0.08, 1.1), new MeshLambertMaterial({ color: 0xffffff }));
  counterTop.position.y = 1.09;
  const signMaterial = new MeshBasicMaterial({ map: signTexture(), side: DoubleSide });
  const sign = new Mesh(new PlaneGeometry(5, 1.25), signMaterial);
  sign.position.set(0, 3.3, -1.8);
  center.add(counterFront, counterTop, sign);

  // The attendant stands behind the counter, facing the door.
  let mixer: AnimationMixer | null = null;
  try {
    const [model, attendantSkin] = await Promise.all([loadHumanModel(), new TextureLoader().loadAsync(ATTENDANT_SKIN_URL)]);
    attendantSkin.magFilter = NearestFilter;
    attendantSkin.colorSpace = SRGBColorSpace;
    const attendant = personFromModel(model);
    attendant.traverse((child) => {
      const mesh = child as Mesh;
      if (mesh.isMesh) {
        const material = (mesh.material as Material).clone() as Material & { map: unknown };
        material.map = attendantSkin;
        mesh.material = material;
      }
    });
    attendant.position.z = -1.1;
    mixer = playAnimation(attendant, "Idle");
    center.add(attendant);
  } catch {
    // The counter still works without the attendant if their model can't load.
  }
  world.scene.add(center);
  const stopAnimating = world.onFrame((seconds) => mixer?.update(seconds));

  const restockButton = document.createElement("button");
  restockButton.type = "button";
  restockButton.className = "restock-button";
  restockButton.hidden = true;
  document.body.append(restockButton);
  function showBallState(): void {
    restockButton.textContent = restockButtonText(game.balls());
    restockButton.disabled = game.balls() > 0;
  }
  const stopListening = game.onBallsChange(showBallState);
  restockButton.addEventListener("click", () => {
    if (game.restock()) {
      flashStatus(`Your Illini Balls are restocked! You have ${game.balls()} again.`, 3500);
    }
  });

  flashStatus("Welcome to the Illini Center! Walk up to the counter to restock your Illini Balls.", 4000);

  return {
    update(playerLocation) {
      restockButton.hidden = distanceInMeters(playerLocation, spot.location) > RESTOCK_WITHIN_METERS;
      showBallState();
    },
    dispose() {
      stopAnimating();
      stopListening();
      world.scene.remove(center);
      restockButton.remove();
      center.traverse((child) => {
        const mesh = child as Mesh;
        if (mesh.isMesh && mesh.geometry instanceof BoxGeometry) {
          mesh.geometry.dispose();
        }
      });
      signMaterial.map?.dispose();
      signMaterial.dispose();
    },
  };
}
