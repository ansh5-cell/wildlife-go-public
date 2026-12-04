// The sets and effects of the story's cutscenes. Each set is built from simple shapes in the game's
// low-poly style, around the middle of the scene, where the actors stand (about 10 m across, with
// scenery farther out). Effects (fire, rain, snow, lightning...) move every frame.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Fog,
  HemisphereLight,
  type Light,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
  SphereGeometry,
  SpotLight,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from "three";

export type SetId =
  | "quad"
  | "dorm"
  | "lab"
  | "lake"
  | "farm"
  | "whiteout"
  | "rehab"
  | "venomLab"
  | "badlands"
  | "rooftop"
  | "mindspace"
  | "quarry"
  | "concertHall"
  | "theater"
  | "zoo"
  | "darkStreet"
  | "workshop"
  | "hailField"
  | "recital"
  | "gymFront"
  | "stateFarm";

export type Effect =
  | "fire"
  | "smoke"
  | "rain"
  | "snow"
  | "whiteout"
  | "hail"
  | "lightning"
  | "sparks"
  | "leaves"
  | "growGrass"
  | "night"
  | "stars"
  | "splash"
  | "notes"
  | "glowEyes"
  | "dust"
  | "spotlight"
  | "confetti"
  | "heartstone"
  | "glowOrbs"
  | "sunrise";

function add(scene: Scene, mesh: Mesh, x: number, y: number, z: number): Mesh {
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return mesh;
}
const solid = (color: number) => new MeshLambertMaterial({ color });
const glow = (color: number, opacity = 1) => new MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
const box = (scene: Scene, w: number, h: number, d: number, color: number, x: number, y: number, z: number) => add(scene, new Mesh(new BoxGeometry(w, h, d), solid(color)), x, y, z);
const cylinder = (scene: Scene, r: number, h: number, color: number, x: number, y: number, z: number) => add(scene, new Mesh(new CylinderGeometry(r, r, h, 12), solid(color)), x, y, z);
const pine = (scene: Scene, x: number, z: number, leaves = 0x2f6a3a, size = 1) => {
  cylinder(scene, 0.2 * size, 1.4 * size, 0x6a4228, x, 0.7 * size, z);
  add(scene, new Mesh(new ConeGeometry(1.3 * size, 3.4 * size, 7), solid(leaves)), x, 3 * size, z);
};

function ground(scene: Scene, color: number, size = 120): void {
  const floor = new Mesh(new PlaneGeometry(size, size), solid(color));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
}

function sky(scene: Scene, color: number, fogNear = 25, fogFar = 90): void {
  scene.background = new Color(color);
  scene.fog = new Fog(color, fogNear, fogFar);
}

// A room's back and side walls, and its floor.
function room(scene: Scene, floor: number, walls: number, width = 12, depth = 10, height = 4): void {
  ground(scene, floor, 40);
  box(scene, width, height, 0.2, walls, 0, height / 2, -depth / 2);
  box(scene, 0.2, height, depth, walls, -width / 2, height / 2, 0);
  box(scene, 0.2, height, depth, walls, width / 2, height / 2, 0);
}

function brickBuilding(scene: Scene, x: number, z: number, width: number, height: number): void {
  box(scene, width, height, 6, 0x9a4a32, x, height / 2, z);
  for (let row = 1.5; row < height - 0.5; row += 2.2) {
    for (let column = -width / 2 + 1.2; column < width / 2 - 0.5; column += 2) {
      box(scene, 1, 1.3, 0.05, 0xf0e6d0, x + column, row, z + 3.03);
    }
  }
  box(scene, width + 0.6, 0.6, 6.6, 0x4a4a52, x, height + 0.3, z);
}

