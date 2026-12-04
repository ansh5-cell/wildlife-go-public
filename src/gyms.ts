// The Gym Leaders: one for every type, each standing outside a real campus building that fits their
// type. Beating one in a 3v3 in their type's stadium earns that type's badge; collect every badge to
// qualify for the championship. Gym battles use only animals the player has caught, no loaners.
import { type Animal, OUTDOOR_ANIMALS } from "./animals";
import { LARGEST_BATTLE } from "./battle";
import { type BattleType, typesOf } from "./battleData";
import { type CampusMap } from "./campusMap";
import type { Body } from "./characterLook";
import { GYM_STORIES } from "./storyCharacters";
import { dexEntries } from "./dex";
import { distanceInMeters, type LngLat, pointInDirection } from "./geo";
import { bearingBetween } from "./animalMovement";
import type { SavedGame } from "./savedGame";
import type { Trainer } from "./trainerBots";

export const GYM_SIZE = 3;
// How far out from their building's door a Gym Leader stands.
const STANDING_OUT_METERS = 8;

export interface GymLeader {
  type: BattleType;
  name: string;
  body: Body;
  building: string;
}

export const GYM_LEADERS: GymLeader[] = [
  { type: "Normal", name: "Harper", body: "female", building: "Henry Administration Building" },
  { type: "Fire", name: "Ignacio", body: "male", building: "Noyes Laboratory" },
  { type: "Water", name: "Marina", body: "female", building: "Campus Recreation Center East" },
  { type: "Electric", name: "Theo", body: "male", building: "Everitt Laboratory" },
  { type: "Grass", name: "Ivy", body: "female", building: "Burrill Hall" },
  { type: "Ice", name: "Freya", body: "female", building: "Armory" },
  { type: "Fighting", name: "Bruno", body: "male", building: "Huff Hall" },
  { type: "Poison", name: "Viola", body: "female", building: "Roger Adams Laboratory" },
  { type: "Ground", name: "Dusty", body: "male", building: "Natural History Building" },
  { type: "Flying", name: "Skye", body: "female", building: "University of Illinois Observatory" },
  { type: "Psychic", name: "Sabrina", body: "female", building: "Psychology Building" },
  { type: "Rock", name: "Flint", body: "male", building: "Altgeld Hall" },
  { type: "Ghost", name: "Morty", body: "male", building: "Smith Memorial Hall" },
  { type: "Dragon", name: "Drake", body: "male", building: "Krannert Center for the Performing Arts" },
  { type: "Dark", name: "Raven", body: "female", building: "Foellinger Auditorium" },
  { type: "Steel", name: "Jasmine", body: "female", building: "Materials Science & Engineering Building" },
  { type: "Fairy", name: "Celeste", body: "female", building: "Music Building" },
];

// A Gym Leader's team: the rarest animals of their type first (so their 3v3 team is all their type),
// filled out to 6 with others.
function gymTeam(type: BattleType): Animal[] {
  const order = ["Legendary", "Epic", "Rare", "Uncommon", "Common"];
  const ofType = OUTDOOR_ANIMALS.filter((animal) => typesOf(animal).includes(type)).sort(
    (first, second) => order.indexOf(first.rarity.name) - order.indexOf(second.rarity.name),
  );
  const team = ofType.slice(0, LARGEST_BATTLE);
  for (const animal of OUTDOOR_ANIMALS) {
    if (team.length >= LARGEST_BATTLE) {
      break;
    }
    if (!team.includes(animal)) {
      team.push(animal);
    }
  }
  return team;
}

// Where a Gym Leader stands: just outside their building's door that's closest to the middle of
// campus, on open ground.
function gymSpot(campus: CampusMap, buildingId: number): LngLat | null {
  const outline = campus.buildingOutline(buildingId);
  const middle: LngLat = [outline.reduce((sum, [lng]) => sum + lng, 0) / outline.length, outline.reduce((sum, [, lat]) => sum + lat, 0) / outline.length];
  const quad: LngLat = [-88.2272, 40.1074];
  const doors = campus.doors.filter((door) => door.buildingId === buildingId).sort((first, second) => distanceInMeters(first.location, quad) - distanceInMeters(second.location, quad));
  for (const door of doors) {
    for (let meters = STANDING_OUT_METERS; meters <= STANDING_OUT_METERS * 3; meters += 4) {
      const spot = pointInDirection(door.location, bearingBetween(middle, door.location), meters);
      if (!campus.isInsideBuilding(spot)) {
        return spot;
      }
    }
  }
  return null;
}

// Every Gym Leader that can be placed on this campus, as trainers who never leave.
export function placeGymLeaders(campus: CampusMap): Trainer[] {
  return GYM_LEADERS.flatMap((gym) => {
    const building = campus.buildingNamed(gym.building);
    const home = building === null ? null : gymSpot(campus, building);
    if (home === null) {
      return [];
    }
    const team = gymTeam(gym.type);
    return [
      {
        id: `gym:${gym.type}`,
        name: gym.name,
        home,
        team,
        look: GYM_STORIES[gym.type].look,
        type: gym.type,
        stages: team.map(() => "adult" as const),
        gym: gym.building,
      },
    ];
  });
}

// Gym battles take 3 of the player's own animals.
export function canChallengeGym(game: SavedGame): boolean {
  return dexEntries(game.collection()).length >= GYM_SIZE;
}
