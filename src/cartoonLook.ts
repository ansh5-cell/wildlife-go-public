// The cartoon look, like Pokémon Go: light falls on an animal in a few flat bands instead of a smooth
// gradient (toon shading), and a thin dark outline runs around every part of it.
import { BackSide, DataTexture, type Material, type Mesh, MeshBasicMaterial, NearestFilter, type Object3D, Quaternion, RedFormat, Vector3 } from "three";

// How thick the outline is, as a share of the animal's height.
export const OUTLINE_SHARE = 0.02;
const OUTLINE_COLOR = 0x1c1410;

let gradient: DataTexture | null = null;

// The three bands of light toon materials use: shadow, midtone, and lit.
export function toonGradient(): DataTexture {
  if (gradient === null) {
    gradient = new DataTexture(new Uint8Array([110, 185, 255]), 3, 1, RedFormat);
    gradient.minFilter = NearestFilter;
    gradient.magFilter = NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
  }
  return gradient;
}

// Adds an outline to every mesh under root: a dark copy of the mesh, pushed out along its surface by
// widthMeters and drawn from the inside, so only a rim shows around the edges. Each outline is a child
// of its mesh, so it moves, bends, and animates with it. Returns the outline materials, so the caller can
// fade them with the animal and dispose of them. Pieces for which `skip` says yes get no outline.
export function addOutlines(root: Object3D, widthMeters: number, skip: (mesh: Mesh) => boolean = () => false): MeshBasicMaterial[] {
  root.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    if ((child as Mesh).isMesh && !skip(child as Mesh)) {
      meshes.push(child as Mesh);
    }
  });
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  return meshes.map((mesh) => {
    // The push is in the mesh's own units, so it comes out widthMeters however the mesh is scaled.
    mesh.matrixWorld.decompose(position, rotation, scale);
    const width = { value: widthMeters / Math.max(scale.x, scale.y, scale.z, 1e-6) };
    const material = new MeshBasicMaterial({ color: OUTLINE_COLOR, side: BackSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.outlineWidth = width;
      shader.vertexShader = `uniform float outlineWidth;\n${shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  transformed += normalize(normal) * outlineWidth;",
      )}`;
    };
    const outline = mesh.clone(false);
    outline.material = material;
    outline.position.set(0, 0, 0);
    outline.quaternion.identity();
    outline.scale.set(1, 1, 1);
    mesh.add(outline);
    return material;
  });
}

// Keeps the outlines as see-through as the animal, so they fade away with it (when it faints, or
// vanishes into a puff of shadow).
export function matchOutlines(outlines: MeshBasicMaterial[], body: Material | undefined): void {
  if (body === undefined) {
    return;
  }
  for (const outline of outlines) {
    outline.transparent = body.transparent;
    outline.opacity = body.opacity;
    outline.visible = body.opacity > 0.05;
  }
}
