// Acts out each move on the battlefield, like the anime. Contact moves: the attacker runs across the
// field and physically hits the other animal (charging through it, biting, a flurry of strikes, a
// spinning tail whip, a leaping slam, a grab and throw, an ambush from behind, or a dig from below).
// Shot moves: the attacker plants itself and charges up, glowing as energy gathers at its mouth, then
// fires (a ball, a lob, a beam, rolling waves, a strike from the sky, or a psychic lift). Each move
// ends at the moment of impact; the stage then shows the hit, and the attacker goes back to its spot.
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  IcosahedronGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Scene,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import type { AnimalModel } from "./animalModels";
import type { SideName } from "./battle";
import type { BattleType } from "./battleData";
import { moveStyle } from "./battleMoves";

export interface StageTools {
  scene: Scene;
  // Runs an animation for a while, calling step with progress from 0 to 1.
  animate(seconds: number, step: (progress: number) => void): Promise<void>;
  moveCamera(to: Vector3, lookAt: Vector3, seconds: number): Promise<void>;
  shake(amount: number): void;
  // Washes the whole screen in a color for a moment, as a blow lands.
  flashScreen(color: number, strength: number): void;
  fighter(side: SideName): AnimalModel | undefined;
  // The glow an animal goes back to after a flash: none, or an Apex animal's steady glow.
  restingGlow(fighter: AnimalModel | undefined): Color;
  home(side: SideName): Vector3;
  // The usual camera, for choosing which side of the field to film from.
  homeCamera: Vector3;
}

// Each type's colors (bright and saturated, so effects pop), and the shape of its pieces. Everything
// glows except the earthy types, which throw solid dirt and stone.
const TYPE_LOOKS: Record<BattleType, { colors: number[]; glow: boolean; piece: "orb" | "shard" | "leaf" | "rock" | "spark" }> = {
  Normal: { colors: [0xfff3c4, 0xffd36e, 0xffffff, 0xffa64d], glow: true, piece: "spark" },
  Fire: { colors: [0xff5a00, 0xffb000, 0xff2a00, 0xffe14a], glow: true, piece: "orb" },
  Water: { colors: [0x1e90ff, 0x00d4ff, 0x7fe3ff, 0x2a5cff], glow: true, piece: "orb" },
  Electric: { colors: [0xfff200, 0xffffff, 0x7ad7ff, 0xffd000], glow: true, piece: "spark" },
  Grass: { colors: [0x2ee05a, 0xa8ff3a, 0x16a34a, 0xe8ff7a], glow: true, piece: "leaf" },
  Ice: { colors: [0x7af2ff, 0xffffff, 0x3ab8ff, 0xc8f8ff], glow: true, piece: "shard" },
  Fighting: { colors: [0xff7a00, 0xff2a2a, 0xffd000, 0xffffff], glow: true, piece: "spark" },
  Poison: { colors: [0xb43cff, 0xe07aff, 0x7a1ad0, 0x5aff7a], glow: true, piece: "orb" },
  Ground: { colors: [0xd08a3a, 0x9a5a1e, 0xf0c070, 0x6e3e14], glow: false, piece: "rock" },
  Flying: { colors: [0xbfe6ff, 0xffffff, 0x7ab8ff, 0xe0f4ff], glow: true, piece: "leaf" },
  Psychic: { colors: [0xff3ca8, 0xff9ad8, 0xb04aff, 0xffffff], glow: true, piece: "orb" },
  Bug: { colors: [0xb8e02a, 0xf0ff5a, 0x6aa010, 0xffe14a], glow: true, piece: "orb" },
  Rock: { colors: [0xc8a060, 0x8a6a3a, 0xe8cc8a, 0x5a4428], glow: false, piece: "rock" },
  Ghost: { colors: [0x8a4aff, 0x3a1a8a, 0xd08aff, 0x5affd0], glow: true, piece: "orb" },
  Dragon: { colors: [0x6a3cff, 0xff4a2a, 0x3ad0ff, 0xffd000], glow: true, piece: "orb" },
  Dark: { colors: [0x8a2aff, 0xff2a6a, 0x3a1a5a, 0xc070ff], glow: true, piece: "orb" },
  Steel: { colors: [0xe8eeff, 0x9ab8ff, 0xffffff, 0x7a8aaa], glow: true, piece: "shard" },
  Fairy: { colors: [0xff8ad8, 0xffffff, 0xffd0f0, 0xb08aff], glow: true, piece: "spark" },
};

