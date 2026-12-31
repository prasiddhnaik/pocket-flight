import { expect, test } from "bun:test";
import * as T from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { AureliaEffects } from "../src/aircraft/aurelia/aurelia-effects";
import { CockpitInterior } from "../src/aircraft/cockpit-interior";
import { cockpitSpecs } from "../src/aircraft/cockpit-specs";
import { batchAircraft, mergeStaticParts, trimShadowCasters } from "../src/aircraft/draw-batches";
import { initialJetInput } from "../src/aircraft/jet-effects";

/** Every drawn triangle's centre and facing in world space, in an order that ignores how meshes are split. */
function triangles(root: T.Object3D, visibleOnly = true) {
  root.updateMatrixWorld(true);
  const rows: number[][] = [];
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  root[visibleOnly ? "traverseVisible" : "traverse"]((node) => {
    if (!(node instanceof T.Mesh)) return;
    const { index, attributes: { position } } = node.geometry as T.BufferGeometry;
    const mirrored = node.matrixWorld.determinant() < 0;
    const at = (v: T.Vector3, i: number) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      at(a, i); at(b, i + 1); at(c, i + 2);
      const facing = b.clone().sub(a).cross(c.clone().sub(a)).multiplyScalar(mirrored ? -1 : 1);
      rows.push([...a.clone().add(b).add(c).divideScalar(3), ...facing]);
    }
  });
  return rows;
}
const totals = (rows: number[][]) =>
  Array.from({ length: 6 }, (_, i) => [rows.reduce((sum, r) => sum + r[i], 0), rows.reduce((sum, r) => sum + r[i] ** 2, 0)]).flat();
function expectSame(actual: number[][], wanted: number[][]) {
  expect(actual).toHaveLength(wanted.length);
  const sums = totals(actual);
  totals(wanted).forEach((sum, i) => expect(Math.abs(sums[i] - sum) / wanted.length).toBeLessThan(1e-5));
}

async function aurelia() {
  const { scene, animations } = await loadGeometryOnly(new URL("../public/assets/aurelia-phenom300e.glb", import.meta.url), true);
  const group = new T.Group();
  group.add(scene);
  const effects = new AureliaEffects(scene, animations);
  const part = (name: string) => scene.getObjectByName(name)!;
  return { scene, id: "aurelia" as const, group, effects, cockpit: cockpitSpecs.aurelia!, wings: [part("Wing_Left"), part("Wing_Right")], gear: part("LandingGear") };
}

test("the batched Aurelia draws every part where the authored model does in any pose", async () => {
  const [authored, batched] = await Promise.all([aurelia(), aurelia()]);
  const count = (root: T.Object3D) => { let n = 0; root.traverse((node) => { if (node instanceof T.Mesh) n++; }); return n; };
  const before = count(batched.group);
  expect(batchAircraft(batched)).toBeGreaterThan(500);
  expect(count(batched.group)).toBeLessThan(before / 2);
  for (const pose of [{ gear: 1 }, { gear: 0.45, flaps: 0.8, roll: 0.6, pitch: -0.5, yaw: 0.7, rpm: 0.6, fanPhase: 1.3, gearSteering: 0.5, wheelDistance: 0.4 }, { gear: 0 }]) {
    for (const { effects } of [authored, batched]) {
      Object.assign(effects.motion, pose);
      effects.update(0, initialJetInput());
    }
    expectSame(triangles(batched.group), triangles(authored.group));
  }
  // The detailed cockpit hides parts by name and cuts faces out of the rest; what is left must match too.
  for (const { scene, cockpit } of [authored, batched]) {
    const { replaces, carve } = cockpit;
    const interior = new CockpitInterior(scene, { url: "", replaces, carve, bind() {}, update() {} }, async () => new T.Group());
    interior.setActive(true);
    await interior.loaded;
  }
  const whole = triangles(authored.group, false).length;
  const left = triangles(authored.group);
  expect(left.length).toBeLessThan(whole - 5000);
  expectSame(triangles(batched.group), left);
}, 60_000);

test("no Aurelia material forces three.js into a second scene pass", async () => {
  (await aurelia()).group.traverse((node) => {
    if (node instanceof T.Mesh && node.material instanceof T.MeshPhysicalMaterial) expect(node.material.transmission).toBe(0);
  });
});

test("merging keeps mirrored faces outward and leaves moving, hidden and glass parts alone", () => {
  const paint = new T.MeshStandardMaterial(), glass = new T.MeshStandardMaterial({ transparent: true });
  const make = () => {
    const root = new T.Group(), hinge = new T.Group();
    for (const [parent, material, x] of [[root, paint, 1], [root, paint, -1], [hinge, paint, 2], [hinge, paint, 3], [root, glass, 4], [root, glass, 5]] as const) {
      const mesh = new T.Mesh(new T.BoxGeometry(1, 2, 3), material);
      mesh.position.x = x;
      if (x < 0) mesh.scale.x = -1;
      parent.add(mesh);
    }
    const hidden = new T.Mesh(new T.BoxGeometry(), paint);
    hidden.visible = false;
    root.add(hinge, hidden);
    return { root, hinge, hidden };
  };
  const authored = make(), merged = make();
  expect(mergeStaticParts(merged.root, new Set([merged.hinge]))).toBe(4);
  expect(merged.hidden.parent).toBe(merged.root);
  for (const { hinge } of [authored, merged]) hinge.rotation.y = 0.7;
  expectSame(triangles(merged.root), triangles(authored.root));
});

test("only parts smaller than a shadow texel stop casting", () => {
  const root = new T.Group();
  const [small, long] = [new T.Mesh(new T.SphereGeometry(0.2)), new T.Mesh(new T.BoxGeometry(0.05, 0.05, 2))];
  small.castShadow = long.castShadow = true;
  root.add(small, long);
  trimShadowCasters(root, 0.68);
  expect([small.castShadow, long.castShadow]).toEqual([false, true]);
});
