// Runs the battle balance simulator and writes what it found to reports/battle-balance.md.
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { ANIMALS } from "../src/animals";
import { type BattleState, placeBattleground, seededRandom } from "../src/battle";
import { TYPES } from "../src/battleData";
import { BATTLEGROUNDS } from "../src/battlegrounds";
import { campusSurpriseFor, campusTeamFor, gymTeamFor, rungFor, TOP_BADGES } from "../src/difficulty";
import { OUTDOOR_ANIMALS } from "../src/animals";
import { emptyTally, GYM_LEADERS, playBattle, randomTeam, type Tally, typicalPlayerTeam } from "./battleBalance";

const ROSTER_BATTLES = 8000;
const STRESS_BATTLES = 3000;
const LADDER_BATTLES = 340;

const percent = (part: number, whole: number) => `${whole === 0 ? 0 : Math.round((part / whole) * 100)}%`;
const median = (values: number[]) => [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)] ?? 0;
const histogram = (values: number[]) => {
  const counts = new Map<number, number>();
  values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return [...counts.entries()].sort(([first], [second]) => first - second);
};

function knockOutSummary(tally: Tally): string[] {
  const quick = tally.hitsToKnockOut.filter((hits) => hits <= 2).length;
  return [
    `- Knockouts: ${tally.hitsToKnockOut.length}. Fewest hits to knock out a full-health animal: **${Math.min(...tally.hitsToKnockOut)}**. Knockouts in 1 or 2 hits: **${quick}**.`,
    `- Hits per knockout: ${histogram(tally.hitsToKnockOut)
      .map(([hits, count]) => `${hits} hits: ${count}`)
      .join(", ")}.`,
    `- Biggest single hit: **${Math.round(tally.biggestHit.share * 100)}%** of full health (${tally.biggestHit.move}).`,
    `- Battle length: median ${median(tally.turns)} turns, longest ${Math.max(...tally.turns)}; stuck (over 300 turns): ${tally.wins.stuck}.`,
    ...tally.stuck.map((stuck) => `  - Stuck: ${stuck}`),
  ];
}

