import { expect, test } from "bun:test";
import { Box3, Group, Mesh, Object3D, Quaternion, Vector3 } from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { addAircraftStores } from "../src/aircraft/aircraft-stores";
import { combatAircraft } from "../src/aircraft/weapons/combat-loadouts";
import { missileModel, missileSize, type MissileId } from "../src/aircraft/weapons/missiles";
import { seekerOf, stores, type Hardpoint } from "../src/flight/combat/loadout";
import { CombatSimulation, type CombatTarget, type WeaponPose } from "../src/flight/combat/simulation";
import { captureCombat, ReplayCombat } from "../src/flight/combat/tape";
import { CombatVisuals } from "../src/flight/combat/visuals";
import { interceptors, Stormwatch } from "../src/flight/combat/stormwatch";
import { InterceptFlight } from "../src/flight/combat/stormwatch-flight";
import { FlightPhysics } from "../src/flight/physics";
import { validateReplay } from "../src/replay/replay-data";

const pose: WeaponPose = { position: new Vector3(0, 1000, 0), quaternion: new Quaternion(), velocity: new Vector3(0, 0, -150) };
const floor = () => -1000;
const drone = (range: number, off = 0, velocity = new Vector3()): CombatTarget => ({
  id: "drone", kind: "air", radius: 5, health: 3, respawn: 0, velocity,
  position: new Vector3(Math.sin(off) * range, 1000, -Math.cos(off) * range),
});
function rig(kinds: string[], targets: CombatTarget[]) {
  const points = kinds.map((store, i): Hardpoint => ({ id: `p${i}`, position: [i, -1, 0], loads: [store] }));
  return new CombatSimulation(points, points.map((p, i) => ({ hardpoint: p.id, store: kinds[i] })), targets);
}
function run(sim: CombatSimulation, seconds: number, each?: () => void) {
  const impacts = [];
  for (let i = 0; i < seconds * 60; i++) {
    for (const t of sim.targets) if (t.velocity) t.position.addScaledVector(t.velocity, 1 / 60);
    impacts.push(...sim.step(1 / 60, pose, floor));
    each?.();
  }
  return impacts;
}

test("the art is centred, points forward, keeps to its stated size and shares its geometry", () => {
  for (const id of Object.keys(missileSize) as MissileId[]) {
    const model = missileModel(id), box = new Box3().setFromObject(model), { length, radius } = missileSize[id];
    expect(Math.abs(box.min.z + length / 2)).toBeLessThan(0.02);
    expect(Math.abs(box.max.z - length / 2)).toBeLessThan(0.04);
    expect(box.max.x).toBeGreaterThan(radius);
    expect(box.max.x).toBeLessThan(0.3);
    let triangles = 0;
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const position = o.geometry.getAttribute("position");
      expect([...position.array].every(Number.isFinite)).toBe(true);
      triangles += (o.geometry.index?.count ?? position.count) / 3;
    });
    expect(triangles).toBeLessThan(6000);
    expect((missileModel(id).children[0] as Mesh).geometry).toBe((model.children[0] as Mesh).geometry);
  }
});

test("mixed rails arm Halcyon far out and Rime II close in, and fall back when one runs out", () => {
  const far = rig(["rime-2", "halcyon"], [drone(3000)]);
  run(far, 1.5);
  expect(far.armed).toBe("halcyon");
  expect(far.locked).toBe(true);
  const near = rig(["rime-2", "halcyon"], [drone(700)]);
  run(near, 0.8);
  expect(near.armed).toBe("rime-2");
  expect(near.locked).toBe(true);
  expect(near.trigger("missile", true, pose)).toBe(true);
  expect(near.stations.map((s) => s.remaining)).toEqual([0, 1]);
  run(near, 0.1);
  expect(near.armed).toBe("halcyon");
  // The original Rime cannot see this far.
  const old = rig(["air-to-air"], [drone(3000)]);
  run(old, 2);
  expect(old.lock).toBeNull();
});

test("Rime II locks further off the nose than the original and hits a crossing drone", () => {
  const off = (17 * Math.PI) / 180;
  const old = rig(["air-to-air"], [drone(800, off)]);
  run(old, 1.2);
  expect(old.lock).toBeNull();
  const sim = rig(["rime-2"], [drone(800, off, new Vector3(90, 0, 0))]);
  run(sim, 0.8);
  expect(sim.trigger("missile", true, pose)).toBe(true);
  const start = sim.projectiles[0].velocity.length();
  let top = 0;
  const impacts = run(sim, 6, () => { top = Math.max(top, sim.projectiles[0]?.velocity.length() ?? 0); });
  expect(top).toBeGreaterThan(start + 200);
  expect(impacts.some((impact) => impact.target === "drone" && impact.destroyed)).toBe(true);
});

test("a decoyed Halcyon finds its own target again, a decoyed Rime II does not", () => {
  const hit = (store: string) => {
    const sim = rig([store], [drone(2300, 0, new Vector3(60, 0, 0))]);
    run(sim, 1.5);
    expect(sim.trigger("missile", true, pose)).toBe(true);
    run(sim, 0.5);
    sim.projectiles[0].target = null;
    return run(sim, 12).some((impact) => impact.target === "drone");
  };
  expect(hit("halcyon")).toBe(true);
  expect(hit("rime-2")).toBe(false);
});

