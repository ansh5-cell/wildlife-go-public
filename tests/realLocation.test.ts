// @vitest-environment jsdom
import type { Map as MapLibreMap } from "maplibre-gl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationErrorMessage, MAIN_QUAD, watchRealLocation } from "../src/realLocation";

// MapLibre needs WebGL, which tests don't have, so replace its Marker with a stand-in.
vi.mock("maplibre-gl", () => ({
  Marker: class {
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
  },
}));

type PositionCallback = (position: { coords: { longitude: number; latitude: number } }) => void;
type ErrorCallback = (error: { code: number }) => void;

function fakeGeolocation() {
  const callbacks: { onPosition?: PositionCallback; onError?: ErrorCallback } = {};
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: (onPosition: PositionCallback, onError: ErrorCallback) => {
        callbacks.onPosition = onPosition;
        callbacks.onError = onError;
        return 1;
      },
    },
  });
  return callbacks;
}

function bannerText(): string | null {
  const banner = document.querySelector<HTMLElement>(".status-banner");
  return banner === null || banner.hidden ? null : banner.textContent;
}

const fakeMap = {} as MapLibreMap;

describe("real location", () => {
  afterEach(() => {
    document.querySelector(".status-banner")?.setAttribute("hidden", "");
  });

  it("says it is finding the player until a location arrives", () => {
    fakeGeolocation();
    watchRealLocation(fakeMap, () => {});
    expect(bannerText()).toBe("Finding your location…");
  });

  it("starts the game where the player really is, once, and keeps tracking them as a guide", () => {
    const geolocation = fakeGeolocation();
    const onStart = vi.fn();
    const latestRealLocation = watchRealLocation(fakeMap, onStart);

    geolocation.onPosition?.({ coords: { longitude: -88.23, latitude: 40.11 } });
    geolocation.onPosition?.({ coords: { longitude: -88.24, latitude: 40.12 } });

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith([-88.23, 40.11]);
    expect(latestRealLocation()).toEqual([-88.24, 40.12]);
    expect(bannerText()).toBeNull();
  });

  it("starts on the Main Quad and explains why when the player says Don't Allow", () => {
    const geolocation = fakeGeolocation();
    const onStart = vi.fn();
    watchRealLocation(fakeMap, onStart);
    geolocation.onError?.({ code: 1 });

    expect(onStart).toHaveBeenCalledWith(MAIN_QUAD);
    expect(bannerText()).toBe(locationErrorMessage(1));
    expect(bannerText()).toContain("allow location access");
  });
});
