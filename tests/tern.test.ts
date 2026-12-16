import { beforeAll, expect, test } from "bun:test";
import {
  AnimationMixer,
  Box3,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type AnimationClip,
  type Group,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { TernEffects } from "../src/aircraft/tern/effects";
import { isTernCues, order } from "../src/aircraft/tern/cues";
import { initialJetInput } from "../src/aircraft/jet-effects";
import { FlightPhysics } from "../src/flight/physics";
import { parseAircraftChoice } from "../src/app/flight-ui";
import { groundAt } from "../src/world/terrain";

let root: Group, clips: AnimationClip[];
const input = {
  ...initialJetInput(),
  gear: false,
  gearPosition: 0,
  controlsResolved: true,
};
beforeAll(async () => {
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({
      name: "headless-material",
      loadMaterial: async () => new MeshStandardMaterial(),
    }));
  const data = await Bun.file("public/assets/tern-27.glb").arrayBuffer();
  const gltf = await loader.parseAsync(data, "");
  root = gltf.scene;
  clips = gltf.animations;
});
function setup() {
  const scene = clone(root) as Group;
  scene.rotation.y = Math.PI;
  const fx = new TernEffects(scene, clips);
  const node = (key: string) => {
    const found = scene.getObjectByProperty("name", key);
    if (found) return found;
    let result: Object3D | undefined;
    scene.traverse((n) => {
      if (n.userData.control === key || n.userData.asset_id === key) result = n;
    });
    if (!result) throw new Error(key);
    return result;
  };
  return { fx, node, scene };
}
test("Tern loads in the fleet and its contact height matches the compressed flight model", () => {
  expect(parseAircraftChoice("tern")).toBe("tern");
  const { fx, scene, node } = setup();
  const p = new FlightPhysics();
  p.aircraftId = "tern";
  p.reset(false, false);
  fx.reset(false);
  const bottom = new Box3().setFromObject(scene, true).min.y;
  const ground = groundAt(p.position.x, p.position.z).height;
  expect(p.position.y + bottom).toBeCloseTo(ground, 3);
  const wheels = node("Nose • axle");
  expect(wheels.getWorldPosition(new Vector3()).z).toBeCloseTo(-3.938, 2);
  fx.update(0.05, input);
  expect(wheels.getWorldPosition(new Vector3()).y).toBeGreaterThan(-1);
  expect(fx.motion.gear).toBe(0);
});
test("solo actions preserve the flight pose, support overlap and reset every model", () => {
  const { fx, node } = setup();
  const positions = order.map((id) => node(id).position.clone());
  for (const [i, id] of order.entries()) {
    expect(fx.status.next).toBe(id);
    fx.play(false);
    fx.update(0.57, { ...input, roll: 0.45, pitch: -0.3, gearPosition: 0.37 });
    expect(node(id).position.z).toBeGreaterThan(positions[i].z + 0.5);
    expect(node(id + " / Glint").visible).toBe(true);
    expect(node("Airframe").position.length()).toBeCloseTo(0);
    expect(fx.motion.roll).toBe(0.45);
    expect(fx.motion.gear).toBe(0.37);
    expect(fx.status.remaining).toBe(3 - i);
    for (let j = i + 1; j < order.length; j++)
      expect(node(order[j]).position.distanceTo(positions[j])).toBeLessThan(
        0.0001,
      );
  }
  fx.update(3, input);
  for (const id of order) expect(node(id).scale.x).toBeLessThan(0.001);
  fx.play(false);
  expect(fx.status.remaining).toBe(4);
  for (const [i, id] of order.entries()) {
    expect(node(id).scale.x).toBeCloseTo(1);
    expect(node(id).position.distanceTo(positions[i])).toBeLessThan(0.0001);
    expect(node(id + " / Glint").visible).toBe(false);
  }
});
test("every combined pose matches the authored local keys while the game owns the airframe", () => {
  const { fx, node } = setup();
  const ref = clone(root);
  const mixer = new AnimationMixer(ref);
  mixer.clipAction(clips.find((c) => c.name === "Firing sequence")!).play();
  const checked: [Object3D, Object3D][] = [];
  ref.traverse((o) => {
    if (o.userData.asset_id || o.userData.control?.includes(" / "))
      checked.push([o, node(o.userData.control)]);
  });
  expect(checked).toHaveLength(20);
  fx.play(true);
  for (let frame = 0; frame < 240; frame++) {
    mixer.setTime(frame / 30);
    fx.motion.time = frame / 30;
    fx.update(0, input);
    for (const [a, b] of checked) {
      expect(a.position.distanceTo(b.position)).toBeLessThan(0.0001);
      expect(a.scale.distanceTo(b.scale)).toBeLessThan(0.0001);
      expect(Math.abs(a.quaternion.dot(b.quaternion))).toBeCloseTo(1, 3);
    }
  }
  fx.update(1, input);
  expect(fx.status.busy).toBeFalse();
  fx.reset(true);
  expect(fx.snapshot()).toHaveLength(0);
  expect(node("Airframe").scale.x).toBeCloseTo(1);
});
test("seeking saved cues uses absolute time without stale layers or invalid take names", () => {
  const { fx, node } = setup();
  fx.play(false);
  fx.update(0.56, input);
  const original = node("SBL-01").position.clone();
  const cues = JSON.parse(JSON.stringify(fx.snapshot()));
  expect(isTernCues(cues)).toBeTrue();
  expect(isTernCues([{ take: "not a clip", start: 0 }])).toBeFalse();
  expect(isTernCues([{ take: "sequence", start: NaN }])).toBeFalse();
  fx.reset(true);
  fx.update(6, input);
  fx.restore(cues);
  fx.motion.time = 0.56;
  fx.update(0, input);
  expect(node("SBL-01").position.distanceTo(original)).toBeLessThan(0.0001);
  fx.setReducedMotion(true);
  fx.update(0, input);
  expect(node("SBL-01 / Bloom").visible).toBeFalse();
  fx.restore([]);
  fx.update(0, input);
  expect(fx.status.remaining).toBe(4);
  expect(node("SBL-01 / Glint").visible).toBeFalse();
});
