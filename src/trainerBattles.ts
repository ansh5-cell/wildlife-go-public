// Meeting trainers on campus: walk up to one and they ask to battle. Yes takes the player to the battle
// dimension with their caught animals (plus loaners if they've caught fewer than the battle's size); afterward they're
// back where they were and that trainer is gone. No, and that trainer won't ask again until the player
// has walked away.
import { type Animal, ANIMALS } from "./animals";
import type { TeamMember } from "./battle";
import { askToBattle, type BattleOptions, botOpponent, botTeamOpponent, runBattle } from "./battleScreen";
import { campusSurpriseFor, campusTeamFor, gymTeamFor, rungFor } from "./difficulty";
import { dexEntries } from "./dex";
import { distanceInMeters, type LngLat } from "./geo";
import type { SavedGame } from "./savedGame";
import { flashStatus } from "./statusBanner";
import { savedLook } from "./characterLook";
import { heartsFor, heartsText, rewardProgress, WINS_PER_CRYSTAL, WINS_PER_STONE } from "./growth";
import { offerWaitingRewards } from "./rewards";
import { type Trainer, type TrainerBots, trainerSpot, trainerTitle } from "./trainerBots";
import type { BattleType } from "./battleData";
import { canChallengeGym, GYM_LEADERS, GYM_SIZE } from "./gyms";
import { pickBattleground } from "./battlegrounds";
import { canEnterChampionship, CHAMPIONSHIP_STAGES, championshipOpponent, stageInSentence } from "./championship";
import { showBadgeEarned, showChampionCrowned } from "./badges";
import { stadiumSummary } from "./stadiumWeather";
import { playCutscene } from "./cutscene";
import { gymBackstory, gymReaction } from "./cutsceneScripts";

// How close the player has to get for a trainer to ask, and how far to walk away before they ask again.
export const CHALLENGE_WITHIN_METERS = 8;
const ASK_AGAIN_AFTER_METERS = 20;
// Common local animals lent to players who haven't caught enough for the battle's size.
const LOANER_NAMES = ["Eastern Gray Squirrel", "American Robin", "Mallard", "Eastern Cottontail", "Canada Goose", "Eastern Chipmunk"];

// The animals a player can battle with: one of each species they've caught, topped up with loaners.
export function battleChoices(game: SavedGame, size: number, animals: readonly Animal[] = ANIMALS): { choices: Animal[]; loanerIds: Set<number> } {
  const choices = dexEntries(game.collection(), animals).map((entry) => entry.animal);
  const loanerIds = new Set<number>();
  for (const name of LOANER_NAMES) {
    const loaner = animals.find((animal) => animal.name === name);
    if (choices.length >= size || loaner === undefined) {
      break;
    }
    if (!choices.includes(loaner)) {
      choices.push(loaner);
      loanerIds.add(loaner.taxonId);
    }
  }
  return { choices, loanerIds };
}

