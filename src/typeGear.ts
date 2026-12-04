// Each Gym Leader's type gear: big pieces that say their type at a glance, even from across campus. Fire
// wears a crown of flickering flames, Water a fin and orbiting droplets, Electric lightning-bolt antennae,
// Flying wings, Dragon horns and a tail, Fairy butterfly wings and a wand, and so on. Some pieces move on
// their own (flames flicker, orbs circle, wings flap), so they look alive wherever the leader is drawn.
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import type { BattleType } from "./battleData";

type Offset = [number, number, number];

// How to put pieces on a person: on a bone (meters from it, facing the way the person faces), or on the
// head (meters from its middle), with the head's size.
export interface GearKit {
  onBone: (bone: string, piece: Object3D, offset: Offset) => void;
  onHead: (piece: Object3D, x: number, y: number, z: number) => void;
  headRadius: number;
  headTopAbove: number;
  faceFront: number;
}

const solid = (geometry: BufferGeometry, color: string | number) => new Mesh(geometry, new MeshLambertMaterial({ color: new Color(color) }));
const glowing = (geometry: BufferGeometry, color: string | number, opacity = 1) =>
  new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color), transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
const seconds = () => performance.now() / 1000;

// Runs a little animation each time a piece is drawn.
function animated<T extends Object3D>(piece: T, mesh: Mesh, move: (time: number) => void): T {
  mesh.onBeforeRender = () => move(seconds());
  return piece;
}

// A ring of things circling the body (or head), turning as time goes by.
function orbit(count: number, radius: number, make: (index: number) => Mesh, turnsPerSecond: number, bob = 0): Group {
  const ring = new Group();
  const pieces = Array.from({ length: count }, (_, index) => {
    const piece = make(index);
    const angle = (index / count) * Math.PI * 2;
    piece.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    ring.add(piece);
    return piece;
  });
  const spin = new Quaternion();
  let resting: Quaternion | null = null;
  return animated(ring, pieces[0], (time) => {
    // The ring's own resting turn is set when it's put on; spin on top of that.
    resting ??= ring.quaternion.clone();
    ring.quaternion.copy(resting).multiply(spin.setFromAxisAngle(new Vector3(0, 1, 0), time * turnsPerSecond * Math.PI * 2));
    pieces.forEach((piece, index) => (piece.position.y = Math.sin(time * 2 + index) * bob));
  });
}

// A flame: a glowing cone that flickers taller and shorter.
function flame(height: number, color: number, phase: number): Mesh {
  const cone = glowing(new ConeGeometry(height * 0.32, height, 7), color, 0.9);
  cone.geometry.translate(0, height / 2, 0);
  return animated(cone, cone, (time) => {
    cone.scale.y = 0.75 + 0.35 * Math.abs(Math.sin(time * 9 + phase));
  });
}

// A lightning bolt: three zig-zag bars.
function bolt(size: number, color: number): Group {
  const shape = new Group();
  const bars: [number, number, number][] = [
    [0, 0, 0.5],
    [size * 0.25, size * 0.45, -0.7],
    [0, size * 0.9, 0.5],
  ];
  for (const [x, y, tilt] of bars) {
    const bar = glowing(new BoxGeometry(size * 0.16, size * 0.55, size * 0.08), color);
    bar.position.set(x, y, 0);
    bar.rotation.z = tilt;
    shape.add(bar);
  }
  return shape;
}

function shoulders(kit: GearKit, make: (side: number) => Object3D): void {
  for (const side of [-1, 1]) {
    kit.onBone("Spine2", make(side), [side * 0.2, 0.12, 0]);
  }
}

// One wing: a fan of feathers spreading out and up from the shoulder blade.
function wing(side: number, color: string, tip: string): Group {
  const shape = new Group();
  for (let feather = 0; feather < 5; feather++) {
    const length = 0.55 - feather * 0.06;
    const piece = solid(new BoxGeometry(0.09, length, 0.02), feather === 0 ? tip : color);
    piece.geometry.translate(0, length / 2, 0);
    piece.rotation.z = side * (-0.5 - feather * 0.28);
    shape.add(piece);
  }
  const flap = new Quaternion();
  let resting: Quaternion | null = null;
  return animated(shape, shape.children[0] as Mesh, (time) => {
    resting ??= shape.quaternion.clone();
    shape.quaternion.copy(resting).multiply(flap.setFromAxisAngle(new Vector3(0, 1, 0), side * (0.5 + Math.sin(time * 2.4) * 0.25)));
  });
}

