// A fight acted out right on the campus map (a night demon's attack), instead of in the battle
// dimension: the player's animal appears between them and the foe, facing it, and the two trade blows
// there. Each move flies across as a glowing orb in its type's color; hits flash and shake, dodges step
// aside, and a beaten foe sinks into the ground.
import { Color, Group, Mesh, MeshBasicMaterial, type Object3D, SphereGeometry, Vector3 } from "three";
import { type AnimalModel, createAnimalModel } from "./animalModels";
import { bearingBetween } from "./animalMovement";
import type { SideName } from "./battle";
import type { BattleAnimal, BattleType } from "./battleData";
import type { BattleStage } from "./battleStage";
import type { LngLat } from "./geo";
import { campusHeight } from "./nearbySpawns";
import { TYPE_COLORS } from "./typeBadges";
import { rotationForHeading, scenePosition, type World3d } from "./world3d";

// How far from the player toward the foe their animal stands, as a share of the gap.
const ANIMAL_SHARE = 0.4;
// How high above the ground moves fly, in meters (before the world's object scale).
const SHOT_HEIGHT_METERS = 1;
const SHOT_SECONDS = 0.45;
const SHOT_RADIUS_METERS = 0.35;
// A move this strong (a super or V move) flies as a bigger orb.
const BIG_SHOT_POWER = 100;
const RED = new Color(0xff2a2a);
const GOLD = new Color(0xf5c542);

export interface MapFoe {
  location: LngLat;
  height: number;
  // The part of the foe that moves when it attacks, is hit, dodges, or is beaten.
  body: Object3D;
  // Its glow, which flares in the color of each power it uses.
  glow?: MeshBasicMaterial;
}

export interface MapBattleStageOptions {
  world: World3d;
  player: { location: LngLat; height: number };
  foe: MapFoe;
}