// Everything a battle needs about the player's side: each animal's stage, growth, stone, and crystal;
// whether the V move is rested; and, afterward, keeping how much each animal grew.
export function playerTeamOptions(game: SavedGame): Pick<BattleOptions, "teamMember" | "vReady" | "onFinished"> {
  return {
    teamMember: (animal, isLoaner): TeamMember => {
      const growth = isLoaner ? null : game.growthOf(animal.taxonId);
      return {
        animal,
        stage: growth?.stage ?? "adult",
        growth: growth === null || growth.stage === "adult" ? null : growth.points,
        apexStone: !isLoaner && game.hasApexStone(animal.taxonId),
        vCrystal: !isLoaner && game.hasVCrystal(animal.taxonId),
        bond: isLoaner ? 0 : heartsFor(game.bondPoints(animal.taxonId)),
      };
    },
    vReady: game.isVReady(),
    onFinished: ({ fighters, usedVMove, usedApex, usedSuperMove, knockouts }) => {
      for (const { battler, growth, movesMade } of fighters) {
        // Battling together strengthens the bond with the player's own animals (not loaners).
        if (movesMade !== undefined && game.growthOf(battler.animal.taxonId) !== null) {
          const heartsBefore = heartsFor(game.bondPoints(battler.animal.taxonId));
          game.addBond(battler.animal.taxonId, movesMade);
          const hearts = heartsFor(game.bondPoints(battler.animal.taxonId));
          if (hearts > heartsBefore) {
            game.logActivity(`Your bond with your ${battler.animal.name} grew: ${heartsText(hearts)}`);
          }
        }
        if (growth !== undefined) {
          if (game.growthOf(battler.animal.taxonId)?.stage !== battler.stage) {
            game.addStat("grownUp");
            game.logActivity(`Your ${battler.animal.name} grew into ${battler.stage === "adult" ? "an adult" : "a kid"}`);
          }
          game.setGrowth(battler.animal.taxonId, { stage: battler.stage, points: growth });
        }
      }
      game.finishBattle(usedVMove);
      game.addStat("knockouts", knockouts);
      for (const [used, stat] of [[usedApex, "apexEvolutions"], [usedVMove, "vMovesUsed"], [usedSuperMove, "superMovesUsed"]] as const) {
        if (used) {
          game.addStat(stat);
        }
      }
    },
  };
}

export interface TrainerBattlesOptions {
  trainers: TrainerBots;
  game: SavedGame;
  // Trainers only ask when the player is outdoors on the ground, not up on a roof or inside.
  canBeChallenged: (location: LngLat) => boolean;
  // Story mode's scene before the championship (Kai's last battle).
  beforeChampionship?: () => Promise<void>;
  now?: () => number;
}

