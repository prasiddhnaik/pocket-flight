import { beforeAll, expect, test } from "bun:test";
import {
  AnimationMixer,
  Box3,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector3,
  type AnimationClip,
  Group,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { TernEffects } from "../src/aircraft/tern/effects";
import { isTernCues, order } from "../src/aircraft/tern/cues";
import { combatAircraft, supportsCombat } from "../src/aircraft/weapons/combat-loadouts";
import { CombatSimulation } from "../src/flight/combat/simulation";
import { captureCombat, ReplayCombat } from "../src/flight/combat/tape";
import { CombatVisuals } from "../src/flight/combat/visuals";
import { initialJetInput } from "../src/aircraft/jet-effects";
import { FlightPhysics } from "../src/flight/physics";
import { aircraftAerodynamics } from "../src/flight/aerodynamics";
import { aircraftDesign } from "../src/aircraft/aircraft-design";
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
test("Tern sandbox uses the four authored pivots and restores the display after replay and rearm", () => {
  expect(supportsCombat("tern")).toBe(true);
  expect(combatAircraft("tern", new Group())).toBeNull();
  const { fx, scene, node } = setup();
  const jet = new Group();
  jet.add(scene);
  jet.position.set(-170, 350, 210);
  jet.rotation.set(0.12, -0.83, 0.41);
  const pose = { position: jet.position, quaternion: jet.quaternion, velocity: new Vector3() };
  const target = new Vector3(0, 0, -600).applyQuaternion(jet.quaternion).add(jet.position);
  const config = combatAircraft("tern", jet)!;
  expect(config.gun).toBeTruthy();
  const sim = new CombatSimulation(config.hardpoints, config.loadout, [
    { id: "drone", kind: "air", position: target, health: 3, radius: 6, respawn: 0 },
  ]);
  const live = new CombatVisuals(sim, jet);
  live.update(0, []);
  jet.updateMatrixWorld(true);
  const visible = (art: CombatVisuals) => art.mounted.children.filter((m) => m.visible).length;
  expect(visible(live)).toBe(4);
  expect(sim.ammunition("rocket")).toBe(2);
  expect(sim.ammunition("missile")).toBe(2);
  for (const id of order) {
    const rail = node(id);
    const body = rail.children.find((c) => c instanceof Mesh)!;
    const mount = live.mounted.getObjectByName("Combat_store_" + rail.name)!;
    const display = mount.children[0] as Mesh;
    expect(rail.visible).toBe(false);
    expect(display.geometry).toBe(body.geometry);
    expect(mount.getWorldPosition(new Vector3()).distanceTo(rail.getWorldPosition(new Vector3()))).toBeLessThan(0.001);
    const original = new Box3().setFromObject(body, true);
    const mounted = new Box3().setFromObject(display, true);
    expect(original.min.distanceTo(mounted.min)).toBeLessThan(0.001);
    expect(original.max.distanceTo(mounted.max)).toBeLessThan(0.001);
  }
  const frames = [{ t: 0, combat: captureCombat(sim, []) }];
  expect(sim.trigger("missile", true, pose)).toBe(false);
  sim.trigger("missile", false, pose);
  for (let i = 0; i < 65; i++) sim.step(1 / 60, pose, () => 0);
  for (const [kind, id] of [["rocket", "SBL-01"], ["missile", "RME-01"], ["rocket", "SBL-02"], ["missile", "RME-02"]] as const) {
    expect(sim.trigger(kind, true, pose)).toBe(true);
    sim.trigger(kind, false, pose);
    expect(sim.projectiles.at(-1)!.position.distanceTo(node(id).getWorldPosition(new Vector3()))).toBeLessThan(0.001);
    live.update(0, []);
    expect(visible(live)).toBe(4 - sim.projectiles.length);
    frames.push({ t: frames.length, combat: captureCombat(sim, []) });
  }
  const replay = new ReplayCombat("tern", jet, () => 0, () => false);
  live.show(false);
  replay.visuals.show(true);
  for (const time of [0, 4, 2, 0]) {
    replay.pose(frames, time, 800);
    expect(visible(replay.visuals)).toBe(4 - time);
    expect(order.every((key) => !node(key).visible)).toBe(true);
  }
  replay.dispose();
  live.show(true);
  sim.rearm();
  live.update(0, []);
  expect(visible(live)).toBe(4);
  live.dispose();
  expect(order.every((key) => node(key).visible)).toBe(true);
  fx.play(false);
  expect(fx.status.remaining).toBe(3);
  const rail = node("SBL-02");
  rail.userData.storeLoad = "invalid";
  expect(combatAircraft("tern", jet)).toBeNull();
  rail.userData.storeLoad = "sable";
  rail.removeFromParent();
  expect(combatAircraft("tern", jet)).toBeNull();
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
test("packed Tern preserves RME-02 world positions in both authored clips", () => {
  // Motion master samples at 30 Hz in GLB axes. Local positions alone cannot
  // catch rotation error in the Airframe parent. Include a visible sample
  // and the largest offsets, which occur after the fade.
  const scene = clone(root);
  const mixer = new AnimationMixer(scene);
  const part = scene.getObjectByName("Rime_RME-02")!;
  for (const [name, frame, reference] of [
    ["Fire RME-02", 57, new Vector3(-3.18351543, -0.47390042, 17.17056476)],
    ["Fire RME-02", 83, new Vector3(-3.68801343, 0.54623085, 60.67559238)],
    ["Firing sequence", 190, new Vector3(-3.73632473, 0.11992582, 60.6688264)],
  ] as const) {
    const action = mixer.clipAction(clips.find((c) => c.name === name)!).play();
    mixer.setTime(frame / 30);
    const actual = part.getWorldPosition(new Vector3());
    expect(actual.distanceTo(reference)).toBeLessThan(0.00001);
    action.stop();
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

test("rolling down the runway keeps all Tern tires upright and in contact", () => {
  const { fx, node, scene } = setup();
  fx.reset(false);
  const wheels = ["Nose", "Main.L", "Main.R"].map((leg) =>
    node(leg + " • axle"),
  );
  const start = wheels.map((w) => w.quaternion.clone());
  const input = {
    ...initialJetInput(),
    grounded: true,
    gearPosition: 1,
    groundSpeed: 22,
  };
  for (let i = 0; i < 160; i++) {
    fx.update(1 / 600, input);
    scene.updateMatrixWorld(true);
    for (const [index, wheel] of wheels.entries()) {
      const bounds = new Box3().setFromObject(wheel, true);
      expect(Math.abs(bounds.min.y + 2.444)).toBeLessThan(0.0025);
      const axis = new Vector3(0, 0, 1).applyQuaternion(
        wheel.getWorldQuaternion(new Quaternion()),
      );
      expect(axis.x).toBeGreaterThan(0.999);
      if (i === 12)
        expect(wheel.quaternion.angleTo(start[index])).toBeGreaterThan(0.9);
    }
  }
});

test("Tern nose tires follow the steering command without losing contact or carrying steering into the bay", () => {
  const { fx, scene, node } = setup();
  const nose = node("Nose • axle");
  const axis = (leg: Object3D) => new Vector3(0, 0, 1).transformDirection(leg.matrixWorld);
  fx.reset(false);
  const steer = (gearPosition: number, gearSteering: number) => {
    fx.update(1 / 60, { ...input, grounded: true, groundSpeed: 6, gearPosition, gearSteering });
    scene.updateMatrixWorld(true);
    return axis(nose);
  };
  for (const command of [-1, 1, 0.5, 0]) {
    const direction = steer(1, command);
    expect(direction.z).toBeCloseTo(-Math.sin(0.4 * command), 3);
    expect(Math.abs(direction.y)).toBeLessThan(0.001);
    expect(new Box3().setFromObject(nose, true).min.y).toBeCloseTo(-2.444, 2);
    for (const side of ["L", "R"])
      expect(axis(node("Main." + side + " • axle")).x).toBeCloseTo(1, 3);
  }
  for (const gear of [0.7, 0.25, 0]) {
    const straight = steer(gear, 0);
    expect(steer(gear, 1).distanceTo(straight)).toBeLessThan(0.0001);
  }
});

test("Tern struts absorb vertical travel and shadows follow each tire at rotation", () => {
  const { fx, node, scene } = setup();
  const plane = new Group();
  plane.add(scene, fx.wheels.contacts);
  fx.reset(false);
  for (const travel of [0, 0.038, 0.155, 0.09, 0]) {
    fx.setSuspension(travel);
    plane.position.y = 2.444 - travel;
    plane.updateMatrixWorld(true);
    fx.wheels.project(0);
    for (const leg of ["Nose", "Main.L", "Main.R"]) {
      const tire = new Box3().setFromObject(node(leg + " • axle"), true);
      expect(Math.abs(tire.min.y)).toBeLessThan(0.001);
    }
    const patches = fx.wheels.contacts.children;
    expect(patches).toHaveLength(4);
    for (const patch of patches) {
      expect(patch.visible).toBeTrue();
      expect(patch.getWorldPosition(new Vector3()).y).toBeCloseTo(0.003, 4);
    }
    expect(patches[0].position.x).toBeCloseTo(-0.15, 2);
    expect(patches[1].position.x).toBeCloseTo(0.15, 2);
    expect(patches[2].position.x).toBeLessThan(-1.3);
    expect(patches[3].position.x).toBeGreaterThan(1.3);
  }
  plane.rotation.x = 0.1;
  plane.position.y += 0.14;
  fx.wheels.project(0);
  expect(fx.wheels.contacts.children.map((o) => o.visible)).toEqual([
    false,
    false,
    true,
    true,
  ]);
  plane.position.y += 1;
  fx.wheels.project(0);
  expect(fx.wheels.contacts.children.every((o) => !o.visible)).toBeTrue();
  fx.wheels.project();
  expect(fx.wheels.contacts.visible).toBeFalse();
});

test("Wing view frames the aircraft between takes, including on portrait screens", () => {
  const { fx, scene } = setup();
  fx.reset(false);
  const camera = new PerspectiveCamera();
  const origin = new Vector3(),
    attitude = new Quaternion();
  for (const aspect of [2000 / 1160, 16 / 9, 4 / 3, 390 / 820]) {
    camera.aspect = aspect;
    const focus = fx.wingView(camera, origin, attitude, true);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    const frame = new Box3();
    scene.traverseVisible((o) => {
      if (!(o instanceof Mesh) || o.userData.control?.includes(" / ")) return;
      const points = o.geometry.attributes.position;
      const p = new Vector3();
      for (let i = 0; i < points.count; i++)
        frame.expandByPoint(
          p
            .fromBufferAttribute(points, i)
            .applyMatrix4(o.matrixWorld)
            .project(camera),
        );
    });
    expect(frame.min.x).toBeGreaterThan(-0.91);
    expect(frame.max.x).toBeLessThan(0.91);
    expect(frame.min.y).toBeGreaterThan(-0.79);
    expect(frame.max.y).toBeLessThan(0.79);
    expect(frame.max.x - frame.min.x).toBeGreaterThan(1.15);
  }
});
test("Tern departure closes the canopy and an air start is already latched", () => {
  const { fx, node } = setup();
  fx.reset(false);
  const canopy = node("Canopy");
  const open = canopy.quaternion.clone();
  fx.update(3.3, { ...initialJetInput(), grounded: true, throttle: 1 });
  expect(fx.motion.canopy).toBe(0);
  expect(open.angleTo(canopy.quaternion)).toBeGreaterThan(0.3);
  const closed = canopy.quaternion.clone();
  fx.reset(true);
  expect(closed.angleTo(canopy.quaternion)).toBeLessThan(0.001);
});

test("Tern torque links stay pinned through suspension movement and gear cycling", () => {
  const { fx, node } = setup();
  fx.reset(false);
  for (const gear of [1, 0.8, 0.48, 0.17, 0, 0.34, 0.7, 1]) {
    fx.update(0, { ...input, gearPosition: gear });
    for (const travel of gear === 1 ? [0, 0.05, 0.1, 0.155, 0.08, 0] : [0]) {
      fx.setSuspension(travel);
      for (const leg of ["Nose", "Main.L", "Main.R"]) {
        const upper = node(leg + " • upper link"),
          lower = node(leg + " • lower link");
        const { span, reach } = upper.userData;
        const offset = Math.sqrt(reach ** 2 - (span / 2) ** 2);
        const top = upper.localToWorld(new Vector3(0, offset, -span / 2));
        const bottom = lower.localToWorld(new Vector3(0, offset, span / 2));
        expect(top.distanceTo(bottom)).toBeLessThan(0.0002);
        expect(upper.rotation.x).toBeCloseTo(-lower.rotation.x);
        if (travel > 0) expect(upper.rotation.x).toBeGreaterThan(0.1);
        expect(node(leg + " • swing").visible).toBe(gear > 0);
      }
    }
  }
  expect(node("Door Main • forward.L").visible).toBeTrue();
});

test("the Tern plume draws in front of the nozzle rim when viewed across it", () => {
  const { scene, fx } = setup();
  const plane = new Group().add(scene, fx.exhaust);
  plane.position.set(230, 650, -975);
  plane.rotation.set(0.3, -1.2, 0.85);
  for (let n = 0; n < 60; n++)
    fx.update(1 / 60, { ...input, throttle: 1, burner: true, powerResolved: true });
  plane.updateMatrixWorld(true);
  const plume = fx.exhaust.children.find((o) => o instanceof Mesh)!;
  // Trace rays through the hot centreline just aft of the GLB's 8.098 m lip.
  // The volume's depth sample must not lie behind the emitting gas, or the
  // metal rim will occlude the flame even when it is in front of the rim.
  for (const [x, y, z] of [[4, 1.6, 15], [-5, -2, 16], [0, 4.5, 28], [11, 0.25, 10.4]]) {
    const eye = plane.localToWorld(new Vector3(x, y, z));
    const gas = plane.localToWorld(new Vector3(0, -0.026, 8.95));
    const ray = new Raycaster(eye, gas.clone().sub(eye).normalize());
    const [sample] = ray.intersectObject(plume);
    expect(sample.distance).toBeLessThan(eye.distanceTo(gas));
  }
});

test("Tern ignition tracks the flight engine's 88 to 100 percent power band", () => {
  const { fx } = setup();
  for (const fps of [30, 60, 120]) {
    fx.reset(true);
    for (const throttle of [0.88, 0.94, 1, 0.75]) {
      for (let n = 0; n < fps / 2; n++)
        fx.update(1 / fps, { ...input, throttle, burner: true, powerResolved: true });
      expect(fx.motion.rpm).toBeCloseTo(throttle, 5);
      expect(fx.motion.burner).toBeCloseTo(throttle === 1 ? 1 : throttle === 0.94 ? 0.5 : 0, 2);
    }
    expect(fx.exhaust.children.find((o) => o instanceof Mesh)?.visible).toBeFalse();
  }
});

test("the single afterburner sits in the nozzle, follows the throttle and goes out", () => {
  const { fx, node, scene } = setup();
  const plane = new Group().add(scene, fx.exhaust);
  const plumes = fx.exhaust.children.filter((o) => o instanceof Mesh);
  expect(plumes).toHaveLength(1);
  const [plume] = plumes;
  const fly = (throttle: number, seconds: number, damage = 0) => {
    for (let i = 0; i < seconds * 60; i++)
      fx.update(1 / 60, { ...input, throttle, burner: throttle > 0.9, damage });
  };
  expect(plume.visible).toBeFalse();
  fly(0.85, 8);
  expect(plume.visible).toBeFalse();
  fly(1, 0.3);
  const partial = plume.scale.z;
  expect(plume.visible).toBeTrue();
  fly(1, 8);
  expect(plume.scale.z).toBeGreaterThan(partial);
  // The flame starts just inside the lip, extends aft and stays in the open petals.
  plane.position.set(40, 300, -90);
  plane.rotation.set(0.2, 0.7, -0.4);
  plane.updateMatrixWorld(true);
  const aperture = node("Exhaust • aperture");
  const lip = plane.worldToLocal(aperture.getWorldPosition(new Vector3()));
  const start = plane.worldToLocal(plume.localToWorld(new Vector3()));
  const end = plane.worldToLocal(plume.localToWorld(new Vector3(0, 0, 1)));
  expect(Math.hypot(start.x - lip.x, start.y - lip.y)).toBeLessThan(0.001);
  expect(lip.z - start.z).toBeGreaterThan(0);
  expect(lip.z - start.z).toBeLessThan(0.4);
  expect(end.z).toBeGreaterThan(lip.z + 4);
  expect(aperture.scale.x).toBeGreaterThan(1.13);
  expect(plume.scale.x / aperture.scale.x).toBeGreaterThan(0.5);
  expect(plume.scale.x / aperture.scale.x).toBeLessThan(0.63);
  // Replays restore a pose with no elapsed time.
  const lit = { ...fx.motion };
  fly(0.5, 3);
  expect(plume.visible).toBeFalse();
  Object.assign(fx.motion, lit);
  fx.update(0, input);
  expect(plume.visible).toBeTrue();
  fly(0, 3);
  expect(plume.visible).toBeFalse();
  fly(1, 9, 1);
  expect(plume.visible).toBeFalse();
  Object.assign(fx.motion, lit);
  fx.reset(true);
  expect(plume.visible).toBeFalse();
  // The airshow clones the model root and draws its own exhaust.
  expect(scene.getObjectById(plume.id)).toBeUndefined();
});

test("Tern control surfaces deflect the way the jet turns, within the authored flap travel", () => {
  const { fx, node, scene } = setup();
  // Find the rearmost vertex, then see where a deflection takes it.
  const trailing = (key: string, change: Partial<typeof input>) => {
    const vertices = () => {
      scene.updateMatrixWorld(true);
      const points: Vector3[] = [];
      node(key).traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const p = o.geometry.attributes.position;
        for (let i = 0; i < p.count; i++)
          points.push(new Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
      });
      return points;
    };
    fx.update(0.001, input);
    const rest = vertices();
    const aft = rest.reduce((best, p, i) => (p.z > rest[best].z ? i : best), 0);
    fx.update(0.001, { ...input, ...change });
    return vertices()[aft].sub(rest[aft]);
  };
  for (const side of ["L", "R"]) {
    expect(trailing("Rudder." + side, { yaw: 1 }).x).toBeGreaterThan(0.1);
    expect(trailing("Tailplane." + side, { pitch: 1 }).y).toBeGreaterThan(0.1);
    const roll = trailing("Aileron." + side, { roll: 1 }).y;
    expect(side === "L" ? -roll : roll).toBeGreaterThan(0.1);
    fx.update(0.001, input);
    const flap = node("Flap." + side), rest = flap.quaternion.clone();
    fx.update(0.001, { ...input, flaps: 1 });
    expect((flap.quaternion.angleTo(rest) * 180) / Math.PI).toBeCloseTo(22, 1);
  }
});

test("Tern shares Peregrine aerodynamics, and other jets keep their own", () => {
  const moment = (id: "tern" | "peregrine" | "f15c", alpha: number) =>
    aircraftAerodynamics(
      aircraftDesign(id),
      new Vector3(0, -100 * Math.sin(alpha), -100 * Math.cos(alpha)),
      new Vector3(),
      new Quaternion(),
      400,
      aircraftDesign(id).nominal.cg,
      new Vector3(0.6, 0, 0),
    ).moment.toArray();
  for (const alpha of [-0.05, 0.05, 0.2, 0.4])
    expect(moment("tern", alpha)).toEqual(moment("peregrine", alpha));
  expect(moment("f15c", 0.05)).not.toEqual(moment("peregrine", 0.05));
});

test("Tern holds its nose down until rotation speed, like the other jets", () => {
  for (const id of ["tern", "peregrine"] as const) {
    const p = new FlightPhysics();
    p.aircraftId = id;
    p.beginnerAssist = false;
    p.reset(false);
    const roll = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brake: false };
    const knots = () => p.airspeed * 1.943844;
    while (knots() < p.profile.rotationKnots - 2 && p.flightTime < 15) {
      p.step(1 / 60, roll);
      expect(Math.abs(p.pitch)).toBeLessThan(0.0175);
    }
    expect(knots()).toBeGreaterThan(p.profile.rotationKnots - 3);
    while (p.grounded && p.flightTime < 15)
      p.step(1 / 60, { ...roll, pitch: p.pitch < 0.14 ? 0.3 : 0 });
    expect(p.grounded).toBeFalse();
    expect(p.health).toBe(100);
  }
});
