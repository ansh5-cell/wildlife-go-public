// Rarity tiers, based on how many times a species has been photographed worldwide on iNaturalist.

export interface RarityTier {
  name: string;
  color: string;
  minWorldSightings: number;
  // How likely each species in this tier is to spawn, compared with the others.
  spawnWeight: number;
  // How fast the animal runs away once the player is close enough to throw, in meters per second.
  // Rarer animals are quicker, so they're harder to hit.
  fleeSpeed: number;
}

// Ordered from most to least common. Cutoffs were picked from the real counts of the animals in the
// game, so robins and squirrels are Common and an aye-aye or snow leopard is Legendary.
export const RARITY_TIERS: readonly RarityTier[] = [
  { name: "Common", color: "#7d8b82", minWorldSightings: 150_000, spawnWeight: 30, fleeSpeed: 1.2 },
  { name: "Uncommon", color: "#3fa34d", minWorldSightings: 40_000, spawnWeight: 20, fleeSpeed: 1.6 },
  { name: "Rare", color: "#2f7fd8", minWorldSightings: 10_000, spawnWeight: 12, fleeSpeed: 2.2 },
  { name: "Epic", color: "#9b4dd8", minWorldSightings: 2_000, spawnWeight: 6, fleeSpeed: 2.8 },
  { name: "Legendary", color: "#e8a317", minWorldSightings: 0, spawnWeight: 2, fleeSpeed: 3.5 },
];

const LEGENDARY = RARITY_TIERS[RARITY_TIERS.length - 1];

export function rarityForWorldSightings(worldSightings: number): RarityTier {
  return RARITY_TIERS.find((tier) => worldSightings >= tier.minWorldSightings) ?? LEGENDARY;
}
