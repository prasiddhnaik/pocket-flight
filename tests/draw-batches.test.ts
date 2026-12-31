import { expect, test } from "bun:test";
import * as T from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { AureliaEffects } from "../src/aircraft/aurelia/aurelia-effects";
import { CockpitInterior } from "../src/aircraft/cockpit-interior";
import { cockpitSpecs } from "../src/aircraft/cockpit-specs";
import { batchAircraft, mergeStaticParts, trimShadowCasters } from "../src/aircraft/draw-batches";
import { withPresentationDOM } from "./helpers/presentation-dom";
import { FarParts, farAirframes, unpackFarModel } from "../src/aircraft/far-model";
import { F15CEffects } from "../src/aircraft/f15c/effects";
import { propellerAnimation } from "../src/aircraft/finch/propeller";
import { stormbirdLayout } from "../src/aircraft/stormbird/stormbird-config";
import { JetEffects, initialJetInput } from "../src/aircraft/jet-effects";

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
  return { scene, controls: new Map<string, T.Object3D>(), propeller: new T.Group(), id: "aurelia" as const, group, effects, cockpit: cockpitSpecs.aurelia!, wings: [part("Wing_Left"), part("Wing_Right")], gear: part("LandingGear") };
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

const fleet = [
  ["f15c", "f15c-eagle.glb"],
  ["finch", "finch-u2.glb"],
  ["heron", "heron-ut9.glb"],
  ["peregrine", "peregrine-hx27.glb"],
  ["stormbird", "stormbird-hx40.gltf"],
] as const;

function rig(scene: T.Group, id: typeof fleet[number][0]) {
  const group = new T.Group();
  group.add(scene);
  const part = (name: string) => scene.getObjectByName(name)!;
  const effects = id === "f15c" ? new F15CEffects(scene) :
    id === "peregrine" || id === "stormbird" ? new JetEffects(scene, id === "stormbird" ? stormbirdLayout : undefined) : null;
  const controls = new Map<string, T.Object3D>();
  if (!effects) scene.traverse(node => {
    if (/^(Aileron|Flap|Elevator|Rudder|Wheel|Front_Wheel|Suspension)/.test(node.name) && !(node instanceof T.Mesh)) controls.set(node.name, node);
  });
  const propeller = scene.getObjectByName("Propeller") ?? new T.Group(), motion = propellerAnimation();
  if (!effects) motion.bind(propeller);
  const cockpit = cockpitSpecs[id] ?? null;
  const interior = cockpit && new CockpitInterior(scene, { ...cockpit, bind() {}, update() {} }, async () => new T.Group());
  const wings = [part("Wing_Left"), part("Wing_Right")], gear = part("LandingGear");
  return { group, effects, id, controls, cockpit, wings, gear, propeller, interior,
    pose(t: number) {
      if (effects) {
        Object.assign(effects.motion, { gear: t, canopy: t, wheelAngle: t, wheelDistance: t, gearSteering: t,
          roll: t, pitch: -t, yaw: t, flaps: t, speedBrake: t, rotorAngle: t, gunAngle: t, gunSpeed: 100 * t, rpm: t, burner: t });
        effects.setSuspension(0.1 * t);
        effects.update(0, initialJetInput());
      } else {
        motion.apply({ angle: t, rpm: 800 * t });
        for (const node of controls.values()) {
          if (node.name.startsWith("Suspension")) node.position.y += 0.1 * t;
          else node.rotation.set(t, -t, 0);
        }
      }
      gear.visible = t !== 0;
      wings[0].visible = t !== 1;
      propeller.visible = t !== 1;
      group.updateMatrixWorld(true);
    },
  };
}

