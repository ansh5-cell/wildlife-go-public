import { describe, expect, it } from "vitest";
import { ANIMALS } from "../src/animals";
import { arenaBonus } from "../src/battle";
import { battleAnimal, typesOf } from "../src/battleData";
import campusData from "../public/campusMap.json";
import { type CampusData, createCampusMap } from "../src/campusMap";
import { distanceInMeters, type LngLat } from "../src/geo";
import { canChallengeGym, GYM_LEADERS, GYM_SIZE, placeGymLeaders } from "../src/gyms";
import { createSavedGame } from "../src/savedGame";
import { STADIUM_WEATHER, stadiumSummary } from "../src/stadiumWeather";
import { TRAINER_TYPES, trainerTitle } from "../src/trainerBots";

const QUAD: LngLat = [-88.2272, 40.1074];
const campus = createCampusMap(campusData as unknown as CampusData);
const animal = (name: string) => ANIMALS.find((each) => each.name === name) ?? ANIMALS[0];

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

describe("Gym Leaders", () => {
  const leaders = placeGymLeaders(campus);

  it("has one Gym Leader for every trainer type, each with their own name", () => {
    expect(GYM_LEADERS.map((gym) => gym.type).sort()).toEqual([...TRAINER_TYPES].sort());
    expect(new Set(GYM_LEADERS.map((gym) => gym.name)).size).toBe(GYM_LEADERS.length);
    expect(leaders).toHaveLength(GYM_LEADERS.length);
  });

  it("stands each one outside their real campus building, on open ground, within reach of the Quad", () => {
    for (const leader of leaders) {
      const gym = GYM_LEADERS.find((each) => each.type === leader.type);
      const building = campus.buildingNamed(gym?.building ?? "");
      expect(building, gym?.building).not.toBeNull();
      expect(campus.isInsideBuilding(leader.home)).toBe(false);
      expect(distanceInMeters(leader.home, QUAD)).toBeLessThan(2000);
      expect(trainerTitle(leader)).toBe(`${leader.type} Gym Leader ${leader.name}`);
    }
  });

  it("brings a 3v3 team of their own type, fully grown", () => {
    for (const leader of leaders) {
      expect(leader.team.slice(0, GYM_SIZE).every((member) => typesOf(member).includes(leader.type as never))).toBe(true);
      expect(leader.stages.every((stage) => stage === "adult")).toBe(true);
    }
  });

  it("only takes challengers who have caught at least 3 animals, and badges are kept", () => {
    const storage = memoryStorage();
    const game = createSavedGame(storage);
    expect(canChallengeGym(game)).toBe(false);
    for (const name of ["Lion", "Tiger", "Red Fox"]) {
      game.addCaught({ spawnId: name, taxonId: animal(name).taxonId, name, caughtAt: "2026-11-07T12:00:00Z" });
    }
    expect(canChallengeGym(game)).toBe(true);
    game.earnBadge("Fire");
    const reloaded = createSavedGame(storage);
    expect(reloaded.hasBadge("Fire")).toBe(true);
    expect(reloaded.hasBadge("Water")).toBe(false);
    expect(reloaded.badges()).toEqual(["Fire"]);
  });
});

describe("stadium weather", () => {
  it("rains in the Water stadium: Water and Electric moves are stronger, Fire moves weaker", () => {
    const lion = battleAnimal(animal("Lion"));
    const rain = STADIUM_WEATHER.Water;
    expect(rain.name).toBe("Rain");
    expect(arenaBonus("Water", "Water", lion)).toBeGreaterThan(1);
    expect(arenaBonus("Water", "Electric", lion)).toBeGreaterThan(1);
    expect(arenaBonus("Water", "Fire", lion)).toBeLessThan(1);
    expect(arenaBonus("Water", "Grass", lion)).toBe(1);
    expect(stadiumSummary("Water")).toMatch(/Rain.*Water and Electric moves are stronger.*Fire moves are weaker/);
  });

  it("gives every stadium its own weather that helps its own type most", () => {
    const lion = battleAnimal(animal("Lion"));
    for (const type of TRAINER_TYPES) {
      const own = arenaBonus(type, type, lion);
      for (const other of TRAINER_TYPES) {
        expect(arenaBonus(type, other, lion)).toBeLessThanOrEqual(own);
      }
    }
  });
});
