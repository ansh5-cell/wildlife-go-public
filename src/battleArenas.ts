// The battle arenas, one per type. Every arena has the same field in the middle (the battle area, its
// lines, and a platform for each side); around it, the ground, sky, and scenery match the type: rivers
// for Water, lava cracks for Fire, ice spikes for Ice, a foggy graveyard for Ghost, and so on.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  type Scene,
  Float32BufferAttribute,
  Points,
  PointsMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type Vector3,
} from "three";
import type { BattleType } from "./battleData";
import type { BattlegroundId } from "./battlegrounds";

interface ArenaLook {
  ground: number;
  field: number;
  // The sky, from the top down to the horizon.
  sky: [string, string, string];
  fog: number;
  // How far the fog starts and ends: closer in for gloomy arenas.
  fogNear: number;
  fogFar: number;
  scenery: (place: Placer) => void;
}

// Puts things around the edge of the field, out of the way of the battle.
interface Placer {
  add(geometry: BufferGeometry, color: number, x: number, y: number, z: number, options?: { glow?: boolean; opacity?: number; spin?: number }): Mesh;
  // Spots in a ring around the field, from `inner` to `outer` meters from the middle.
  ring(count: number, inner: number, outer: number): { x: number; z: number; index: number }[];
}

const tree = (place: Placer, x: number, z: number, leaves: number, size = 1) => {
  place.add(new CylinderGeometry(0.25 * size, 0.35 * size, 1.6 * size, 6), 0x7a5230, x, 0.8 * size, z);
  place.add(new ConeGeometry(1.8 * size, 4.5 * size, 7), leaves, x, (1.6 + 2.25) * size, z);
};

