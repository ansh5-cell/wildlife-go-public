import { describe, expect, it } from "vitest";
import { battleAnimal, typesOf } from "../src/battleData";
import { ATTACK_METERS, demonsAreOut, demonTeam, isNight, makeDemon, moveDemon, SENSE_METERS } from "../src/demons";
import { distanceInMeters, type LngLat, pointInDirection } from "../src/geo";

const quad: LngLat = [-88.2272, 40.1075];

describe("night demons", () => {
  it("come out only at night, and only after the championship (or on the test link)", () => {
    const night = new Date(2026, 10, 19, 22, 0);
    const day = new Date(2026, 10, 19, 14, 0);
    expect(isNight(night)).toBe(true);
    expect(isNight(new Date(2026, 10, 19, 3, 0))).toBe(true);
    expect(isNight(day)).toBe(false);
    expect(demonsAreOut(night, 0)).toBe(false);
    expect(demonsAreOut(night, 1)).toBe(true);
    expect(demonsAreOut(day, 1)).toBe(false);
    expect(demonsAreOut(day, 0, true)).toBe(true);
  });

  it("fight alone with their own Night Art's powers, not with animals", () => {
    const demons = Array.from({ length: 8 }, (_, seed) => makeDemon(seed, quad, () => 0.5));
    expect(new Set(demons.map((demon) => demon.art.name)).size).toBeGreaterThan(3);
    for (const demon of demons) {
      expect(typesOf(demon.creature)).toEqual(demon.art.types);
      const team = demonTeam(demon);
      expect(team).toHaveLength(1);
      expect(team[0].animal).toBe(demon.creature);
      expect(team[0].apexStone).toBe(false);
      const moveNames = battleAnimal(demon.creature).moves.map((move) => move.name);
      for (const power of demon.art.powers) {
        expect(moveNames).toContain(power.name);
      }
    }
  });

  it("wander when far away, then hunt the player down and attack", () => {
    const demon = makeDemon(1, quad, () => 0.5);
    demon.location = pointInDirection(quad, 90, SENSE_METERS * 3);
    const far = moveDemon(demon, quad, 1);
    expect(far.hunting).toBe(false);
    demon.location = pointInDirection(quad, 90, SENSE_METERS - 5);
    let attacked = false;
    for (let second = 0; second < 60 && !attacked; second++) {
      const before = distanceInMeters(demon.location, quad);
      const { attacks, hunting } = moveDemon(demon, quad, 1);
      attacked = attacks;
      if (!attacks) {
        expect(hunting).toBe(true);
        expect(distanceInMeters(demon.location, quad)).toBeLessThan(before);
      }
    }
    expect(attacked).toBe(true);
    expect(distanceInMeters(demon.location, quad)).toBeLessThanOrEqual(ATTACK_METERS);
  });

  it("attack from close enough that the player's animal fits in between", () => {
    expect(ATTACK_METERS).toBeGreaterThanOrEqual(4);
    expect(ATTACK_METERS).toBeLessThan(SENSE_METERS);
  });

  it("follow the player up to their floor, and only attack once they're on it", () => {
    const thirdFloor = 8;
    const demon = makeDemon(2, quad, () => 0.5);
    demon.location = pointInDirection(quad, 0, ATTACK_METERS - 1);
    const first = moveDemon(demon, quad, 0.1, () => 0.5, thirdFloor);
    expect(first.hunting).toBe(true);
    expect(first.attacks).toBe(false);
    let attacked = false;
    for (let second = 0; second < 30 && !attacked; second++) {
      attacked = moveDemon(demon, quad, 1, () => 0.5, thirdFloor).attacks;
    }
    expect(attacked).toBe(true);
    expect(Math.abs(demon.height - thirdFloor)).toBeLessThan(1);
  });

  it("go back down to the ground when they lose the player", () => {
    const demon = makeDemon(3, quad, () => 0.5);
    demon.height = 6;
    demon.location = pointInDirection(quad, 180, SENSE_METERS * 3);
    for (let second = 0; second < 10; second++) {
      moveDemon(demon, quad, 1, () => 0.5, 6);
    }
    expect(demon.height).toBe(0);
  });
});
