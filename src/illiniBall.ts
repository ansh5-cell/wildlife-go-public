// The Illini Ball: the game's own catching ball, in Illinois orange and navy blue with a white band
// and an orange "I" button. Built in 3D for throws, and drawn as a picture for the on-screen ball.
import { CanvasTexture, Group, Mesh, MeshLambertMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry } from "three";

export const ILLINI_ORANGE = "#e84a27";
export const ILLINI_BLUE = "#13294b";

export const BALL_RADIUS_METERS = 0.18;

// The ball's skin: orange on top, navy on the bottom, as a texture wrapped around a sphere.
function ballSkin(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context !== null) {
    context.fillStyle = ILLINI_ORANGE;
    context.fillRect(0, 0, 64, 32);
    context.fillStyle = ILLINI_BLUE;
    context.fillRect(0, 32, 64, 32);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function createIlliniBall(): Group {
  const ball = new Group();
  const body = new Mesh(new SphereGeometry(BALL_RADIUS_METERS, 32, 24), new MeshLambertMaterial({ map: ballSkin() }));
  const band = new Mesh(
    new TorusGeometry(BALL_RADIUS_METERS * 1.01, BALL_RADIUS_METERS * 0.12, 12, 48),
    new MeshLambertMaterial({ color: 0xffffff }),
  );
  band.rotation.x = Math.PI / 2;
  // The button on the front, where the ball opens.
  const button = new Mesh(
    new SphereGeometry(BALL_RADIUS_METERS * 0.28, 16, 12),
    new MeshLambertMaterial({ color: 0xffffff, emissive: ILLINI_ORANGE, emissiveIntensity: 0.4 }),
  );
  button.position.z = BALL_RADIUS_METERS * 0.95;
  ball.add(body, band, button);
  return ball;
}

export function disposeIlliniBall(ball: Group): void {
  ball.traverse((child) => {
    const mesh = child as Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      const material = mesh.material as MeshLambertMaterial;
      material.map?.dispose();
      material.dispose();
    }
  });
}
