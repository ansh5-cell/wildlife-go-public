// Plays an Illini Ball throw in the 3D world. A hit always catches: the ball arcs to the animal, the
// animal shrinks into it, the ball drops, wobbles three times for suspense, and clicks shut. A miss: the
// ball lands beside the animal and disappears. Sparks trail the spinning ball, stars pop off each wobble,
// and a catch bursts into confetti and a ring of light.
import { AdditiveBlending, type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, Shape, ShapeGeometry, SphereGeometry, Vector3 } from "three";
import { BALL_RADIUS_METERS, createIlliniBall, disposeIlliniBall } from "./illiniBall";
import type { World3d } from "./world3d";

export type ThrowStage = "flying" | "absorbing" | "dropping" | "wobbling" | "caught" | "missed";

export interface TimedStage {
  stage: ThrowStage;
  start: number;
  end: number;
}

const STAGE_SECONDS: Record<ThrowStage, number> = {
  flying: 0.7,
  absorbing: 0.35,
  dropping: 0.3,
  wobbling: 0.65 * 3, // three wobbles
  caught: 0.6,
  missed: 0.8,
};
const WOBBLE_SECONDS = 0.65;
// How high the ball arcs above a straight line, at the middle of its flight.
const ARC_HEIGHT_METERS = 2;
const WOBBLE_ANGLE = 0.45;
const SPIN_PER_SECOND = 12;

const HIT_STAGES: ThrowStage[] = ["flying", "absorbing", "dropping", "wobbling", "caught"];
const MISS_STAGES: ThrowStage[] = ["flying", "missed"];

// The stages a throw goes through, with when each starts and ends, in seconds from the throw.
export function throwTimeline(isHit: boolean): TimedStage[] {
  let start = 0;
  return (isHit ? HIT_STAGES : MISS_STAGES).map((stage) => {
    const timed = { stage, start, end: start + STAGE_SECONDS[stage] };
    start = timed.end;
    return timed;
  });
}

export interface ThrowPlan {
  // Where the ball leaves the player's hand.
  from: Vector3;
  // The animal's middle on a hit, or the spot on the ground beside it on a miss.
  to: Vector3;
  // Where the ball rests while wobbling: on the ground under the animal.
  ground: Vector3;
  isHit: boolean;
  // How much bigger than life things are drawn in the current view.
  scale: number;
  // Shrinks the animal into the ball (0) or shows it fully (1).
  setAnimalSize: (size: number) => void;
  onDone: () => void;
}