const ARENAS: Record<BattleType, ArenaLook> = {
  Normal: {
    ground: 0x5aa04a,
    field: 0x86c06a,
    sky: ["#5a8ee8", "#bfd8ff", "#fff4e0"],
    fog: 0xbfd8ff,
    fogNear: 30,
    fogFar: 70,
    scenery: (place) => place.ring(28, 22, 28).forEach(({ x, z, index }) => tree(place, x, z, 0x2f7d3f, 1 + (index % 3) * 0.15)),
  },
  Water: {
    ground: 0x7aa860,
    field: 0x9ccf88,
    sky: ["#3a8ee8", "#a8e0ff", "#e8fbff"],
    fog: 0xa8e0ff,
    fogNear: 30,
    fogFar: 75,
    scenery: (place) => {
      // Two rivers running past the field, with pools and reeds along them.
      for (const offset of [-11, 11]) {
        const river = place.add(new PlaneGeometry(4.5, 90), 0x2a8ae8, offset, 0.03, 0, { opacity: 0.9 });
        river.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
        river.position.set(offset * Math.SQRT1_2, 0.03, offset * Math.SQRT1_2);
      }
      place.ring(8, 16, 24).forEach(({ x, z }) => {
        const pool = place.add(new CircleGeometry(2.2, 24), 0x3aa0ff, x, 0.04, z, { opacity: 0.85 });
        pool.rotation.x = -Math.PI / 2;
      });
      place.ring(30, 14, 26).forEach(({ x, z }) => place.add(new CylinderGeometry(0.05, 0.08, 1.4, 4), 0x4a8a3a, x, 0.7, z));
    },
  },
  Fire: {
    ground: 0x2e1a16,
    field: 0x4a2a22,
    sky: ["#2a0a0a", "#a0280a", "#ff8a2a"],
    fog: 0x6a1a0a,
    fogNear: 20,
    fogFar: 60,
    scenery: (place) => {
      // Glowing cracks of lava, smoking volcanoes, and embers in the air.
      place.ring(16, 9, 26).forEach(({ x, z, index }) => {
        const crack = place.add(new PlaneGeometry(0.35, 5 + (index % 3) * 2), 0xff5a00, x, 0.04, z, { glow: true });
        crack.rotation.set(-Math.PI / 2, 0, index);
      });
      place.ring(6, 26, 32).forEach(({ x, z }) => {
        place.add(new ConeGeometry(5, 7, 8), 0x3a2420, x, 3.5, z);
        place.add(new SphereGeometry(1.2, 10, 8), 0xff6a00, x, 7, z, { glow: true });
      });
      place.ring(40, 8, 22).forEach(({ x, z, index }) => place.add(new SphereGeometry(0.12, 6, 4), index % 2 ? 0xffb000 : 0xff4a00, x, 1 + (index % 5), z, { glow: true }));
    },
  },
  Ice: {
    ground: 0xeef6ff,
    field: 0xdcecff,
    sky: ["#6aa8e8", "#cfe8ff", "#ffffff"],
    fog: 0xe8f4ff,
    fogNear: 25,
    fogFar: 65,
    scenery: (place) => {
      place.ring(24, 14, 26).forEach(({ x, z, index }) => {
        const spike = place.add(new ConeGeometry(0.8 + (index % 3) * 0.3, 3 + (index % 4), 6), 0x9ae0ff, x, 1.5 + (index % 4) / 2, z, { opacity: 0.8 });
        spike.rotation.z = ((index % 5) - 2) * 0.08;
      });
      place.ring(14, 24, 30).forEach(({ x, z }) => tree(place, x, z, 0xf2f8ff));
    },
  },
  Grass: {
    ground: 0x3a9a3a,
    field: 0x6ac85a,
    sky: ["#4a9ae8", "#c8f0ff", "#f0ffe0"],
    fog: 0xc8f0d0,
    fogNear: 28,
    fogFar: 70,
    scenery: (place) => {
      place.ring(90, 10, 22).forEach(({ x, z, index }) => place.add(new ConeGeometry(0.12, 1.2 + (index % 4) * 0.3, 4), 0x2e8a2e, x, 0.6, z));
      place.ring(40, 10, 20).forEach(({ x, z, index }) =>
        place.add(new SphereGeometry(0.22, 8, 6), [0xff5a8a, 0xffd23a, 0xffffff, 0xb05aff][index % 4], x, 0.5, z),
      );
      place.ring(12, 14, 20).forEach(({ x, z }) => place.add(new SphereGeometry(1.4, 10, 8), 0x2a7a2a, x, 0.9, z));
      place.ring(20, 22, 28).forEach(({ x, z }) => tree(place, x, z, 0x1e6a2e, 1.2));
    },
  },
  Electric: {
    ground: 0x5a5a48,
    field: 0x8a8a6a,
    sky: ["#1a1a3a", "#4a4a8a", "#e8e070"],
    fog: 0x4a4a6a,
    fogNear: 25,
    fogFar: 65,
    scenery: (place) => {
      place.ring(10, 14, 20).forEach(({ x, z }) => {
        place.add(new CylinderGeometry(0.2, 0.3, 7, 6), 0x9a9aa8, x, 3.5, z);
        place.add(new SphereGeometry(0.5, 10, 8), 0xfff200, x, 7.2, z, { glow: true });
        place.add(new TorusGeometry(0.8, 0.05, 6, 20), 0x7ad7ff, x, 7.2, z, { glow: true, spin: 1 });
      });
      place.ring(24, 9, 22).forEach(({ x, z, index }) => {
        const bolt = place.add(new BoxGeometry(0.08, 1.2, 0.08), 0xfff6a0, x, 0.6, z, { glow: true });
        bolt.rotation.z = (index % 2 ? 1 : -1) * 0.5;
      });
    },
  },
  Ground: {
    ground: 0xd8a868,
    field: 0xe8c08a,
    sky: ["#5a9ae8", "#f0d8a8", "#ffe8c0"],
    fog: 0xf0d8a8,
    fogNear: 30,
    fogFar: 75,
    scenery: (place) => {
      place.ring(8, 22, 30).forEach(({ x, z, index }) => place.add(new BoxGeometry(6, 4 + (index % 3) * 2, 5), 0xb86a3a, x, 2 + (index % 3), z));
      place.ring(30, 10, 22).forEach(({ x, z, index }) => place.add(new DodecahedronGeometry(0.3 + (index % 3) * 0.15), 0xa0703a, x, 0.2, z));
      place.ring(8, 14, 20).forEach(({ x, z }) => {
        place.add(new CylinderGeometry(0.35, 0.4, 2.4, 8), 0x4a8a3a, x, 1.2, z);
        place.add(new CylinderGeometry(0.2, 0.2, 1, 8), 0x4a8a3a, x + 0.5, 1.6, z);
      });
    },
  },
  Rock: {
    ground: 0x8a7a68,
    field: 0xa89a82,
    sky: ["#6a8ab8", "#c8c0b0", "#e8e0d0"],
    fog: 0xc8c0b0,
    fogNear: 28,
    fogFar: 70,
    scenery: (place) => {
      place.ring(16, 18, 26).forEach(({ x, z, index }) => place.add(new DodecahedronGeometry(2 + (index % 3)), 0x7a6a58, x, 1.5, z));
      place.ring(8, 26, 32).forEach(({ x, z, index }) => place.add(new BoxGeometry(5, 9 + (index % 3) * 3, 4), 0x6a5a48, x, 5, z));
      place.ring(24, 10, 18).forEach(({ x, z, index }) => place.add(new DodecahedronGeometry(0.35 + (index % 2) * 0.2), 0x9a8a72, x, 0.25, z));
    },
  },
  Steel: {
    ground: 0x6a7080,
    field: 0x9aa2b2,
    sky: ["#4a5a7a", "#a8b4c8", "#e0e6f0"],
    fog: 0xa8b4c8,
    fogNear: 28,
    fogFar: 70,
    scenery: (place) => {
      // A grid of metal plates, and silver pillars around the edge.
      for (let row = -6; row <= 6; row++) {
        for (let column = -6; column <= 6; column++) {
          const plate = place.add(new PlaneGeometry(3.8, 3.8), (row + column) % 2 === 0 ? 0x8890a0 : 0x7a8292, row * 4, 0.015, column * 4);
          plate.rotation.x = -Math.PI / 2;
          plate.visible = Math.hypot(row * 4, column * 4) > 11;
        }
      }
      place.ring(12, 15, 18).forEach(({ x, z }) => {
        place.add(new CylinderGeometry(0.6, 0.6, 6, 12), 0xd0d6e0, x, 3, z);
        place.add(new BoxGeometry(1.6, 0.4, 1.6), 0xb8c0cc, x, 6.2, z);
      });
    },
  },
  Fairy: {
    ground: 0xf0b8d8,
    field: 0xf8d0e8,
    sky: ["#d88ae8", "#ffd0f0", "#fff0f8"],
    fog: 0xffd8f0,
    fogNear: 28,
    fogFar: 70,
    scenery: (place) => {
      place.ring(50, 10, 22).forEach(({ x, z, index }) => {
        place.add(new CylinderGeometry(0.04, 0.04, 0.8, 4), 0x5ab05a, x, 0.4, z);
        place.add(new SphereGeometry(0.25, 8, 6), [0xff8ad8, 0xffffff, 0xb08aff, 0xffd0f0][index % 4], x, 0.85, z, { glow: true });
      });
      place.ring(36, 8, 20).forEach(({ x, z, index }) => place.add(new OctahedronGeometry(0.12), 0xffffff, x, 1.5 + (index % 5) * 0.6, z, { glow: true, spin: 1 }));
      place.ring(16, 22, 28).forEach(({ x, z }) => tree(place, x, z, 0xff9ad0));
    },
  },
  Dragon: {
    ground: 0x2a1a3a,
    field: 0x4a3060,
    sky: ["#1a0a3a", "#5a2a8a", "#ff7a4a"],
    fog: 0x3a1a5a,
    fogNear: 22,
    fogFar: 65,
    scenery: (place) => {
      place.ring(14, 15, 24).forEach(({ x, z, index }) => {
        const crystal = place.add(new OctahedronGeometry(1 + (index % 3) * 0.5), index % 2 ? 0x8a4aff : 0x3ad0ff, x, 2 + (index % 3), z, { glow: true, opacity: 0.85 });
        crystal.scale.y = 2.5;
      });
      place.ring(6, 26, 32).forEach(({ x, z }) => place.add(new ConeGeometry(3, 12, 6), 0x3a2050, x, 6, z));
    },
  },
  Psychic: {
    ground: 0x9a7ab8,
    field: 0xc0a0d8,
    sky: ["#3a1a6a", "#b05ad8", "#ffb0e0"],
    fog: 0xb08ad0,
    fogNear: 25,
    fogFar: 68,
    scenery: (place) => {
      place.ring(24, 10, 22).forEach(({ x, z, index }) => place.add(new SphereGeometry(0.4 + (index % 3) * 0.25, 14, 10), index % 2 ? 0xff5aa8 : 0xb04aff, x, 2 + (index % 4) * 1.2, z, { glow: true }));
      place.ring(8, 16, 20).forEach(({ x, z }) => place.add(new TorusGeometry(1.2, 0.08, 8, 30), 0xffd0f0, x, 4, z, { glow: true, spin: 0.7 }));
    },
  },
  Poison: {
    ground: 0x4a5a2a,
    field: 0x6a7a3a,
    sky: ["#2a1a3a", "#6a4a8a", "#a0d070"],
    fog: 0x5a4a6a,
    fogNear: 20,
    fogFar: 60,
    scenery: (place) => {
      place.ring(10, 12, 22).forEach(({ x, z }) => {
        const pool = place.add(new CircleGeometry(2.6, 24), 0x9a3ad0, x, 0.04, z, { opacity: 0.9 });
        pool.rotation.x = -Math.PI / 2;
      });
      place.ring(36, 12, 22).forEach(({ x, z, index }) => place.add(new SphereGeometry(0.15 + (index % 3) * 0.08, 8, 6), 0x7aff5a, x, 0.2 + (index % 4) * 0.4, z, { glow: true }));
      place.ring(16, 22, 28).forEach(({ x, z }) => tree(place, x, z, 0x4a3a5a));
    },
  },
  Bug: {
    ground: 0x5a4a2a,
    field: 0x7a6a3a,
    sky: ["#3a7a4a", "#a8d890", "#e8f8c8"],
    fog: 0x9ac890,
    fogNear: 22,
    fogFar: 60,
    scenery: (place) => {
      place.ring(14, 12, 22).forEach(({ x, z, index }) => {
        const leaf = place.add(new PlaneGeometry(3, 1.6), 0x3a9a2a, x, 1.2, z);
        leaf.rotation.set(-1.1, index, 0.3);
      });
      place.ring(8, 15, 22).forEach(({ x, z, index }) => {
        const log = place.add(new CylinderGeometry(0.6, 0.6, 5, 10), 0x6a4a2a, x, 0.6, z);
        log.rotation.set(Math.PI / 2, 0, index);
      });
      place.ring(18, 22, 28).forEach(({ x, z }) => tree(place, x, z, 0x2a6a2a, 1.4));
    },
  },
  Flying: {
    ground: 0xa8d8a0,
    field: 0xc8ecc0,
    sky: ["#3a8ae8", "#a8d8ff", "#ffffff"],
    fog: 0xe0f0ff,
    fogNear: 30,
    fogFar: 80,
    scenery: (place) => {
      // A plateau's edge falling away, with clouds drifting by below and around.
      place.ring(14, 24, 34).forEach(({ x, z, index }) => {
        for (let puff = 0; puff < 4; puff++) {
          place.add(new SphereGeometry(1.6 + (puff % 2) * 0.6, 10, 8), 0xffffff, x + puff * 1.4 - 2, 3 + (index % 3) * 2 + (puff % 2) * 0.5, z, { opacity: 0.95 });
        }
      });
      place.ring(10, 14, 20).forEach(({ x, z }) => place.add(new ConeGeometry(0.15, 2, 4), 0xffffff, x, 1, z));
    },
  },
  Fighting: {
    ground: 0x6a4a3a,
    field: 0xc89a6a,
    sky: ["#7a2a1a", "#e87a3a", "#ffd8a0"],
    fog: 0xe8a070,
    fogNear: 28,
    fogFar: 70,
    scenery: (place) => {
      // A dojo ring: corner posts with red ropes, and lanterns around it.
      const corners = [
        [-10, 0],
        [0, -10],
        [10, 0],
        [0, 10],
      ];
      corners.forEach(([x, z]) => place.add(new CylinderGeometry(0.25, 0.25, 2.4, 8), 0xd8d0c0, x, 1.2, z));
      corners.forEach(([x, z], index) => {
        const [nextX, nextZ] = corners[(index + 1) % 4];
        for (const height of [0.9, 1.6, 2.2]) {
          const rope = place.add(new CylinderGeometry(0.05, 0.05, Math.hypot(nextX - x, nextZ - z), 6), 0xd02a2a, (x + nextX) / 2, height, (z + nextZ) / 2);
          rope.rotation.set(Math.PI / 2, 0, 0);
          rope.lookAt(nextX, height, nextZ);
          rope.rotateX(Math.PI / 2);
        }
      });
      place.ring(16, 18, 22).forEach(({ x, z }) => {
        place.add(new CylinderGeometry(0.1, 0.1, 2, 6), 0x3a2a1a, x, 1, z);
        place.add(new SphereGeometry(0.45, 10, 8), 0xff6a2a, x, 2.2, z, { glow: true });
      });
    },
  },
  Ghost: {
    ground: 0x2a2a34,
    field: 0x3e3e4a,
    sky: ["#05050f", "#1a1a3a", "#4a3a6a"],
    fog: 0x2a2a3e,
    fogNear: 12,
    fogFar: 45,
    scenery: (place) => {
      place.ring(24, 11, 20).forEach(({ x, z, index }) => {
        const stone = place.add(new BoxGeometry(0.9, 1.3, 0.25), 0x6a6a78, x, 0.65, z);
        stone.rotation.set(((index % 3) - 1) * 0.1, index, 0);
      });
      place.ring(18, 8, 22).forEach(({ x, z, index }) => place.add(new SphereGeometry(0.25, 8, 6), 0x8affd0, x, 1.5 + (index % 4) * 0.7, z, { glow: true }));
      place.add(new SphereGeometry(4, 20, 14), 0xf0f0ff, -30, 26, -40, { glow: true });
    },
  },
  Dark: {
    ground: 0x1a1620,
    field: 0x2e2834,
    sky: ["#000005", "#140a24", "#3a1a3a"],
    fog: 0x140a1e,
    fogNear: 15,
    fogFar: 50,
    scenery: (place) => {
      place.add(new SphereGeometry(4, 20, 14), 0xfff0d0, -30, 28, -40, { glow: true });
      place.ring(20, 14, 26).forEach(({ x, z, index }) => {
        place.add(new CylinderGeometry(0.15, 0.3, 5, 5), 0x2a2026, x, 2.5, z);
        const branch = place.add(new CylinderGeometry(0.06, 0.1, 2.2, 4), 0x2a2026, x + 0.6, 4, z);
        branch.rotation.z = index % 2 ? 0.8 : -0.8;
      });
      place.ring(16, 9, 22).forEach(({ x, z }) => place.add(new SphereGeometry(0.08, 6, 4), 0xff2a6a, x, 0.6, z, { glow: true }));
    },
  },
};

