// The championship, the way to win the game. With every gym badge and 6 animals of their own, players
// can enter at the Championship Host outside the State Farm Center: 4 rounds of 3v3 against strong
// trainers, then a quarterfinal, semifinal, and final, all 6v6, with no stadium types. One loss ends
// the run (they can enter again); winning the final makes them World Champion.
import { type Animal, OUTDOOR_ANIMALS } from "./animals";
import { LARGEST_BATTLE, seededRandom } from "./battle";
import { type CampusMap } from "./campusMap";
import { type CharacterLook, randomLook } from "./characterLook";
import { dexEntries } from "./dex";
import { bearingBetween } from "./animalMovement";
import { pointInDirection } from "./geo";
import type { Stage } from "./growth";
import { GYM_LEADERS } from "./gyms";
import type { SavedGame } from "./savedGame";
import { type Trainer, TRAINER_NAMES } from "./trainerBots";

export const CHAMPIONSHIP_STAGES = [
  { name: "Round 1", size: 3 },
  { name: "Round 2", size: 3 },
  { name: "Round 3", size: 3 },
  { name: "Round 4", size: 3 },
  { name: "Quarterfinal", size: 6 },
  { name: "Semifinal", size: 6 },
  { name: "Final", size: 6 },
] as const;

// A stage's name in a sentence: "Round 2", but "the Final".
export function stageInSentence(stage: number): string {
  const { name } = CHAMPIONSHIP_STAGES[stage];
  return name.startsWith("Round") ? name : `the ${name}`;
}

export const CHAMPIONSHIP_BUILDING = "State Farm Center";
const RARITY_ORDER = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];

export function canEnterChampionship(game: SavedGame): { canEnter: boolean; reason: string } {
  const missing = GYM_LEADERS.length - game.badges().length;
  if (missing > 0) {
    return { canEnter: false, reason: `Earn every gym badge to enter: ${missing} more badge${missing === 1 ? "" : "s"} to go.` };
  }
  const animals = dexEntries(game.collection()).length;
  if (animals < LARGEST_BATTLE) {
    return { canEnter: false, reason: `The later rounds are ${LARGEST_BATTLE}v${LARGEST_BATTLE}: catch ${LARGEST_BATTLE - animals} more animal${LARGEST_BATTLE - animals === 1 ? "" : "s"} first.` };
  }
  return { canEnter: true, reason: "" };
}

export interface ChampionshipOpponent {
  title: string;
  team: Animal[];
  stages: Stage[];
  look: CharacterLook;
}

// A trainer for a stage of the championship: later stages bring rarer, stronger animals.
export function championshipOpponent(stage: number, seed: number): ChampionshipOpponent {
  const random = seededRandom(Math.imul(stage + 1, 2654435761) ^ seed);
  const lowestRarity = Math.min(3, Math.floor(stage / 2));
  const pool = OUTDOOR_ANIMALS.filter((animal) => RARITY_ORDER.indexOf(animal.rarity.name) >= lowestRarity);
  const team: Animal[] = [];
  while (team.length < LARGEST_BATTLE) {
    const pick = pool[Math.floor(random() * pool.length)];
    if (!team.includes(pick)) {
      team.push(pick);
    }
  }
  const [name, body] = TRAINER_NAMES[Math.floor(random() * TRAINER_NAMES.length)];
  return { title: `${CHAMPIONSHIP_STAGES[stage].name}: Trainer ${name}`, team, stages: team.map(() => "adult"), look: randomLook(Math.floor(random() * 2 ** 31), body) };
}

// The Championship Host, outside the State Farm Center.
export function placeChampionshipHost(campus: CampusMap): Trainer | null {
  const building = campus.buildingNamed(CHAMPIONSHIP_BUILDING);
  if (building === null) {
    return null;
  }
  const outline = campus.buildingOutline(building);
  const middle: [number, number] = [outline.reduce((sum, [lng]) => sum + lng, 0) / outline.length, outline.reduce((sum, [, lat]) => sum + lat, 0) / outline.length];
  for (const door of campus.doors.filter((each) => each.buildingId === building)) {
    for (let meters = 8; meters <= 24; meters += 4) {
      const home = pointInDirection(door.location, bearingBetween(middle, door.location), meters);
      if (!campus.isInsideBuilding(home)) {
        return { id: "championship", name: "Avery", home, team: [], look: randomLook(4242, "female"), type: null, stages: [], host: true };
      }
    }
  }
  return null;
}
