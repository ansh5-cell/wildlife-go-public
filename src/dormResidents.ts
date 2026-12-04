// The students living in a residence hall. Every bedroom has two roommates; on the player's floor, the
// roommates of the rooms near them are there (in their room, facing the door), someone hangs out in the
// lounge, and someone walks the hallway. Each has a name tag, and the same students live in the same rooms
// every visit. Only rooms near the player are lived in at a time, so a big hall stays light for a phone.
import { type AnimationMixer, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from "three";
import { type Body, type CharacterLook, dressPerson, randomLook } from "./characterLook";
import type { DormLayout, DormRoom } from "./dormLayout";
import { loadHumanModel, personFromModel, playAnimation } from "./explorer3d";
import { friendRoomOf } from "./dormFriends";
import { distanceInMeters, type LngLat } from "./geo";
import { TRAINER_NAMES } from "./trainerBots";
import type { VoiceProfile } from "./voice";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

const WALK_SPEED_METERS_PER_SECOND = 1.1;
const NAME_TAG_HEIGHT_METERS = 2.15;
// Rooms this close to the player have their roommates home, up to this many rooms at a time.
const NEAR_METERS = 12;
const MOST_ROOMS_LIVED_IN = 5;
// The player moves this far before the lived-in rooms are checked again.
const RECHECK_METERS = 2;

export interface Resident {
  // Who they are, the same every visit: a key for their room and place in it.
  id: string;
  name: string;
  body: Body;
  look: CharacterLook;
  // Their room ("214"), or "Lounge" for someone hanging out there.
  room: string;
  // Where they stand, or the hallway they walk (from one end to the other and back).
  spot: LngLat;
  walks: [LngLat, LngLat] | null;
  // Which way they face, in degrees.
  heading: number;
  seed: number;
  // A voice of their own (Ansh's friends), and whether they're one of them.
  voice?: VoiceProfile;
  isFriend?: boolean;
}

function resident(id: string, seed: number, room: string, spot: LngLat, walks: [LngLat, LngLat] | null, heading: number): Resident {
  const [name, body] = TRAINER_NAMES[seed % TRAINER_NAMES.length];
  return { id, name, body, look: randomLook(seed, body), room, spot, walks, heading, seed };
}

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  }
  return value >>> 0;
}

// A bedroom's two roommates, the same every time for the same hall and room (or Ansh's friends, in
// their room).
export function roommatesOf(room: DormRoom, hallSeed: number, hallName = ""): Resident[] {
  if (room.furniture === null) {
    return [];
  }
  const facing = headingFrom(room.middle, room.door);
  const friendRoom = room.floor === friendRoomOf(hallName, room.label)?.floor ? friendRoomOf(hallName, room.label) : undefined;
  if (friendRoom !== undefined) {
    return room.furniture.roommates.map((spot, index) => {
      const friend = friendRoom.friends[index];
      const seed = hash(`${hallSeed}:${room.label}:${index}`);
      return { id: `${room.label}-${index}`, name: friend.name, body: friend.look.body, look: friend.look, room: room.label, spot, walks: null, heading: facing, seed, voice: friend.voice, isFriend: true };
    });
  }
  return room.furniture.roommates.map((spot, index) => resident(`${room.label}-${index}`, hash(`${hallSeed}:${room.label}:${index}`), room.label, spot, null, facing));
}

// A floor's residents outside the bedrooms: someone in the lounge, and someone walking the hallway.
export function residentsOf(layout: DormLayout, floor: number, hallSeed: number): Resident[] {
  const lounge = layout.rooms.find((room) => room.floor === floor && room.kind === "lounge");
  const residents: Resident[] = [];
  if (lounge !== undefined) {
    residents.push(resident(`lounge-${floor}`, hash(`${hallSeed}:lounge:${floor}`), "Lounge", lounge.middle, null, headingFrom(lounge.middle, lounge.door)));
  }
  const firstRoom = layout.rooms.find((room) => room.floor === floor && room.kind === "room");
  residents.push(resident(`hallway-${floor}`, hash(`${hallSeed}:hallway:${floor}`), firstRoom?.label ?? "Lounge", layout.hallway[0], layout.hallway, 0));
  return residents;
}

function headingFrom(from: LngLat, to: LngLat): number {
  const east = (to[0] - from[0]) * Math.cos((from[1] * Math.PI) / 180);
  const north = to[1] - from[1];
  return (Math.atan2(east, north) * 180) / Math.PI;
}

function nameTag(text: string): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = "rgba(19, 41, 75, 0.85)";
    context.fillRect(0, 0, 256, 64);
    context.fillStyle = "#ffffff";
    context.font = "bold 28px system-ui, -apple-system, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 33, 244);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(1, 0.25), new MeshBasicMaterial({ map: texture, side: DoubleSide, transparent: true }));
}