const SETS: Record<SetId, (scene: Scene) => void> = {
  quad: (scene) => {
    sky(scene, 0x9ac8ff);
    ground(scene, 0x5aa04a);
    box(scene, 2.4, 0.03, 40, 0xd8ccb0, 0, 0.02, 0);
    brickBuilding(scene, -14, -18, 16, 10);
    brickBuilding(scene, 12, -20, 14, 12);
    for (const [x, z] of [[-6, -8], [7, -9], [-9, 4], [9, 5]]) {
      pine(scene, x, z, 0x3a8a3a, 1.2);
    }
  },
  dorm: (scene) => {
    sky(scene, 0x2a2a3a, 30, 60);
    room(scene, 0x8a6a4a, 0xd8d0c0);
    // Bunk beds, a desk, a window, and a poster.
    box(scene, 2, 0.4, 1, 0x3a5a9a, -4.5, 0.6, -3.8);
    box(scene, 2, 0.4, 1, 0xc8302e, -4.5, 2.2, -3.8);
    for (const x of [-5.5, -3.5]) {
      box(scene, 0.1, 2.8, 0.1, 0x6a4228, x, 1.4, -3.3);
    }
    box(scene, 2, 0.1, 1, 0x8a5a3a, 3.8, 1, -4.4);
    box(scene, 2.4, 1.6, 0.05, 0x9ad8ff, 0, 2.3, -4.88);
    add(scene, new Mesh(new PlaneGeometry(1, 1.4), glow(0xe84a27)), 4.5, 2.4, -4.88);
  },
  lab: (scene) => {
    sky(scene, 0xe8eef0, 30, 70);
    room(scene, 0xd8dcde, 0xf4f6f8, 14, 10);
    for (const x of [-3.5, 3.5]) {
      box(scene, 3, 1, 1.2, 0x2a2a32, x, 0.5, -1.5);
      for (const offset of [-0.8, 0, 0.8]) {
        add(scene, new Mesh(new CylinderGeometry(0.08, 0.15, 0.4, 10), glow([0x3ad0e8, 0xb04aff, 0x7ad04a][Math.abs(Math.round(offset / 0.8)) % 3], 0.8)), x + offset, 1.2, -1.5);
      }
    }
    box(scene, 4, 2, 0.6, 0xc8ccd0, 0, 1, -4.6);
  },
  lake: (scene) => {
    sky(scene, 0x8ab8e8, 40, 140);
    ground(scene, 0xe0cc90);
    const water = new Mesh(new PlaneGeometry(160, 80), glow(0x2a7ab8, 0.92));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.05, -42);
    scene.add(water);
  },
  farm: (scene) => {
    sky(scene, 0xe8c890, 40, 130);
    ground(scene, 0xb89a60);
    box(scene, 6, 4, 5, 0x9a2a22, -10, 2, -14);
    add(scene, new Mesh(new ConeGeometry(4.6, 2.5, 4), solid(0x4a2a1a)), -10, 5.2, -14).rotation.y = Math.PI / 4;
    for (let x = -14; x <= 14; x += 2.5) {
      box(scene, 0.12, 1, 0.12, 0x6a4228, x, 0.5, -7);
    }
    box(scene, 30, 0.1, 0.08, 0x6a4228, 0, 0.8, -7);
  },
  whiteout: (scene) => {
    sky(scene, 0xe8eef4, 6, 28);
    ground(scene, 0xf4f8ff);
    for (const [x, z] of [[-7, -6], [6, -9], [-3, -14], [10, -4]]) {
      pine(scene, x, z, 0xd8e8f0);
    }
  },
  rehab: (scene) => {
    sky(scene, 0xd8e0e8, 30, 70);
    room(scene, 0x4a6a9a, 0xe8eef0, 14, 10);
    for (const z of [-1.5, 0.3]) {
      box(scene, 4, 0.08, 0.08, 0xb8b8c0, 0, 1, z);
    }
    for (const x of [-2, 2]) {
      for (const z of [-1.5, 0.3]) {
        box(scene, 0.08, 1, 0.08, 0xb8b8c0, x, 0.5, z);
      }
    }
  },
  venomLab: (scene) => {
    sky(scene, 0x101818, 18, 50);
    room(scene, 0x2a3030, 0x1a2222, 14, 10);
    for (const x of [-4, 0, 4]) {
      add(scene, new Mesh(new BoxGeometry(2.4, 1.4, 1.2), glow(0x3aff7a, 0.35)), x, 1.6, -4);
      box(scene, 2.6, 0.9, 1.4, 0x3a3a42, x, 0.45, -4);
    }
  },
  badlands: (scene) => {
    sky(scene, 0xf0b070, 40, 150);
    ground(scene, 0xd88a4a);
    for (const [x, z, height] of [[-16, -22, 14], [14, -26, 18], [-4, -32, 10], [24, -10, 12]]) {
      for (let layer = 0; layer < 3; layer++) {
        cylinder(scene, 6 - layer, height / 3, [0xc0602a, 0xe8a060, 0xa04a22][layer], x, (layer + 0.5) * (height / 3), z);
      }
    }
  },
  rooftop: (scene) => {
    sky(scene, 0x0a1030, 30, 120);
    box(scene, 16, 0.4, 12, 0x5a5a62, 0, -0.2, 0);
    add(scene, new Mesh(new SphereGeometry(2.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), solid(0xc8ccd0)), -4, 0, -4);
    for (let x = -8; x <= 8; x += 1) {
      box(scene, 0.06, 0.9, 0.06, 0x2a2a2a, x, 0.45, 6);
    }
    box(scene, 16, 0.06, 0.06, 0x2a2a2a, 0, 0.9, 6);
  },
  mindspace: (scene) => {
    sky(scene, 0x2a1048, 20, 80);
    const floor = new Mesh(new PlaneGeometry(80, 80), glow(0x5a2a8a, 0.9));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    for (let ring = 1; ring <= 4; ring++) {
      const circle = new Mesh(new TorusGeometry(ring * 3, 0.04, 6, 64), glow(0xff9ae0, 0.7));
      circle.rotation.x = Math.PI / 2;
      circle.position.y = 0.05;
      scene.add(circle);
    }
  },
  quarry: (scene) => {
    sky(scene, 0xb8c0c8, 35, 120);
    ground(scene, 0x8a8a82);
    for (let step = 0; step < 4; step++) {
      box(scene, 50, 3, 6, [0x9a9a92, 0x7a7a72, 0x8a8a82, 0x6a6a62][step], 0, 1.5 + step * 3, -12 - step * 6);
    }
    for (const [x, z] of [[-6, -4], [5, -6], [8, 2]]) {
      add(scene, new Mesh(new DodecahedronGeometry(1.2), solid(0x7a7a72)), x, 0.9, z);
    }
  },
  concertHall: (scene) => {
    sky(scene, 0x0a0a14, 18, 50);
    room(scene, 0x4a2a1a, 0x2a1a14, 16, 12, 6);
    // A grand piano.
    box(scene, 2.2, 0.5, 1.4, 0x111111, -1.5, 1, -1.5);
    for (const [x, z] of [[-2.4, -2], [-0.6, -2], [-1.5, -0.9]]) {
      box(scene, 0.1, 0.8, 0.1, 0x111111, x, 0.4, z);
    }
    box(scene, 2.2, 0.05, 0.3, 0xf4f4f4, -1.5, 1.05, -0.65);
  },
  theater: (scene) => {
    sky(scene, 0x100808, 18, 50);
    room(scene, 0x5a3a22, 0x1a0a0a, 16, 12, 7);
    for (const side of [-1, 1]) {
      box(scene, 3, 7, 0.3, 0xa01a22, side * 6.5, 3.5, -5.6);
    }
    box(scene, 16, 1.2, 0.3, 0xa01a22, 0, 6.6, -5.6);
  },
  zoo: (scene) => {
    sky(scene, 0x9ac8ff, 40, 120);
    ground(scene, 0xc8a870);
    for (let x = -10; x <= 10; x += 1) {
      box(scene, 0.06, 1.4, 0.06, 0x6a6a72, x, 0.7, 2);
    }
    box(scene, 20, 0.06, 0.06, 0x6a6a72, 0, 1.4, 2);
    for (const [x, z] of [[-8, -8], [7, -10]]) {
      pine(scene, x, z, 0x4a8a3a, 1.3);
    }
  },
  darkStreet: (scene) => {
    sky(scene, 0x05060c, 14, 50);
    ground(scene, 0x2a2a30);
    for (const [x, z] of [[-9, -8], [9, -9], [-10, 6]]) {
      box(scene, 6, 5, 5, 0x3a3440, x, 2.5, z);
    }
    for (const x of [-4, 4]) {
      cylinder(scene, 0.08, 4, 0x3a3a3a, x, 2, -3);
    }
  },
  workshop: (scene) => {
    sky(scene, 0xc8ccd0, 30, 70);
    room(scene, 0x5a5a62, 0x8a8a92, 16, 12, 6);
    for (const x of [-5, 0, 5]) {
      box(scene, 0.3, 6, 0.3, 0xa8a8b0, x, 3, -5.5);
    }
    box(scene, 3, 1, 1.4, 0x6a6a72, 3, 0.5, -2);
    add(scene, new Mesh(new TorusGeometry(0.4, 0.15, 8, 16), solid(0xb8b8c0)), 3, 1.25, -2);
  },
  hailField: (scene) => {
    sky(scene, 0x6a7280, 25, 90);
    ground(scene, 0x8a9a6a);
  },
  recital: (scene) => {
    sky(scene, 0x1a1020, 20, 60);
    room(scene, 0x6a4a2a, 0x3a2a3a, 16, 12, 6);
    box(scene, 2.2, 0.5, 1.4, 0x111111, 1.5, 1, -2.5);
    for (let row = 0; row < 3; row++) {
      for (let seat = -4; seat <= 4; seat++) {
        box(scene, 0.6, 0.8, 0.6, 0x8a1a22, seat * 1.1, 0.4, 4 + row * 1.2);
      }
    }
  },
  gymFront: (scene) => {
    sky(scene, 0x9ac8ff);
    ground(scene, 0x5aa04a);
    brickBuilding(scene, 0, -10, 18, 9);
    for (let step = 0; step < 3; step++) {
      box(scene, 6, 0.25, 0.8, 0xd8d0c0, 0, 0.12 + step * 0.25, -6.6 - step * 0.8);
    }
    box(scene, 2.2, 3, 0.1, 0x4a2a1a, 0, 1.5, -6.95);
    pine(scene, -8, -5, 0x3a8a3a);
    pine(scene, 8, -5, 0x3a8a3a);
  },
  stateFarm: (scene) => {
    sky(scene, 0x0a1030, 40, 160);
    ground(scene, 0x3a4a3a);
    // The arena: a huge low dome, lit up.
    add(scene, new Mesh(new SphereGeometry(30, 32, 12, 0, Math.PI * 2, 0, Math.PI / 3.5), solid(0xb8c0c8)), 0, -12, -48);
    add(scene, new Mesh(new TorusGeometry(26.5, 0.4, 8, 64), glow(0xf5c542)), 0, 3, -48).rotation.x = Math.PI / 2;
    box(scene, 40, 0.03, 4, 0xa8a8a0, 0, 0.02, -8);
  },
};

