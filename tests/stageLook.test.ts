import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { COAT_PLANS, coatWeights } from "../src/stageCoat";
import { findHead, STAGE_SHAPES, stagePoint } from "../src/stageLook";
import { placeMarkings, type SurfacePoint } from "../src/stageMarkings";

// A simple four-legged animal facing +z: legs at the bottom, a body, and a head at the front top.
const head = [new Vector3(0, 1.2, 1), new Vector3(0.15, 1.1, 0.9), new Vector3(-0.15, 1.1, 0.9), new Vector3(0, 1.3, 0.85)];
const body = [new Vector3(0.3, 0.6, 0.5), new Vector3(-0.3, 0.9, -0.8), new Vector3(0.3, 0.9, -0.8), new Vector3(0, 1, 0)];
const feet = [new Vector3(0.3, 0, 0.5), new Vector3(-0.3, 0, -0.8)];
const animal = [...head, ...body, ...feet];

describe("a young animal's look", () => {
  it("finds the head at the front top of the body", () => {
    const found = findHead(animal);
    expect(found.middle.z).toBeGreaterThan(0.5);
    expect(found.middle.y).toBeGreaterThan(0.9);
  });

  it("gives a kid a bigger head and shorter legs than a teen, and a teen than an adult", () => {
    const found = findHead(animal);
    const headWidth = (stage: keyof typeof STAGE_SHAPES) => stagePoint(head[1], found, STAGE_SHAPES[stage]).distanceTo(stagePoint(head[2], found, STAGE_SHAPES[stage]));
    const bodyHeight = (stage: keyof typeof STAGE_SHAPES) => stagePoint(body[1], found, STAGE_SHAPES[stage]).y;
    expect(headWidth("baby")).toBeGreaterThan(headWidth("kid"));
    expect(headWidth("kid")).toBeGreaterThan(headWidth("adult"));
    expect(bodyHeight("baby")).toBeLessThan(bodyHeight("kid"));
    expect(bodyHeight("kid")).toBeLessThan(bodyHeight("adult"));
    // Feet stay on the ground, and an adult is unchanged.
    expect(stagePoint(feet[0], found, STAGE_SHAPES.baby).y).toBeCloseTo(0);
    expect(stagePoint(body[0], found, STAGE_SHAPES.adult).distanceTo(body[0])).toBeCloseTo(0);
  });
});

// A round body with a head at the front top, as surface points facing outward.
function ball(middle: Vector3, radius: number): SurfacePoint[] {
  const points: SurfacePoint[] = [];
  for (let around = 0; around < 24; around++) {
    for (let up = 1; up < 12; up++) {
      const normal = new Vector3().setFromSphericalCoords(1, (up / 12) * Math.PI, (around / 24) * Math.PI * 2);
      points.push({ point: middle.clone().addScaledVector(normal, radius), normal });
    }
  }
  return points;
}
const surface = [...ball(new Vector3(0, 0.8, 0), 0.45), ...ball(new Vector3(0, 1.25, 0.55), 0.2), { point: new Vector3(0, 0, 0), normal: new Vector3(0, -1, 0) }];

describe("a young animal's design", () => {
  const place = (stage: "baby" | "kid" | "adult") => placeMarkings(surface, findHead(surface.map(({ point }) => point)), stage);

  it("gives a kid baby spots on its back and a tuft on its head, and no crest", () => {
    const kid = place("baby");
    expect(kid.spots.length).toBeGreaterThanOrEqual(8);
    expect(kid.spots.every((spot: { at: Vector3 }) => spot.at.y > 0.6)).toBe(true);
    expect(kid.tuft.length).toBeGreaterThan(0);
    expect(kid.crest).toHaveLength(0);
  });

  it("gives a teen a short crest instead of spots, and an adult a taller, fuller crest in its type color", () => {
    const teen = place("kid");
    const adult = place("adult");
    expect(teen.crest.length).toBeGreaterThanOrEqual(3);
    expect(teen.spots).toHaveLength(0);
    expect(teen.tuft).toHaveLength(0);
    expect(adult.crest.length).toBeGreaterThan(teen.crest.length);
    expect(adult.crest[0].height).toBeGreaterThan(teen.crest[0].height);
    expect(adult.crestColor).toBeGreaterThan(teen.crestColor);
    expect(adult.spots).toHaveLength(0);
  });

  it("paints the coat bolder at each stage: stripes on the back, colored tips, and a chest patch", () => {
    const frame = findHead(surface.map(({ point }) => point));
    const total = (stage: "baby" | "kid" | "adult") =>
      surface.reduce((sum, { point, normal }) => {
        const { first, second } = coatWeights(point, normal, frame, COAT_PLANS[stage]);
        return sum + first + second;
      }, 0);
    expect(total("kid")).toBeGreaterThan(total("baby"));
    expect(total("adult")).toBeGreaterThan(total("kid"));
    // A kid has no stripes or chest patch: only a hint of color at its tips.
    const back = surface.filter(({ point }) => point.y > 1 && point.z < 0 && Math.abs(point.x) < 0.2);
    expect(back.some(({ point, normal }) => coatWeights(point, normal, frame, COAT_PLANS.adult).first > 0.3)).toBe(true);
    expect(back.every(({ point, normal }) => coatWeights(point, normal, frame, COAT_PLANS.baby).first < 0.31)).toBe(true);
  });
});
