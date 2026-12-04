import { BackSide, Box3, BoxGeometry, Group, Mesh, type MeshBasicMaterial, MeshStandardMaterial, type MeshToonMaterial } from "three";
import { describe, expect, it } from "vitest";
import { speciesBody, speciesModelFor } from "../src/speciesModels";

// A stand-in for a downloaded animal model: a body and a head, like a real one has several parts.
function fakeSpecies() {
  const scene = new Group();
  const body = new Mesh(new BoxGeometry(1, 0.6, 0.4), new MeshStandardMaterial({ color: 0xc8501e }));
  const head = new Mesh(new BoxGeometry(0.3, 0.3, 0.3), new MeshStandardMaterial({ color: 0xffffff }));
  head.position.set(0.6, 0.4, 0);
  scene.add(body, head);
  scene.updateMatrixWorld(true);
  return { scene, clips: new Map(), box: new Box3().setFromObject(scene) };
}

describe("cartoon-style animals, like Pokémon Go", () => {
  it("shades every animal in a few flat bands of light, keeping its own colors", () => {
    const fox = speciesModelFor("Red Fox");
    if (fox === null) {
      throw new Error("No Red Fox model");
    }
    const animal = speciesBody(fox, fakeSpecies(), 1.2);
    expect(animal.materials.length).toBeGreaterThan(0);
    for (const material of animal.materials) {
      expect((material as MeshToonMaterial).isMeshToonMaterial).toBe(true);
      expect((material as MeshToonMaterial).gradientMap).not.toBeNull();
    }
  });

  it("draws a thin dark outline around every part of the animal", () => {
    const fox = speciesModelFor("Red Fox");
    if (fox === null) {
      throw new Error("No Red Fox model");
    }
    const animal = speciesBody(fox, fakeSpecies(), 1.2);
    const outlines: Mesh[] = [];
    animal.root.traverse((child) => {
      const mesh = child as Mesh;
      if (mesh.isMesh && (mesh.material as MeshBasicMaterial).side === BackSide) {
        outlines.push(mesh);
      }
    });
    // One outline for the body and one for the head, each dark.
    expect(outlines).toHaveLength(2);
    for (const outline of outlines) {
      const { r, g, b } = (outline.material as MeshBasicMaterial).color;
      expect(r + g + b).toBeLessThan(0.5);
    }
  });
});
