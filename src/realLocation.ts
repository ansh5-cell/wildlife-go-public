import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import type { LngLat } from "./geo";
import { hideStatus, showStatus } from "./statusBanner";

// The Main Quad at the University of Illinois, where the game starts when the player's location is unknown.
export const MAIN_QUAD: LngLat = [-88.2272, 40.1074];

// GeolocationPositionError codes, from the Geolocation API spec.
const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;
const TIMEOUT = 3;
// Location problems don't stop the game, so their message only stays up long enough to read.
const LOCATION_MESSAGE_MS = 8000;

export function locationErrorMessage(errorCode: number): string {
  switch (errorCode) {
    case PERMISSION_DENIED:
      return "Location is off, so you're starting on the Main Quad. To start where you are, allow location access for this site in your browser settings and reload.";
    case POSITION_UNAVAILABLE:
      return "Couldn't find your location, so you're starting on the Main Quad.";
    case TIMEOUT:
      return "Finding your location took too long, so you're starting on the Main Quad.";
    default:
      return "Something went wrong finding your location, so you're starting on the Main Quad.";
  }
}

function createRealLocationDot(): HTMLDivElement {
  const dot = document.createElement("div");
  dot.className = "real-location-dot";
  dot.setAttribute("role", "img");
  dot.setAttribute("aria-label", "Where you really are");
  return dot;
}

// The player moves with the on-screen controls, not by walking, so their real location is only a guide:
// the game starts there, and a blue dot shows where they really are.
// Calls onStart once with where the game should start, and returns a way to ask for the latest real location.
export function watchRealLocation(map: MapLibreMap, onStart: (start: LngLat) => void): () => LngLat | null {
  if (!("geolocation" in navigator)) {
    showStatus("This browser can't share your location, so you're starting on the Main Quad.");
    onStart(MAIN_QUAD);
    return () => null;
  }

  const dotMarker = new Marker({ element: createRealLocationDot() });
  let latestLocation: LngLat | null = null;
  let hasStarted = false;

  showStatus("Finding your location…");

  navigator.geolocation.watchPosition(
    (position) => {
      const realLocation: LngLat = [position.coords.longitude, position.coords.latitude];
      dotMarker.setLngLat(realLocation);
      if (latestLocation === null) {
        dotMarker.addTo(map);
      }
      latestLocation = realLocation;
      if (!hasStarted) {
        hasStarted = true;
        hideStatus();
        onStart(realLocation);
      }
    },
    (error) => {
      // Later errors don't matter: the player is already moving with the controls.
      if (!hasStarted) {
        hasStarted = true;
        showStatus(locationErrorMessage(error.code));
        setTimeout(hideStatus, LOCATION_MESSAGE_MS);
        onStart(MAIN_QUAD);
      }
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
  );

  return () => latestLocation;
}
