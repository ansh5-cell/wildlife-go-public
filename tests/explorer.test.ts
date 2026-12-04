// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { faceOpacity } from "../src/explorer3d";
import { loadExplorerFace, saveExplorerFace } from "../src/explorerProfile";
import { cameraErrorMessage, centerSquareCrop } from "../src/faceScan";

const FACE_PHOTO = "data:image/jpeg;base64,ZmFrZQ==";

describe("explorer profile", () => {
  beforeEach(() => localStorage.clear());

  it("has no face before the first scan, so the player is asked for one", () => {
    expect(loadExplorerFace()).toBeNull();
  });

  it("remembers the face after a reload", () => {
    expect(saveExplorerFace(FACE_PHOTO)).toBe(true);
    expect(loadExplorerFace()).toBe(FACE_PHOTO);
  });
});

describe("3D explorer", () => {
  it("shows the player's face only when the camera sees the explorer's front", () => {
    expect(faceOpacity(0, 0)).toBe(0);
    expect(faceOpacity(180, 0)).toBe(1);
    expect(faceOpacity(90, 0)).toBeGreaterThan(0);
    expect(faceOpacity(90, 0)).toBeLessThan(1);
  });
});

describe("face scan", () => {
  it("crops the middle of a wide camera frame into a square", () => {
    expect(centerSquareCrop(640, 480)).toEqual({ x: 80, y: 0, size: 480 });
  });

  it("crops the middle of a tall phone camera frame into a square", () => {
    expect(centerSquareCrop(720, 1280)).toEqual({ x: 0, y: 280, size: 720 });
  });

  it("tells the player how to fix a blocked camera", () => {
    const blocked = new DOMException("denied", "NotAllowedError");
    expect(cameraErrorMessage(blocked)).toContain("browser settings");
  });
});
