import { describe, expect, it } from "vitest";
import { lookFor, namesWithLooks } from "../src/animalLooks";
import { ANIMALS } from "../src/animals";

const lookOf = (name: string) => lookFor(ANIMALS.find((animal) => animal.name === name) ?? ANIMALS[0]);

describe("animal looks", () => {
  it("gives every animal in the game its own look, with real colors and a sensible size", () => {
    const named = new Set(namesWithLooks());
    for (const animal of ANIMALS) {
      expect(named.has(animal.name), animal.name).toBe(true);
      const look = lookFor(animal);
      expect(look.heightMeters).toBeGreaterThan(0.03);
      expect(look.heightMeters).toBeLessThan(5);
      for (const color of look.colors) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it("matches animals to the closest animated model", () => {
    expect(lookOf("Red Fox").model).toBe("Fox");
    expect(lookOf("Gray Wolf").model).toBe("Wolf");
    expect(lookOf("Moose").model).toBe("Stag");
    expect(lookOf("Bald Eagle").model).toBe("Eagle");
    expect(lookOf("Plains Zebra").model).toBe("Zebra");
    // Bears get a big four-legged body without horns.
    expect(lookOf("Polar Bear").hasHorns).toBe(false);
    expect(lookOf("American Bison").hasHorns).toBe(true);
  });

  it("colors animals like the real thing", () => {
    // A red fox is orange, a polar bear white, a cardinal red.
    expect(lookOf("Red Fox").colors[0]).toBe("#c8581e");
    expect(lookOf("Polar Bear").colors[0]).toBe("#f2eedc");
    expect(lookOf("Northern Cardinal").colors[0]).toBe("#d0201e");
  });
});
