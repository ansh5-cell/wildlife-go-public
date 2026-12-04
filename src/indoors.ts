// What happens when the player walks into a building: its roof and outside walls disappear, its
// interior and stairs are drawn, its indoor animals appear, and in the Illini Union, the Illini Center
// opens. Walking back out puts everything back. Up on a roof, a hatch marks the stairs back down.
import type { Map as MapLibreMap } from "maplibre-gl";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from "three";
import { INDOOR_ANIMALS } from "./animals";
import type { CampusMap } from "./campusMap";
import { hideBuilding } from "./campusStyle";
import type { LngLat } from "./geo";
import { createIlliniCenter, ILLINI_CENTER_BUILDING, type IlliniCenter } from "./illiniCenter";
import { DORM_FLOORS, dormFloorAt, stepHitsDormWall } from "./dormLayout";
import { createDormInteractions } from "./dormInteractions";
import { createDormResidents, type DormResidents } from "./dormResidents";
import { createInterior, type Interior } from "./interior3d";
import type { SpawnFinder } from "./nearbySpawns";
import type { Staircase } from "./stairs";
import type { SavedGame } from "./savedGame";
import { spawnsInside } from "./spawnGenerator";
import { upperFloorsOf } from "./upperFloors";
import { flashStatus } from "./statusBanner";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// Within this much of the roof, the player is on top of it; likewise for an upper floor.
const ROOF_MARGIN_METERS = 0.5;
const UPPER_FLOOR_MARGIN_METERS = 0.15;
const HATCH_MATERIAL = new MeshBasicMaterial({ color: 0x1d1d1d });
const HATCH_FRAME_MATERIAL = new MeshLambertMaterial({ color: 0xe84a27 });

// The opening in the roof where the stairs come up: a dark hole with an orange frame.
function roofHatchModel(stairs: Staircase): Group {
  const hatch = new Group();
  const top = scenePosition(stairs.top);
  const hole = new Mesh(new BoxGeometry(stairs.widthMeters + 0.4, 0.04, Math.min(3, stairs.lengthMeters)), HATCH_MATERIAL);
  const frame = new Mesh(new BoxGeometry(stairs.widthMeters + 0.8, 0.03, Math.min(3.4, stairs.lengthMeters + 0.4)), HATCH_FRAME_MATERIAL);
  hole.position.y = 0.04;
  hatch.add(frame, hole);
  hatch.position.set(top.x, stairs.topHeight + 0.01, top.z);
  hatch.rotation.y = rotationForHeading(stairs.bearing);
  // Centered just behind the top step, over the last part of the stairs.
  hatch.translateZ(-1.5);
  return hatch;
}

export interface IndoorsOptions {
  map: MapLibreMap;
  world: World3d;
  campus: CampusMap;
  game: SavedGame;
  spawns: SpawnFinder;
  // The stairs inside a building, which lead to its roof.
  stairsOf: (buildingId: number) => Staircase | null;
  // Sits the player on a dorm bed, facing a way.
  onSit?: (spot: LngLat, heading: number) => void;
  now?: () => number;
}

export interface Indoors {
  // Call when the player walks into a building, or out of one (null).
  enter(buildingId: number | null): void;
  // Call with each new player location.
  update(playerLocation: LngLat): void;
  // Call with each new player location and height: on a roof, shows the hatch where its stairs come up.
  updateRoof(playerLocation: LngLat, elevation: number): void;
  // Call when the view or the player's height changes: Top and 360 views see inside as a cut-away.
  setView(isCutaway: boolean, elevation: number): void;
  // Whether a step inside walks through a dorm room's wall (on any floor below the roof).
  blocksStep(from: LngLat, to: LngLat, elevation: number): boolean;
}