it("simulates battles and writes the balance report", () => {
  const lines: string[] = [`# Battle balance report`, ``, `Made by \`npm run balance\` on ${new Date().toISOString().slice(0, 10)}. Every battle uses the game's real rules and its bot on both sides (strongest move most of the time, a random one 25% of the time). No graphics.`, ``];

  // 1. Every animal in the game, in random 3v3 teams of adults, on neutral ground.
  lines.push(`## 1. Every animal, random adult teams (${ROSTER_BATTLES} battles, 3v3, no stadium)`, ``);
  const rosterTally = emptyTally();
  const rosterRandom = seededRandom(2026);
  for (let battle = 0; battle < ROSTER_BATTLES; battle++) {
    playBattle(randomTeam(rosterRandom, 3), randomTeam(rosterRandom, 3), null, 500_000 + battle, rosterTally);
  }
  const animalRates = [...rosterTally.animals.entries()].map(([name, stats]) => ({ name, ...stats, rate: stats.wins / stats.battles })).sort((first, second) => second.rate - first.rate);
  const neverPicked = ANIMALS.filter((animal) => !rosterTally.animals.has(animal.name));
  lines.push(`${ANIMALS.length} animals; each was on a team in about ${median(animalRates.map((each) => each.battles))} battles. An even animal wins about 50%.`, ``);
  lines.push(`**Strongest 10:** ${animalRates.slice(0, 10).map((each) => `${each.name} ${percent(each.wins, each.battles)}`).join(", ")}`, ``);
  lines.push(`**Weakest 10:** ${animalRates.slice(-10).reverse().map((each) => `${each.name} ${percent(each.wins, each.battles)}`).join(", ")}`, ``);
  lines.push(`- Animals winning over 65%: ${animalRates.filter((each) => each.rate > 0.65).length}. Under 35%: ${animalRates.filter((each) => each.rate < 0.35).length}. Never drawn: ${neverPicked.length}.`, ``);
  // Moves: how often the bot picks each when it has it.
  const moveRates = [...rosterTally.moves.entries()].filter(([, stats]) => stats.available >= 200).map(([name, stats]) => ({ name, ...stats, rate: stats.picked / stats.available, perHit: stats.hits === 0 ? 0 : stats.damage / stats.hits }));
  moveRates.sort((first, second) => second.rate - first.rate);
  lines.push(`**Most-picked moves** (share of turns picked when the animal had it; ${moveRates.length} moves seen at least 200 times):`, ``);
  lines.push(`| Move | Picked | Average damage per hit |`, `|---|---|---|`);
  moveRates.slice(0, 10).forEach((move) => lines.push(`| ${move.name} | ${percent(move.picked, move.available)} | ${Math.round(move.perHit)} |`));
  lines.push(``, `**Least-picked moves:** ${moveRates.slice(-8).map((move) => `${move.name} ${percent(move.picked, move.available)}`).join(", ")}`, ``);
  lines.push(`- Moves picked over 60% of the time they're available: ${moveRates.filter((move) => move.rate > 0.6).length}. Moves picked under 5%: ${moveRates.filter((move) => move.rate < 0.05).length}.`, ``);
  lines.push(...knockOutSummary(rosterTally), ``);

  // 2. The hardest hitting the game allows: V moves, Apex Evolution at 5 hearts, every stadium, and
  // battlegrounds where objects crash down.
  lines.push(`## 2. Hardest hitting possible (${STRESS_BATTLES} battles: V Crystals, Apex Stones at 5 hearts, random stadiums or battlegrounds)`, ``);
  const stressTally = emptyTally();
  const stressRandom = seededRandom(77);
  const powered = { vCrystal: true, apexStone: true, bond: 5 };
  for (let battle = 0; battle < STRESS_BATTLES; battle++) {
    const playerTeam = randomTeam(stressRandom, 3, ANIMALS, powered);
    const botTeam = randomTeam(stressRandom, 3, ANIMALS, powered);
    const onBattleground = battle % 2 === 0;
    const arena = onBattleground ? null : TYPES[Math.floor(stressRandom() * TYPES.length)];
    if (onBattleground) {
      // Battlegrounds are set on the battle after it starts, so play this one through a wrapper.
      const ground = BATTLEGROUNDS[battle % BATTLEGROUNDS.length].id;
      playBattle(playerTeam, botTeam, null, 900_000 + battle, stressTally, (state) => placeBattleground(state, ground));
    } else {
      playBattle(playerTeam, botTeam, arena, 900_000 + battle, stressTally);
    }
  }
  lines.push(...knockOutSummary(stressTally), ``);

  // 3. The difficulty ladder: each badge makes the next Gym Leader (and campus trainers) tougher.
  lines.push(`## 3. Difficulty ladder (${LADDER_BATTLES} battles per badge count, every Gym Leader in turn, in their stadium)`, ``);
  lines.push(`Targets (Ansh, 2026-11-15): a typical early team wins about 85% at the 1st badge, falling to about 10% at the 17th; a trained team (adults, an Apex Stone at 5 hearts, a V Crystal) wins about a third at the 17th (Ansh: "Hard is good, that's the competitive part").`, ``);
  lines.push(`| Badges already earned | Typical early team wins | Trained team wins | Campus trainers: typical team wins |`, `|---|---|---|---|`);
  const ladder: { badges: number; typical: number; trained: number }[] = [];
  const trained = { vCrystal: true, apexStone: true, bond: 5 };
  for (let badges = 0; badges <= TOP_BADGES; badges++) {
    const typical = emptyTally();
    const strong = emptyTally();
    const campus = emptyTally();
    const random = seededRandom(7000 + badges);
    for (let battle = 0; battle < LADDER_BATTLES; battle++) {
      const gym = GYM_LEADERS[battle % GYM_LEADERS.length];
      const seed = 1_000_000 + badges * 10_000 + battle;
      const rung = rungFor(badges);
      const stadium = (state: BattleState) => void (state.arenaStrength = rung.stadium);
      playBattle(typicalPlayerTeam(random), gymTeamFor(gym.type, badges), gym.type, seed, typical, stadium, rung.surprise);
      playBattle(randomTeam(random, 3, OUTDOOR_ANIMALS, trained), gymTeamFor(gym.type, badges), gym.type, seed + 1, strong, stadium, rung.surprise);
      const trainerTeam = randomTeam(random, 3, OUTDOOR_ANIMALS).map((each) => each.animal);
      playBattle(typicalPlayerTeam(random), campusTeamFor(trainerTeam, badges), null, seed + 2, campus, undefined, campusSurpriseFor(badges));
    }
    ladder.push({ badges, typical: typical.wins.player / typical.battles, trained: strong.wins.player / strong.battles });
    lines.push(`| ${badges} | ${percent(typical.wins.player, typical.battles)} | ${percent(strong.wins.player, strong.battles)} | ${percent(campus.wins.player, campus.battles)} |`);
  }
  lines.push(``);

  // What to look at.
  lines.push(`## Flags`, ``);
  const flags: string[] = [];
  for (const [label, tally] of [["Roster battles", rosterTally], ["Hardest hitting", stressTally]] as const) {
    const quick = tally.hitsToKnockOut.filter((hits) => hits <= 2).length;
    if (quick > 0) {
      flags.push(`${label}: ${quick} knockouts in 1 or 2 hits.`);
    }
    if (tally.wins.stuck > 0) {
      flags.push(`${label}: ${tally.wins.stuck} battles never ended.`);
    }
  }
  animalRates.filter((each) => each.rate > 0.7 || each.rate < 0.3).forEach((each) => flags.push(`${each.name} wins ${percent(each.wins, each.battles)} of roster battles.`));
  moveRates.filter((move) => move.rate > 0.75).forEach((move) => flags.push(`${move.name} is picked ${percent(move.picked, move.available)} of the time it's available.`));
  const first = ladder[0];
  const last = ladder[ladder.length - 1];
  if (Math.abs(first.typical - 0.85) > 0.1) {
    flags.push(`Ladder: a typical early team wins ${Math.round(first.typical * 100)}% at the 1st badge (target about 85%).`);
  }
  if (Math.abs(last.typical - 0.1) > 0.08) {
    flags.push(`Ladder: a typical early team wins ${Math.round(last.typical * 100)}% at the 17th badge (target about 10%).`);
  }
  if (Math.abs(last.trained - 0.34) > 0.1) {
    flags.push(`Ladder: a trained team wins ${Math.round(last.trained * 100)}% at the 17th badge (target about a third).`);
  }
  ladder.slice(1).forEach((step, index) => {
    if (step.typical > ladder[index].typical + 0.08) {
      flags.push(`Ladder: badge ${step.badges} is easier than badge ${ladder[index].badges} for a typical team.`);
    }
  });
  lines.push(...(flags.length === 0 ? ["None."] : flags.map((flag) => `- ${flag}`)), ``);
  lines.push(`## What this can't tell`, ``, `Whether battles are fun, whether a real person would pick these moves, and how teams of a player's own choosing do: both sides here are the game's bot.`, ``);

  writeFileSync("reports/battle-balance.md", lines.join("\n"));
  console.log(lines.join("\n"));
});
