import { describe, expect, it } from "vitest";
import campusData from "../public/campusMap.json";
import { type CampusData, createCampusMap } from "../src/campusMap";
import { DORM_FLOORS, dormFloorAt, type DormLayout, dormLayout, stepHitsDormWall } from "../src/dormLayout";
import { interactionLabel, interactionNear } from "../src/dormInteractions";
import { residentsOf, roommatesOf } from "../src/dormResidents";
import { FRIEND_ROOMS, friendTeam } from "../src/dormFriends";
import { buildingVisitFrom, dormVisitFrom } from "../src/dormVisit";
import { MAX_HEARTS } from "../src/growth";
import { typesOf } from "../src/battleData";
import { dormLayoutFor } from "../src/interior3d";
import { distanceInMeters, pointInDirection } from "../src/geo";
import { staircaseFor } from "../src/stairs";
import { upperFloorsOf } from "../src/upperFloors";

const campus = createCampusMap(campusData as CampusData);
const halls = campus.data.buildings.features.map((building) => building.properties.id).filter((id) => campus.isDorm(id));
const layoutOf = (id: number) => dormLayout(campus.buildingOutline(id), staircaseFor(campus, id), campus.doors.filter((door) => door.buildingId === id).map((door) => door.location));
const layouts = new Map<number, DormLayout | null>(halls.map((id) => [id, layoutOf(id)]));

