import { expect, test } from "bun:test";
import * as T from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { clearGlass, fitCanopy, paneEdge } from "../src/aircraft/canopy";

const load = async (file: string) => (await loadGeometryOnly(new URL(`../public/assets/${file}`, import.meta.url))).scene;
const mesh = (scene: T.Object3D, name: string) => scene.getObjectByName(name) as T.Mesh;

test("a pane's edge runs once round the glass, in order", () => {
  const edge = paneEdge(new T.PlaneGeometry(2, 1, 4, 2));
  expect(edge).toHaveLength(12);
  const length = edge.reduce((sum, point, i) => sum + point.distanceTo(edge[(i + 1) % edge.length]), 0);
  expect(length).toBeCloseTo(6, 6);
});

test("seals follow the edge of every Heron and Finch pane", async () => {
  for (const [id, file, frame, pane] of [["heron", "heron-ut9.glb", "Window_frames", "Windshield"], ["finch", "finch-u2.glb", "Canopy_•_Cabin_•_satin_graphite", "Glass_Windshield"]] as const) {
    const scene = await load(file);
    fitCanopy(scene, id);
    scene.updateMatrixWorld(true);
    const seal = mesh(scene, frame), positions = seal.geometry.attributes.position, at = new T.Vector3();
    for (const point of paneEdge(mesh(scene, pane).geometry, mesh(scene, pane).matrixWorld).filter((_, i) => i % 7 === 0)) {
      let nearest = Infinity;
      for (let i = 0; i < positions.count; i++) nearest = Math.min(nearest, at.fromBufferAttribute(positions, i).applyMatrix4(seal.matrixWorld).distanceTo(point));
      expect(nearest).toBeLessThan(0.02);
    }
  }
}, 30_000);

test("the Stormbird's glass sits inside its arch and keeps every face the right way out", async () => {
  const before = mesh(await load("stormbird-hx40.gltf"), "Canopy_mesh_4").geometry, scene = await load("stormbird-hx40.gltf");
  fitCanopy(scene, "stormbird");
  const after = mesh(scene, "Canopy_mesh_4").geometry;
  before.computeBoundingBox(); after.computeBoundingBox();
  expect(before.boundingBox!.max.x - after.boundingBox!.max.x).toBeWithin(0.002, 0.005);
  expect(after.boundingBox!.min.y).toBeCloseTo(before.boundingBox!.min.y, 5);
  const old = before.attributes.normal, smooth = after.attributes.normal;
  for (let i = 0; i < old.count; i += 11) expect(old.getX(i) * smooth.getX(i) + old.getY(i) * smooth.getY(i) + old.getZ(i) * smooth.getZ(i)).toBeGreaterThan(0.5);
}, 30_000);

test("glass clears for the seat and gets its tint back outside", () => {
  const glass = new T.MeshPhysicalMaterial({ name: "Smoked cockpit glazing", transparent: true, opacity: 0.7, envMapIntensity: 1.6 });
  glass.blendColor.setRGB(0.5, 0.4, 0.3);
  const paint = new T.MeshPhysicalMaterial({ name: "Paint", opacity: 0.7, transparent: true });
  const plane = new T.Group().add(new T.Mesh(new T.PlaneGeometry(), glass), new T.Mesh(new T.PlaneGeometry(), paint));
  for (let visit = 0; visit < 2; visit++) {
    clearGlass(plane, true);
    expect(glass.opacity).toBeLessThan(0.2);
    expect(glass.blendColor.b).toBeGreaterThan(0.85);
    expect(paint.opacity).toBe(0.7);
    clearGlass(plane, false);
    expect([glass.opacity, glass.envMapIntensity, ...glass.blendColor.toArray()]).toEqual([0.7, 1.6, 0.5, 0.4, 0.3]);
  }
});