const easeIn = (t: number) => t * t * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

function pieceGeometry(piece: (typeof TYPE_LOOKS)[BattleType]["piece"]): BufferGeometry {
  switch (piece) {
    case "shard":
      return new TetrahedronGeometry(1);
    case "leaf":
      return new PlaneGeometry(1.2, 0.6);
    case "rock":
      return new BoxGeometry(1, 0.8, 0.9);
    case "spark":
      return new IcosahedronGeometry(0.8, 0);
    case "orb":
      return new SphereGeometry(1, 14, 10);
  }
}

// Everything one move adds to the scene, cleaned up when it's over.
class Effects {
  private readonly meshes: Mesh[] = [];
  constructor(private readonly scene: Scene) {}

  add(geometry: BufferGeometry, color: number, glow: boolean, opacity = 1): Mesh {
    const mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, blending: glow ? AdditiveBlending : undefined, depthWrite: !glow }),
    );
    this.scene.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }

  remove(mesh: Mesh): void {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as Material).dispose();
  }

  clear(): void {
    this.meshes.splice(0).forEach((mesh) => this.remove(mesh));
  }
}

// Gold, mixed into an Apex animal's attacks.
const APEX_GOLD = 0xffd23a;

export async function performMove(tools: StageTools, side: SideName, name: string, type: BattleType, power: number, byApex = false): Promise<void> {
  const attacker = tools.fighter(side);
  const target = side === "player" ? "bot" : "player";
  const defender = tools.fighter(target);
  if (attacker === undefined || defender === undefined) {
    return;
  }
  const scene = tools.scene;
  const look = TYPE_LOOKS[type];
  const effects = new Effects(scene);
  // An Apex animal's attacks swap every other color for gold.
  const color = (index = 0) => (byApex && index % 2 === 1 ? APEX_GOLD : look.colors[index % look.colors.length]);
  const homeA = tools.home(side);
  const homeD = tools.home(target);
  const toward = homeD.clone().sub(homeA).setY(0).normalize();
  const reach = (attacker.heightMeters + defender.heightMeters) * 0.55;
  const contactPoint = homeD.clone().addScaledVector(toward, -reach);
  // Bigger moves are bigger on screen, and an Apex animal's are bigger still.
  const strength = (0.7 + power / 150) * (byApex ? 1.5 : 1);

  // The middle of an animal's body, and where its mouth is.
  const middleOf = (model: AnimalModel) => new Box3().setFromObject(model.root).getCenter(new Vector3());
  const mouthOf = (model: AnimalModel, facing: Vector3) => {
    const box = new Box3().setFromObject(model.root);
    const size = box.getSize(new Vector3());
    return box.getCenter(new Vector3()).addScaledVector(facing, Math.max(size.x, size.z) * 0.45).add(new Vector3(0, size.y * 0.15, 0));
  };
  const face = (model: AnimalModel, at: Vector3) => model.root.lookAt(at.x, model.root.position.y, at.z);
  // Both animals squared up to each other before anything happens.
  face(attacker, homeD);
  face(defender, homeA);
  if (byApex) {
    tools.flashScreen(APEX_GOLD, 0.35);
  }

  // A side-on camera that frames both animals, from the usual camera's side of the field.
  async function filmFromSide(seconds = 0.35): Promise<void> {
    const middle = homeA.clone().add(homeD).multiplyScalar(0.5);
    let across = new Vector3(toward.z, 0, -toward.x);
    if (across.dot(tools.homeCamera.clone().sub(middle)) < 0) {
      across = across.negate();
    }
    await tools.moveCamera(middle.clone().addScaledVector(across, 8.5).add(new Vector3(0, 3.2, 0)), middle.clone().setY(0.9), seconds);
  }

  // Over the attacker's shoulder, looking at the target.
  async function filmOverShoulder(seconds = 0.35): Promise<void> {
    const across = new Vector3(toward.z, 0, -toward.x);
    const camera = homeA.clone().addScaledVector(toward, -4).addScaledVector(across, across.dot(tools.homeCamera.clone().sub(homeA)) < 0 ? -2.5 : 2.5);
    await tools.moveCamera(camera.add(new Vector3(0, 2.2, 0)), homeD.clone().setY(0.9), seconds);
  }

  async function runTo(from: Vector3, to: Vector3, seconds: number, speedUp = false): Promise<void> {
    attacker?.play("run");
    const bound = (attacker?.heightMeters ?? 1) * 0.12;
    await tools.animate(seconds, (progress) => {
      const t = speedUp ? easeIn(progress) : progress;
      attacker?.root.position.lerpVectors(from, to, t);
      attacker?.root.position.setY(Math.abs(Math.sin(progress * Math.PI * 4)) * bound);
    });
  }

  // A flash of the move's color, two rings of color, and a spray of colored sparks where a blow lands.
  async function impact(at: Vector3, size = 1, colorIndex = 0): Promise<void> {
    tools.shake(0.3 * size);
    tools.flashScreen(color(colorIndex), Math.min(byApex ? 0.65 : 0.45, 0.2 * size));
    const flash = effects.add(new SphereGeometry(0.4, 16, 12), color(colorIndex), true);
    flash.position.copy(at);
    const core = effects.add(new SphereGeometry(0.25, 12, 10), 0xffffff, true);
    core.position.copy(at);
    const rings = [0, 1].map((index) => {
      const ring = effects.add(new TorusGeometry(0.5, 0.08, 6, 32), color(colorIndex + index + 1), true, 0.9);
      ring.rotation.set(index === 0 ? Math.PI / 2 : Math.PI / 3, 0, index * 0.8);
      ring.position.copy(at).setY(index === 0 ? 0.05 : at.y);
      return ring;
    });
    const geometry = pieceGeometry(look.piece);
    const sparks = Array.from({ length: 24 }, (_, index) => {
      const spark = effects.add(geometry.clone(), color(index), look.glow);
      spark.position.copy(at);
      return { spark, direction: new Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize(), speed: 1 + Math.random() };
    });
    geometry.dispose();
    await tools.animate(0.35, (progress) => {
      flash.scale.setScalar((0.5 + progress * 3) * size);
      (flash.material as MeshBasicMaterial).opacity = 1 - progress;
      core.scale.setScalar((1 - progress) * size + 0.01);
      rings.forEach((ring, index) => {
        ring.scale.setScalar(1 + progress * (3 + index) * size);
        (ring.material as MeshBasicMaterial).opacity = 0.9 * (1 - progress);
      });
      for (const { spark, direction, speed } of sparks) {
        spark.position.copy(at).addScaledVector(direction, easeOut(progress) * 1.8 * speed * size);
        spark.scale.setScalar(0.13 * (1 - progress) * size + 0.01);
        spark.rotation.set(progress * 6, progress * 4, 0);
      }
    });
    [flash, core, ...rings].forEach((mesh) => effects.remove(mesh));
    sparks.forEach(({ spark }) => effects.remove(spark));
  }

  // While a contact move plays: the attacker glows in its move's colors and leaves a colorful streak.
  function startAura(): () => void {
    let running = true;
    let time = 0;
    const geometry = pieceGeometry(look.piece === "rock" ? "rock" : "spark");
    const streak = Array.from({ length: 16 }, (_, index) => ({ piece: effects.add(geometry.clone(), color(index), look.glow, 0.85), age: index / 16 }));
    geometry.dispose();
    const glow = new Color();
    void tools.animate(6, (progress) => {
      if (!running) {
        return;
      }
      time = progress * 6;
      glow.set(color(Math.floor(time * 6)));
      for (const material of attacker?.materials ?? []) {
        material.emissive.copy(glow).multiplyScalar(0.35 + 0.15 * Math.sin(time * 20));
      }
      const middle = attacker === undefined ? homeA : middleOf(attacker);
      for (const each of streak) {
        each.age += 0.06;
        if (each.age >= 1) {
          each.age = 0;
          each.piece.position.copy(middle).add(new Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6));
        }
        each.piece.scale.setScalar(0.12 * (1 - each.age) + 0.01);
        (each.piece.material as MeshBasicMaterial).opacity = 0.85 * (1 - each.age);
      }
    });
    return () => {
      running = false;
      streak.forEach(({ piece }) => effects.remove(piece));
      for (const material of attacker?.materials ?? []) {
        material.emissive.copy(tools.restingGlow(attacker));
      }
    };
  }

  const defenderMiddle = () => middleOf(defender);

  // Charging up: the attacker leans back and glows while energy gathers at its mouth.
  async function chargeUp(): Promise<{ orb: Mesh; mouth: Vector3 }> {
    await filmOverShoulder();
    attacker?.play("idle");
    const mouth = mouthOf(attacker as AnimalModel, toward);
    const orb = effects.add(new SphereGeometry(1, 20, 14), color(), true);
    orb.position.copy(mouth);
    orb.scale.setScalar(0.01);
    const geometry = pieceGeometry("spark");
    const gathering = Array.from({ length: 14 }, (_, index) => {
      const mote = effects.add(geometry.clone(), color(index + 1), true);
      return { mote, from: mouth.clone().add(new Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(1.6)), delay: Math.random() * 0.4 };
    });
    geometry.dispose();
    const glowColor = new Color(color());
    const halos = [0, 1, 2].map((index) => effects.add(new TorusGeometry((attacker?.heightMeters ?? 1) * 0.7, 0.05, 6, 40), color(index), true, 0.85));
    const center = middleOf(attacker as AnimalModel);
    await tools.animate(0.7, (progress) => {
      halos.forEach((halo, index) => {
        halo.position.copy(center).setY(center.y * (0.4 + index * 0.4) + Math.sin(progress * Math.PI * 2 + index) * 0.1);
        halo.rotation.set(Math.PI / 2 + Math.sin(progress * 10 + index) * 0.3, progress * (6 + index * 2), 0);
        halo.scale.setScalar(1.2 - progress * 0.4);
      });
      attacker?.root.position.copy(homeA).addScaledVector(toward, -0.35 * Math.sin(progress * Math.PI * 0.5));
      orb.scale.setScalar(0.05 + easeOut(progress) * 0.3 * strength);
      orb.rotation.y = progress * 8;
      for (const material of attacker?.materials ?? []) {
        material.emissive.copy(glowColor).multiplyScalar(0.25 + 0.2 * Math.sin(progress * Math.PI * 6));
      }
      for (const { mote, from, delay } of gathering) {
        const t = Math.min(1, Math.max(0, (progress - delay) / 0.6));
        mote.visible = t > 0 && t < 1;
        mote.position.lerpVectors(from, mouth, easeIn(t));
        mote.scale.setScalar(0.07);
      }
    });
    gathering.forEach(({ mote }) => effects.remove(mote));
    halos.forEach((halo) => effects.remove(halo));
    for (const material of attacker?.materials ?? []) {
      material.emissive.copy(tools.restingGlow(attacker));
    }
    attacker?.play("attack");
    // Recoil as it fires.
    void tools.animate(0.25, (progress) => attacker?.root.position.copy(homeA).addScaledVector(toward, -0.35 - 0.3 * Math.sin(progress * Math.PI)));
    return { orb, mouth };
  }

  const style = moveStyle(name, type);
  if (style.kind === "contact") {
    await filmFromSide();
    const stopAura = startAura();
    switch (style.style) {
      case "charge": {
        // Head down, faster and faster, straight into the target.
        await runTo(homeA, contactPoint.clone().addScaledVector(toward, 0.3), 0.6, true);
        attacker.play("attack");
        await impact(defenderMiddle(), strength);
        break;
      }
      case "bite": {
        await runTo(homeA, contactPoint.clone().addScaledVector(toward, -0.5), 0.5);
        attacker.play("attack");
        // Rear back, then snap forward.
        const rearedFrom = attacker.root.position.clone();
        await tools.animate(0.18, (progress) => {
          attacker.root.position.copy(rearedFrom).addScaledVector(toward, -0.3 * progress).setY(0.35 * attacker.heightMeters * progress);
        });
        await tools.animate(0.12, (progress) => {
          attacker.root.position.copy(rearedFrom).addScaledVector(toward, lerp(-0.3, 0.75, easeIn(progress))).setY(0.35 * attacker.heightMeters * (1 - progress));
        });
        await impact(defenderMiddle(), strength * 0.9);
        break;
      }
      case "flurry": {
        await runTo(homeA, contactPoint, 0.45);
        attacker.play("attack");
        // Three quick blows, each one landing.
        for (let blow = 0; blow < 3; blow++) {
          await tools.animate(0.1, (progress) => attacker.root.position.copy(contactPoint).addScaledVector(toward, 0.35 * Math.sin(progress * Math.PI)));
          void impact(defenderMiddle().add(new Vector3(0, (blow - 1) * 0.25, 0)), strength * 0.55, blow);
          defender.root.position.copy(homeD).addScaledVector(toward, 0.15);
          await tools.animate(0.06, () => defender.root.position.copy(homeD));
        }
        await impact(defenderMiddle(), strength * 0.8);
        break;
      }
      case "spin": {
        // A full spin, whipping a tail, vine, wing, or leg across the target halfway round.
        await runTo(homeA, contactPoint.clone().addScaledVector(toward, -0.2), 0.45);
        attacker.play("attack");
        const startAngle = attacker.root.rotation.y;
        let struck = false;
        await tools.animate(0.4, (progress) => {
          attacker.root.rotation.y = startAngle + progress * Math.PI * 2;
          if (!struck && progress > 0.5) {
            struck = true;
            void impact(defenderMiddle(), strength);
          }
        });
        face(attacker, homeD);
        await tools.animate(0.15, () => {});
        break;
      }
      case "slam": {
        // A huge leap, coming down on top of the target.
        attacker.play("attack");
        const from = homeA.clone();
        const to = homeD.clone().addScaledVector(toward, -reach * 0.35);
        const peak = 3 + attacker.heightMeters;
        await tools.animate(0.75, (progress) => {
          attacker.root.position.lerpVectors(from, to, easeOut(progress));
          attacker.root.position.setY(Math.sin(progress * Math.PI) * peak * (progress < 0.5 ? 1 : 1 - (progress - 0.5) * 0.4));
        });
        attacker.root.position.setY(0);
        // The target is squashed by the landing.
        void tools.animate(0.3, (progress) => defender.root.scale.set(1, 1 - 0.3 * Math.sin(progress * Math.PI), 1));
        await impact(homeD.clone().setY(0.4), strength * 1.4);
        break;
      }
      case "grab": {
        await runTo(homeA, contactPoint.clone().addScaledVector(toward, 0.2), 0.45);
        attacker.play("attack");
        // Locked together, shaking, then the target is hoisted and thrown down.
        await tools.animate(0.6, (progress) => {
          const shakeAmount = 0.12 * Math.sin(progress * Math.PI * 14);
          attacker.root.position.copy(contactPoint).addScaledVector(toward, 0.2).add(new Vector3(shakeAmount, 0, -shakeAmount));
          defender.root.position.copy(homeD).add(new Vector3(-shakeAmount, 0, shakeAmount));
          defender.root.scale.set(1 - 0.12 * progress, 1, 1 - 0.12 * progress);
        });
        await tools.animate(0.35, (progress) => {
          defender.root.position.copy(homeD).setY(Math.sin(progress * Math.PI) * 1.8);
          defender.root.rotation.z = progress * Math.PI * 0.4;
        });
        defender.root.position.copy(homeD);
        defender.root.rotation.z = 0;
        defender.root.scale.set(1, 1, 1);
        await impact(homeD.clone().setY(0.3), strength * 1.2);
        break;
      }
      case "ambush": {
        // Vanish in a puff of shadow, reappear behind the target, and strike.
        const puff = async (at: Vector3) => {
          const cloud = effects.add(new SphereGeometry(0.8, 12, 10), 0x2a1a40, false, 0.8);
          cloud.position.copy(at).setY(0.6);
          await tools.animate(0.3, (progress) => {
            cloud.scale.setScalar(0.5 + progress * 1.5);
            (cloud.material as MeshBasicMaterial).opacity = 0.8 * (1 - progress);
          });
          effects.remove(cloud);
        };
        for (const material of attacker.materials) {
          material.transparent = true;
        }
        void puff(homeA);
        await tools.animate(0.25, (progress) => attacker.materials.forEach((material) => (material.opacity = 1 - progress)));
        const behind = homeD.clone().addScaledVector(toward, reach);
        attacker.root.position.copy(behind);
        face(attacker, homeD);
        void puff(behind);
        await tools.animate(0.15, (progress) => attacker.materials.forEach((material) => (material.opacity = progress)));
        attacker.play("attack");
        await tools.animate(0.14, (progress) => attacker.root.position.copy(behind).addScaledVector(toward, -0.8 * easeIn(progress)));
        await impact(defenderMiddle(), strength);
        break;
      }
      case "dig": {
        // Into the ground, a mound racing across, then bursting up under the target.
        const dirt = effects.add(new SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x8a5a2b, false);
        void impact(homeA.clone().setY(0.2), 0.8);
        await tools.animate(0.3, (progress) => attacker.root.position.copy(homeA).setY(-attacker.heightMeters * 1.2 * progress));
        await tools.animate(0.6, (progress) => {
          dirt.position.lerpVectors(homeA, homeD, progress).setY(0);
          dirt.scale.set(1, 0.6 + 0.3 * Math.sin(progress * Math.PI * 8), 1);
        });
        effects.remove(dirt);
        attacker.root.position.copy(contactPoint).setY(-attacker.heightMeters);
        attacker.play("attack");
        await tools.animate(0.35, (progress) => {
          attacker.root.position.setY(-attacker.heightMeters * (1 - easeOut(progress)));
          defender.root.position.copy(homeD).setY(Math.sin(progress * Math.PI) * 2);
        });
        defender.root.position.copy(homeD);
        await impact(homeD.clone().setY(0.4), strength * 1.2);
        break;
      }
    }
    stopAura();
  } else {
    const { orb, mouth } = await chargeUp();
    switch (style.style) {
      case "projectile": {
        // The charged ball flies straight across, trailing sparks.
        const end = defenderMiddle();
        const geometry = pieceGeometry(look.piece);
        const trail = Array.from({ length: 10 }, (_, index) => effects.add(geometry.clone(), color(index), look.glow, 0.8));
        geometry.dispose();
        void filmFromSide(0.45);
        await tools.animate(0.45, (progress) => {
          orb.position.lerpVectors(mouth, end, progress);
          orb.rotation.y += 0.4;
          trail.forEach((piece, index) => {
            const behind = Math.max(0, progress - (index + 1) * 0.03);
            piece.position.lerpVectors(mouth, end, behind).add(new Vector3(0, Math.sin(index) * 0.1, Math.cos(index) * 0.1));
            piece.scale.setScalar(0.12 * (1 - index / trail.length));
          });
        });
        effects.remove(orb);
        trail.forEach((piece) => effects.remove(piece));
        await impact(end, strength);
        break;
      }
      case "lob": {
        // Something heavy thrown in a high arc, tumbling.
        effects.remove(orb);
        const chunk = effects.add(pieceGeometry(look.piece === "orb" ? "rock" : look.piece), color(), false);
        chunk.scale.setScalar(0.35 * strength);
        const end = defenderMiddle();
        void filmFromSide(0.5);
        await tools.animate(0.7, (progress) => {
          chunk.position.lerpVectors(mouth, end, progress);
          chunk.position.y += Math.sin(progress * Math.PI) * 3.5;
          chunk.rotation.set(progress * 9, progress * 6, 0);
        });
        effects.remove(chunk);
        await impact(end, strength * 1.2);
        break;
      }
      case "beam": {
        // A steady beam (crackling for electricity) pouring into the target.
        const end = defenderMiddle();
        const length = mouth.distanceTo(end);
        const beam = effects.add(new CylinderGeometry(1, 1, length, 12, 1, true), color(), true, 0.9);
        beam.position.lerpVectors(mouth, end, 0.5);
        beam.lookAt(end);
        beam.rotateX(Math.PI / 2);
        const isZigzag = type === "Electric";
        void filmFromSide(0.4);
        await tools.animate(0.65, (progress) => {
          const width = (isZigzag ? 0.05 : 0.14) * strength * Math.min(1, progress * 6) * (1 + 0.25 * Math.sin(progress * 60));
          beam.scale.set(width, Math.min(1, progress * 4), width);
          beam.position.lerpVectors(mouth, end, 0.5 * Math.min(1, progress * 4));
          if (isZigzag) {
            beam.position.add(new Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, 0));
          }
          orb.scale.setScalar(0.3 * strength * (1 + 0.2 * Math.sin(progress * 40)));
          if (progress > 0.3) {
            tools.shake(0.12);
          }
        });
        effects.remove(beam);
        effects.remove(orb);
        await impact(end, strength);
        break;
      }
      case "wave": {
        effects.remove(orb);
        const end = defenderMiddle();
        void filmFromSide(0.45);
        if (type === "Ground") {
          // A stomp, and a shockwave rolling along the ground.
          const ring = effects.add(new TorusGeometry(0.8, 0.12, 6, 40), color(), false);
          ring.rotation.x = Math.PI / 2;
          await tools.animate(0.6, (progress) => {
            ring.position.lerpVectors(homeA, homeD, progress).setY(0.1);
            ring.scale.setScalar(1 + progress * 1.5);
            defender.root.position.setY(progress > 0.85 ? Math.sin(((progress - 0.85) / 0.15) * Math.PI) * 0.5 : 0);
          });
          effects.remove(ring);
        } else if (["Poison", "Dark", "Ghost"].includes(type)) {
          // A rolling cloud that swallows the target.
          const puffs = Array.from({ length: 8 }, (_, index) => effects.add(new SphereGeometry(0.5, 10, 8), color(index), type === "Ghost", 0.6));
          await tools.animate(0.7, (progress) => {
            puffs.forEach((puff, index) => {
              const t = Math.min(1, progress * 1.2 - index * 0.03);
              puff.position.lerpVectors(mouth, end, Math.max(0, t)).add(new Vector3(Math.sin(index * 2) * 0.5, Math.cos(index * 3) * 0.3, Math.cos(index) * 0.5));
              puff.scale.setScalar((0.4 + Math.max(0, t) * 1.2) * strength * 0.8);
            });
          });
          puffs.forEach((puff) => effects.remove(puff));
        } else {
          // Rings of sound or water rolling across the field.
          const rings = Array.from({ length: 4 }, (_, index) => effects.add(new TorusGeometry(0.4, 0.05, 6, 32), color(index), look.glow, 0.9));
          await tools.animate(0.7, (progress) => {
            rings.forEach((ring, index) => {
              const t = Math.min(1, Math.max(0, progress * 1.4 - index * 0.13));
              ring.position.lerpVectors(mouth, end, t);
              ring.lookAt(end);
              ring.scale.setScalar(0.6 + t * 2 * strength);
              ring.visible = t > 0 && t < 1;
            });
          });
          rings.forEach((ring) => effects.remove(ring));
        }
        await impact(end, strength);
        break;
      }
      case "sky": {
        // Calls it down from the sky: lightning, or rocks, seeds, and snow raining on the target.
        orb.position.copy(mouth);
        await tools.animate(0.25, (progress) => {
          orb.position.copy(mouth).add(new Vector3(0, progress * 6, 0));
        });
        effects.remove(orb);
        void filmFromSide(0.35);
        const end = defenderMiddle();
        if (type === "Electric") {
          const bolt = Array.from({ length: 10 }, () => effects.add(new BoxGeometry(0.12, 0.9, 0.12), 0xfff6a0, true));
          await tools.animate(0.45, (progress) => {
            bolt.forEach((segment, index) => {
              segment.visible = progress > 0.1;
              segment.position.set(end.x + (Math.random() - 0.5) * 0.5, end.y + (bolt.length - index) * 0.8, end.z + (Math.random() - 0.5) * 0.5);
              segment.rotation.z = (Math.random() - 0.5) * 0.8;
            });
            tools.shake(0.15);
          });
          bolt.forEach((segment) => effects.remove(segment));
        } else {
          const geometry = pieceGeometry(look.piece);
          const falling = Array.from({ length: 10 }, (_, index) => ({
            piece: effects.add(geometry.clone(), color(index), look.glow),
            offset: new Vector3((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.6),
            delay: Math.random() * 0.3,
          }));
          geometry.dispose();
          await tools.animate(0.75, (progress) => {
            for (const { piece, offset, delay } of falling) {
              const t = Math.min(1, Math.max(0, (progress - delay) / 0.45));
              piece.visible = t > 0 && t < 1;
              piece.position.copy(end).add(offset).setY(lerp(8, end.y * 0.5, easeIn(t)));
              piece.rotation.set(t * 7, t * 5, 0);
              piece.scale.setScalar(look.piece === "rock" ? 0.3 : 0.15);
            }
          });
          falling.forEach(({ piece }) => effects.remove(piece));
        }
        await impact(end, strength * 1.1);
        break;
      }
      case "lift": {
        // The target, glowing, rises off the ground... and is slammed back down.
        effects.remove(orb);
        void filmFromSide(0.4);
        const glow = new Color(color());
        await tools.animate(0.6, (progress) => {
          defender.root.position.copy(homeD).setY(easeOut(progress) * 2.5);
          defender.root.rotation.z = Math.sin(progress * Math.PI * 3) * 0.15;
          for (const material of defender.materials) {
            material.emissive.copy(glow).multiplyScalar(0.4);
          }
        });
        await tools.animate(0.15, (progress) => defender.root.position.copy(homeD).setY(2.5 * (1 - easeIn(progress))));
        defender.root.rotation.z = 0;
        for (const material of defender.materials) {
          material.emissive.copy(tools.restingGlow(defender));
        }
        await impact(homeD.clone().setY(0.3), strength * 1.3);
        break;
      }
    }
  }
  effects.clear();
}