export interface DormResidents {
  // Call as the player moves: who's around depends on their floor and where they are on it.
  update(floor: number, playerLocation: LngLat | null): void;
  // The residents around right now, and where each is standing.
  present(): { resident: Resident; location: LngLat }[];
  dispose(): void;
}

interface Shown {
  resident: Resident;
  group: Group;
  mixer: AnimationMixer;
  tag: Mesh;
  location: LngLat;
  progress: number;
}

export function createDormResidents(world: World3d, layout: DormLayout, floorHeights: number[], hallSeed: number, cameraBearing: () => number, hallName = ""): DormResidents {
  let floor: number | null = null;
  let checkedAt: LngLat | null = null;
  const shown = new Map<string, Shown>();
  // Residents waiting to be dressed, one per frame, so arriving never freezes the game.
  const waiting: Resident[] = [];
  let isDressing = false;

  const remove = (id: string) => {
    const person = shown.get(id);
    if (person === undefined) {
      return;
    }
    world.scene.remove(person.group);
    person.mixer.stopAllAction();
    const material = person.tag.material as MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
    person.tag.geometry.dispose();
    shown.delete(id);
  };

  async function dressWaiting(): Promise<void> {
    if (isDressing) {
      return;
    }
    isDressing = true;
    const model = await loadHumanModel();
    while (waiting.length > 0) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const next = waiting.shift();
      if (next === undefined || shown.has(next.id) || floor === null) {
        continue;
      }
      const group = new Group();
      const person = personFromModel(model);
      dressPerson(person, next.look);
      person.scale.multiplyScalar(next.look.height);
      group.add(person);
      const tag = nameTag(`${next.name} · ${next.room === "Lounge" ? "Lounge" : `Room ${next.room}`}`);
      tag.position.y = NAME_TAG_HEIGHT_METERS;
      group.add(tag);
      const position = scenePosition(next.spot, floorHeights[floor - 1] ?? 0);
      group.position.set(position.x, position.y, position.z);
      group.rotation.y = rotationForHeading(next.heading);
      world.scene.add(group);
      shown.set(next.id, { resident: next, group, mixer: playAnimation(person, next.walks === null ? "Idle" : "Walk"), tag, location: next.spot, progress: 0 });
    }
    isDressing = false;
  }

  const stopUpdating = world.onFrame((seconds) => {
    const scale = world.objectScale();
    const facingCamera = rotationForHeading(cameraBearing() + 180);
    for (const person of shown.values()) {
      person.group.scale.setScalar(scale);
      person.mixer.update(seconds);
      person.tag.rotation.y = facingCamera - person.group.rotation.y;
      const { walks } = person.resident;
      if (walks !== null) {
        // Up the hallway and back, turning at each end.
        const [from, to] = walks;
        person.progress = (person.progress + (seconds * WALK_SPEED_METERS_PER_SECOND) / Math.max(1, distanceInMeters(from, to))) % 2;
        const goingOut = person.progress < 1;
        const share = goingOut ? person.progress : 2 - person.progress;
        person.location = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
        const position = scenePosition(person.location, floorHeights[(floor ?? 1) - 1] ?? 0);
        person.group.position.set(position.x, position.y, position.z);
        person.group.rotation.y = rotationForHeading(goingOut ? headingFrom(from, to) : headingFrom(to, from));
      }
    }
  });

  return {
    update(newFloor, playerLocation) {
      const floorChanged = newFloor !== floor;
      if (!floorChanged && playerLocation !== null && checkedAt !== null && distanceInMeters(playerLocation, checkedAt) < RECHECK_METERS) {
        return;
      }
      floor = newFloor;
      checkedAt = playerLocation;
      // Who should be here: the floor's lounge and hallway residents, and the roommates of the nearest rooms.
      const nearRooms =
        playerLocation === null
          ? []
          : layout.rooms
              .filter((room) => room.floor === newFloor && room.kind === "room" && distanceInMeters(room.middle, playerLocation) < NEAR_METERS)
              .sort((first, second) => distanceInMeters(first.middle, playerLocation) - distanceInMeters(second.middle, playerLocation))
              .slice(0, MOST_ROOMS_LIVED_IN);
      const wanted = [...residentsOf(layout, newFloor, hallSeed), ...nearRooms.flatMap((room) => roommatesOf(room, hallSeed, hallName))].map((each) => ({ ...each, id: `${newFloor}:${each.id}` }));
      const wantedIds = new Set(wanted.map((each) => each.id));
      [...shown.keys()].filter((id) => !wantedIds.has(id)).forEach(remove);
      waiting.splice(0, waiting.length, ...wanted.filter((each) => !shown.has(each.id)));
      void dressWaiting();
    },
    present: () => [...shown.values()].map(({ resident: who, location }) => ({ resident: who, location })),
    dispose() {
      waiting.length = 0;
      floor = null;
      stopUpdating();
      [...shown.keys()].forEach(remove);
    },
  };
}