export function createMapBattleStage({ world, player, foe }: MapBattleStageOptions): BattleStage {
  const spot: LngLat = [
    player.location[0] + (foe.location[0] - player.location[0]) * ANIMAL_SHARE,
    player.location[1] + (foe.location[1] - player.location[1]) * ANIMAL_SHARE,
  ];
  const holder = new Group();
  holder.position.copy(scenePosition(spot, player.height));
  holder.rotation.y = rotationForHeading(bearingBetween(spot, foe.location));
  world.scene.add(holder);
  let model: AnimalModel | null = null;
  const shots = new Set<Mesh>();
  const glowColor = foe.glow?.color.clone();
  const glowOpacity = foe.glow?.opacity;
  const stopFrame = world.onFrame((seconds) => {
    holder.scale.setScalar(world.objectScale());
    model?.update(seconds);
  });

  // Runs step(progress) every frame for `seconds`, progress going from 0 to 1. If frames stop (the tab
  // is hidden), it still finishes on time, so the fight never stalls.
  function animate(seconds: number, step: (progress: number) => void): Promise<void> {
    return new Promise((resolve) => {
      let elapsed = 0;
      let isDone = false;
      const finish = () => {
        if (!isDone) {
          isDone = true;
          stop();
          step(1);
          resolve();
        }
      };
      const stop = world.onFrame((frameSeconds) => {
        elapsed += frameSeconds;
        if (elapsed >= seconds) {
          finish();
        } else {
          step(elapsed / seconds);
        }
      });
      setTimeout(finish, seconds * 1000 + 500);
    });
  }

  // Where moves fly from and to: the animal's spot, or the foe's body.
  function aimPoint(side: SideName): Vector3 {
    const point = side === "player" ? holder.position.clone() : foe.body.getWorldPosition(new Vector3());
    point.y += SHOT_HEIGHT_METERS * world.objectScale();
    return point;
  }

  function flashModel(color: Color, strength: number): void {
    for (const material of model?.materials ?? []) {
      material.emissive.copy(color).multiplyScalar(strength);
    }
  }

  async function shoot(from: SideName, type: BattleType, power: number): Promise<void> {
    const radius = SHOT_RADIUS_METERS * (power >= BIG_SHOT_POWER ? 1.8 : 1);
    const shot = new Mesh(new SphereGeometry(radius, 16, 12), new MeshBasicMaterial({ color: TYPE_COLORS[type], transparent: true, opacity: 0.9 }));
    shots.add(shot);
    world.scene.add(shot);
    const start = aimPoint(from);
    const end = aimPoint(from === "player" ? "bot" : "player");
    await animate(SHOT_SECONDS, (progress) => {
      shot.position.lerpVectors(start, end, progress);
      shot.position.y += Math.sin(progress * Math.PI) * 0.8 * world.objectScale();
      shot.scale.setScalar(world.objectScale() * (1 + progress * 0.4));
    });
    world.scene.remove(shot);
    shot.geometry.dispose();
    (shot.material as MeshBasicMaterial).dispose();
    shots.delete(shot);
  }

  // A lunge forward and back, toward the other side.
  function lunge(side: SideName, meters: number, seconds: number): Promise<void> {
    const mover = side === "player" ? model?.root : foe.body;
    if (mover === undefined) {
      return Promise.resolve();
    }
    return animate(seconds, (progress) => {
      mover.position.z = Math.sin(progress * Math.PI) * meters;
    });
  }

  async function sendOutAnimal(animal: BattleAnimal): Promise<void> {
    if (model !== null) {
      holder.remove(model.root);
      model.dispose();
      model = null;
    }
    try {
      const next = await createAnimalModel(animal.animal, campusHeight(animal.animal), animal.stage);
      model = next;
      holder.add(next.root);
      next.play("idle");
      await animate(0.35, (progress) => next.root.scale.setScalar(Math.max(0.01, progress)));
    } catch {
      // Without its model the fight still plays out: the orbs fly from where the animal stands.
    }
  }

  // The foe swells for a moment (appearing, or powering up).
  function pulseFoe(): Promise<void> {
    return animate(0.5, (progress) => foe.body.scale.setScalar(1 + Math.sin(progress * Math.PI) * 0.15));
  }

  return {
    async open(playerAnimal) {
      await Promise.all([sendOutAnimal(playerAnimal), pulseFoe()]);
    },
    async sendOut(side, animal) {
      await (side === "player" ? sendOutAnimal(animal) : pulseFoe());
    },
    async attack(side, moveType, _moveName, power) {
      if (side === "player") {
        model?.play("attack");
        await Promise.all([lunge("player", 0.8, 0.4), shoot("player", moveType, power)]);
        model?.play("idle");
        return;
      }
      if (foe.glow !== undefined) {
        foe.glow.color.set(TYPE_COLORS[moveType]);
        foe.glow.opacity = 1;
      }
      await Promise.all([lunge("bot", 1, 0.4), shoot("bot", moveType, power)]);
      if (foe.glow !== undefined && glowColor !== undefined && glowOpacity !== undefined) {
        foe.glow.color.copy(glowColor);
        foe.glow.opacity = glowOpacity;
      }
    },
    async hit(side) {
      if (side === "player") {
        model?.play("hit");
        await animate(0.4, (progress) => {
          flashModel(RED, 0.7 * (1 - progress));
          if (model !== null) {
            model.root.position.x = Math.sin(progress * Math.PI * 6) * 0.15 * (1 - progress);
          }
        });
        model?.play("idle");
        return;
      }
      await animate(0.4, (progress) => {
        foe.body.position.x = Math.sin(progress * Math.PI * 6) * 0.25 * (1 - progress);
      });
    },
    async dodge(side) {
      const mover = side === "player" ? model?.root : foe.body;
      if (mover !== undefined) {
        await animate(0.35, (progress) => {
          mover.position.x = Math.sin(progress * Math.PI) * 0.9;
        });
      }
    },
    async faint(side) {
      if (side === "player") {
        const seconds = model?.play("death") ?? 0;
        await animate(Math.max(seconds, 0.6), () => {});
        return;
      }
      // The foe crumbles: it sinks into the ground and shrinks away.
      await animate(0.9, (progress) => {
        foe.body.scale.setScalar(1 - progress * 0.9);
        foe.body.position.y = -progress * 1.5;
      });
    },
    async transform(side) {
      if (side === "player") {
        await animate(0.6, (progress) => {
          flashModel(GOLD, Math.sin(progress * Math.PI));
          model?.root.scale.setScalar(1 + Math.sin(progress * Math.PI) * 0.3);
        });
        return;
      }
      await pulseFoe();
    },
    async scenery() {},
    setLooking() {},
    dispose() {
      stopFrame();
      world.scene.remove(holder);
      model?.dispose();
      model = null;
      for (const shot of shots) {
        world.scene.remove(shot);
        shot.geometry.dispose();
      }
      shots.clear();
    },
  };
}
