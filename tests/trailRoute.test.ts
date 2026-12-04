import { describe, expect, it } from "vitest";
import { distanceInMeters, type LngLat, pointInDirection } from "../src/geo";
import { findRoute, routeLength } from "../src/trailRoute";

const QUAD: LngLat = [-88.2272, 40.1074];

// A 100 m by 100 m building centered 150 m east of the Quad.
const middle = pointInDirection(QUAD, 90, 150);
const corner = (bearing: number) => pointInDirection(middle, bearing, 50 * Math.SQRT2);
const [south, north] = [corner(135)[1], corner(45)[1]];
const [west, east] = [corner(315)[0], corner(45)[0]];
const insideBuilding = ([lng, lat]: LngLat) => lng > west && lng < east && lat > south && lat < north;

describe("the trail to a trainer", () => {
  it("goes straight when nothing is in the way", () => {
    const goal = pointInDirection(QUAD, 0, 200);
    const route = findRoute(QUAD, goal, () => false);
    expect(route[0]).toEqual(QUAD);
    expect(route[route.length - 1]).toEqual(goal);
    expect(routeLength(route)).toBeLessThan(205);
  });

  it("goes around a building instead of through it, and every step of it is walkable", () => {
    const goal = pointInDirection(QUAD, 90, 300);
    const route = findRoute(QUAD, goal, insideBuilding);
    expect(distanceInMeters(route[route.length - 1], goal)).toBeLessThan(1);
    // Check every meter along the way.
    for (let leg = 1; leg < route.length; leg++) {
      const meters = distanceInMeters(route[leg - 1], route[leg]);
      for (let step = 0; step <= meters; step++) {
        const share = meters === 0 ? 0 : step / meters;
        const at: LngLat = [route[leg - 1][0] + (route[leg][0] - route[leg - 1][0]) * share, route[leg - 1][1] + (route[leg][1] - route[leg - 1][1]) * share];
        expect(insideBuilding(at)).toBe(false);
      }
    }
    // Around, but not far around: the straight line is 300 m.
    expect(routeLength(route)).toBeGreaterThan(300);
    expect(routeLength(route)).toBeLessThan(450);
  });

  it("falls back to a straight line when there's no way around", () => {
    const walledIn = (spot: LngLat) => distanceInMeters(spot, QUAD) > 20 && distanceInMeters(spot, QUAD) < 40;
    const goal = pointInDirection(QUAD, 0, 300);
    expect(findRoute(QUAD, goal, walledIn)).toEqual([QUAD, goal]);
  });
});