function skyTexture([top, middle, bottom]: [string, string, string]): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context !== null) {
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, top);
    gradient.addColorStop(0.6, middle);
    gradient.addColorStop(1, bottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 2, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Builds the arena of a type around the field, with a platform at each side's spot. Returns anything
// that moves on its own (spinning rings and sparkles), to turn every frame.
// Each stadium's weather in the air: what it looks like and how it moves (meters per second, and how
// much it swirls side to side). Clear-sky stadiums have none.
interface Weather {
  color: number;
  count: number;
  size: number;
  velocity: [number, number, number];
  swirl: number;
}

const WEATHER: Partial<Record<BattleType, Weather>> = {
  Water: { color: 0xbfe4ff, count: 1400, size: 0.09, velocity: [-1.5, -16, 0.5], swirl: 0 },
  Ice: { color: 0xffffff, count: 900, size: 0.16, velocity: [0.6, -1.6, 0.3], swirl: 0.8 },
  Ground: { color: 0xd8b070, count: 1100, size: 0.1, velocity: [7, -0.4, 2], swirl: 0.6 },
  Rock: { color: 0xb09070, count: 600, size: 0.14, velocity: [3, -2.5, 1], swirl: 0.4 },
  Fire: { color: 0xffa040, count: 500, size: 0.12, velocity: [0.2, 1.4, 0.1], swirl: 0.5 },
  Dragon: { color: 0xc070ff, count: 450, size: 0.12, velocity: [0.2, 1.1, 0.2], swirl: 0.6 },
  Grass: { color: 0x7ad04a, count: 260, size: 0.2, velocity: [0.8, -1, 0.4], swirl: 1.2 },
  Bug: { color: 0xb8d040, count: 300, size: 0.14, velocity: [0.6, 0.2, 0.6], swirl: 2 },
  Electric: { color: 0xfff060, count: 260, size: 0.13, velocity: [0, 0.3, 0], swirl: 3 },
  Flying: { color: 0xffffff, count: 500, size: 0.07, velocity: [12, 0, 3], swirl: 0.3 },
  Psychic: { color: 0xff9ae0, count: 260, size: 0.16, velocity: [0, 0.4, 0], swirl: 0.8 },
  Fairy: { color: 0xfff0ff, count: 300, size: 0.14, velocity: [0, 0.3, 0], swirl: 0.9 },
  Poison: { color: 0xc070ff, count: 260, size: 0.18, velocity: [0, 0.8, 0], swirl: 0.5 },
  Ghost: { color: 0xa0b0ff, count: 220, size: 0.18, velocity: [0.3, 0.2, 0.3], swirl: 0.7 },
};

// The space weather fills: around and above the field.
const WEATHER_WIDTH = 44;
const WEATHER_HEIGHT = 16;

// Fills the stadium with its weather and returns how to move it each frame.
function addWeather(scene: Scene, weather: Weather | undefined): (seconds: number) => void {
  if (weather === undefined) {
    return () => {};
  }
  const positions = new Float32Array(weather.count * 3);
  for (let index = 0; index < weather.count; index++) {
    positions[index * 3] = (Math.random() - 0.5) * WEATHER_WIDTH;
    positions[index * 3 + 1] = Math.random() * WEATHER_HEIGHT;
    positions[index * 3 + 2] = (Math.random() - 0.5) * WEATHER_WIDTH;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const points = new Points(geometry, new PointsMaterial({ color: weather.color, size: weather.size, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(points);
  let time = 0;
  const wrap = (value: number, size: number, low: number) => ((((value - low) % size) + size) % size) + low;
  return (seconds) => {
    time += seconds;
    const [vx, vy, vz] = weather.velocity;
    for (let index = 0; index < weather.count; index++) {
      const sway = weather.swirl * Math.sin(time * 1.7 + index);
      positions[index * 3] = wrap(positions[index * 3] + (vx + sway) * seconds, WEATHER_WIDTH, -WEATHER_WIDTH / 2);
      positions[index * 3 + 1] = wrap(positions[index * 3 + 1] + vy * seconds, WEATHER_HEIGHT, 0);
      positions[index * 3 + 2] = wrap(positions[index * 3 + 2] + (vz + weather.swirl * Math.cos(time * 1.3 + index)) * seconds, WEATHER_WIDTH, -WEATHER_WIDTH / 2);
    }
    geometry.attributes.position.needsUpdate = true;
  };
}

export function buildArena(scene: Scene, type: BattleType, spots: Vector3[]): (seconds: number) => void {
  return buildLook(scene, ARENAS[type], spots, WEATHER[type]);
}

// The real-life battlegrounds of the championship: no stadium, just the place itself.
const palm = (place: Placer, x: number, z: number) => {
  place.add(new CylinderGeometry(0.2, 0.3, 5, 6), 0x9a7040, x, 2.5, z);
  for (let leaf = 0; leaf < 5; leaf++) {
    const frond = place.add(new BoxGeometry(2.4, 0.08, 0.5), 0x3a9a3a, x, 5, z);
    frond.rotation.set(0, (leaf / 5) * Math.PI * 2, -0.35);
  }
};
const building = (place: Placer, x: number, z: number, index: number) => {
  const height = 8 + (index % 4) * 4;
  place.add(new BoxGeometry(5, height, 5), [0x4a4e5a, 0x5a5048, 0x3a4458][index % 3], x, height / 2, z);
  for (let floor = 2; floor < height - 1; floor += 2.2) {
    place.add(new PlaneGeometry(3.6, 0.8), 0xffe08a, x, floor, z + 2.52, { glow: true, opacity: 0.8 });
  }
};
const lamppost = (place: Placer, x: number, z: number) => {
  place.add(new CylinderGeometry(0.1, 0.12, 5, 6), 0x9a9aa4, x, 2.5, z);
  place.add(new SphereGeometry(0.4, 10, 8), 0xfff2b0, x, 5.1, z, { glow: true });
};

const BATTLEGROUND_LOOKS: Record<BattlegroundId, { look: ArenaLook; weather?: Weather }> = {
  forest: {
    look: {
      ground: 0x3f6a2a,
      field: 0x5a8a3a,
      sky: ["#3a6a8a", "#9ac0b0", "#d8e8c8"],
      fog: 0x9ab8a0,
      fogNear: 18,
      fogFar: 55,
      scenery: (place) => place.ring(60, 10, 30).forEach(({ x, z, index }) => tree(place, x, z, index % 2 === 0 ? 0x1f5a2a : 0x2f7a3a, 1.1 + (index % 4) * 0.2)),
    },
    weather: { color: 0x9ad04a, count: 160, size: 0.2, velocity: [0.6, -0.8, 0.3], swirl: 1.2 },
  },
  beach: {
    look: {
      ground: 0xe8d08a,
      field: 0xf0dca0,
      sky: ["#4a6a8a", "#9ab0c8", "#d8e0e8"],
      fog: 0xb8c8d8,
      fogNear: 25,
      fogFar: 70,
      scenery: (place) => {
        // The sea along the far side, beyond the opponent, with white surf at its edge.
        const sea = place.add(new PlaneGeometry(140, 50), 0x2a7ab8, 0, 0.05, 0, { opacity: 0.92 });
        // Turned to run across the battle line (the field runs along it).
        sea.rotation.set(-Math.PI / 2, 0, -Math.PI / 4);
        sea.position.set(30, 0.05, -30);
        const surf = place.add(new PlaneGeometry(140, 1.5), 0xffffff, 0, 0.07, 0, { opacity: 0.8 });
        surf.rotation.set(-Math.PI / 2, 0, -Math.PI / 4);
        surf.position.set(12.5, 0.07, -12.5);
        place.ring(16, 13, 26).forEach(({ x, z }) => (x - z < 20 ? palm(place, x, z) : undefined));
      },
    },
    weather: { color: 0xd8e8ff, count: 700, size: 0.08, velocity: [-3, -12, 1], swirl: 0 },
  },
  mountain: {
    look: {
      ground: 0x7a7a72,
      field: 0x9a988a,
      sky: ["#5a7ab8", "#b0c8e8", "#f0f4ff"],
      fog: 0xc8d4e8,
      fogNear: 30,
      fogFar: 90,
      scenery: (place) => {
        place.ring(10, 30, 40).forEach(({ x, z, index }) => place.add(new ConeGeometry(9 + (index % 3) * 3, 18 + (index % 4) * 6, 7), 0x6a6a68, x, 9 + (index % 4) * 3, z));
        place.ring(24, 12, 24).forEach(({ x, z, index }) => place.add(new DodecahedronGeometry(0.8 + (index % 3) * 0.5), 0x8a8a80, x, 0.6, z));
      },
    },
  },
  city: {
    look: {
      ground: 0x5a5a64,
      field: 0x6a6a74,
      sky: ["#1a1e4a", "#4a4a8a", "#9a7aa8"],
      fog: 0x4a4a6a,
      fogNear: 30,
      fogFar: 80,
      scenery: (place) => {
        place.ring(18, 15, 22).forEach(({ x, z, index }) => building(place, x, z, index));
        place.ring(12, 9, 12).forEach(({ x, z }) => lamppost(place, x, z));
        // Yellow road lines down the street.
        for (const offset of [-7, 7]) {
          const line = place.add(new PlaneGeometry(0.3, 80), 0xf5c542, 0, 0.035, 0);
          line.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
          line.position.set(offset * Math.SQRT1_2, 0.035, offset * Math.SQRT1_2);
        }
      },
    },
  },
  desert: {
    look: {
      ground: 0xd88a4a,
      field: 0xe8a868,
      sky: ["#4a8ae8", "#f0c88a", "#ffe8c0"],
      fog: 0xf0c890,
      fogNear: 35,
      fogFar: 95,
      scenery: (place) => {
        place.ring(9, 28, 38).forEach(({ x, z, index }) => place.add(new CylinderGeometry(5 + (index % 3) * 2, 6 + (index % 3) * 2, 10 + (index % 4) * 4, 8), 0xb8602a, x, 5 + (index % 4) * 2, z));
        place.ring(16, 12, 22).forEach(({ x, z }) => place.add(new CylinderGeometry(0.3, 0.35, 2.6, 8), 0x3a8a3a, x, 1.3, z));
      },
    },
    weather: { color: 0xe8b070, count: 600, size: 0.09, velocity: [6, -0.3, 2], swirl: 0.5 },
  },
  tundra: {
    look: {
      ground: 0xe8f0f8,
      field: 0xf4f8ff,
      sky: ["#7a9ac8", "#c8d8f0", "#f4f8ff"],
      fog: 0xe0e8f4,
      fogNear: 22,
      fogFar: 65,
      scenery: (place) => {
        place.ring(30, 16, 30).forEach(({ x, z, index }) => tree(place, x, z, 0xd8e8f0, 1 + (index % 3) * 0.2));
        place.ring(12, 12, 20).forEach(({ x, z, index }) => place.add(new ConeGeometry(0.6, 2 + (index % 3), 5), 0xa8d8f0, x, 1, z));
      },
    },
    weather: { color: 0xffffff, count: 900, size: 0.15, velocity: [0.8, -1.8, 0.3], swirl: 0.8 },
  },
};

export function buildBattleground(scene: Scene, id: BattlegroundId, spots: Vector3[]): (seconds: number) => void {
  const { look, weather } = BATTLEGROUND_LOOKS[id];
  return buildLook(scene, look, spots, weather);
}

// An object standing beside an animal on a battleground, its base at the ground, about 4.5 m tall.
export function battlegroundObject(id: BattlegroundId): Group {
  const object = new Group();
  const part = (geometry: BufferGeometry, color: number, y: number, options: { glow?: boolean; opacity?: number } = {}) => {
    const material = options.glow ? new MeshBasicMaterial({ color }) : new MeshLambertMaterial({ color, transparent: (options.opacity ?? 1) < 1, opacity: options.opacity ?? 1 });
    const mesh = new Mesh(geometry, material);
    mesh.position.y = y;
    object.add(mesh);
    return mesh;
  };
  switch (id) {
    case "forest":
      part(new CylinderGeometry(0.22, 0.32, 1.6, 7), 0x6a4228, 0.8);
      part(new ConeGeometry(1.3, 3.4, 7), 0x1f6a2f, 3.2);
      break;
    case "beach":
      part(new CylinderGeometry(0.16, 0.24, 4.2, 6), 0x9a7040, 2.1);
      for (let leaf = 0; leaf < 5; leaf++) {
        const frond = part(new BoxGeometry(2, 0.07, 0.45), 0x3a9a3a, 4.2);
        frond.rotation.set(0, (leaf / 5) * Math.PI * 2, -0.35);
      }
      break;
    case "mountain":
      part(new ConeGeometry(0.85, 4.5, 6), 0x7a7a72, 2.25);
      break;
    case "city":
      part(new CylinderGeometry(0.09, 0.11, 4.4, 6), 0x9a9aa4, 2.2);
      part(new SphereGeometry(0.35, 10, 8), 0xfff2b0, 4.5, { glow: true });
      break;
    case "desert":
      part(new CylinderGeometry(0.6, 0.8, 4.4, 8), 0xb8602a, 2.2);
      break;
    case "tundra":
      part(new ConeGeometry(0.55, 4.4, 6), 0xbfe8ff, 2.2, { opacity: 0.85 });
      break;
  }
  // A gold ring on the ground marks it as something stray attacks can knock over (it falls with it).
  const ring = part(new RingGeometry(0.9, 1.1, 32), 0xffd23a, 0.05, { glow: true });
  ring.rotation.x = -Math.PI / 2;
  return object;
}

// The ground, field, platforms, sky, fog, scenery, and weather of a stadium or battleground.
function buildLook(scene: Scene, look: ArenaLook, spots: Vector3[], weather: Weather | undefined): (seconds: number) => void {
  scene.background = skyTexture(look.sky);
  scene.fog = new Fog(look.fog, look.fogNear, look.fogFar);

  const ground = new Mesh(new CircleGeometry(60, 48), new MeshLambertMaterial({ color: look.ground }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const field = new Mesh(new PlaneGeometry(14, 20), new MeshLambertMaterial({ color: look.field }));
  field.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
  field.position.y = 0.02;
  scene.add(field);
  const lineMaterial = new MeshBasicMaterial({ color: 0xffffff });
  const centerLine = new Mesh(new PlaneGeometry(14, 0.15), lineMaterial);
  centerLine.rotation.set(-Math.PI / 2, 0, Math.PI / 4 + Math.PI / 2);
  centerLine.position.y = 0.03;
  const centerCircle = new Mesh(new RingGeometry(1.8, 1.95, 48), lineMaterial);
  centerCircle.rotation.x = -Math.PI / 2;
  centerCircle.position.y = 0.03;
  scene.add(centerLine, centerCircle);
  for (const spot of spots) {
    const platform = new Mesh(new CircleGeometry(1.7, 40), new MeshLambertMaterial({ color: 0xe8e2c8 }));
    platform.rotation.x = -Math.PI / 2;
    platform.position.copy(spot).setY(0.04);
    const glow = new Mesh(new TorusGeometry(1.7, 0.06, 8, 48), new MeshBasicMaterial({ color: 0xf5c542 }));
    glow.rotation.x = Math.PI / 2;
    glow.position.copy(spot).setY(0.06);
    scene.add(platform, glow);
  }

  const spinning: { mesh: Mesh; speed: number }[] = [];
  const placer: Placer = {
    add(geometry, color, x, y, z, options = {}) {
      const glows = options.glow ?? false;
      const opacity = options.opacity ?? 1;
      const material = glows
        ? new MeshBasicMaterial({ color, transparent: opacity < 1, opacity })
        : new MeshLambertMaterial({ color, transparent: opacity < 1, opacity });
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      if (options.spin !== undefined) {
        spinning.push({ mesh, speed: options.spin });
      }
      return mesh;
    },
    // Evenly around, skipping the strip where the camera looks across the field and the two
    // trainers stand, with a little jitter so it doesn't look planted in rows.
    ring(count, inner, outer) {
      return Array.from({ length: count }, (_, index) => {
        const angle = (index / count) * Math.PI * 2 + Math.sin(index * 12.9898) * 0.15;
        const radius = inner + (outer - inner) * ((Math.sin(index * 78.233) + 1) / 2);
        return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, index };
      }).filter(({ x, z }) => Math.abs(x + z) > 6 || Math.hypot(x, z) > 20);
    },
  };
  look.scenery(placer);
  const moveWeather = addWeather(scene, weather);
  return (seconds) => {
    moveWeather(seconds);
    for (const { mesh, speed } of spinning) {
      mesh.rotation.y += speed * seconds;
    }
  };
}

export function arenaTypes(): BattleType[] {
  return Object.keys(ARENAS) as BattleType[];
}