describe("residence halls", () => {
  it("are every named residence hall on campus, including Weston, Scott, Snyder, and Hopkins", () => {
    const names = halls.map((id) => campus.buildingName(id));
    for (const hall of ["Weston Hall", "Scott Hall", "Snyder Hall", "Hopkins Hall", "Allen Hall", "Busey Hall", "Nugent Hall", "Wassaja Hall", "Bousfield Hall", "Oglesby Hall", "Trelease Hall"]) {
      expect(names, hall).toContain(hall);
    }
    expect(names.every((name) => /\b(Hall|Halls|Residence)\b/.test(name ?? ""))).toBe(true);
  });

  it("have 4 floors, tall enough to stand on each", () => {
    for (const id of halls) {
      expect(upperFloorsOf(campus, id), campus.buildingName(id) ?? "").toEqual([3.2, 6.4, 9.6]);
      expect(campus.roofHeight(id)).toBeGreaterThan(12.8);
    }
    expect([0, 3.2, 6.4, 9.6].map(dormFloorAt)).toEqual([1, 2, 3, 4]);
  });

  it("number rooms 100–199 on the first floor, 200–299 on the second, and so on, with a boys' and girls' bathroom and a lounge on every floor", () => {
    for (const id of halls) {
      const layout = layouts.get(id);
      const name = campus.buildingName(id) ?? "";
      expect(layout, name).not.toBeNull();
      for (let floor = 1; floor <= DORM_FLOORS; floor++) {
        const rooms = layout?.rooms.filter((room) => room.floor === floor) ?? [];
        const numbers = rooms.filter((room) => room.kind === "room").map((room) => Number(room.label));
        expect(numbers.length, `${name} floor ${floor}`).toBeGreaterThan(0);
        expect(numbers.every((number) => number >= floor * 100 && number <= floor * 100 + 99), `${name} floor ${floor}`).toBe(true);
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(rooms.filter((room) => room.kind === "boys").map((room) => room.label)).toEqual(["Boys' bathroom"]);
        expect(rooms.filter((room) => room.kind === "girls").map((room) => room.label)).toEqual(["Girls' bathroom"]);
        expect(rooms.filter((room) => room.kind === "lounge")).toHaveLength(1);
      }
    }
  });

  it("keep every room inside its hall, clear of the stairs, and away from the doors", () => {
    for (const id of halls) {
      const layout = layouts.get(id);
      const stairs = staircaseFor(campus, id);
      const doors = campus.doors.filter((door) => door.buildingId === id);
      for (const room of layout?.rooms ?? []) {
        expect(room.corners.every((corner) => campus.isInsideBuildingNumber(corner, id)), `${campus.buildingName(id)} ${room.label}`).toBe(true);
        if (stairs !== null) {
          expect(room.corners.every((corner) => distanceInMeters(corner, stairs.bottom) > 0.5 && distanceInMeters(corner, stairs.top) > 0.5)).toBe(true);
        }
        expect(doors.every((door) => room.corners.every((corner) => distanceInMeters(corner, door.location) > 1.5)), `${campus.buildingName(id)} ${room.label}`).toBe(true);
      }
    }
  });

  it("let you walk from an entrance into every room, through doorways only", { timeout: 120_000 }, () => {
    for (const name of ["Weston Hall", "Busey Hall", "Allen Hall", "Noble Hall"]) {
      const id = halls.find((each) => campus.buildingName(each) === name) ?? -1;
      const layout = layoutOf(id);
      if (layout === null) {
        throw new Error(`${name} has no layout`);
      }
      // Walk a grid of spots inside the hall from its first door, never stepping through a room wall.
      const step = 0.6;
      const key = (point: [number, number]) => `${Math.round(point[0] / 1e-6)},${Math.round(point[1] / 1e-6)}`;
      const door = campus.doors.find((each) => each.buildingId === id);
      if (door === undefined) {
        throw new Error(`${name} has no door`);
      }
      const start = [0, 90, 180, 270].map((bearing) => pointInDirection(door.location, bearing, 1.5)).find((spot) => campus.isInsideBuildingNumber(spot, id));
      if (start === undefined) {
        throw new Error(`${name}'s door leads nowhere`);
      }
      const seen = new Map<string, [number, number]>([[key(start), start]]);
      const queue: [number, number][] = [start];
      while (queue.length > 0) {
        const here = queue.pop() as [number, number];
        for (const bearing of [0, 90, 180, 270]) {
          const next = pointInDirection(here, bearing, step);
          if (!seen.has(key(next)) && campus.isInsideBuildingNumber(next, id) && !stepHitsDormWall(layout, here, next)) {
            seen.set(key(next), next);
            queue.push(next);
          }
        }
        if (seen.size > 40_000) {
          break;
        }
      }
      const spots = [...seen.values()];
      const unreachable = layout.rooms
        .filter((room) => room.floor === 1)
        .filter((room) => !spots.some((spot) => distanceInMeters(spot, room.middle) < 0.9))
        .map((room) => room.label);
      expect(unreachable, name).toEqual([]);
    }
  });

  it("have solid room walls, with doorways to walk through", () => {
    const layout = layouts.get(halls.find((id) => campus.buildingName(id) === "Weston Hall") ?? -1);
    const room = layout?.rooms.find((each) => each.kind === "room");
    expect(room).toBeDefined();
    if (layout === null || layout === undefined || room === undefined) {
      return;
    }
    // Straight in through the doorway: open. Through the wall beside it: blocked.
    expect(stepHitsDormWall(layout, pointInDirection(room.door, 0, 0), room.middle)).toBe(false);
    const [sideA, sideB] = room.corners;
    const besideDoor: [number, number] = [room.door[0] + (sideA[0] - room.door[0]) * 0.7, room.door[1] + (sideA[1] - room.door[1]) * 0.7];
    const hallwaySide: [number, number] = [besideDoor[0] - (room.middle[0] - room.door[0]) * 0.3, besideDoor[1] - (room.middle[1] - room.door[1]) * 0.3];
    const roomSide: [number, number] = [besideDoor[0] + (room.middle[0] - room.door[0]) * 0.3, besideDoor[1] + (room.middle[1] - room.door[1]) * 0.3];
    expect(stepHitsDormWall(layout, hallwaySide, roomSide)).toBe(true);
    expect(sideB).toBeDefined();
  });

  it("put two beds, two desks, a fridge, and two roommates in every bedroom", () => {
    const id = halls.find((each) => campus.buildingName(each) === "Weston Hall") ?? -1;
    const layout = layouts.get(id);
    if (layout === null || layout === undefined) {
      throw new Error("Weston Hall has no layout");
    }
    const bedrooms = layout.rooms.filter((room) => room.kind === "room");
    expect(bedrooms.length).toBeGreaterThan(100);
    for (const room of bedrooms) {
      const furniture = room.furniture;
      expect(furniture, room.label).not.toBeNull();
      const spots = [...(furniture?.beds ?? []), ...(furniture?.desks ?? []), furniture?.fridge, ...(furniture?.roommates ?? [])];
      expect(spots).toHaveLength(7);
      expect(spots.every((spot) => spot !== undefined && campus.isInsideBuildingNumber(spot, id))).toBe(true);
      // Two roommates, the same people every visit.
      const roommates = roommatesOf(room, id);
      expect(roommates.map((each) => each.room)).toEqual([room.label, room.label]);
      expect(roommatesOf(room, id)).toEqual(roommates);
    }
    for (let floor = 1; floor <= DORM_FLOORS; floor++) {
      const others = residentsOf(layout, floor, id);
      expect(others.some((each) => each.room === "Lounge")).toBe(true);
      expect(others.filter((each) => each.walks !== null)).toHaveLength(1);
    }
  });

  it("let you talk to a roommate, open the fridge, or sit on a bed when you walk up to them", () => {
    const id = halls.find((each) => campus.buildingName(each) === "Weston Hall") ?? -1;
    const layout = layouts.get(id);
    const room = layout?.rooms.find((each) => each.kind === "room" && each.floor === 2);
    if (layout === null || layout === undefined || room === undefined || room.furniture === null) {
      throw new Error("no room to try");
    }
    const [maya] = roommatesOf(room, id);
    const present = [{ resident: maya, location: maya.spot }];
    expect(interactionNear(layout, 2, room.furniture.fridge, present)?.kind).toBe("fridge");
    expect(interactionNear(layout, 2, room.furniture.beds[0], present)?.kind).toBe("bed");
    expect(interactionNear(layout, 2, maya.spot, present)).toEqual({ kind: "talk", resident: maya });
    expect(interactionLabel({ kind: "talk", resident: maya })).toBe(`Talk to ${maya.name}`);
    // Rooms stack floor on floor: the same spot a floor up is the room above's fridge.
    const above = interactionNear(layout, 3, room.furniture.fridge, []);
    expect(above?.kind === "fridge" ? above.room.label : null).toBe(String(Number(room.label) + 100));
    // Out in the hallway, nothing's within reach.
    expect(interactionNear(layout, 2, room.door, [])).toBeNull();
  });

});