// Returns the function to call with each new player location.
export function createTrainerBattles({ trainers, game, canBeChallenged, beforeChampionship = async () => {}, now = Date.now }: TrainerBattlesOptions): (playerLocation: LngLat) => void {
  let isBusy = false;
  const declined = new Set<string>();
  let playerLocation: LngLat | null = null;

  async function challenge(trainerId: string): Promise<void> {
    const trainer = trainers.nearestWithin(playerLocation ?? [0, 0], CHALLENGE_WITHIN_METERS);
    if (trainer === null || trainer.id !== trainerId) {
      return;
    }
    isBusy = true;
    if (trainer.host === true) {
      await runChampionship(trainer);
      isBusy = false;
      return;
    }
    if (trainer.gym !== undefined && trainer.type !== null) {
      await challengeGym(trainer, trainer.type);
      isBusy = false;
      return;
    }
    const title = trainerTitle(trainer);
    // A type trainer tells the player what beating their type's trainers earns, and how close they are.
    const question =
      trainer.type === null
        ? undefined
        : `Beat ${WINS_PER_STONE} ${trainer.type} trainers to earn an Apex Stone for one of your ${trainer.type} animals, and ${WINS_PER_CRYSTAL} for a V Crystal. ${rewardProgress(trainer.type, game.typeRecord(trainer.type).wins)}`;
    const wantsToBattle = await askToBattle(`${title} wants to battle!`, undefined, question);
    if (!wantsToBattle) {
      declined.add(trainer.id);
      isBusy = false;
      return;
    }
    // Campus trainers grow tougher with every badge the player earns (see difficulty.ts).
    const badges = game.badges().length;
    const winner = await runBattle({
      opponent: botTeamOpponent(title, campusTeamFor(trainer.team, badges), trainer.look, { surprise: campusSurpriseFor(badges) }),
      choicesFor: (size) => battleChoices(game, size),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
    });
    // Left with Exit: no result, and the trainer stays for another try once the player walks away.
    if (winner === "left") {
      declined.add(trainer.id);
      flashStatus(`You left the battle with ${title}.`, 3000);
      isBusy = false;
      return;
    }
    game.addBattled(trainer.id);
    trainers.remove(trainer.id);
    game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
    if (winner === "player") {
      game.addStat("trainersBeaten");
    }
    game.logActivity(winner === "player" ? `Beat ${title}` : `Lost to ${title}`);
    if (winner === "player" && trainer.type !== null) {
      const record = game.addTypeWin(trainer.type);
      flashStatus(`You beat ${title}! ${rewardProgress(trainer.type, record.wins)}`, 6000);
      await offerWaitingRewards(game, trainer.type);
    } else {
      flashStatus(winner === "player" ? `You beat ${title}!` : `${title} won this time. Find another trainer to battle!`, 4000);
    }
    isBusy = false;
  }

  // A Gym Leader: a 3v3 in their type's stadium, with the player's own animals only, for their badge.
  // They stay at their gym afterward, so the player can come back for a rematch.
  async function challengeGym(leader: Trainer, type: BattleType): Promise<void> {
    const title = trainerTitle(leader);
    if (!canChallengeGym(game)) {
      flashStatus(`${title}: "Come back once you've caught at least ${GYM_SIZE} animals of your own!"`, 5000);
      declined.add(leader.id);
      return;
    }
    // In story mode, the first meeting is a scene: they tell how they became a trainer of their type.
    const isStory = game.storyMode() === "story";
    if (isStory && !game.hasMet(type)) {
      await playCutscene(gymBackstory(type, leader.name));
      game.markMet(type);
    }
    const hasBadge = game.hasBadge(type);
    const question = hasBadge
      ? `You already have the ${type} badge. A rematch? It's a ${GYM_SIZE}v${GYM_SIZE} in the ${type} stadium.`
      : `Beat me ${GYM_SIZE}v${GYM_SIZE} in the ${type} stadium to earn the ${type} badge. ${stadiumSummary(type)} You have ${game.badges().length} of ${GYM_LEADERS.length} badges.`;
    if (!(await askToBattle(`${title} wants to battle!`, undefined, question))) {
      declined.add(leader.id);
      return;
    }
    // The more badges the player already has, the tougher the team, the sharper the leader, and the
    // stronger their stadium (see difficulty.ts).
    const rung = rungFor(game.badges().length);
    const winner = await runBattle({
      opponent: {
        ...botTeamOpponent(title, gymTeamFor(type, game.badges().length, GYM_SIZE), leader.look, { surprise: rung.surprise, arenaStrength: rung.stadium }),
        settleSize: async () => GYM_SIZE,
        settleArena: async () => type,
      },
      choicesFor: () => ({ choices: dexEntries(game.collection()).map((entry) => entry.animal), loanerIds: new Set() }),
      playerLook: savedLook(),
      ...playerTeamOptions(game),
    });
    // Walking up again asks again, but only after stepping away.
    declined.add(leader.id);
    if (winner === "left") {
      flashStatus(`You left the battle with ${title}. Come back any time for the badge.`, 4000);
      return;
    }
    game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
    game.logActivity(winner === "player" ? `Beat ${title}` : `Lost to ${title}`);
    if (isStory) {
      await playCutscene(gymReaction(type, leader.name, winner === "player"));
    }
    if (winner !== "player") {
      flashStatus(`${title} won this time. Train up and try again!`, 5000);
      return;
    }
    game.addStat("trainersBeaten");
    game.addTypeWin(type);
    if (!hasBadge) {
      game.earnBadge(type);
      game.logActivity(`Earned the ${type} badge`);
      await showBadgeEarned(type, game.badges().length, GYM_LEADERS.length);
    } else {
      flashStatus(`You beat ${title} again!`, 4000);
    }
    await offerWaitingRewards(game, type);
  }

  // The championship: match after match from wherever the current run got to, with a break allowed
  // between matches. A loss ends the run; winning the final makes the player World Champion.
  async function runChampionship(host: Trainer): Promise<void> {
    const title = trainerTitle(host);
    declined.add(host.id);
    const entry = canEnterChampionship(game);
    if (!entry.canEnter) {
      flashStatus(`${title}: "${entry.reason}"`, 6000);
      return;
    }
    // In story mode, Kai is waiting outside for one last battle first.
    await beforeChampionship();
    const round = game.championshipRound();
    const plan = "4 rounds of 3v3, then a quarterfinal, semifinal, and final, all 6v6. No stadium types, and one loss ends your run.";
    const welcome = round === 0 ? `Welcome to the World Championship! ${plan}` : `Welcome back! Your run continues with ${stageInSentence(round)}.`;
    if (!(await askToBattle(`${title}: ready for ${stageInSentence(round)}?`, undefined, welcome))) {
      return;
    }
    // A fresh set of opponents for every run.
    const runSeed = round === 0 ? Date.now() : game.championshipTitles().length;
    for (let stage = round; stage < CHAMPIONSHIP_STAGES.length; stage++) {
      const { size } = CHAMPIONSHIP_STAGES[stage];
      const name = stageInSentence(stage);
      const opponent = championshipOpponent(stage, runSeed);
      const winner = await runBattle({
        opponent: {
          ...botOpponent(opponent.title, opponent.team, opponent.look, opponent.stages),
          settleSize: async () => size,
          settleArena: async () => null,
          // Every championship match is in a randomly chosen real-life place.
          battleground: pickBattleground(runSeed + stage * 7919),
        },
        choicesFor: () => ({ choices: dexEntries(game.collection()).map((entry) => entry.animal), loanerIds: new Set() }),
        playerLook: savedLook(),
        ...playerTeamOptions(game),
      });
      // Left with Exit: the run waits here, and this match is next when the player comes back.
      if (winner === "left") {
        game.setChampionshipRound(stage);
        flashStatus(`You left ${name}. Your place is saved: come back to the Championship Host to play it again.`, 5000);
        return;
      }
      game.addStat(winner === "player" ? "battlesWon" : "battlesLost");
      if (winner !== "player") {
        game.setChampionshipRound(0);
        game.logActivity(`Knocked out of the championship in ${name}`);
        flashStatus(`Knocked out in ${name}. Come back to the Championship Host to try again!`, 6000);
        return;
      }
      game.addStat("trainersBeaten");
      game.logActivity(`Won ${name} of the championship`);
      if (stage === CHAMPIONSHIP_STAGES.length - 1) {
        game.setChampionshipRound(0);
        game.addChampionshipTitle();
        game.logActivity("Became World Champion!");
        await showChampionCrowned(game.championshipTitles().length);
        return;
      }
      game.setChampionshipRound(stage + 1);
      const next = CHAMPIONSHIP_STAGES[stage + 1];
      const keepGoing = await askToBattle(
        `You won ${name}!`,
        undefined,
        `Next up: ${stageInSentence(stage + 1)}, ${next.size}v${next.size}. Say no to take a break; your place is saved, and the Championship Host will let you continue.`,
      );
      if (!keepGoing) {
        flashStatus(`Your place is saved: ${stageInSentence(stage + 1)} is next.`, 4000);
        return;
      }
    }
  }

  return (location) => {
    playerLocation = location;
    // Walking away from a trainer who was turned down lets them ask again later.
    for (const trainerId of [...declined]) {
      const trainer = trainers.nearestWithin(location, ASK_AGAIN_AFTER_METERS);
      if (trainer === null || trainer.id !== trainerId) {
        declined.delete(trainerId);
      }
    }
    // Not while another question is open (such as another player's battle question).
    if (isBusy || !canBeChallenged(location) || document.querySelector(".challenge-backdrop") !== null) {
      return;
    }
    const trainer = trainers.nearestWithin(location, CHALLENGE_WITHIN_METERS);
    if (trainer !== null && !declined.has(trainer.id) && distanceInMeters(location, trainerSpot(trainer, now()).location) <= CHALLENGE_WITHIN_METERS) {
      void challenge(trainer.id);
    }
  };
}
