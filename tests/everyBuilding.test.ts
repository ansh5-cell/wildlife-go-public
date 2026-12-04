// Checks every building on campus, not just a few: each has stairs, a second floor, a way onto it,
// and some random stuff up there.
import { describe, expect, it } from "vitest";
import { createClimbing } from "../src/climbing";
import { type CampusData, createCampusMap } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { distanceInMeters, type LngLat, pointInDirection } from "../src/geo";
import { FURNITURE_BY_LOOK, furnitureSpots } from "../src/loungeFurniture";
import { floorAreaSquareMeters } from "../src/spawnGenerator";
import { distanceFromStairs, heightOnStairs } from "../src/stairs";
import { upperFloorsOf } from "../src/upperFloors";

const campus = createCampusMap(campusData as CampusData);
const climbing = createClimbing(campus, () => true);
const buildings = campus.data.buildings.features.map((feature) => feature.properties.id);
// Each test walks through all 2,426 buildings, so they get longer than the usual 5 seconds.
const WHOLE_CAMPUS_TIMEOUT_MS = 180_000;

// Steps off the stairs at the second floor's height, in whichever sideways or backward direction has room,
// the way a player would, and returns the height they end up standing at.
function stepOffAtSecondFloor(buildingId: number): number | null {
  const stairs = climbing.stairsOf(buildingId);
  const [floor] = upperFloorsOf(campus, buildingId);
  if (stairs === null || floor === undefined) {
    return null;
  }
  const climber = createClimbing(campus, () => true);
  const along = (floor / stairs.topHeight) * stairs.lengthMeters;
  let location: LngLat = stairs.bottom;
  for (let walked = 0; walked <= along; walked += 0.1) {
    location = pointInDirection(stairs.bottom, stairs.bearing, walked);
    climber.update(location, 1 / 30);
  }
  for (const turn of [90, -90, 45, -45, 135, -135]) {
    let spot = location;
    for (let step = 0; step < 30; step++) {
      const next = pointInDirection(spot, stairs.bearing + turn, 0.1);
      if (climber.isStepBlocked(spot, next, 0)) {
        break;
      }
      spot = next;
    }
    if (distanceFromStairs(stairs, spot) > 0.2) {
      for (let frame = 0; frame < 60; frame++) {
        climber.update(spot, 1 / 30);
      }
      return climber.elevation();
    }
  }
  return null;
}

describe("every building", { timeout: WHOLE_CAMPUS_TIMEOUT_MS }, () => {
  it("has stairs inside it, rising from the floor to the roof", () => {
    const missing = buildings.filter((buildingId) => climbing.stairsOf(buildingId) === null);
    expect(missing).toEqual([]);
    const outside = buildings.filter((buildingId) => {
      const stairs = climbing.stairsOf(buildingId);
      return stairs !== null && !campus.isInsideBuildingNumber(stairs.bottom, buildingId);
    });
    expect(outside).toEqual([]);
    for (const buildingId of buildings) {
      const stairs = climbing.stairsOf(buildingId);
      if (stairs !== null) {
        expect(heightOnStairs(stairs, stairs.bottom)).toBe(0);
        expect(heightOnStairs(stairs, stairs.top)).toBeCloseTo(campus.roofHeight(buildingId), 1);
      }
    }
  });

  it("lets the player climb every staircase to the roof at walking speed, even ladder-steep ones", () => {
    const tooSteep: number[] = [];
    // About one frame of walking.
    const stepMeters = 8 / 60;
    for (const buildingId of buildings) {
      const stairs = climbing.stairsOf(buildingId);
      if (stairs === null) {
        continue;
      }
      const climber = createClimbing(campus, () => true);
      for (let walked = 0; walked <= stairs.lengthMeters; walked += stepMeters) {
        climber.update(pointInDirection(stairs.bottom, stairs.bearing, walked), 1 / 60);
      }
      climber.update(stairs.top, 1 / 60);
      if (Math.abs(climber.elevation() - campus.roofHeight(buildingId)) > 0.1) {
        tooSteep.push(buildingId);
      }
    }
    expect(tooSteep).toEqual([]);
  });

  it("has a second floor between the ground and the roof", () => {
    for (const buildingId of buildings) {
      const [floor] = upperFloorsOf(campus, buildingId);
      expect(floor).toBeGreaterThanOrEqual(2);
      expect(floor).toBeLessThan(campus.roofHeight(buildingId));
    }
  });

  it("lets the player step off the stairs onto the second floor", () => {
    const stuck: { name: string; area: number }[] = [];
    for (const buildingId of buildings) {
      const [floor] = upperFloorsOf(campus, buildingId);
      const standing = stepOffAtSecondFloor(buildingId);
      if (standing === null || Math.abs(standing - floor) > 0.2) {
        stuck.push({
          name: campus.buildingName(buildingId) ?? String(buildingId),
          area: Math.round(floorAreaSquareMeters(campus.buildingOutline(buildingId))),
        });
      }
    }
    // Only the tiniest structures (about a meter wide, like covered walkways) have no room to stand
    // beside their ladder.
    expect(stuck.filter(({ area }) => area >= 30)).toEqual([]);
  });

  it("puts some random stuff on every second floor with room for it", () => {
    const empty: string[] = [];
    for (const buildingId of buildings) {
      const outline = campus.buildingOutline(buildingId);
      const area = floorAreaSquareMeters(outline);
      if (area < 40) {
        continue;
      }
      const stairs = climbing.stairsOf(buildingId);
      const look = campus.data.buildings.features[buildingId].properties.look;
      const spots = furnitureSpots(
        buildingId,
        FURNITURE_BY_LOOK[look] ?? FURNITURE_BY_LOOK.brick,
        outline,
        area,
        (location) => campus.isInsideBuildingNumber(location, buildingId),
        (location, clearance) => stairs === null || distanceFromStairs(stairs, location) >= clearance,
        distanceInMeters,
      );
      if (spots.length === 0) {
        empty.push(campus.buildingName(buildingId) ?? String(buildingId));
      }
    }
    expect(empty).toEqual([]);
  });
});