test("a motor burns out at the same moment and speed at 30 and 120 FPS", () => {
  const speeds = [30, 120].map((fps) => {
    const sim = rig(["rime-2"], [drone(900)]);
    run(sim, 0.8);
    sim.trigger("missile", true, pose);
    sim.targets[0].health = 0;
    sim.targets[0].respawn = Infinity;
    for (let i = 0; i < fps * 3; i++) sim.step(1 / fps, pose, floor);
    expect(sim.projectiles[0].coasting).toBe(true);
    return sim.projectiles[0].velocity.length();
  });
  expect(speeds[0]).toBeCloseTo(speeds[1], 3);
  expect(stores["rime-2"].motor!.burn).toBeLessThan(3);
  expect(seekerOf("air-to-air").turn).toBe(70);
});

for (const [id, file, expected] of [
  ["f15c", "f15c-eagle.glb", ["halcyon", "jolt", "rime-2"]],
  ["peregrine", "peregrine-hx27.glb", ["halcyon", "rime-2"]],
  ["stormbird", "stormbird-hx40.gltf", ["jolt"]],
] as const)
  test(`${id}: missiles in combat hang exactly where the parked ones do, and replay as the same round`, async () => {
    const { scene } = await loadGeometryOnly(new URL(`../public/assets/${file}`, import.meta.url));
    const aircraft = new Group();
    aircraft.add(scene);
    addAircraftStores(scene, id);
    aircraft.updateMatrixWorld(true);
    const parked: Object3D[] = [];
    aircraft.traverse((o) => { if (o.userData.weaponStore) parked.push(o); });
    const boxes = parked.map((o) => new Box3().setFromObject(o));
    const config = combatAircraft(id, aircraft)!;
    const carried = config.loadout.map((load) => load.store);
    expect([...new Set(carried.filter((store) => store !== "rocket"))].sort()).toEqual([...expected]);
    const sim = new CombatSimulation(config.hardpoints, config.loadout, [drone(id === "stormbird" ? 1500 : 700)]);
    const visuals = new CombatVisuals(sim, aircraft);
    aircraft.updateMatrixWorld(true);
    carried.forEach((store, i) => {
      if (store === "rocket") return;
      const mounted = new Box3().setFromObject(visuals.mounted.children[i]);
      expect(mounted.min.distanceTo(boxes[i].min) + mounted.max.distanceTo(boxes[i].max)).toBeLessThan(1e-4);
      expect(visuals.mounted.children[i].children[0].visible).toBe(true);
    });
    run(sim, 1.5);
    sim.trigger("missile", true, pose);
    run(sim, 0.2);
    visuals.update(1 / 60, []);
    const armed = sim.projectiles[0].store as MissileId;
    expect(visuals.group.getObjectByName(`Missile_${armed}`)).toBeDefined();
    const frame = captureCombat(sim, []);
    visuals.dispose();
    const replay = new ReplayCombat(id, aircraft, floor, () => false);
    replay.pose([{ t: 0, combat: frame }], 0, 600);
    expect(replay.visuals.group.getObjectByName(`Missile_${armed}`)).toBeDefined();
    if (id === "stormbird") {
      expect(armed).toBe("jolt");
      expect(replay.visuals.group.getObjectByName("Plume")?.visible).toBe(false);
      run(sim, 0.17);
      replay.pose([{ t: 0, combat: frame }, { t: 0.17, combat: captureCombat(sim, []) }], 0.17, 600);
      expect(replay.visuals.group.getObjectByName("Plume")?.visible).toBe(true);
      expect(replay.visuals.group.getObjectByName("SidePuff")?.visible).toBe(true);
      const legacy = captureCombat(sim, []);
      legacy.rounds = legacy.rounds.map(round => round.slice(0, 8));
      replay.pose([{ t: 0, combat: legacy }], 0.15, 600);
      expect(replay.visuals.group.getObjectByName("SidePuff")?.visible).toBe(false);
      expect(replay.visuals.group.getObjectByName("Plume")?.visible).toBe(true);
      const trail = replay.visuals.group.getObjectByName("Streak");
      expect(trail instanceof Mesh && trail.geometry.drawRange.count > 0).toBe(true);
    }
    replay.dispose();
    expect(parked.every((o) => o.visible)).toBe(true);
  });

