import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, partFor, randomLook } from "../src/characterLook";

const SKIN = 0;
const SHIRT = 3;
const PANTS = 4;

describe("how people look", () => {
  it("bares or covers the arms to match the top", () => {
    expect(partFor("LeftArm", SHIRT, { ...DEFAULT_LOOK, top: "sleeveless" })).toBe("skin");
    expect(partFor("LeftArm", SHIRT, { ...DEFAULT_LOOK, top: "tshirt" })).toBe("top");
    expect(partFor("LeftForeArm", SKIN, { ...DEFAULT_LOOK, top: "tshirt" })).toBe("skin");
    expect(partFor("LeftForeArm", SKIN, { ...DEFAULT_LOOK, top: "longsleeve" })).toBe("top");
    // Hands stay bare even in long sleeves.
    expect(partFor("LeftHand", SKIN, { ...DEFAULT_LOOK, top: "longsleeve" })).toBe("skin");
  });

  it("bares the legs for shorts and skirts, and puts shoes on unless barefoot", () => {
    expect(partFor("LeftLeg", PANTS, { ...DEFAULT_LOOK, bottom: "pants" })).toBe("bottom");
    expect(partFor("LeftLeg", PANTS, { ...DEFAULT_LOOK, bottom: "shorts" })).toBe("skin");
    expect(partFor("LeftUpLeg", PANTS, { ...DEFAULT_LOOK, bottom: "shorts" })).toBe("bottom");
    expect(partFor("LeftFoot", SKIN, { ...DEFAULT_LOOK, shoes: "sneakers" })).toBe("shoes");
    expect(partFor("LeftFoot", SKIN, { ...DEFAULT_LOOK, shoes: "barefoot" })).toBe("skin");
    expect(partFor("Head", 2, { ...DEFAULT_LOOK, hairStyle: "bald" })).toBe("skin");
  });

  it("dresses trainers to suit a man or a woman, the same way every time", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const woman = randomLook(seed, "female");
      const man = randomLook(seed, "male");
      expect(woman.body).toBe("female");
      expect(["long", "ponytail", "bun", "braids", "curly"]).toContain(woman.hairStyle);
      expect(["short", "buzz", "spiky", "curly", "bald"]).toContain(man.hairStyle);
      expect(man.top).not.toBe("dress");
      expect(randomLook(seed, "female")).toEqual(woman);
    }
  });

  it("makes almost every trainer look different from every other", () => {
    const looks = new Set(Array.from({ length: 100 }, (_, seed) => JSON.stringify(randomLook(seed * 7919 + 13, seed % 2 ? "male" : "female"))));
    expect(looks.size).toBe(100);
  });
});
