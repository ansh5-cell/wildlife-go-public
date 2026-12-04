import { Group, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { turnToFace } from "../src/battleStage";

describe("animals on the battlefield", () => {
  it("stay upright when an attack straightens them after facing diagonally across the field", () => {
    // The player's animal faces the opponent across the field, diagonally; a grab or lift attack then
    // resets its roll. It once ended up upside down under the ground.
    const animal = new Group();
    animal.position.set(-3, 0, 3);
    turnToFace(animal, new Vector3(3, 0, -3));
    animal.rotation.z = 0;
    animal.updateMatrixWorld();
    const up = new Vector3(0, 1, 0).applyQuaternion(animal.quaternion);
    expect(up.y).toBeGreaterThan(0.99);
    // And it still faces the opponent.
    const forward = new Vector3(0, 0, 1).applyQuaternion(animal.quaternion);
    expect(forward.x).toBeGreaterThan(0.6);
    expect(forward.z).toBeLessThan(-0.6);
  });
});
