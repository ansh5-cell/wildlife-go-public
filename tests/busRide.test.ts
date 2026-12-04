// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dropOffAtUnion, nearestStopHint, rideOfferAt } from "../src/busRide";
import { doorFacing } from "../src/campusDoors";
import { type CampusData, createCampusMap } from "../src/campusMap";
import campusData from "../public/campusMap.json";
import { distanceInMeters, pointInDirection } from "../src/geo";

const campus = createCampusMap(campusData as CampusData);
const stop = campus.busStops.find((candidate) => campus.buildingAt(candidate.location) === null) ?? campus.busStops[0];
const atStop = pointInDirection(stop.location, 0, 3);

describe("campus buses", () => {
  it("has the real campus bus stops", () => {
    expect(campus.busStops.length).toBeGreaterThan(50);
    expect(campus.busStops.some((busStop) => busStop.name === "Gregory at Library")).toBe(true);
  });

  it("only takes the player when they're out of Illini Balls and at a stop", () => {
    expect(rideOfferAt(atStop, 0, campus)).toEqual({ kind: "ride", stop: campus.nearestBusStop(atStop) });
    expect(rideOfferAt(atStop, 3, campus).kind).toBe("notYet");
    expect(rideOfferAt(pointInDirection(stop.location, 0, 500), 0, campus).kind).not.toBe("ride");
  });

  it("points the way to the nearest stop", () => {
    const farAway = pointInDirection(stop.location, 90, 120);
    const hint = nearestStopHint(farAway, campus) ?? "";
    expect(hint).toContain("Out of Illini Balls! Nearest bus stop:");
    expect(hint).toContain("Ride it to the Illini Union.");
  });

  it("drops the player just outside the Illini Union's door, facing it", () => {
    const union = campus.buildingNamed("Illini Union");
    const door = campus.doors.find((candidate) => candidate.buildingId === union && doorFacing(candidate, campus) !== null);
    if (door === undefined) {
      throw new Error("The Illini Union has no door");
    }
    const facing = doorFacing(door, campus) ?? 0;
    const { location, heading } = dropOffAtUnion(door, facing);
    expect(distanceInMeters(location, door.location)).toBeCloseTo(4, 0);
    expect(campus.buildingAt(location)).toBeNull();
    expect(((heading - facing) % 360 + 360) % 360).toBeCloseTo(180, 5);
  });
});