// Every type with a Gym Leader (there's no Bug gym: the game has no bugs).
const GEAR: Partial<Record<BattleType, (kit: GearKit) => void>> = {
  Normal(kit) {
    // A coach's whistle and clipboard, and a big gold star badge.
    kit.onBone("Neck", solid(new CylinderGeometry(0.014, 0.014, 0.05, 10), "#d8dce4"), [0, -0.13, 0.11]);
    const board = new Group();
    board.add(solid(new BoxGeometry(0.2, 0.27, 0.015), "#8a5a3a"));
    const paper = solid(new BoxGeometry(0.16, 0.2, 0.004), "#ffffff");
    paper.position.set(0, -0.02, 0.01);
    board.add(paper);
    kit.onBone("LeftHand", board, [0, -0.05, 0.08]);
    const star = glowing(new OctahedronGeometry(0.05, 0), "#f5c542");
    star.scale.z = 0.35;
    kit.onBone("Spine2", star, [0.1, 0.05, 0.16]);
  },
  Fire(kit) {
    // A crown of flickering flames, flaming shoulders, and embers rising around them.
    for (let index = 0; index < 5; index++) {
      const angle = (index / 5) * Math.PI * 2;
      kit.onHead(flame(index === 0 ? 0.2 : 0.14, index % 2 === 0 ? 0xff7a1a : 0xffc93a, index), Math.sin(angle) * kit.headRadius * 0.6, kit.headTopAbove - 0.04, Math.cos(angle) * kit.headRadius * 0.6);
    }
    shoulders(kit, (side) => {
      const fire = new Group();
      [0xff5a1a, 0xffb02a, 0xff7a1a].forEach((color, index) => {
        const tongue = flame(0.13 - index * 0.02, color, index * 2 + side);
        tongue.position.x = side * index * 0.04;
        fire.add(tongue);
      });
      return fire;
    });
    kit.onBone("Hips", orbit(4, 0.38, () => glowing(new SphereGeometry(0.025, 6, 5), 0xffa040), 0.4, 0.25), [0, 0.3, 0]);
  },
  Water(kit) {
    // A fin cresting the head, and droplets of water circling the waist.
    const fin = solid(new ConeGeometry(0.1, 0.24, 3), "#1560bd");
    fin.scale.x = 0.25;
    kit.onHead(fin, 0, kit.headTopAbove + 0.06, -0.02);
    kit.onBone("Hips", orbit(5, 0.36, () => glowing(new SphereGeometry(0.04, 10, 8), 0x5ad0ff, 0.75), 0.25, 0.06), [0, 0.15, 0]);
    const wave = glowing(new TorusGeometry(0.32, 0.02, 6, 30), 0x3ad0e8, 0.6);
    wave.rotation.x = Math.PI / 2;
    kit.onBone("Hips", wave, [0, -0.85, 0]);
  },
  Electric(kit) {
    // Lightning-bolt antennae that crackle on and off, and a battery pack.
    for (const side of [-1, 1]) {
      const antenna = bolt(0.12, 0xfff200);
      antenna.rotation.z = side * -0.35;
      kit.onHead(antenna, side * kit.headRadius * 0.7, kit.headTopAbove - 0.02, 0);
      const first = antenna.children[0] as Mesh;
      animated(antenna, first, (time) => (antenna.visible = Math.sin(time * 23 + side) > -0.7));
    }
    const battery = new Group();
    battery.add(solid(new BoxGeometry(0.22, 0.32, 0.12), "#292929"));
    const stripe = glowing(new BoxGeometry(0.23, 0.06, 0.125), "#fff200");
    battery.add(stripe);
    const terminal = solid(new CylinderGeometry(0.03, 0.03, 0.04, 10), "#d8dce4");
    terminal.position.y = 0.18;
    battery.add(terminal);
    kit.onBone("Spine2", battery, [0, -0.05, -0.17]);
  },
  Grass(kit) {
    // Leaf shoulder pads, vines around the wrists, and a leaf drifting around them.
    shoulders(kit, (side) => {
      const leaves = new Group();
      for (let index = 0; index < 3; index++) {
        const leaf = solid(new SphereGeometry(0.08, 8, 6), index === 1 ? "#4caf50" : "#2f7d3f");
        leaf.scale.set(1.3, 0.25, 0.7);
        leaf.rotation.z = side * (0.4 + index * 0.25);
        leaf.position.set(side * index * 0.035, -index * 0.02, (index - 1) * 0.05);
        leaves.add(leaf);
      }
      return leaves;
    });
    for (const hand of ["LeftHand", "RightHand"]) {
      const vine = solid(new TorusGeometry(0.05, 0.012, 6, 14), "#2f7d3f");
      vine.rotation.x = Math.PI / 2;
      kit.onBone(hand, vine, [0, 0, 0]);
    }
    kit.onBone(
      "Hips",
      orbit(
        2,
        0.42,
        () => {
          const leaf = solid(new SphereGeometry(0.05, 8, 6), "#7ac05a");
          leaf.scale.set(1.4, 0.2, 0.6);
          return leaf;
        },
        0.18,
        0.3,
      ),
      [0, 0.45, 0],
    );
  },
  Ice(kit) {
    // A crown of ice crystals, frost spikes on the shoulders, and snowflakes circling slowly.
    for (let index = -2; index <= 2; index++) {
      const height = 0.22 - Math.abs(index) * 0.05;
      const crystal = glowing(new ConeGeometry(0.025, height, 4), 0xbfeaff, 0.85);
      crystal.geometry.translate(0, height / 2, 0);
      crystal.rotation.z = -index * 0.22;
      kit.onHead(crystal, index * kit.headRadius * 0.38, kit.headTopAbove - 0.03, kit.faceFront * 0.3);
    }
    shoulders(kit, (side) => {
      const spikes = new Group();
      for (let index = 0; index < 3; index++) {
        const spike = glowing(new ConeGeometry(0.025, 0.12, 4), 0xdff6ff, 0.9);
        spike.rotation.z = side * -(0.3 + index * 0.4);
        spike.position.x = side * index * 0.03;
        spikes.add(spike);
      }
      return spikes;
    });
    kit.onBone("Hips", orbit(6, 0.45, () => glowing(new OctahedronGeometry(0.03, 0), 0xffffff), 0.1, 0.2), [0, 0.5, 0]);
  },
  Fighting(kit) {
    // Red boxing gloves, and a headband with tails flying behind.
    for (const hand of ["LeftHand", "RightHand"]) {
      kit.onBone(hand, solid(new SphereGeometry(0.075, 12, 10), "#c8302e"), [0, -0.02, 0]);
    }
    const band = solid(new TorusGeometry(kit.headRadius * 1.02, 0.018, 6, 24), "#c8302e");
    band.rotation.x = Math.PI / 2;
    kit.onHead(band, 0, 0.04, 0);
    for (const side of [-1, 1]) {
      const tail = solid(new BoxGeometry(0.04, 0.2, 0.01), "#c8302e");
      tail.geometry.translate(0, -0.1, 0);
      kit.onHead(
        animated(tail, tail, (time) => (tail.rotation.x = 0.9 + Math.sin(time * 6 + side) * 0.2)),
        side * 0.03,
        0.03,
        -kit.headRadius,
      );
    }
  },
  Poison(kit) {
    // A gas mask with two filters, and toxic bubbles rising around them.
    const mask = new Group();
    const snout = solid(new CylinderGeometry(0.04, 0.05, 0.06, 12), "#3a3a3a");
    snout.rotation.x = Math.PI / 2;
    mask.add(snout);
    for (const side of [-1, 1]) {
      const filter = solid(new CylinderGeometry(0.03, 0.03, 0.05, 12), "#7ad04a");
      filter.rotation.z = Math.PI / 2;
      filter.position.set(side * 0.06, -0.015, -0.01);
      mask.add(filter);
    }
    kit.onHead(mask, 0, -0.07, kit.faceFront + 0.02);
    const bubbles = new Group();
    const rising = Array.from({ length: 5 }, (_, index) => {
      const bubble = glowing(new SphereGeometry(0.03 + (index % 2) * 0.015, 10, 8), index % 2 === 0 ? 0xb43cff : 0x7ad04a, 0.8);
      const angle = (index / 5) * Math.PI * 2;
      bubble.position.set(Math.cos(angle) * 0.35, 0, Math.sin(angle) * 0.35);
      bubbles.add(bubble);
      return bubble;
    });
    kit.onBone(
      "Hips",
      animated(bubbles, rising[0], (time) => rising.forEach((bubble, index) => (bubble.position.y = ((time * 0.35 + index / 5) % 1) * 1.2 - 0.6))),
      [0, 0.3, 0],
    );
  },
  Ground(kit) {
    // A shovel on the back, a tool belt, and pebbles circling the boots.
    const shovel = new Group();
    const handle = solid(new CylinderGeometry(0.015, 0.015, 0.8, 8), "#8a5a3a");
    shovel.add(handle);
    const blade = solid(new BoxGeometry(0.16, 0.2, 0.02), "#8a8a92");
    blade.position.y = 0.48;
    shovel.add(blade);
    shovel.rotation.z = 0.5;
    kit.onBone("Spine2", shovel, [0, -0.05, -0.18]);
    const belt = solid(new TorusGeometry(0.17, 0.025, 6, 24), "#4a2e1a");
    belt.rotation.x = Math.PI / 2;
    belt.scale.y = 0.75;
    kit.onBone("Hips", belt, [0, 0.05, 0]);
    for (const side of [-1, 1]) {
      kit.onBone("Hips", solid(new BoxGeometry(0.07, 0.09, 0.05), "#6a4228"), [side * 0.16, 0, 0.06]);
    }
    kit.onBone("Hips", orbit(5, 0.4, (index) => solid(new DodecahedronGeometry(0.035 + (index % 2) * 0.015), "#a0784a"), 0.15, 0.04), [0, -0.85, 0]);
  },
  Flying(kit) {
    // Big feathered wings that flap slowly.
    for (const side of [-1, 1]) {
      kit.onBone("Spine2", wing(side, "#f4f4f4", "#9ab8e8"), [side * 0.08, 0.05, -0.15]);
    }
  },
  Psychic(kit) {
    // A floating halo, a third-eye gem, and orbs circling around them.
    const halo = glowing(new TorusGeometry(kit.headRadius * 1.1, 0.012, 6, 32), 0xff5ad8);
    halo.rotation.x = Math.PI / 2;
    let haloHeight: number | null = null;
    kit.onHead(
      animated(halo, halo, (time) => {
        haloHeight ??= halo.position.y;
        halo.position.y = haloHeight + Math.sin(time * 2) * 0.02 * halo.scale.x;
      }),
      0,
      kit.headTopAbove + 0.08,
      0,
    );
    kit.onHead(glowing(new OctahedronGeometry(0.018, 0), 0xff5ad8), 0, 0.02, kit.faceFront + 0.01);
    kit.onBone("Spine2", orbit(3, 0.4, () => glowing(new SphereGeometry(0.045, 12, 10), 0xd070ff, 0.85), 0.3, 0.12), [0, 0, 0]);
  },
  Rock(kit) {
    // Boulder shoulder pads and rock gauntlets.
    shoulders(kit, () => solid(new DodecahedronGeometry(0.11), "#8a8070"));
    for (const hand of ["LeftHand", "RightHand"]) {
      kit.onBone(hand, solid(new DodecahedronGeometry(0.08), "#6a6258"), [0, 0, 0]);
    }
    kit.onBone("Spine2", solid(new DodecahedronGeometry(0.06), "#c8a060"), [0, 0.02, 0.15]);
  },
  Ghost(kit) {
    // Will-o'-the-wisps circling them, and a pale glow in their lantern hand.
    kit.onBone(
      "Hips",
      orbit(
        3,
        0.5,
        () => {
          const wisp = glowing(new SphereGeometry(0.05, 10, 8), 0xa0b0ff, 0.8);
          const tail = glowing(new ConeGeometry(0.045, 0.12, 8), 0xa0b0ff, 0.5);
          tail.position.y = 0.08;
          wisp.add(tail);
          return wisp;
        },
        0.2,
        0.15,
      ),
      [0, 0.55, 0],
    );
  },
  Dragon(kit) {
    // Horns sweeping back from the head, and a swaying tail.
    for (const side of [-1, 1]) {
      const horn = solid(new ConeGeometry(0.03, 0.18, 8), "#e8c040");
      horn.geometry.translate(0, 0.09, 0);
      horn.rotation.set(-0.7, 0, side * -0.3);
      kit.onHead(horn, side * kit.headRadius * 0.6, kit.headTopAbove - 0.05, -0.02);
    }
    const tail = new Group();
    const segments = Array.from({ length: 5 }, (_, index) => {
      const segment = solid(new ConeGeometry(0.07 - index * 0.011, 0.16, 8), index === 4 ? "#e8c040" : "#7a3ad0");
      segment.rotation.x = -Math.PI / 2 - 0.5;
      segment.position.set(0, -index * 0.06, -index * 0.12);
      tail.add(segment);
      return segment;
    });
    kit.onBone(
      "Hips",
      animated(tail, segments[0], (time) => segments.forEach((segment, index) => (segment.position.x = Math.sin(time * 2.5 - index * 0.6) * index * 0.03))),
      [0, -0.05, -0.12],
    );
  },
  Dark(kit) {
    // Long coat tails, and a crescent moon hanging in the dark behind them.
    for (const side of [-1, 1]) {
      const coatTail = solid(new BoxGeometry(0.16, 0.6, 0.02), "#13132a");
      coatTail.geometry.translate(0, -0.3, 0);
      coatTail.rotation.x = 0.15;
      kit.onBone("Hips", coatTail, [side * 0.09, 0.05, -0.12]);
    }
    const moon = glowing(new TorusGeometry(0.1, 0.025, 8, 20, Math.PI * 1.2), 0xff4a5a);
    moon.rotation.z = 1.2;
    kit.onHead(
      animated(moon, moon, (time) => (moon.rotation.y = Math.sin(time * 0.8) * 0.4)),
      0.22,
      0.15,
      -0.15,
    );
  },
  Steel(kit) {
    // Plate armor: shoulder plates, a breastplate, and gauntlets.
    shoulders(kit, (side) => {
      const plate = solid(new SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), "#c0c4cc");
      plate.rotation.z = side * -0.3;
      return plate;
    });
    kit.onBone("Spine2", solid(new BoxGeometry(0.3, 0.26, 0.04), "#a8acb4"), [0, -0.02, 0.13]);
    for (const hand of ["LeftHand", "RightHand"]) {
      kit.onBone(hand, solid(new CylinderGeometry(0.055, 0.05, 0.12, 10), "#8a8e96"), [0, 0.06, 0]);
    }
  },
  Fairy(kit) {
    // Fluttering butterfly wings, a star wand, and sparkles all around.
    for (const side of [-1, 1]) {
      const wings = new Group();
      for (const [y, size] of [
        [0.1, 0.2],
        [-0.12, 0.14],
      ]) {
        const wingPart = glowing(new SphereGeometry(size, 12, 8), y > 0 ? 0xffb0e8 : 0xd0a8ff, 0.6);
        wingPart.scale.z = 0.08;
        wingPart.position.set(side * size * 0.9, y, 0);
        wings.add(wingPart);
      }
      const flutter = new Quaternion();
      let resting: Quaternion | null = null;
      kit.onBone(
        "Spine2",
        animated(wings, wings.children[0] as Mesh, (time) => {
          resting ??= wings.quaternion.clone();
          wings.quaternion.copy(resting).multiply(flutter.setFromAxisAngle(new Vector3(0, 1, 0), side * (0.35 + Math.sin(time * 8) * 0.3)));
        }),
        [side * 0.05, 0.02, -0.15],
      );
    }
    const wand = new Group();
    wand.add(solid(new CylinderGeometry(0.008, 0.008, 0.3, 6), "#ffffff"));
    const star = glowing(new OctahedronGeometry(0.045, 0), 0xfff0a0);
    star.position.y = 0.17;
    wand.add(animated(star, star, (time) => (star.rotation.y = time * 3)));
    kit.onBone("RightHand", wand, [0, 0.05, 0.03]);
    kit.onBone("Spine2", orbit(6, 0.45, () => glowing(new OctahedronGeometry(0.02, 0), 0xfff0ff), 0.35, 0.25), [0, 0, 0]);
  },
};

export function addTypeGear(type: BattleType, kit: GearKit): void {
  GEAR[type]?.(kit);
}