// Carry the original vertex numbers through the merge. Compare each visible vertex
// with the separately posed model, including the faces left by the cockpit cut.
test.each(fleet)("%s batches follow their controls, damage and replay poses", (id, file) => withPresentationDOM(async () => {
  const { scene } = await loadGeometryOnly(new URL("../public/assets/" + file, import.meta.url), true);

  let count = 0;
  scene.traverse(mesh => {
    if (!(mesh instanceof T.Mesh)) return;
    mesh.geometry = mesh.geometry.clone();
    const ids = Uint32Array.from({ length: mesh.geometry.attributes.position.count }, () => count++);
    mesh.geometry.setAttribute("source", new T.BufferAttribute(ids, 1));
  });
  const reference = scene.clone();
  reference.traverse(mesh => { if (mesh instanceof T.Mesh) mesh.geometry = mesh.geometry.clone(); });
  const authored = rig(reference, id);
  const batched = rig(scene, id);
  expect(batchAircraft(batched)).toBeGreaterThan(0);
  const asset = id === "stormbird" ? "stormbird-hx40" : farAirframes[id];
  if (asset) {
    const file = Bun.file(new URL("../public/assets/" + asset + "-far.bin", import.meta.url));
    const model = await unpackFarModel(await file.arrayBuffer());
    const parts = new FarParts(batched.group, model);
    expect(parts.count).toBe(model.meshes.size);
    parts.dispose();
  }
  const expected = new Float64Array(count * 3), visits = new Int32Array(count);
  const vertex = new T.Vector3();
  const sample = (root: T.Group, reference: boolean) => {
    let worst = 0;
    root.traverseVisible(node => {
      if (!(node instanceof T.Mesh)) return;
      const { attributes: { position, source }, index } = node.geometry as T.BufferGeometry;
      if (!source || !index) return;
      for (let i = 0; i < position.count; i++) {
        const key = 3 * source.getX(i);
        vertex.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        if (reference) vertex.toArray(expected, key);
        else worst = Math.max(worst, Math.abs(vertex.x - expected[key]), Math.abs(vertex.y - expected[key + 1]), Math.abs(vertex.z - expected[key + 2]));
      }
      for (let i = 0; i < index.count; i++) visits[source.getX(index.getX(i))] += reference ? 1 : -1;
    });
    return worst;
  };
  for (const t of [0, 0.45, 1, 0.8]) {
    for (const model of [authored, batched]) {
      model.pose(t);
      model.interior?.setActive(t === 0.8);
      await model.interior?.loaded;
    }
    sample(authored.group, true);
    expect(sample(batched.group, false)).toBeLessThan(0.00001);
    expect(visits.findIndex(v => v !== 0)).toBe(-1);
  }
}), 30_000);

test("F-15C nozzle batches upload changing positions and normals and restore the authored parts on disposal", () => withPresentationDOM(async () => {
  const { scene } = await loadGeometryOnly(new URL("../public/assets/f15c-eagle.glb", import.meta.url));
  const effects = new F15CEffects(scene);
  const rig = effects.mechanisms.powerplant;
  const petals = rig.movingRoots.filter((node): node is T.Mesh => node instanceof T.Mesh && node.name.includes("_petal_"));
  const parent = petals[0].parent;
  rig.batchNozzles();
  expect(petals.every(mesh => !mesh.parent)).toBe(true);
  expect(scene.getObjectByName("Nozzle_exit_Left")).toBeInstanceOf(T.Mesh);
  const batch = scene.getObjectByName("Nozzle petals and linkages") as T.Mesh;
  const { position, normal } = batch.geometry.attributes;
  const original = position.array.slice();
  rig.apply(0.88, 0, 0);
  expect(position.version).toBeGreaterThan(0);
  expect(normal.version).toBeGreaterThan(0);
  expect(position.array).not.toEqual(original);
  rig.apply(0, 0, 0);
  expect(position.array).toEqual(original);
  effects.dispose();
  expect(batch.parent).toBeNull();
  expect(petals.every(mesh => mesh.parent === parent)).toBe(true);
}));

test("each store can still hide independently of the other stores and its mount", () => {
  const group = new T.Group(), scene = new T.Group(), paint = new T.MeshStandardMaterial();
  group.add(scene);
  const box = () => new T.Mesh(new T.BoxGeometry(), paint);
  const mount = box();
  mount.userData.hardpoint = { id: "left" };
  const stores = [new T.Group(), new T.Group()];
  for (const store of stores) {
    store.userData.weaponStore = true;
    store.add(box(), box());
  }
  scene.add(mount, ...stores, box(), box());
  batchAircraft({ id: "finch", group, wings: [], gear: new T.Group(), propeller: new T.Group(), controls: new Map(), cockpit: null, effects: null });
  expect(mount.parent).toBe(scene);
  stores[0].visible = false;
  expect(triangles(scene)).toHaveLength(5 * 12);
  stores[1].visible = false;
  expect(triangles(scene)).toHaveLength(3 * 12);
});
