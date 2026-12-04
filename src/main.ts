import { Map as MapLibreMap, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { type Account, playerName, setPlayerName, signInIfOnline, signOut, startCloudSync } from "./account";
import { createViewSwitch, OBJECT_SCALE } from "./cameraView";
import { createDoorFinder, doorFacing } from "./campusDoors";
import { loadCampusMap, nearestBuildingName } from "./campusMap";
import { applyCampusStyle } from "./campusStyle";
import { createBuildingVisits } from "./buildingVisits";
import { createBusRides, dropOffAtUnion } from "./busRide";
import { createCatchEncounter } from "./catchEncounter";
import { type Climbing, createClimbing, GROUND_METERS } from "./climbing";
import { addDexButton } from "./dex";
import { addJournalButton } from "./journal";
import { openCharacterCreator } from "./characterCreator";
import { hasSavedLook, savedLook, saveLook } from "./characterLook";
import { createExplorer3d, type Explorer3d } from "./explorer3d";
import { distanceInMeters } from "./geo";
import { ILLINI_CENTER_BUILDING } from "./illiniCenter";
import { createIndoors } from "./indoors";
import { roomLimits } from "./insideCamera";
import { upperFloorsOf } from "./upperFloors";
import { DEFAULT_FACE_URL, loadExplorerFace, saveExplorerFace } from "./explorerProfile";
import { scanExplorerFace } from "./faceScan";
import { createMovementControls } from "./movementControls";
import { createSpawnFinder } from "./nearbySpawns";
import { createOtherPlayers, type OtherPlayers } from "./otherPlayers";
import { createPlayerAnimal } from "./playerAnimal";
import { type PlayerCharacter, startPlayerCharacter } from "./playerCharacter";
import { MAIN_QUAD, watchRealLocation } from "./realLocation";
import { createSavedGame } from "./savedGame";
import { showStatus } from "./statusBanner";
import { createStoryRunner } from "./storyRunner";
import { createTrainerBattles } from "./trainerBattles";
import { placeChampionshipHost } from "./championship";
import { isChampionshipTryout, tryoutGame, tryoutStart, tryoutStartsAtFinal } from "./championshipTryout";
import { buildingVisitFrom, dormVisitFrom } from "./dormVisit";
import { placeGymLeaders } from "./gyms";
import { createTrainerGuide } from "./trainerGuide";
import { createNightDemons } from "./nightDemons";
import { addShortcutsButton } from "./shortcuts";
import { createTrainerBots, nearestTrainersByType } from "./trainerBots";
import "./style.css";
import { addWorld3d, type World3d } from "./world3d";

// How often story mode looks for a scene that's due (one waits until nothing else is on screen).
const STORY_CHECK_MS = 1500;

// Vite moves MapLibre's files during development, so tell MapLibre where its worker script ended up.
setWorkerUrl(mapWorkerUrl);

const map = new MapLibreMap({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty",
  center: MAIN_QUAD,
  zoom: 18.5,
  pitch: 60,
  // The eye-level camera in Behind view needs the closest zoom levels and a nearly flat pitch.
  maxZoom: 24,
  maxPitch: 85,
  attributionControl: { compact: true },
  // The camera follows the character, so dragging, rotating, and the map's own arrow keys are off.
  dragPan: false,
  dragRotate: false,
  touchPitch: false,
  keyboard: false,
});
// Zooming still works, but always around the character.
map.scrollZoom.enable({ around: "center" });
map.touchZoomRotate.enable({ around: "center" });
map.touchZoomRotate.disableRotation();

// Set once the game starts; looking around in 360 view spins the camera around them.
let player: PlayerCharacter | null = null;
let world: World3d | null = null;
// Set once the indoors exist: switching views turns building interiors into a cut-away or back.
let onViewSwitched: (isCutaway: boolean) => void = () => {};
const viewSwitch = createViewSwitch(map, {
  onLookAround: (degrees) => player?.lookAround(degrees),
  onViewChange: (view) => {
    world?.setObjectScale(OBJECT_SCALE[view]);
    onViewSwitched(view !== "behind");
  },
  playerView: () => (player === null ? null : { ...player.position(), elevation: player.elevation() }),
});

// Starts loading right away, alongside the map.
const campusLoading = loadCampusMap();
// The 3D world (characters and animals) is added once the map and campus are ready.
const worldLoading = new Promise<World3d>((resolve) => {
  map.on("load", async () => {
    applyCampusStyle(map, (await campusLoading).data);
    world = addWorld3d(map);
    resolve(world);
  });
});

map.on("error", () => {
  showStatus("Couldn't load the map. Check your internet connection and reload.");
});

function keepExplorerFace(faceUrl: string): void {
  if (!saveExplorerFace(faceUrl)) {
    showStatus("Couldn't save your explorer on this browser, so you'll be asked again next time.");
  }
}

// Bottom-left button showing the player's face, like the avatar button in Pokémon Go. Tapping it opens the
// character creator, where the player changes their look or retakes their selfie.
// Signed in, it also has the player's name and Sign out; onLookChange hears every change of look or name.
function addExplorerButton(faceUrl: string, explorer: Explorer3d, account: Account | null, onLookChange: () => void): () => Promise<void> {
  const explorerButton = document.createElement("button");
  explorerButton.type = "button";
  explorerButton.className = "explorer-button";
  const buttonFace = document.createElement("img");
  buttonFace.alt = "";
  buttonFace.src = faceUrl;
  const buttonLabel = document.createElement("span");
  buttonLabel.className = "explorer-button-label";
  buttonLabel.textContent = "Change look";
  explorerButton.append(buttonFace, buttonLabel);
  document.body.append(explorerButton);

  let currentFace = faceUrl;
  const customize = () =>
    openCharacterCreator({
      look: savedLook(),
      faceUrl: currentFace,
      onChange: (look) => {
        saveLook(look);
        explorer.setLook(look);
        onLookChange();
      },
      name:
        account === null
          ? undefined
          : {
              value: playerName(),
              onChange: (name) => {
                setPlayerName(name);
                onLookChange();
              },
            },
      onSignOut: account === null ? undefined : signOut,
      takeSelfie: async () => {
        const newFace = await scanExplorerFace({ canCancel: true });
        if (newFace !== null) {
          keepExplorerFace(newFace);
          currentFace = newFace;
          buttonFace.src = newFace;
          explorer.setFace(newFace);
        }
        return newFace;
      },
    });
  explorerButton.addEventListener("click", () => void customize());
  return customize;
}

// Jumps the character back to where the player really is.
function addMyLocationButton(character: PlayerCharacter, latestRealLocation: () => [number, number] | null): void {
  const myLocationButton = document.createElement("button");
  myLocationButton.type = "button";
  myLocationButton.className = "my-location-button";
  myLocationButton.textContent = "My location";
  myLocationButton.addEventListener("click", () => {
    const realLocation = latestRealLocation();
    if (realLocation === null) {
      showStatus("Your real location isn't available. Allow location access for this site and reload.");
      return;
    }
    character.moveTo(realLocation);
  });
  document.body.append(myLocationButton);
}

async function startGame(): Promise<void> {
  // Signed in, the save comes from the server and other players show up; otherwise the game plays offline.
  const account = await signInIfOnline();
  if (account !== null) {
    startCloudSync(account);
  }
  let faceUrl = loadExplorerFace();
  if (faceUrl === null) {
    faceUrl = (await scanExplorerFace({ canCancel: false })) ?? DEFAULT_FACE_URL;
    keepExplorerFace(faceUrl);
  }

  showStatus("Loading your explorer…");
  const campus = await campusLoading;
  const gameWorld = await worldLoading;
  let explorer: Explorer3d;
  try {
    explorer = await createExplorer3d(gameWorld, faceUrl, savedLook());
  } catch {
    showStatus("Couldn't load your explorer. Check your internet connection and reload.");
    return;
  }
  // Set once the game exists, just below.
  let others: OtherPlayers | null = null;
  const customize = addExplorerButton(faceUrl, explorer, account, () => others?.refreshLook());
  // The first time someone plays, the character creator comes up first; Done keeps the look they chose
  // (even if they changed nothing), and after that the Change look button opens it.
  // The championship tryout (?championship) plays on a copy of the save and skips the creator; see
  // championshipTryout.ts.
  const isTryout = isChampionshipTryout();
  const isFirstVisit = !hasSavedLook();
  const creatorClosed = isTryout || !isFirstVisit ? Promise.resolve() : customize().then(() => saveLook(savedLook()));

  const game = isTryout ? tryoutGame(window.localStorage, tryoutStartsAtFinal()) : createSavedGame();
  // Story mode: asked once after the creator closes, then each scene plays when the player gets there.
  const story = createStoryRunner(game);
  void creatorClosed.then(() => story.begin());
  setInterval(story.check, STORY_CHECK_MS);
  addDexButton(game);
  addShortcutsButton();
  // After Guide me in the journal, an arrow points to the chosen trainer as the player walks.
  const trainerGuide = createTrainerGuide({
    onFrame: (update) => gameWorld.onFrame(update),
    cameraBearing: () => map.getBearing(),
    isGone: game.hasBattled,
    trail: { world: gameWorld, isBlocked: (spot) => campus.isInsideBuilding(spot) },
  });
  // The Gym Leaders, each outside their building.
  const championshipHost = placeChampionshipHost(campus);
  const gymLeaders = [...placeGymLeaders(campus), ...(championshipHost === null ? [] : [championshipHost])];
  addJournalButton(game, {
    playerLocation: () => player?.position().location ?? null,
    findTrainers: () => {
      const location = player?.position().location;
      return location === undefined ? new Map() : nearestTrainersByType(location, Date.now(), (spot) => !campus.isInsideBuilding(spot), game.hasBattled);
    },
    placeNear: (location) => nearestBuildingName(campus, location),
    gymLeaders: () => gymLeaders.filter((leader) => leader.host !== true),
    championshipHost: () => championshipHost,
    guideTo: (trainer) => trainerGuide.guideTo(trainer),
  }, { setMode: story.setMode });
  others = account === null ? null : createOtherPlayers({ world: gameWorld, account, game, cameraBearing: () => map.getBearing() });
  const otherPlayers = others;
  // Playing as one of your caught animals instead of the explorer; Q switches.
  const playerAnimal = createPlayerAnimal({
    world: gameWorld,
    game,
    explorer,
    onSwitch: () => player?.moveTo(player.position().location),
  });
  const spawnFinder = createSpawnFinder(map, gameWorld, {
    isOpenGround: (location) => !campus.isInsideBuilding(location),
    isCaught: game.hasCaught,
  });
  const doors = createDoorFinder(gameWorld, campus, () => map.getBearing());
  onViewSwitched = (isCutaway) => indoors.setView(isCutaway, climbing?.elevation() ?? 0);
  // Set just below, once the doors and building visits it depends on exist.
  let climbing: Climbing | null = null;
  const indoors = createIndoors({
    map,
    world: gameWorld,
    campus,
    game,
    spawns: spawnFinder,
    stairsOf: (buildingId) => climbing?.stairsOf(buildingId) ?? null,
    // Sitting on a dorm bed: on its edge, facing into the room, until the player walks off.
    onSit: (spot, heading) => {
      player?.moveTo(spot);
      player?.turnTo(heading);
      explorer.setSitting(true);
    },
  });
  // Height decides inside versus on the roof, and walls are crossed on the ground only through open doors.
  const visits = createBuildingVisits(
    campus,
    doors,
    (buildingId) => {
      game.addStat("buildingsEntered");
      indoors.enter(buildingId);
    },
    // "None" from the height check means outside (or on a roof), so only fall back before it exists.
    (location) => (climbing === null ? campus.buildingAt(location) : climbing.insideBuilding(location)),
  );
  // Walls hold: the buildings' own, and inside a residence hall, its room walls.
  climbing = createClimbing(campus, visits.isStepBlocked, indoors.blocksStep);
  const heights = climbing;
  // Bot trainers walking around campus, who ask to battle when the player walks up to them outdoors.
  const trainerBots = createTrainerBots({
    gymLeaders,
    world: gameWorld,
    isOpenGround: (location) => !campus.isInsideBuilding(location),
    isGone: game.hasBattled,
    cameraBearing: () => map.getBearing(),
    cameraPitch: () => map.getPitch(),
  });
  const updateBattles = createTrainerBattles({
    beforeChampionship: story.beforeChampionship,
    trainers: trainerBots,
    game,
    canBeChallenged: (location) => campus.buildingAt(location) === null && heights.elevation() <= GROUND_METERS,
  });
  // Demons at night, once the player has won the championship (or any time on the ?demons test link). They
  // follow the player anywhere: into buildings and up to any floor.
  const updateDemons = createNightDemons({
    world: gameWorld,
    game,
    playerHeight: () => heights.elevation(),
    isTestLink: new URLSearchParams(window.location.search).has("demons"),
  });
  // Created once the player is placed, since a bus ride moves them.
  let updateBuses: (location: [number, number]) => void = () => {};
  const updateCatching = createCatchEncounter({
    world: gameWorld,
    spawns: spawnFinder,
    game,
    cameraBearing: () => map.getBearing(),
    // Only animals in the same place as the player: both outdoors, or both inside the same building.
    canThrowBetween: (from, to) => campus.buildingAt(from) === campus.buildingAt(to),
  });
  // Adds up how far the player travels for the journal, saving every 10 m; a jump of more than 50 m is a
  // bus ride or "My location", not walking.
  let lastPlace: [number, number] | null = null;
  let unsavedMeters = 0;
  const trackDistance = (location: [number, number]) => {
    const step = lastPlace === null ? 0 : distanceInMeters(lastPlace, location);
    lastPlace = location;
    unsavedMeters += step <= 50 ? step : 0;
    if (unsavedMeters >= 10) {
      game.addStat("metersWalked", Math.round(unsavedMeters));
      unsavedMeters = 0;
    }
  };
  const latestRealLocation = watchRealLocation(map, (start) => {
    // Jump is wired up once the character exists, just below.
    const controls = createMovementControls(() => character.jump());
    const character = startPlayerCharacter(map, start, controls, {
      showCharacter: (position, motion, elevation, hopMeters) => {
        explorer.place(position.location, position.heading, elevation, hopMeters);
        explorer.setMotion(motion);
        if (motion !== "standing") {
          explorer.setSitting(false);
        }
        playerAnimal.place(position.location, position.heading, elevation, hopMeters);
        playerAnimal.setMotion(motion);
        explorer.setCameraBearing(position.cameraBearing);
        // Players can battle each other outdoors on the ground, like with bot trainers.
        const canBattle = campus.buildingAt(position.location) === null && elevation <= GROUND_METERS;
        otherPlayers?.place(position.location, position.heading, motion, elevation, canBattle);
      },
      onMove: (location) => {
        trackDistance(location);
        trainerGuide.setPlayerLocation(location);
        spawnFinder.update(location);
        doors.update(location, heights.elevation() <= GROUND_METERS);
        indoors.updateRoof(location, heights.elevation());
        indoors.setView(viewSwitch.view() !== "behind", heights.elevation());
        visits.update(location);
        indoors.update(location);
        updateCatching(location);
        updateBuses(location);
        trainerBots.update(location);
        updateBattles(location);
        updateDemons(location);
      },
      isStepBlocked: heights.isStepBlocked,
      heights,
      // Indoors, the Behind camera stays inside the room, under the ceiling.
      cameraOptions: (location, cameraBearing, elevation) => {
        const inside = heights.insideBuilding(location);
        const room =
          inside === null
            ? null
            : roomLimits(campus, inside, location, cameraBearing, elevation, [...upperFloorsOf(campus, inside), campus.roofHeight(inside)]);
        return viewSwitch.cameraOptions(location, cameraBearing, elevation, room);
      },
    });
    player = character;
    updateDemons(start);
    // A visit link (?visit=Townsend Hall 474) starts the player outside that dorm room's door.
    const visit = dormVisitFrom(new URLSearchParams(window.location.search).get("visit"), campus, (buildingId) => heights.stairsOf(buildingId));
    if (visit !== null) {
      heights.placeAt(visit.height);
      character.moveTo(visit.spot);
      character.turnTo(visit.heading);
      showStatus(`You're outside room ${visit.room} in ${visit.hall}. Walk in and say hi!`);
    }
    const buildingVisit = visit === null ? buildingVisitFrom(new URLSearchParams(window.location.search).get("visit"), campus) : null;
    if (buildingVisit !== null) {
      character.moveTo(buildingVisit.spot);
      character.turnTo(buildingVisit.heading);
      showStatus(`You're outside ${buildingVisit.building}.`);
    }
    if (isTryout && championshipHost !== null) {
      character.moveTo(tryoutStart(championshipHost.home));
      showStatus("Championship tryout: a copy of your save with every badge. Nothing here is saved.");
    }
    // Out of balls, a campus bus takes the player to the Illini Union's door.
    const union = campus.buildingNamed(ILLINI_CENTER_BUILDING);
    const unionDoor = campus.doors.find((door) => door.buildingId === union && doorFacing(door, campus) !== null);
    const facing = unionDoor === undefined ? null : doorFacing(unionDoor, campus);
    updateBuses = createBusRides({
      world: gameWorld,
      campus,
      game,
      cameraBearing: () => map.getBearing(),
      isAtIlliniCenter: () => union !== null && visits.current() === union,
      unionDropOff: unionDoor === undefined || facing === null ? null : dropOffAtUnion(unionDoor, facing),
      dropOff: (location, heading) => {
        game.addStat("busRides");
        character.dropOff(location, heading);
      },
    });
    updateBuses(start);
    // Looked up on each tap, since this can run before watchRealLocation returns.
    addMyLocationButton(character, () => latestRealLocation());
  });
}

void startGame();
