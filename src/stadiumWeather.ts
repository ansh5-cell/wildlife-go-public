// Each type's stadium has its own weather or ground that changes which moves work best there: rain in
// the Water stadium powers up Water and Electric moves and dampens Fire, and so on. The stadium's own
// type is always helped most, so the right team for a stadium is part of the strategy.
import type { BattleType } from "./battleData";

// How much the stadium's own type is boosted.
export const OWN_TYPE_BOOST = 1.3;
const BOOSTED = 1.15;
const WEAKENED = 0.75;

export interface StadiumWeather {
  name: string;
  // Other types' moves: above 1 stronger here, below 1 weaker.
  moves: Partial<Record<BattleType, number>>;
}

export const STADIUM_WEATHER: Record<BattleType, StadiumWeather> = {
  Normal: { name: "Clear skies", moves: {} },
  Fire: { name: "Harsh sunlight", moves: { Grass: BOOSTED, Water: WEAKENED, Ice: WEAKENED } },
  Water: { name: "Rain", moves: { Electric: OWN_TYPE_BOOST, Fire: WEAKENED } },
  Electric: { name: "Electric field", moves: { Steel: BOOSTED, Flying: BOOSTED, Ground: WEAKENED } },
  Grass: { name: "Grassy ground", moves: { Bug: BOOSTED, Ground: WEAKENED } },
  Ice: { name: "Hail", moves: { Water: BOOSTED, Fire: WEAKENED } },
  Fighting: { name: "Dojo spirit", moves: { Normal: BOOSTED, Psychic: WEAKENED } },
  Poison: { name: "Toxic swamp gas", moves: { Ghost: BOOSTED, Grass: WEAKENED, Fairy: WEAKENED } },
  Ground: { name: "Sandstorm", moves: { Rock: OWN_TYPE_BOOST, Steel: BOOSTED, Flying: WEAKENED } },
  Flying: { name: "Strong winds", moves: { Electric: BOOSTED, Rock: WEAKENED } },
  Psychic: { name: "Psychic haze", moves: { Fairy: BOOSTED, Dark: WEAKENED } },
  Bug: { name: "Buzzing swarm", moves: { Grass: BOOSTED, Fire: BOOSTED, Flying: WEAKENED } },
  Rock: { name: "Falling stones", moves: { Ground: BOOSTED, Steel: BOOSTED, Flying: WEAKENED } },
  Ghost: { name: "Eerie fog", moves: { Dark: BOOSTED, Normal: WEAKENED } },
  Dragon: { name: "Ancient aura", moves: { Fire: BOOSTED, Fairy: WEAKENED } },
  Dark: { name: "Moonless night", moves: { Ghost: OWN_TYPE_BOOST, Psychic: WEAKENED } },
  Steel: { name: "Magnetic field", moves: { Electric: BOOSTED, Fairy: WEAKENED } },
  Fairy: { name: "Misty glow", moves: { Psychic: BOOSTED, Dragon: WEAKENED } },
};

// How much a move of a type is changed in a stadium.
export function stadiumMoveBoost(stadium: BattleType, moveType: BattleType): number {
  return moveType === stadium ? OWN_TYPE_BOOST : (STADIUM_WEATHER[stadium].moves[moveType] ?? 1);
}

function joined(types: string[]): string {
  return types.length <= 1 ? (types[0] ?? "") : `${types.slice(0, -1).join(", ")} and ${types[types.length - 1]}`;
}

// A line for the start of a battle, like "Rain in the Water stadium: Water and Electric moves are
// stronger, and Fire moves are weaker."
export function stadiumSummary(stadium: BattleType): string {
  const { name, moves } = STADIUM_WEATHER[stadium];
  const stronger = [stadium, ...Object.keys(moves).filter((type) => (moves[type as BattleType] ?? 1) > 1)];
  const weaker = Object.keys(moves).filter((type) => (moves[type as BattleType] ?? 1) < 1);
  return `${name} in the ${stadium} stadium: ${joined(stronger)} moves are stronger${weaker.length > 0 ? `, and ${joined(weaker)} moves are weaker` : ""}. ${stadium} animals are tougher here.`;
}
