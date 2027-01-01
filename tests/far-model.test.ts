import { expect, test } from "bun:test";
import * as T from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { FarParts, farAirframes, farGeometry, looksFar, nearOf, unpackFarModel } from "../src/aircraft/far-model";
import { partOf } from "../src/aircraft/pilot-outfit";
import { suits, trim, underHarness, underVest } from "../src/aircraft/pilot-suits";

const asset = (path: string) => new URL(`../public/assets/${path}`, import.meta.url);
const far = async (path: string) => unpackFarModel(await Bun.file(asset(path)).arrayBuffer());

test.each([
  ["stormbird-hx40.gltf", "stormbird-hx40-far.bin", 0.06],
  ["pilot/fighter-pilot.glb", "pilot/fighter-pilot-far.bin", 0.2],
])("%s has distant triangles made from this version of the model", async (source, distant, share) => {
  const [{ scene }, model] = await Promise.all([loadGeometryOnly(asset(source), true), far(distant)]);
  let whole = 0, kept = 0;
  scene.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const near: T.BufferGeometry = mesh.geometry, entry = model.meshes.get(mesh.name);
    if (!entry) return;
    // A null here means the model was rebuilt without `bun run far:build`.
    const simple = farGeometry(near, entry)!;
    expect(simple).not.toBeNull();
    expect(simple.getAttribute("position")).toBe(near.getAttribute("position"));
    expect(nearOf(simple)).toBe(near);
    const last = near.getAttribute("position").count;
    expect(entry.index.every((vertex) => vertex < last)).toBe(true);
    whole += near.index!.count;
    kept += entry.index.length;
    // The silhouette survives: both versions fill the same box.
    const size = (g: T.BufferGeometry) => new T.Box3().setFromPoints(Array.from(g.index!.array, (i) => new T.Vector3().fromBufferAttribute(g.getAttribute("position"), i))).getSize(new T.Vector3());
    if (near.index!.count > 60_000) expect(size(simple).distanceTo(size(near))).toBeLessThan(0.05);
  });
  expect(kept / whole).toBeLessThan(share);
  expect(kept).toBeGreaterThan(0);
}, 30_000);

test.each(Object.entries(farAirframes))("%s distant meshes match the rigid airframe", async (_, name) => {
  const [{ scene }, model] = await Promise.all([loadGeometryOnly(asset(name + ".glb"), true), far(name + "-far.bin")]);
  const parts = new FarParts(scene, model);
  expect(model.error).toBeLessThanOrEqual(0.01);
  expect(parts.count).toBeGreaterThan(0);
  expect(parts.count).toBe(model.meshes.size);
  for (const { name, source, index } of model.meshes.values()) {
    const mesh = scene.getObjectByName(name) as T.Mesh;
    expect(mesh).not.toBeInstanceOf(T.SkinnedMesh);
    expect(index.length).toBeGreaterThan(0);
    expect(index.length).toBeLessThan(source);
    const count = mesh.geometry.attributes.position.count;
    expect(index.every(vertex => vertex < count)).toBe(true);
    // Quantized airframes store positions in local units. Measure the silhouette in metres.
    const bounds = (indices: ArrayLike<number>) => {
      const box = new T.Box3(), point = new T.Vector3();
      for (let i = 0; i < indices.length; i++)
        box.expandByPoint(point.fromBufferAttribute(mesh.geometry.attributes.position, indices[i]).applyMatrix4(mesh.matrixWorld));
      return box;
    };
    const near = bounds(mesh.geometry.index!.array), far = bounds(index);
    expect(near.min.distanceTo(far.min)).toBeLessThan(0.01);
    expect(near.max.distanceTo(far.max)).toBeLessThan(0.01);
  }
  parts.dispose();
});

test("every simplified pilot triangle stays inside one outfit part", async () => {
  const [{ scene }, model] = await Promise.all([loadGeometryOnly(asset("pilot/fighter-pilot.glb"), true), far("pilot/fighter-pilot-far.bin")]);
  const body = scene.getObjectByName("Pilot_body") as T.Mesh, index = model.meshes.get("Pilot_body")!.index;
  for (const name of ["_part", "_kit"]) {
    const attribute = body.geometry.getAttribute(name);
    for (let i = 0; i < index.length; i += 3) {
      for (let k = 0; k < attribute.itemSize; k++) {
        const value = attribute.getComponent(index[i], k);
        if (value !== attribute.getComponent(index[i + 1], k) || value !== attribute.getComponent(index[i + 2], k))
          throw new Error(`Triangle ${i / 3} spans two ${name} values`);
      }
    }
  }
  const kit = body.geometry.getAttribute("_kit");
  const finishes = new Set([...index].filter(i => kit.getX(i) === suits.nightflare).map(i => kit.getY(i)));
  expect(finishes.has(trim.nylon)).toBe(true);
  expect(finishes.has(trim.fabric)).toBe(true);
  const covered = underVest | underHarness;
  for (const [mask, material] of [
    [suits.lifeline | covered, trim.ribbing], [suits.kestrel | covered, trim.fabric],
    [suits.corsair | covered, trim.inlay], [suits.spectre, trim.fabric],
  ]) expect(index.some(i => kit.getX(i) === mask && kit.getY(i) === material), String(mask)).toBe(true);
});

test("detail returns when the camera comes close, and a distant view does not flicker at the edge", () => {
  const near = partOf(new T.PlaneGeometry(2, 2), [0, 2, 1, 2, 3, 1]), mesh = new T.Mesh(near), root = new T.Group();
  mesh.name = "Hull";
  root.add(mesh);
  root.scale.setScalar(2.7); // Measured in the hangar, used in flight.
  const parts = new FarParts(root, { error: 0.01, meshes: new Map([["Hull", { name: "Hull", source: 6, index: new Uint32Array([0, 2, 1]) }]]) });
  root.scale.setScalar(1);
  root.updateMatrixWorld();
  const camera = new T.PerspectiveCamera(50);
  const at = (distance: number) => { camera.position.z = distance; parts.update(camera, 1350); return mesh.geometry === near ? "near" : "far"; };
  const edge = (0.01 * 1350) / (2 * Math.tan(T.MathUtils.degToRad(25)) * 0.5) + Math.SQRT2;
  expect([at(5), at(edge * 1.02), at(edge * 0.97), at(5)]).toEqual(["near", "far", "far", "near"]);
  at(100);
  parts.dispose();
  expect(mesh.geometry).toBe(near);
});

test("zooming in or enlarging the model asks for more detail", () => {
  const root = new T.Group(), camera = new T.PerspectiveCamera(50);
  camera.position.z = 45;
  const far = () => { root.updateMatrixWorld(); return looksFar(0.01, camera, root, 1, 1350, false); };
  expect(far()).toBe(true);
  camera.fov = 10;
  expect(far()).toBe(false);
  camera.fov = 50;
  root.scale.setScalar(2.7); // The hangar.
  expect(far()).toBe(false);
});

test("a mesh from another version of the model keeps its full detail", () => {
  expect(farGeometry(new T.PlaneGeometry(), { name: "", source: 9, index: new Uint32Array(3) })).toBeNull();
});
