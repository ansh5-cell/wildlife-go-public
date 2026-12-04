// The ways to look at the map: at eye level just behind the character, straight down from above, or
// 360, where dragging spins the camera all the way around them. Buttons on the side switch views.
import type { JumpToOptions, Map as MapLibreMap } from "maplibre-gl";
import { type LngLat, pointInDirection } from "./geo";
import { behindCamera, type RoomLimits } from "./insideCamera";
import { hideStatus, showStatus } from "./statusBanner";

export type CameraView = "behind" | "top" | "around";

const VIEW_LABELS: Record<CameraView, string> = { behind: "Behind", top: "Top", around: "360" };
// How much bigger than life characters and animals are drawn in each view, so they stay easy to see
// from farther away, like Pokémon Go.
export const OBJECT_SCALE: Record<CameraView, number> = { behind: 1, top: 6, around: 3 };

// Behind view: a third-person camera a little above head height and several steps behind the
// character, looking ahead and slightly down so their whole body stands in the lower middle of the
// screen (see insideCamera, which also keeps it inside rooms).

const TOP_PITCH = 0;
const TOP_ZOOM = 18.5;
const AROUND_PITCH = 62;
const AROUND_ZOOM = 20;
// In 360 view, how far down the screen the character stands, as a share of the screen height.
const AROUND_CHARACTER_SCREEN_POSITION = 0.3;

const SWITCH_DURATION_MS = 700;
const HINT_DURATION_MS = 3000;
// How far the camera spins for each pixel the player drags.
const DEGREES_PER_PIXEL_DRAGGED = 0.4;

const NO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

// Where to put the map's camera for a view, given where the character stands and which way the camera looks.
// zoom is used by Top and 360 views, which the player can zoom; Behind view sets its own.
export function cameraOptions(
  view: CameraView,
  map: MapLibreMap,
  location: LngLat,
  cameraBearing: number,
  screenHeight: number,
  zoom = AROUND_ZOOM,
  // How high the character stands, like on a roof; the camera rises with them.
  elevation = 0,
  // Indoors, the walls and ceiling around the player, which the Behind camera stays within.
  room: RoomLimits | null = null,
): JumpToOptions {
  switch (view) {
    case "behind": {
      // Indoors, the camera stays inside the room; outdoors it uses the usual spot.
      const { distance, height, pitch } = behindCamera(room);
      const cameraSpot = pointInDirection(location, cameraBearing + 180, distance);
      return {
        ...map.calculateCameraOptionsFromCameraLngLatAltRotation(cameraSpot, height + elevation, cameraBearing, pitch),
        padding: NO_PADDING,
      };
    }
    case "top":
      return { center: location, elevation, bearing: cameraBearing, pitch: TOP_PITCH, zoom, padding: NO_PADDING };
    case "around":
      return {
        center: location,
        elevation,
        bearing: cameraBearing,
        pitch: AROUND_PITCH,
        zoom,
        padding: { ...NO_PADDING, top: screenHeight * AROUND_CHARACTER_SCREEN_POSITION },
      };
  }
}


export interface ViewSwitch {
  view(): CameraView;
  cameraOptions(location: LngLat, cameraBearing: number, elevation?: number, room?: RoomLimits | null): JumpToOptions;
}

export interface ViewSwitchOptions {
  // Hears how far to spin the camera when the player drags in 360 view.
  onLookAround: (degrees: number) => void;
  // Hears each switch to a new view.
  onViewChange?: (view: CameraView) => void;
  // Where the character is, which way the camera looks, and how high they are, once the game has started.
  playerView: () => { location: LngLat; cameraBearing: number; elevation?: number } | null;
}

export function createViewSwitch(map: MapLibreMap, { onLookAround, onViewChange, playerView }: ViewSwitchOptions): ViewSwitch {
  let view: CameraView = "behind";
  // Top and 360 views remember how far the player zoomed in each.
  const zoomByView: Record<CameraView, number> = { behind: AROUND_ZOOM, top: TOP_ZOOM, around: AROUND_ZOOM };
  map.on("zoomend", (event) => {
    if (view !== "behind" && event.originalEvent !== undefined) {
      zoomByView[view] = map.getZoom();
    }
  });
  const optionsFor = (location: LngLat, cameraBearing: number, elevation = 0, room: RoomLimits | null = null) =>
    cameraOptions(view, map, location, cameraBearing, window.innerHeight, zoomByView[view], elevation, room);

  const switchGroup = document.createElement("div");
  switchGroup.className = "view-switch";
  switchGroup.setAttribute("role", "group");
  switchGroup.setAttribute("aria-label", "Camera view");

  const buttons = new Map<CameraView, HTMLButtonElement>();
  for (const [option, label] of Object.entries(VIEW_LABELS) as [CameraView, string][]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "view-switch-option";
    button.textContent = label;
    button.setAttribute("aria-pressed", String(option === view));
    button.addEventListener("click", () => switchTo(option));
    buttons.set(option, button);
    switchGroup.append(button);
  }
  document.body.append(switchGroup);

  function switchTo(newView: CameraView): void {
    view = newView;
    for (const [option, button] of buttons) {
      button.setAttribute("aria-pressed", String(option === view));
    }
    onViewChange?.(view);
    const player = playerView();
    if (player !== null) {
      map.easeTo({ ...optionsFor(player.location, player.cameraBearing, player.elevation), duration: SWITCH_DURATION_MS });
    }
    if (view === "around") {
      showStatus("Drag across the screen to look all around.");
      setTimeout(hideStatus, HINT_DURATION_MS);
    }
  }

  // In 360 view, dragging sideways spins the camera around the character.
  const canvas = map.getCanvas();
  let lastDragX: number | null = null;
  canvas.addEventListener("pointerdown", (event) => {
    if (view === "around") {
      lastDragX = event.clientX;
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (lastDragX !== null) {
      onLookAround(-(event.clientX - lastDragX) * DEGREES_PER_PIXEL_DRAGGED);
      lastDragX = event.clientX;
    }
  });
  const stopDragging = () => {
    lastDragX = null;
  };
  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);

  return {
    view: () => view,
    cameraOptions: optionsFor,
  };
}
