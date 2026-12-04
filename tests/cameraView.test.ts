// @vitest-environment jsdom
import type { Map as MapLibreMap } from "maplibre-gl";
import { describe, expect, it, vi } from "vitest";
import { cameraOptions, createViewSwitch } from "../src/cameraView";
import { distanceInMeters } from "../src/geo";

const QUAD: [number, number] = [-88.2272, 40.1074];

function fakeMap(canvas = document.createElement("canvas")) {
  return {
    jumpTo: vi.fn(),
    easeTo: vi.fn(),
    on: vi.fn(),
    getZoom: () => 18,
    getCanvas: () => canvas,
    calculateCameraOptionsFromCameraLngLatAltRotation: vi.fn(
      (cameraSpot: [number, number], altitude: number, bearing: number, pitch: number) => ({ center: cameraSpot, altitude, bearing, pitch }),
    ),
  };
}

describe("camera views", () => {
  it("puts the Behind camera just above head height, several steps behind the character, looking the same way", () => {
    const map = fakeMap();
    cameraOptions("behind", map as unknown as MapLibreMap, QUAD, 0, 800);
    const [cameraSpot, altitude, bearing, pitch] = map.calculateCameraOptionsFromCameraLngLatAltRotation.mock.calls[0];
    expect(altitude).toBe(3);
    expect(bearing).toBe(0);
    expect(pitch).toBeGreaterThan(75);
    // Facing north, the camera stands south of the character.
    expect(cameraSpot[1]).toBeLessThan(QUAD[1]);
    expect(distanceInMeters(QUAD, cameraSpot)).toBeCloseTo(7, 1);
  });

  it("looks straight down in top view, with the character in the middle", () => {
    const options = cameraOptions("top", fakeMap() as unknown as MapLibreMap, QUAD, 30, 800);
    expect(options).toMatchObject({ center: QUAD, bearing: 30, pitch: 0 });
  });

  it("switches between Behind, Top, and 360 with the buttons", () => {
    const map = fakeMap();
    const viewSwitch = createViewSwitch(map as unknown as MapLibreMap, {
      onLookAround: () => {},
      playerView: () => ({ location: QUAD, cameraBearing: 0 }),
    });
    const option = (label: string) =>
      [...document.querySelectorAll<HTMLButtonElement>(".view-switch-option")].find((button) => button.textContent === label);
    expect(option("Behind")?.getAttribute("aria-pressed")).toBe("true");

    option("Top")?.click();
    expect(viewSwitch.view()).toBe("top");
    expect(map.easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ pitch: 0, zoom: 18.5 }));
    expect(option("Top")?.getAttribute("aria-pressed")).toBe("true");

    option("360")?.click();
    expect(viewSwitch.view()).toBe("around");
  });

  it("spins the camera when the player drags in 360 view, but not in other views", () => {
    const canvas = document.createElement("canvas");
    canvas.setPointerCapture = () => {};
    const onLookAround = vi.fn();
    createViewSwitch(fakeMap(canvas) as unknown as MapLibreMap, { onLookAround, playerView: () => null });
    const drag = () => {
      canvas.dispatchEvent(new MouseEvent("pointerdown", { clientX: 100 }));
      canvas.dispatchEvent(new MouseEvent("pointermove", { clientX: 150 }));
      canvas.dispatchEvent(new MouseEvent("pointerup", { clientX: 150 }));
    };

    drag();
    expect(onLookAround).not.toHaveBeenCalled();

    const buttons = [...document.querySelectorAll<HTMLButtonElement>(".view-switch-option")];
    buttons[buttons.length - 1].click();
    drag();
    expect(onLookAround).toHaveBeenCalledWith(-20);
  });
});