describe("Shreyas and Nihan's room", () => {
  it("is Townsend Hall 474, on the 4th floor, with the two of them living there", () => {
    const id = campus.buildingNamed("Townsend Hall") as number;
    const layout = dormLayoutFor(campus, id, staircaseFor(campus, id));
    const room = layout?.rooms.find((each) => each.label === "474");
    expect(room?.floor).toBe(4);
    expect(new Set(layout?.rooms.map((each) => `${each.floor}:${each.label}`)).size).toBe(layout?.rooms.length);
    const roommates = room === undefined ? [] : roommatesOf(room, id, "Townsend Hall");
    expect(roommates.map((each) => each.name)).toEqual(["Shreyas", "Nihan"]);
    expect(roommates.every((each) => each.isFriend === true && each.look.body === "male")).toBe(true);
    // Everyone else is a regular roommate.
    const other = layout?.rooms.find((each) => each.kind === "room" && each.label !== "474");
    expect(other === undefined ? [] : roommatesOf(other, id, "Townsend Hall").map((each) => each.isFriend)).toEqual([undefined, undefined]);
  });

  it("has a link that starts the player on the 4th floor, just outside their door, facing it", () => {
    const visit = dormVisitFrom("Townsend Hall 474", campus, (buildingId) => staircaseFor(campus, buildingId));
    const id = campus.buildingNamed("Townsend Hall") as number;
    const room = dormLayoutFor(campus, id, staircaseFor(campus, id))?.rooms.find((each) => each.label === "474");
    expect(visit).not.toBeNull();
    expect(visit?.height).toBeCloseTo(9.6);
    if (visit === null || room === undefined) {
      return;
    }
    expect(distanceInMeters(visit.spot, room.door)).toBeCloseTo(1, 1);
    expect(distanceInMeters(visit.spot, room.middle)).toBeGreaterThan(distanceInMeters(room.door, room.middle));
    expect(campus.isInsideBuildingNumber(visit.spot, id)).toBe(true);
    expect(dormVisitFrom("Townsend Hall 999", campus, () => null)).toBeNull();
    expect(dormVisitFrom("Not A Hall 474", campus, () => null)).toBeNull();
  });

  it("battle with the strongest team: six grown animals, each with an Apex Stone, a V Crystal, and a full bond, covering at least 10 types", () => {
    const team = friendTeam(FRIEND_ROOMS[0]);
    expect(team).toHaveLength(6);
    expect(team.every((member) => member.stage === "adult" && member.apexStone && member.vCrystal && member.bond === MAX_HEARTS)).toBe(true);
    expect(new Set(team.flatMap((member) => typesOf(member.animal))).size).toBeGreaterThanOrEqual(10);
  });

  it("has a link that starts the player just outside Townsend Hall's door", () => {
    const visit = buildingVisitFrom("Townsend Hall", campus);
    expect(visit).not.toBeNull();
    if (visit !== null) {
      expect(campus.isInsideBuilding(visit.spot)).toBe(false);
      expect(campus.buildingNamed("Townsend Hall")).not.toBeNull();
    }
    expect(buildingVisitFrom("Not A Hall", campus)).toBeNull();
  });
});
