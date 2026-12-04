// The player's explorer face, saved in this browser only. It is never uploaded anywhere.
const FACE_STORAGE_KEY = "wildlifeGo.explorerFace";

// A simple cartoon face for players who skip the selfie or have no camera.
export const DEFAULT_FACE_URL =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#f2c9a0"/>
      <circle cx="35" cy="42" r="6" fill="#3b2a1a"/>
      <circle cx="65" cy="42" r="6" fill="#3b2a1a"/>
      <path d="M32 64 Q50 80 68 64" stroke="#3b2a1a" stroke-width="5" fill="none" stroke-linecap="round"/>
    </svg>`,
  );

export function loadExplorerFace(): string | null {
  try {
    return localStorage.getItem(FACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

// Returns false if the browser refused to save (for example, in a private window).
export function saveExplorerFace(faceUrl: string): boolean {
  try {
    localStorage.setItem(FACE_STORAGE_KEY, faceUrl);
    return true;
  } catch {
    return false;
  }
}
