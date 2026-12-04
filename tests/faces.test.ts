import { describe, expect, it } from "vitest";
import { cleanLook, randomLook } from "../src/characterLook";
import { animeFace, type FaceTraits, faceFromSeed } from "../src/faces";
import { GYM_STORIES, KAI, PROFESSOR_MARSH } from "../src/storyCharacters";

// How different two faces are: the biggest difference in any one shape, as a share of its range.
function difference(first: FaceTraits, second: FaceTraits): number {
  const ranges: Partial<Record<keyof FaceTraits, number>> = {
    headWidth: 0.2,
    headHeight: 0.14,
    jaw: 0.38,
    noseLength: 1.15,
    noseWidth: 0.7,
    eyeSize: 0.022,
    eyeSpacing: 0.055,
    eyeTilt: 0.35,
    browAngle: 0.55,
    mouthWidth: 0.1,
    smile: 0.8,
  };
  return Math.max(...Object.entries(ranges).map(([key, range]) => Math.abs((first[key as keyof FaceTraits] as number) - (second[key as keyof FaceTraits] as number)) / (range as number)));
}

describe("faces", () => {
  it("never gives two of 300 campus trainers the same face", () => {
    const faces = Array.from({ length: 300 }, (_, index) => {
      const look = randomLook(index * 7919 + 3, index % 2 === 0 ? "male" : "female");
      return faceFromSeed(look.face, look.body, look.skin);
    });
    for (let first = 0; first < faces.length; first++) {
      for (let second = first + 1; second < faces.length; second++) {
        expect(difference(faces[first], faces[second]), `trainers ${first} and ${second}`).toBeGreaterThan(0.12);
      }
    }
  });

  it("gives every story character their own face, build, and height", () => {
    const looks = [PROFESSOR_MARSH.look, KAI.look, ...Object.values(GYM_STORIES).map((story) => story.look)];
    expect(new Set(looks.map((look) => look.face)).size).toBe(looks.length);
    expect(new Set(looks.map((look) => look.build)).size).toBe(4);
    const heights = looks.map((look) => look.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.2);
  });

  it("keeps a player's face, and gives looks saved before faces different ones", () => {
    expect(cleanLook({ face: 12345 }).face).toBe(12345);
    expect(cleanLook({ hairColor: "#1c1410" }).face).not.toBe(cleanLook({ hairColor: "#e8d080" }).face);
    expect(cleanLook({ face: -4 }).face).not.toBe(-4);
  });

  it("keeps Harper's sporty outfit layers hers, and never lets a saved look add them", () => {
    const sporty = Object.entries(GYM_STORIES).filter(([, story]) => story.look.sporty === true).map(([type]) => type);
    expect(sporty).toEqual(["Normal"]);
    expect(cleanLook({ sporty: true }).sporty).toBeUndefined();
  });

  it("draws everyone anime-style without changing their features, and keeps every face different", () => {
    const faces = Array.from({ length: 200 }, (_, index) => {
      const look = randomLook(index * 7919 + 3, index % 2 === 0 ? "male" : "female");
      return faceFromSeed(look.face, look.body, look.skin);
    });
    const anime = faces.map(animeFace);
    anime.forEach((face, index) => {
      expect([face.facialHair, face.irisColor, face.freckles, face.mole]).toEqual([faces[index].facialHair, faces[index].irisColor, faces[index].freckles, faces[index].mole]);
      expect(face.eyeSize).toBeGreaterThan(faces[index].eyeSize);
    });
    for (let first = 0; first < anime.length; first++) {
      for (let second = first + 1; second < anime.length; second++) {
        expect(difference(anime[first], anime[second]), `faces ${first} and ${second}`).toBeGreaterThan(0.05);
      }
    }
  });

  it("only gives men facial hair", () => {
    for (let seed = 0; seed < 200; seed++) {
      expect(faceFromSeed(seed, "female", "#e0a878").facialHair).toBe("none");
    }
  });
});
