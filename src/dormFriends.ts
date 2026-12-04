// Ansh's friends' dorm room: Shreyas and Nihan live in Townsend Hall, room 474. They have their own looks
// and voices, and walking up to either one starts a conversation with both of them, then a battle.
// Link: localhost:5173/?visit=Townsend%20Hall%20474 drops the player at their door.
import { ANIMALS } from "./animals";
import type { TeamMember } from "./battle";
import { type CharacterLook, DEFAULT_LOOK } from "./characterLook";
import type { DormLayout } from "./dormLayout";
import { MAX_HEARTS } from "./growth";
import type { VoiceProfile } from "./voice";

export interface Friend {
  name: string;
  look: CharacterLook;
  voice: VoiceProfile;
}

export interface FriendRoom {
  hall: string;
  room: string;
  floor: number;
  friends: [Friend, Friend];
  // Who says what, in order (0 is the first friend, 1 the second).
  conversation: { speaker: 0 | 1; text: string }[];
  // The animals they battle with together, in the order they send them out (taking turns: first friend's,
  // second friend's, and so on).
  team: string[];
}

// Voices to try first for them: an Indian English voice, where the device has one.
const INDIAN_ENGLISH_VOICES = ["Rishi", "Veena", "en-IN"];

export const FRIEND_ROOMS: FriendRoom[] = [
  {
    hall: "Townsend Hall",
    room: "474",
    floor: 4,
    friends: [
      {
        name: "Shreyas",
        look: {
          ...DEFAULT_LOOK,
          body: "male",
          skin: "#c68650",
          hairStyle: "short",
          hairColor: "#1c1410",
          top: "hoodie",
          topColor: "#13294b",
          bottom: "pants",
          bottomColor: "#292929",
          shoes: "sneakers",
          shoeColor: "#ffffff",
          height: 1.04,
          build: "average",
          face: 4740,
        },
        voice: { body: "male", pitch: 1, rate: 1.05, prefer: INDIAN_ENGLISH_VOICES },
      },
      {
        name: "Nihan",
        look: {
          ...DEFAULT_LOOK,
          body: "male",
          skin: "#8d5a35",
          hairStyle: "spiky",
          hairColor: "#1c1410",
          top: "tshirt",
          topColor: "#e84a27",
          bottom: "pants",
          bottomColor: "#1560bd",
          shoes: "sneakers",
          shoeColor: "#292929",
          height: 1,
          build: "athletic",
          face: 4741,
        },
        voice: { body: "male", pitch: 0.9, rate: 1.1, prefer: INDIAN_ENGLISH_VOICES },
      },
    ],
    conversation: [
      { speaker: 0, text: "Yo, you found 474! I'm Shreyas." },
      { speaker: 1, text: "And I'm Nihan. Welcome to the best room in Townsend." },
      { speaker: 0, text: "Don't believe him. His side of the room is a disaster." },
      { speaker: 1, text: "It's organized chaos. Anyway, have you caught anything good around ISR?" },
      { speaker: 0, text: "I saw a Red Fox by the Quad yesterday. It ran off before I could throw." },
      { speaker: 1, text: "We've been training all week for the gyms. Want to see what our team can do?" },
    ],
    // The strongest animals in the game at full power (by the battle simulator), covering 11 types.
    // Shreyas: Condor, Sifaka, Pangolin. Nihan: Wolverine, Neon Tetra, Kākāpō.
    team: ["California Condor", "Wolverine", "Verreaux's Sifaka", "Neon Tetra", "Temminck's Ground Pangolin", "Kākāpō"],
  },
];

export function friendRoomOf(hall: string, room: string): FriendRoom | undefined {
  return FRIEND_ROOMS.find((each) => each.hall === hall && each.room === room);
}

// A hall's layout with its friends' rooms numbered as asked: if the floor has no room with that number
// (Townsend's 4th floor only reaches the 450s), its last bedroom takes the number.
export function withFriendRooms(layout: DormLayout, hall: string): DormLayout {
  const rooms = layout.rooms.map((room) => ({ ...room }));
  for (const friendRoom of FRIEND_ROOMS.filter((each) => each.hall === hall)) {
    if (rooms.some((room) => room.floor === friendRoom.floor && room.label === friendRoom.room)) {
      continue;
    }
    const lastBedroom = rooms.filter((room) => room.floor === friendRoom.floor && room.kind === "room").at(-1);
    if (lastBedroom !== undefined) {
      lastBedroom.label = friendRoom.room;
    }
  }
  return { ...layout, rooms };
}

// Their team, every animal grown up with an Apex Stone, a V Crystal, and a full bond.
export function friendTeam(friendRoom: FriendRoom): TeamMember[] {
  return friendRoom.team.flatMap((name) => {
    const animal = ANIMALS.find((each) => each.name === name);
    return animal === undefined ? [] : [{ animal, stage: "adult" as const, growth: null, apexStone: true, vCrystal: true, bond: MAX_HEARTS }];
  });
}