test("Stormwatch can be cleared with the new pair, using both missiles", () => {
  const p = new FlightPhysics();
  p.aircraftId = "f15c";
  p.reset(true);
  const flight = new InterceptFlight(p);
  const sim = rig(["halcyon", "halcyon", "rime-2", "rime-2"], interceptors());
  const op = new Stormwatch(sim, p);
  const fired = new Set<string>();
  for (let i = 0; i < 180 * 60 && !op.outcome && !p.crashed; i++) {
    flight.step(p, 1 / 60, { pitch: 0, roll: 0, throttle: 0, yaw: 0, brake: false }, op.selected?.position, []);
    sim.step(1 / 60, p, () => 0);
    op.step(1 / 60, p, flight.pursuing);
    if (op.incoming) op.flare(p);
    if (sim.locked && !sim.projectiles.some((round) => round.assigned === sim.lock)) {
      if (sim.trigger("missile", true, p)) fired.add(sim.projectiles[sim.projectiles.length - 1].store!);
      sim.trigger("missile", false, p);
    }
  }
  expect(op.outcome).toBe("clear");
  expect([...fired].sort()).toEqual(["halcyon", "rime-2"]);
});

test("Jolt drops dark, sweeps continuously and hits a crossing drone at 30 and 120 FPS", () => {
  const fly = (fps: number) => {
    const sim = rig(["jolt"], [drone(3500, -0.32, new Vector3(140, 0, 0))]);
    run(sim, 0.6);
    expect(sim.trigger("missile", true, pose)).toBe(true);
    const round = sim.projectiles[0];
    expect(round.coasting).toBe(true);
    const path: Vector3[] = [];
    const kicks = new Set<number>();
    for (let frame = 1; frame <= 4 * fps; frame++) {
      const before = round.velocity.clone(), start = round.position.clone();
      sim.targets[0].position.addScaledVector(sim.targets[0].velocity!, 1 / fps);
      const impacts = sim.step(1 / fps, pose, floor);
      if (impacts.some(hit => hit.target === "drone" && hit.destroyed)) return path;
      expect(round.velocity.angleTo(before)).toBeLessThan(6.4 / fps);
      expect(Math.abs(round.velocity.length() - before.length())).toBeLessThan(3200 / fps);
      expect(round.position.distanceTo(start)).toBeLessThan(1901 / fps);
      if (frame === fps / 5) {
        expect(round.coasting).toBe(true);
        expect(round.position.y).toBeLessThan(999);
      }
      if (Math.abs(round.pulse ?? 0) > 0.5) kicks.add(Math.sign(round.pulse!));
      if (frame === fps) expect(kicks.size).toBe(2);
      if (frame % (fps / 30) === 0) path.push(round.position.clone());
    }
    throw new Error("Jolt missed the crossing drone");
  };
  const slow = fly(30), fast = fly(120);
  expect(slow.length).toBe(fast.length);
  expect(Math.max(...slow.map((point, i) => point.distanceTo(fast[i])))).toBeLessThan(5);
});

test("Jolt outruns every other missile after lighting", () => {
  const peak = (store: string) => {
    const sim = rig([store], [drone(1800)]);
    run(sim, 1.5);
    expect(sim.trigger("missile", true, pose)).toBe(true);
    sim.targets.length = 0;
    let speed = 0;
    run(sim, stores[store].lifetime, () => { speed = Math.max(speed, sim.projectiles[0]?.velocity.length() ?? 0); });
    return speed;
  };
  expect(peak("jolt")).toBeGreaterThan(Math.max(...["air-to-air", "rime-2", "halcyon"].map(peak)));
});

// Far enough for the Rime II to burn out in flight. The Jolt coasts and puffs at any range.
for (const store of Object.keys(stores))
  test(`a flight that fired a ${store} can be saved and read back`, () => {
    const { kind } = stores[store];
    const sim = rig([store], [drone(2000)]);
    const frames = [];
    let fired = false;
    for (let i = 0; i < 8 * 15; i++) {
      run(sim, 4 / 60);
      if (!fired && (kind === "rocket" || sim.locked)) fired = sim.trigger(kind, true, pose);
      frames.push({
        t: i / 15, worldTime: i / 15, p: [0, 1000, 0], q: [0, 0, 0, 1], surfaces: { pitch: 0, roll: 0, yaw: 0 },
        throttle: 1, speed: 150, propAngle: 0, propRpm: 0, suspension: 0, gearDamage: 0, ring: 0,
        gearVisible: false, propVisible: true, engineOut: false, night: false, wings: [], debris: [],
        combat: captureCombat(sim, []),
      });
    }
    expect(fired).toBe(true);
    const sizes = new Set(frames.flatMap(({ combat }) => combat.rounds.map((round) => round.length)));
    expect([...sizes].sort((a, b) => a - b)).toEqual(store === "jolt" ? [8, 9, 10] : store === "rime-2" ? [8, 9] : [8]);
    const replay = {
      schemaVersion: 1, id: "flight", name: "Combat", aircraft: "f15c", paint: 0, mission: "combat",
      createdAt: 1, updatedAt: 1, duration: frames[frames.length - 1].t, trimmed: false, frames,
    };
    expect(validateReplay(JSON.parse(JSON.stringify(replay)))).toBe(true);
    const { rounds } = frames.find(({ combat }) => combat.rounds.length)!.combat;
    const good = rounds[0];
    for (const bad of [good.slice(0, 7), [...good.slice(0, 8), 0, 0, 0], [...good.slice(0, 8), NaN]]) {
      rounds[0] = bad;
      expect(validateReplay(replay)).toBe(false);
    }
  });