export function buildSet(scene: Scene, id: SetId): void {
  SETS[id](scene);
}

// A cloud of moving points: the base of rain, snow, sparks, leaves, dust, and confetti.
function particles(scene: Scene, { count, color, size, spread, height, velocity, swirl = 0, center = [0, 0, 0], colors }: {
  count: number;
  color: number;
  size: number;
  spread: number;
  height: number;
  velocity: [number, number, number];
  swirl?: number;
  center?: [number, number, number];
  colors?: number[];
}): (seconds: number) => void {
  const positions = new Float32Array(count * 3);
  const tints = new Float32Array(count * 3);
  for (let index = 0; index < count; index++) {
    positions[index * 3] = center[0] + (Math.random() - 0.5) * spread;
    positions[index * 3 + 1] = center[1] + Math.random() * height;
    positions[index * 3 + 2] = center[2] + (Math.random() - 0.5) * spread;
    const tint = new Color(colors === undefined ? color : colors[index % colors.length]);
    tints.set([tint.r, tint.g, tint.b], index * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(tints, 3));
  scene.add(new Points(geometry, new PointsMaterial({ size, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false })));
  let time = 0;
  const wrap = (value: number, low: number, size: number) => ((((value - low) % size) + size) % size) + low;
  return (seconds) => {
    time += seconds;
    for (let index = 0; index < count; index++) {
      positions[index * 3] = wrap(positions[index * 3] + (velocity[0] + swirl * Math.sin(time * 2 + index)) * seconds, center[0] - spread / 2, spread);
      positions[index * 3 + 1] = wrap(positions[index * 3 + 1] + velocity[1] * seconds, center[1], height);
      positions[index * 3 + 2] = wrap(positions[index * 3 + 2] + (velocity[2] + swirl * Math.cos(time * 1.7 + index)) * seconds, center[2] - spread / 2, spread);
    }
    geometry.attributes.position.needsUpdate = true;
  };
}

function textSprite(text: string, color: string): Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = color;
    context.font = "bold 48px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 32, 34);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
}

