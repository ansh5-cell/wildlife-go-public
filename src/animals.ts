// Every animal that can spawn. The list lives in data/animalList.json; `npm run build:animals`
// adds names, photos, and sighting counts from iNaturalist into animalRoster.json.
import { type RarityTier, rarityForWorldSightings } from "./rarity";
import roster from "./animalRoster.json";

export interface Animal {
  taxonId: number;
  name: string;
  scientificName: string;
  animalGroup: string;
  nativeTo: string;
  fact: string;
  isLocal: boolean;
  // Indoor animals only spawn inside buildings; outdoor ones spawn everywhere else.
  habitat: "indoor" | "outdoor";
  worldSightings: number;
  thumbnailUrl: string;
  photoUrl: string;
  photoCredit: string;
  rarity: RarityTier;
}

export const ANIMALS: readonly Animal[] = roster.map((animal) => ({
  ...animal,
  habitat: animal.habitat === "indoor" ? "indoor" : "outdoor",
  rarity: rarityForWorldSightings(animal.worldSightings),
}));

export const OUTDOOR_ANIMALS = ANIMALS.filter((animal) => animal.habitat === "outdoor");
export const INDOOR_ANIMALS = ANIMALS.filter((animal) => animal.habitat === "indoor");