function smooth(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

// A five-pointed star, for the stars that pop off a wobbling ball.
function starShape(): ShapeGeometry {
  const shape = new Shape();
  for (let point = 0; point < 10; point++) {
    const radius = point % 2 === 0 ? 0.5 : 0.22;
    const angle = (point / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) {
      shape.moveTo(x, y);
    } else {
      shape.lineTo(x, y);
    }
  }
  return new ShapeGeometry(shape);
}

interface Particle {
  mesh: Mesh;
  velocity: Vector3;
  age: number;
  life: number;
  size: number;
  grows: boolean;
}

// Short-lived bits of light: each drifts, spins, and fades out.
function createParticles(world: World3d) {
  const particles: Particle[] = [];
  const shapes = { spark: new SphereGeometry(0.08, 8, 6), star: starShape(), ring: new RingGeometry(0.4, 0.55, 40) };
  return {
    add(kind: keyof typeof shapes, at: Vector3, color: number, velocity: Vector3, life: number, size: number, grows = false) {
      const material = new MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
      const mesh = new Mesh(shapes[kind] as BufferGeometry, material);
      mesh.position.copy(at);
      mesh.scale.setScalar(size);
      if (kind === "ring") {
        mesh.rotation.x = -Math.PI / 2;
      }
      world.scene.add(mesh);
      particles.push({ mesh, velocity, age: 0, life, size, grows });
    },
    update(seconds: number) {
      for (const particle of [...particles]) {
        particle.age += seconds;
        const progress = Math.min(1, particle.age / particle.life);
        particle.mesh.position.addScaledVector(particle.velocity, seconds);
        particle.velocity.y -= seconds * 2;
        particle.mesh.rotation.z += seconds * 6;
        particle.mesh.scale.setScalar(particle.size * (particle.grows ? 1 + progress * 5 : 1 - progress * 0.6));
        (particle.mesh.material as MeshBasicMaterial).opacity = 1 - progress;
        if (progress >= 1) {
          world.scene.remove(particle.mesh);
          (particle.mesh.material as MeshBasicMaterial).dispose();
          particles.splice(particles.indexOf(particle), 1);
        }
      }
    },
    get count() {
      return particles.length;
    },
    dispose() {
      for (const particle of particles) {
        world.scene.remove(particle.mesh);
        (particle.mesh.material as MeshBasicMaterial).dispose();
      }
      Object.values(shapes).forEach((shape) => shape.dispose());
    },
  };
}

const randomDirection = (spread: number, up: number) => new Vector3((Math.random() - 0.5) * spread, up * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * spread);
const CONFETTI_COLORS = [0xff5f1f, 0xffd75e, 0x5ec8ff, 0xff7ad9, 0x8cff6a];

export function playThrow(world: World3d, plan: ThrowPlan): void {
  const ball = createIlliniBall();
  ball.scale.setScalar(plan.scale);
  ball.position.copy(plan.from);
  world.scene.add(ball);

  const timeline = throwTimeline(plan.isHit);
  const totalSeconds = timeline[timeline.length - 1].end;
  const restingHeight = BALL_RADIUS_METERS * plan.scale;
  const restingSpot = new Vector3(plan.ground.x, restingHeight, plan.ground.z);
  let elapsed = 0;
  const particles = createParticles(world);
  const scale = plan.scale;
  let wobblesShown = 0;
  let hasBurst = false;
  let isFinished = false;

  const stop = world.onFrame((seconds) => {
    elapsed += seconds;
    particles.update(seconds);
    if (isFinished) {
      // The ball is gone; the last sparkles finish fading.
      if (particles.count === 0) {
        stop();
        particles.dispose();
      }
      return;
    }
    const current = timeline.find(({ end }) => elapsed < end) ?? timeline[timeline.length - 1];
    const progress = Math.min(1, (elapsed - current.start) / (current.end - current.start));

    switch (current.stage) {
      case "flying": {
        ball.position.lerpVectors(plan.from, plan.to, progress);
        ball.position.y += ARC_HEIGHT_METERS * plan.scale * 4 * progress * (1 - progress);
        ball.rotation.x += SPIN_PER_SECOND * seconds;
        ball.rotation.y += SPIN_PER_SECOND * 0.4 * seconds;
        // A glowing trail of sparks behind the spinning ball.
        particles.add("spark", ball.position, Math.random() < 0.5 ? 0xff7a1a : 0xffe08a, randomDirection(0.4 * scale, 0.1 * scale), 0.4, scale * (0.8 + Math.random() * 0.6));
        break;
      }
      case "absorbing":
        ball.position.copy(plan.to);
        plan.setAnimalSize(1 - smooth(progress));
        ball.scale.setScalar(plan.scale * (1 + 0.25 * Math.sin(progress * Math.PI)));
        break;
      case "dropping":
        // Frames move in steps, so finish shrinking the animal in case the last step skipped the end.
        plan.setAnimalSize(0);
        ball.scale.setScalar(plan.scale);
        ball.rotation.set(0, 0, 0);
        ball.position.lerpVectors(plan.to, restingSpot, progress * progress);
        break;
      case "wobbling": {
        // Each wobble rocks the ball one way and back, with a short pause between.
        const wobbleProgress = (((elapsed - current.start) / WOBBLE_SECONDS) % 1) * 1.3;
        ball.rotation.z = wobbleProgress < 1 ? Math.sin(wobbleProgress * Math.PI * 2) * WOBBLE_ANGLE : 0;
        // Stars pop off the ball on each wobble.
        const wobble = Math.floor((elapsed - current.start) / WOBBLE_SECONDS);
        if (wobble >= wobblesShown) {
          wobblesShown = wobble + 1;
          for (let star = 0; star < 3; star++) {
            particles.add("star", ball.position.clone().setY(ball.position.y + restingHeight), 0xffd75e, randomDirection(1.6 * scale, 1.6 * scale), 0.7, scale * 0.35);
          }
        }
        break;
      }
      case "caught":
        ball.rotation.z = 0;
        // It's caught: confetti and a ring of light burst out.
        if (!hasBurst) {
          hasBurst = true;
          for (let bit = 0; bit < 22; bit++) {
            particles.add(bit % 3 === 0 ? "star" : "spark", ball.position, CONFETTI_COLORS[bit % CONFETTI_COLORS.length], randomDirection(4 * scale, 2.6 * scale), 1, scale * (bit % 3 === 0 ? 0.3 : 1.4));
          }
          particles.add("ring", ball.position.clone().setY(0.05 * scale), 0xffd75e, new Vector3(), 0.6, scale, true);
        }
        // A happy pulse as the ball clicks shut.
        ball.scale.setScalar(plan.scale * (1 + 0.3 * Math.sin(progress * Math.PI)));
        break;
      case "missed":
        ball.position.lerpVectors(plan.to, restingSpot, Math.min(1, progress * 2));
        ball.scale.setScalar(plan.scale * (1 - smooth(progress)));
        break;
    }

    if (elapsed >= totalSeconds) {
      isFinished = true;
      world.scene.remove(ball);
      disposeIlliniBall(ball);
      plan.onDone();
    }
  });
}