const EFFECTS: Record<Effect, (scene: Scene) => (seconds: number) => void> = {
  fire: (scene) => {
    const flames: Mesh[] = [];
    for (let flame = 0; flame < 9; flame++) {
      const cone = new Mesh(new ConeGeometry(0.5 + Math.random() * 0.4, 1.6 + Math.random() * 1.4, 7), glow(flame % 2 === 0 ? 0xff7a1a : 0xffc22a, 0.85));
      cone.position.set((flame - 4) * 0.6, 0.8, -1.8 + Math.sin(flame) * 0.6);
      scene.add(cone);
      flames.push(cone);
    }
    const light = new PointLight(0xff7a2a, 30, 14);
    light.position.set(0, 2, -1.5);
    scene.add(light);
    const embers = particles(scene, { count: 160, color: 0xffa040, size: 0.08, spread: 6, height: 6, velocity: [0, 2, 0], swirl: 0.6, center: [0, 0, -1.8] });
    let time = 0;
    return (seconds) => {
      time += seconds;
      flames.forEach((cone, index) => cone.scale.set(1, 0.8 + 0.35 * Math.abs(Math.sin(time * 8 + index * 1.7)), 1));
      light.intensity = 24 + Math.sin(time * 20) * 8;
      embers(seconds);
    };
  },
  smoke: (scene) => {
    const puffs: Mesh[] = [];
    for (let puff = 0; puff < 12; puff++) {
      const sphere = new Mesh(new SphereGeometry(0.8, 10, 8), glow(0x6a6a6a, 0.35));
      sphere.position.set((Math.random() - 0.5) * 4, Math.random() * 5, -2 + Math.random());
      scene.add(sphere);
      puffs.push(sphere);
    }
    return (seconds) => puffs.forEach((sphere) => {
      sphere.position.y = (sphere.position.y + seconds * 0.8) % 6;
      sphere.scale.setScalar(0.6 + sphere.position.y * 0.25);
    });
  },
  rain: (scene) => particles(scene, { count: 1500, color: 0xbfd8ff, size: 0.06, spread: 30, height: 14, velocity: [-1, -16, 0] }),
  snow: (scene) => particles(scene, { count: 900, color: 0xffffff, size: 0.12, spread: 30, height: 12, velocity: [0.6, -1.4, 0.2], swirl: 0.8 }),
  whiteout: (scene) => {
    scene.fog = new Fog(0xe8eef4, 2, 14);
    return particles(scene, { count: 2000, color: 0xffffff, size: 0.12, spread: 24, height: 10, velocity: [9, -1, 2], swirl: 1.5 });
  },
  hail: (scene) => particles(scene, { count: 700, color: 0xeef8ff, size: 0.14, spread: 26, height: 14, velocity: [0, -18, 0] }),
  lightning: (scene) => {
    const flash = new HemisphereLight(0xdde8ff, 0x445566, 0);
    scene.add(flash);
    const bolt = new Mesh(new BoxGeometry(0.12, 20, 0.12), glow(0xffffff));
    bolt.position.set(6, 10, -14);
    bolt.visible = false;
    scene.add(bolt);
    let time = 0;
    return (seconds) => {
      time += seconds;
      const strike = time % 2.6 < 0.12 || (time % 2.6 > 0.2 && time % 2.6 < 0.27);
      flash.intensity = strike ? 6 : 0;
      bolt.visible = strike;
      bolt.rotation.z = Math.sin(time * 40) * 0.08;
    };
  },
  sparks: (scene) => particles(scene, { count: 300, color: 0xfff060, size: 0.08, spread: 4, height: 3, velocity: [0, 1.5, 0], swirl: 3, center: [0, 0.8, -1] }),
  leaves: (scene) => particles(scene, { count: 300, color: 0x7ad04a, size: 0.18, spread: 20, height: 8, velocity: [0.8, -0.9, 0.3], swirl: 1.2 }),
  growGrass: (scene) => {
    const tufts: Mesh[] = [];
    for (let tuft = 0; tuft < 80; tuft++) {
      const blade = new Mesh(new ConeGeometry(0.12, 0.6, 4), solid(0x5ac03a));
      blade.position.set((Math.random() - 0.5) * 14, 0.3, (Math.random() - 0.5) * 10);
      blade.scale.setScalar(0.01);
      scene.add(blade);
      tufts.push(blade);
    }
    let time = 0;
    return (seconds) => {
      time += seconds;
      tufts.forEach((blade, index) => blade.scale.setScalar(Math.min(1, Math.max(0.01, time * 0.6 - (index % 10) * 0.1))));
    };
  },
  night: (scene) => {
    scene.traverse((child: Object3D) => {
      const light = child as Light;
      if (light instanceof HemisphereLight || light instanceof DirectionalLight) {
        light.intensity *= 0.3;
      }
    });
    const moon = new PointLight(0x9ab0ff, 10, 30);
    moon.position.set(-4, 8, 4);
    scene.add(moon);
    return () => {};
  },
  stars: (scene) => particles(scene, { count: 400, color: 0xffffff, size: 0.25, spread: 160, height: 40, velocity: [0, 0, 0], center: [0, 20, -50] }),
  splash: (scene) => particles(scene, { count: 400, color: 0x9ad8ff, size: 0.1, spread: 5, height: 3, velocity: [0, 2.5, 0], swirl: 2, center: [0, 0, -4] }),
  notes: (scene) => {
    const notes = Array.from({ length: 10 }, (_, index) => {
      const note = textSprite(index % 2 === 0 ? "♪" : "♫", ["#f5c542", "#ff8ad8", "#9ad8ff"][index % 3]);
      note.scale.setScalar(0.6);
      note.position.set((Math.random() - 0.5) * 6, Math.random() * 4, -1 + Math.random() * 2);
      scene.add(note);
      return note;
    });
    return (seconds) => notes.forEach((note, index) => {
      note.position.y = (note.position.y + seconds * 0.7) % 5;
      note.position.x += Math.sin(note.position.y * 2 + index) * seconds * 0.4;
    });
  },
  glowEyes: (scene) => {
    const eyes = [-0.18, 0.18].map((x) => add(scene, new Mesh(new SphereGeometry(0.08, 10, 8), glow(0xffe060)), 2.6 + x, 1, -2));
    let time = 0;
    return (seconds) => {
      time += seconds;
      const blink = time % 3 < 0.12;
      eyes.forEach((eye) => (eye.scale.y = blink ? 0.1 : 1));
    };
  },
  dust: (scene) => particles(scene, { count: 600, color: 0xc89a60, size: 0.1, spread: 16, height: 4, velocity: [3, 0.4, 0.5], swirl: 1 }),
  spotlight: (scene) => {
    const spot = new SpotLight(0xfff2c0, 80, 30, 0.35, 0.5);
    spot.position.set(0, 9, 4);
    spot.target.position.set(0, 0, 0);
    scene.add(spot, spot.target);
    return () => {};
  },
  confetti: (scene) => particles(scene, { count: 500, color: 0xffffff, size: 0.14, spread: 14, height: 10, velocity: [0, -2, 0], swirl: 1.5, colors: [0xe84a27, 0xf5c542, 0x3ad0e8, 0x7ad04a, 0xff8ad8, 0xffffff] }),
  heartstone: (scene) => {
    const gem = add(scene, new Mesh(new DodecahedronGeometry(0.16), glow(0xff5a8a)), 0.3, 1.25, 0.5);
    const light = new PointLight(0xff5a8a, 8, 6);
    light.position.copy(gem.position);
    scene.add(light);
    const halo = add(scene, new Mesh(new SphereGeometry(0.35, 16, 12), new MeshBasicMaterial({ color: 0xff8ab0, transparent: true, opacity: 0.3, blending: AdditiveBlending })), 0.3, 1.25, 0.5);
    let time = 0;
    return (seconds) => {
      time += seconds;
      gem.rotation.y += seconds * 2;
      halo.scale.setScalar(1 + Math.sin(time * 4) * 0.25);
      light.intensity = 6 + Math.sin(time * 4) * 3;
    };
  },
  glowOrbs: (scene) => {
    const orbs = Array.from({ length: 14 }, (_, index) =>
      add(scene, new Mesh(new SphereGeometry(0.2 + (index % 3) * 0.1, 12, 10), glow([0xff9ae0, 0xb04aff, 0x9ad8ff][index % 3], 0.8)), (Math.random() - 0.5) * 12, 1 + Math.random() * 4, -2 - Math.random() * 6),
    );
    let time = 0;
    return (seconds) => {
      time += seconds;
      orbs.forEach((orb, index) => (orb.position.y += Math.sin(time * 1.5 + index) * seconds * 0.5));
    };
  },
  sunrise: (scene) => {
    const sun = add(scene, new Mesh(new SphereGeometry(4, 20, 14), glow(0xffb040)), 0, -2, -70);
    let time = 0;
    return (seconds) => {
      time += seconds;
      sun.position.y = Math.min(8, -2 + time * 1.5);
    };
  },
};

// Starts a shot's effects and returns how to move them each frame.
export function startEffects(scene: Scene, effects: readonly Effect[]): (seconds: number) => void {
  const updates = effects.map((effect) => EFFECTS[effect](scene));
  return (seconds) => updates.forEach((update) => update(seconds));
}