export function createIndoors({ map, world, campus, game, spawns, stairsOf, onSit = () => {}, now = Date.now }: IndoorsOptions): Indoors {
  let interior: Interior | null = null;
  let roofHatch: { buildingId: number; model: Group } | null = null;
  // The upper floor the player is standing on, to welcome them once per arrival.
  let upperFloorNow: number | null = null;
  let illiniCenter: IlliniCenter | null = null;
  // In a residence hall, the students living on the player's floor.
  let residents: DormResidents | null = null;
  let current: number | null = null;
  let lastLocation: LngLat | null = null;
  // The dorm floor the player is on, and what they can do there (talk, the fridge, a bed).
  let dormFloor = 1;
  const dormActions = createDormInteractions({ game, hallName: () => (current === null ? "" : (campus.buildingName(current) ?? "")), onSit });
  const updateDormActions = () => {
    if (lastLocation !== null) {
      dormActions.update(interior?.dorm ?? null, dormFloor, lastLocation, residents?.present() ?? []);
    }
  };
  let viewState = { isCutaway: false, elevation: 0 };

  return {
    enter(buildingId) {
      current = buildingId;
      dormFloor = 1;
      interior?.dispose();
      illiniCenter?.dispose();
      residents?.dispose();
      interior = null;
      illiniCenter = null;
      residents = null;
      hideBuilding(map, buildingId);
      if (buildingId === null) {
        spawns.setIndoorSpawns([], () => false);
        updateDormActions();
        return;
      }

      interior = createInterior(world, campus, buildingId, () => map.getBearing(), stairsOf(buildingId), upperFloorsOf(campus, buildingId));
      interior.setCutaway(viewState.isCutaway, viewState.elevation);
      const isInside = (location: LngLat) => campus.isInsideBuildingNumber(location, buildingId);
      spawns.setIndoorSpawns(spawnsInside(buildingId, campus.buildingOutline(buildingId), now(), INDOOR_ANIMALS, isInside), isInside);

      const name = campus.buildingName(buildingId);
      if (interior.dorm !== null) {
        residents = createDormResidents(world, interior.dorm, [0, ...upperFloorsOf(campus, buildingId)], buildingId, () => map.getBearing(), name ?? "");
        residents.update(1, lastLocation);
        flashStatus(`You're inside ${name ?? "the residence hall"}: ${DORM_FLOORS} floors of dorm rooms. Take the stairs up to visit the other floors!`, 5000);
      } else if (name === ILLINI_CENTER_BUILDING) {
        void createIlliniCenter(world, campus, buildingId, game).then((center) => {
          // The player may have walked back out while the attendant was loading.
          if (current !== buildingId) {
            center?.dispose();
            return;
          }
          illiniCenter = center;
          if (lastLocation !== null) {
            center?.update(lastLocation);
          }
        });
      } else if (name !== null) {
        flashStatus(`You're inside ${name}. Look for indoor animals, or take the stairs up to the roof!`);
      }
    },
    update(playerLocation) {
      lastLocation = playerLocation;
      illiniCenter?.update(playerLocation);
      updateDormActions();
    },
    blocksStep(from, to, elevation) {
      const dorm = interior?.dorm ?? null;
      return dorm !== null && current !== null && elevation < campus.roofHeight(current) - ROOF_MARGIN_METERS && stepHitsDormWall(dorm, from, to);
    },
    setView(isCutaway, elevation) {
      viewState = { isCutaway, elevation };
      interior?.setCutaway(isCutaway, elevation);
    },
    updateRoof(playerLocation, elevation) {
      const building = campus.buildingAt(playerLocation);
      const floors = building === null || building !== current ? [] : upperFloorsOf(campus, building);
      const floorIndex = floors.findIndex((floor) => Math.abs(elevation - floor) < UPPER_FLOOR_MARGIN_METERS);
      const standingOn = floorIndex === -1 ? null : floors[floorIndex];
      const isDorm = building !== null && campus.isDorm(building);
      if (standingOn !== upperFloorNow) {
        upperFloorNow = standingOn;
        if (standingOn !== null && building !== null) {
          const floor = floorIndex + 2;
          flashStatus(
            isDorm
              ? `Floor ${floor} of ${campus.buildingName(building) ?? "the hall"}: rooms ${floor}01 and up, two bathrooms, and a lounge.`
              : `Welcome to floor ${floor} of ${campus.buildingName(building) ?? "the building"}! Look around the lounge.`,
            4000,
          );
        }
      }
      // The residents of whichever floor the player is on (the ground floor while climbing), near them.
      if (residents !== null && building === current && elevation < campus.roofHeight(building ?? 0) - ROOF_MARGIN_METERS) {
        dormFloor = standingOn === null ? (elevation < 0.5 ? 1 : dormFloorAt(elevation)) : floorIndex + 2;
        residents.update(dormFloor, playerLocation);
      }
      const isOnRoof = building !== null && elevation >= campus.roofHeight(building) - ROOF_MARGIN_METERS;
      const roofBuilding = isOnRoof ? building : null;
      if (roofHatch?.buildingId === roofBuilding) {
        return;
      }
      if (roofHatch !== null) {
        world.scene.remove(roofHatch.model);
        roofHatch.model.traverse((child) => (child as Mesh).geometry?.dispose());
        roofHatch = null;
      }
      const stairs = roofBuilding === null ? null : stairsOf(roofBuilding);
      if (roofBuilding !== null && stairs !== null) {
        roofHatch = { buildingId: roofBuilding, model: roofHatchModel(stairs) };
        world.scene.add(roofHatch.model);
        flashStatus("You're on the roof! Jump over to other roofs, walk off an edge to drop down, or take the stairs back down.", 4500);
      }
    },
  };
}