// After a blow (or a miss), the attacker hops back to its spot, still facing the other animal (curving
// around it if the attack ended on the far side), and squares up again.
export async function returnHome(tools: StageTools, side: SideName): Promise<void> {
  const attacker = tools.fighter(side);
  if (attacker === undefined) {
    return;
  }
  const home = tools.home(side);
  const other = tools.home(side === "player" ? "bot" : "player");
  for (const material of attacker.materials) {
    material.opacity = 1;
    material.emissive.copy(tools.restingGlow(attacker));
  }
  const from = attacker.root.position.clone();
  if (from.distanceTo(home) > 0.3) {
    // Sideways to the line between the two spots, to curve around the other animal.
    const toward = other.clone().sub(home).setY(0).normalize();
    const sideways = new Vector3(toward.z, 0, -toward.x);
    const isPastOther = from.clone().sub(home).dot(toward) > other.clone().sub(home).dot(toward) * 0.8;
    attacker.play("walk");
    await tools.animate(0.5, (progress) => {
      attacker.root.position.lerpVectors(from, home, easeInOut(progress));
      if (isPastOther) {
        attacker.root.position.addScaledVector(sideways, Math.sin(progress * Math.PI) * 2.2);
      }
      attacker.root.position.setY(Math.abs(Math.sin(progress * Math.PI * 2)) * attacker.heightMeters * 0.12);
      attacker.root.lookAt(other.x, attacker.root.position.y, other.z);
    });
  }
  attacker.root.position.copy(home);
  attacker.root.lookAt(other.x, 0, other.z);
  attacker.play("idle");
}
