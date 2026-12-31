import { expect, test } from "bun:test";
import { Box3, DoubleSide, Mesh, Raycaster, Vector3 } from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";

const assets = new URL(process.env.AIRFRAME_ASSET_ROOT ?? "../public/assets/", import.meta.url);
function part(scene: import("three").Object3D, name: string) {
  const found = scene.getObjectByName(name.replaceAll(" ", "_"));
  if (!(found instanceof Mesh)) throw new Error("Missing detail " + name);
  return found;
}

test("peregrine-hx27: panel joints follow both actual wing skins within 1.2 mm", async () => {
  const { scene } = await loadGeometryOnly(new URL("peregrine-hx27.glb", assets));
  scene.updateMatrixWorld(true);
  let maximum = 0;
  for (const side of ["Left", "Right"]) {
    const skin = part(scene, `Wing_${side} | Airframe | ceramic blue-grey`);
    (skin.material as import("three").MeshStandardMaterial).side = DoubleSide;
    const detail = part(scene, `Wing_${side} | Panel seals | graphite`);
    const positions = detail.geometry.getAttribute("position"), point = new Vector3();
    const ray = new Raycaster();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(detail.matrixWorld);
      ray.set(point.clone().add(new Vector3(0, 1, 0)), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(skin, false)[0];
      expect(hit).toBeDefined();
      maximum = Math.max(maximum, Math.abs(hit.distance - 1));
    }
  }
  expect(maximum).toBeLessThan(.0012);
});

test("Peregrine glazing bows use thin frame profiles, not round tubes", async () => {
  const { scene } = await loadGeometryOnly(new URL("peregrine-hx27.glb", assets));
  scene.updateMatrixWorld(true);
  for (const name of ["Canopy forward arch", "Windscreen rear arch"]) {
    const size = new Box3().setFromObject(part(scene, name)).getSize(new Vector3());
    expect(size.z).toBeGreaterThan(.039);
    expect(size.z).toBeLessThan(.041);
  }
});
