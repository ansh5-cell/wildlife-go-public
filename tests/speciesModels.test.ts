import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { speciesModelFor } from "../src/speciesModels";

// Every model file in the game, by name.
const MODEL_FILES = new Set(Object.keys(import.meta.glob("../public/models/species/*.glb")).map((path) => path.split("/").pop()));

describe("species models", () => {
  it("gives every animal in the game its own 3D model, credited to its maker", () => {
    for (const animal of ANIMALS) {
      const model = speciesModelFor(animal.name);
      expect(model, animal.name).not.toBeNull();
      expect(MODEL_FILES.has(model?.file), animal.name).toBe(true);
      expect(model?.author, animal.name).toBeTruthy();
      expect(model?.license, animal.name).toMatch(/^CC/);
      expect(model?.url, animal.name).toMatch(/^https:\/\/poly\.pizza\/m\//);
    }
  });

  it("moves each animal the way it really gets around", () => {
    expect(speciesModelFor("Bald Eagle")?.motion).toBe("fly");
    expect(speciesModelFor("Emperor Penguin")?.motion).toBe("walk");
    expect(speciesModelFor("Orca")?.motion).toBe("swim");
    expect(speciesModelFor("Northern King Cobra")?.motion).toBe("slither");
    expect(speciesModelFor("Red Kangaroo")?.motion).toBe("hop");
  });
});
