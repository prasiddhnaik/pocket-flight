import { afterAll, beforeAll, expect, test } from "bun:test";
import { InstancedMesh, Matrix4, Points, Raycaster, Texture, Vector3 } from "three";
import { crossedWire, hookTip } from "../src/flight/carrier-recovery";
import { sampleDeckMotion, sampleWire } from "../src/replay/replay-data";
import { noseWheelZ } from "../src/flight/airframe-contact";
import { FlightPhysics } from "../src/flight/physics";
import { ObstacleIndex } from "../src/flight/obstacle-index";
import { createNimitz, carrierObstacles } from "../src/world/nimitz";
import {
  bridge,
  catapult,
  deckOutline,
  deckWires,
  landingPoint,
  landingAngle,
  nimitz,
  onDeck,
  wireHeight,
} from "../src/world/nimitz-layout";
import {
  groundAt,
  groundHeight,
  maximumGroundHeight,
  rangeRunway,
  terrainHeight,
} from "../src/world/terrain";
import { setRangeHeights } from "../src/world/range-island";
import { clearScenery } from "../src/world/environment-assets";

const controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
const obstacles = new ObstacleIndex(carrierObstacles());
const launchZ = nimitz.z + catapult.z;

beforeAll(async () => {
  const grid = await Bun.file("public/assets/range/range-island-heights.bin").arrayBuffer();
  setRangeHeights(new Float32Array(grid));
});
afterAll(() => setRangeHeights(null));

test("deck mesh and wheel support share the CVN-68 silhouette above open water", () => {
  const { group } = createNimitz(new Texture());
  group.updateMatrixWorld(true);
  const deck = group.getObjectByName("CVN-68 flight deck")!;
  expect(Math.max(...deckOutline.map(([x]) => x)) - Math.min(...deckOutline.map(([x]) => x))).toBeCloseTo(
    nimitz.width,
  );
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (let dz = -171.5; dz < 173; dz += 6.25)
    for (let dx = -44.2; dx < 44; dx += 3.5) {
      const x = nimitz.x + dx,
        z = nimitz.z + dz;
      ray.ray.origin.set(x, 100, z);
      const hit = ray.intersectObject(deck, false)[0];
      expect(terrainHeight(x, z)).toBeLessThan(0);
      expect(onDeck(x, z)).toBe(Boolean(hit));
      const ground = groundAt(x, z);
      expect(ground.water).toBe(!hit);
      expect(ground.height).toBeCloseTo(hit?.point.y ?? 0, 4);
      expect(ground.runway).toBe(hit ? nimitz : undefined);
    }
  expect(maximumGroundHeight(nimitz.x - 1, nimitz.x + 1, launchZ - 1, launchZ + 1)).toBeGreaterThanOrEqual(
    nimitz.y,
  );
  expect(groundHeight(nimitz.x, nimitz.z - 167)).toBe(0);
  expect(
    obstacles.query(nimitz.x + bridge.x, nimitz.x + bridge.x, nimitz.z + bridge.z, nimitz.z + bridge.z)
      .length,
  ).toBeGreaterThan(0);
  clearScenery(group);
});

test("brakes hold full power, release starts the stroke and runway reset disconnects it", () => {
  const p = new FlightPhysics();
  p.aircraftId = "tomcat";
  p.reset(false, false, nimitz);
  for (let i = 0; i < 300; i++) p.step(1 / 60, { ...controls, brake: true, throttle: 1 }, obstacles);
  expect(p.carrierLaunch).toBe("held");
  expect(p.position.z).toBeCloseTo(launchZ, 4);
  expect(p.enginePower).toBeGreaterThan(0.95);
  expect(p.wheelContacts).toHaveLength(4);
  expect(p.wheelContacts.every((c) => c.runway === nimitz.name && !c.water)).toBe(true);
  p.step(1 / 60, controls, obstacles);
  expect(p.carrierLaunch).toBe("stroke");
  expect(p.deckMotion!.stroke).toBeGreaterThan(0);
  p.reset(false, false, rangeRunway);
  expect(p.carrierLaunch).toBeNull();
  expect(p.deckMotion).toBeUndefined();
  expect(groundAt(p.position.x, p.position.z).runway).toBe(rangeRunway);
});

for (const id of ["tomcat", "tern", "finch", "peregrine", "stormbird", "f15c"] as const) {
  for (const assisted of [true, false])
    test(`${id} clean ${assisted ? "assisted" : "manual"} carrier departure`, () => {
      const p = new FlightPhysics();
      p.aircraftId = id;
      p.beginnerAssist = assisted;
      p.reset(false, false, nimitz);
      const start = p.position.clone();
      let takeoffs = 0,
        releases = 0;
      for (let i = 0; i < 650; i++) {
        const before = p.carrierLaunch;
        const speed = p.velocity.length();
        const pitch = !assisted && before === "climb" && p.pitch < 0.1 ? 0.12 : 0;
        p.step(1 / 60, { ...controls, throttle: 1, pitch }, obstacles);
        if (before === "held") expect(p.position.z).toBeCloseTo(start.z, 2);
        if (before === "stroke") {
          expect(Math.abs(p.velocity.length() - speed)).toBeLessThan(1);
          expect(Math.abs(p.position.x - start.x)).toBeLessThan(0.1);
          if (p.carrierLaunch === "climb") {
            releases++;
            expect(p.deckMotion!.recovery).toBeGreaterThan(0);
            expect(start.z - p.position.z).toBeGreaterThanOrEqual(catapult.stroke);
            expect(start.z - p.position.z).toBeLessThan(catapult.stroke + 3);
            expect(p.airspeed).toBeGreaterThan(p.stallSpeed * 1.45);
          }
        }
        takeoffs += p.events.filter((e) => e.type === "takeoff").length;
      }
      expect(releases).toBe(1);
      expect(takeoffs).toBe(1);
      expect(p.carrierLaunch).toBeNull();
      expect(p.grounded).toBe(false);
      expect(p.crashed).toBe(false);
      expect(p.health).toBe(100);
      expect(p.position.z).toBeLessThan(nimitz.z - nimitz.length / 2 - 70);
      expect(p.position.y).toBeGreaterThan(start.y + 3);
    });
}

test("all nine parked jets share one lightweight F-14A mesh with wheels on the deck", () => {
  const { group } = createNimitz(new Texture());
  const parked: InstancedMesh[] = [];
  group.traverse((part) => {
    if (part instanceof InstancedMesh && part.name.startsWith("Parked ")) parked.push(part);
  });
  expect(parked).toHaveLength(1);
  const jets = parked[0];
  expect(jets.name).toBe("Parked F-14A Tomcat");
  expect(jets.count).toBe(9);
  expect(jets.geometry.index!.count / 3).toBeLessThan(3000);
  const bounds = jets.geometry.boundingBox!;
  expect(bounds.min.y).toBeCloseTo(0);
  expect(bounds.max.z - bounds.min.z).toBeCloseTo(19.1);
  expect(bounds.max.x - bounds.min.x).toBeCloseTo(11.1);
  const matrix = new Matrix4();
  for (let i = 0; i < jets.count; i++) {
    jets.getMatrixAt(i, matrix);
    for (const [x, z] of [
      [0, -5.48],
      [-2.51, 1.78],
      [2.51, 1.78],
    ]) {
      const wheel = new Vector3(x, 0, z).applyMatrix4(matrix).add(group.position);
      expect(groundAt(wheel.x, wheel.z).runway).toBe(nimitz);
      expect(wheel.y).toBeCloseTo(nimitz.y);
    }
  }
  clearScenery(group);
});

test("catapult animation follows the aircraft, folds away, then rewinds deterministically", () => {
  const { group, update } = createNimitz(new Texture());
  const start = new Vector3(nimitz.x + catapult.x, nimitz.y + 2, launchZ);
  const panel = group.getObjectByName("Jet blast deflector")!;
  const pistons = group.getObjectByName("Deflector pistons") as InstancedMesh;
  const shuttle = group.getObjectByName("Launch shuttle")!;
  const coupling = group.getObjectByName("Shuttle coupling")!;
  const trail = group.getObjectByName("Shuttle steam") as Points;
  const arm = group.getObjectByName("Arm 1")!;
  const motion = { axleZ: noseWheelZ("tomcat"), setup: 0, power: 0, stroke: 0, recovery: 0 };
  update(start, 0, motion);
  const home = shuttle.position.clone();
  const restingArm = arm.rotation.x;
  expect(panel.rotation.x).toBeCloseTo(0);
  expect(pistons.visible || coupling.visible || trail.visible).toBe(false);
  update(start, 0.8, { ...motion, setup: 0.8 });
  expect(panel.rotation.x).toBeLessThan(-0.1);
  expect(panel.rotation.x).toBeGreaterThan(-1);
  expect(pistons.visible && coupling.visible).toBe(true);
  const held = { ...motion, setup: 3, power: 1 };
  update(start, 2, { ...motion, setup: 2 });
  expect(arm.rotation.x).toBeCloseTo(0);
  update(start, 3, held);
  expect(arm.rotation.x).toBeLessThan(-1);
  expect(panel.rotation.x).toBeLessThan(-1);
  const heldVersion = pistons.instanceMatrix.version;
  expect(pistons.boundingSphere).not.toBeNull();
  update(start, 3.1, held);
  expect(pistons.instanceMatrix.version).toBe(heldVersion);
  const mid = start.clone().add(new Vector3(0, 0, -54));
  const shot = sampleDeckMotion(held, { ...held, stroke: 3 }, 0.5)!;
  expect(shot.stroke).toBeCloseTo(1.5);
  expect(held.stroke).toBe(0);
  expect(sampleDeckMotion(undefined, undefined, 0.5)).toBeUndefined();
  update(mid, 4.5, shot);
  const cloud = trail.geometry.attributes.position;
  const puff = new Vector3().fromBufferAttribute(cloud, 12);
  expect(trail.visible).toBe(true);
  expect(trail.geometry.drawRange.count).toBeGreaterThan(90);
  for (const id of ["tomcat", "tern", "finch", "f15c", "peregrine", "stormbird"] as const) {
    update(mid, 4.5, { ...shot, axleZ: noseWheelZ(id) });
    expect(mid.z + noseWheelZ(id) - (nimitz.z + shuttle.position.z)).toBeCloseTo(0.64);
  }
  const away = start.clone().add(new Vector3(0, 70, -360));
  const after = { ...shot, stroke: 2.4, recovery: 1 };
  update(away, 6.4, after);
  expect(trail.visible).toBe(true);
  expect(coupling.visible).toBe(false);
  expect(panel.rotation.x).toBeGreaterThan(-1);
  expect(shuttle.position.z).toBeCloseTo(home.z - catapult.stroke);
  update(away, 8.9, { ...after, recovery: 3.5 });
  expect(panel.rotation.x).toBeCloseTo(0);
  expect(shuttle.position.z).toBeGreaterThan(home.z - catapult.stroke);
  expect(shuttle.position.z).toBeLessThan(home.z);
  expect(trail.visible || pistons.visible).toBe(false);
  update(away, 10.3, { ...after, recovery: 4.9 });
  expect(shuttle.position.distanceTo(home)).toBeLessThan(0.001);
  update(mid, 4.5, shot);
  expect(new Vector3().fromBufferAttribute(cloud, 12)).toEqual(puff);
  expect(shuttle.position.z).toBeCloseTo(home.z - 54);
  update(mid, 4.5);
  expect(trail.visible || coupling.visible).toBe(false);
  expect(arm.rotation.x).toBeCloseTo(restingArm);
  clearScenery(group);
});

function practice(assist = true) {
  const p = new FlightPhysics();
  p.aircraftId = "tomcat";
  p.beginnerAssist = assist;
  p.setAutomaticConfiguration(assist);
  p.reset(true, false, nimitz);
  return p;
}

test("cable culling follows the hook and resets after release", () => {
  const { group, update } = createNimitz(new Texture());
  const cables = group.getObjectByName("Arresting cables") as InstancedMesh;
  const resting = cables.boundingSphere!.clone();
  const hook = new Vector3(4, 1, 8);
  expect(cables.frustumCulled).toBe(true);
  expect(resting.containsPoint(hook)).toBe(false);
  update(group.position, 1, undefined, { index: 1, x: hook.x, y: hook.y, z: hook.z });
  expect(cables.boundingSphere!.containsPoint(hook)).toBe(true);
  update(group.position, 2);
  expect(cables.boundingSphere).toEqual(resting);
  clearScenery(group);
});

test("all four cables have finite capture spans, including a crossing between frames", () => {
  const at = (distance: number, across = 0, height = 0.03) => {
    const { x, z } = landingPoint(distance, across);
    return new Vector3(nimitz.x + x, nimitz.y + height, nimitz.z + z);
  };
  for (const [i, d] of [44, 55, 66, 77].entries()) {
    expect(crossedWire(at(d - 2, 10), at(d + 1, 10))).toBe(i);
    expect(crossedWire(at(d - 1, -11), at(d + 1, -11))).toBe(i);
    expect(crossedWire(at(d + 1), at(d - 1))).toBe(-1);
    expect(crossedWire(at(d - 1, 12), at(d + 1, 12))).toBe(-1);
    expect(crossedWire(at(d - 1, 0, 2), at(d + 1, 0, 2))).toBe(-1);
  }
  expect(crossedWire(at(40), at(90))).toBe(0);
});

for (const assist of [true, false])
  test(`Tomcat lands on CVN-68 with assist ${assist ? "on" : "off"}, stops and releases`, () => {
    const p = practice(assist);
    expect(p.recovery.down).toBe(true);
    let touchdown = false,
      firstZ = 0,
      lastSpeed = Infinity;
    for (let i = 0; i < 810 && !p.recovery.stopped; i++) {
      p.step(1 / 60, controls, obstacles);
      if (p.events.some((e) => e.type === "landing" && e.runway === nimitz.name)) touchdown = true;
      if (!p.recovery.caught) continue;
      if (firstZ === 0) {
        firstZ = p.position.z;
        expect(p.velocity.length()).toBeGreaterThan(35);
        expect(p.toggleHook()).toBe(false);
      }
      const speed = Math.hypot(p.velocity.x, p.velocity.z);
      expect(speed).toBeLessThan(lastSpeed + 0.03);
      lastSpeed = speed;
      const tip = hookTip(p.position, p.quaternion, p.recovery.angle, p.suspension);
      expect(tip.y).toBeGreaterThanOrEqual(nimitz.y);
      expect(p.recovery.wire!.z + nimitz.z).toBeCloseTo(tip.z, 4);
    }
    expect(touchdown).toBe(true);
    expect(p.recovery.stopped).toBe(true);
    expect(p.crashed).toBe(false);
    expect(p.health).toBe(100);
    expect(firstZ - p.position.z).toBeGreaterThan(35);
    expect(firstZ - p.position.z).toBeLessThan(100);
    expect(p.position.z).toBeGreaterThan(nimitz.z);
    const stopped = p.position.clone();
    for (let i = 0; i < 90; i++) p.step(1 / 60, { ...controls, throttle: 1 }, obstacles);
    expect(p.position.distanceTo(stopped)).toBeLessThan(0.01);
    expect(p.toggleHook()).toBe(true);
    const released = p.recovery.cable()!;
    expect(p.recovery.caught).toBe(false);
    const onDeckAngle = p.recovery.angle;
    for (let i = 0; i < 12; i++) p.step(1 / 60, controls, obstacles);
    expect(p.recovery.angle).toBeLessThan(onDeckAngle);
    expect(p.recovery.cable()!.z).toBeCloseTo(released.z);
    for (let i = 0; i < 34; i++) p.step(1 / 60, controls, obstacles);
    const midway = p.recovery.cable()!;
    expect(midway.z).toBeGreaterThan(released.z);
    expect(midway.z).toBeLessThan(deckWires[midway.index].center.z);
    for (let i = 0; i < 55; i++) p.step(1 / 60, controls, obstacles);
    expect(p.recovery.angle).toBe(0);
    expect(p.recovery.cable()).toBeUndefined();
  });

test("a hook-up landing misses all wires, and a fresh launch clears the hook", () => {
  const p = practice();
  expect(p.toggleHook()).toBe(true);
  for (let i = 0; i < 600; i++) p.step(1 / 60, controls, obstacles);
  expect(p.recovery.caught).toBe(false);
  expect(p.grounded).toBe(true);
  expect(p.recovery.missed).toBe(true);
  expect(p.velocity.length()).toBeGreaterThan(35);
  p.reset(false, false, nimitz);
  expect(p.recovery.missed).toBe(false);
  expect(p.toggleHook()).toBe(false);
  expect(p.carrierLaunch).toBe("held");
  p.aircraftId = "finch";
  p.reset(true);
  expect(p.toggleHook()).toBe(false);
});

function touchdownAtWire(i: number, across = 0) {
  const p = practice();
  const start = landingPoint(44 + i * 11 + 1, across);
  p.position.set(nimitz.x + start.x, nimitz.y + 2.3, nimitz.z + start.z);
  p.pitch = p.roll = 0;
  p.yaw = landingAngle;
  p.velocity.set(-Math.sin(p.yaw) * 42, 0, -Math.cos(p.yaw) * 42);
  p.updateQuaternion();
  return p;
}

test("late touchdowns catch the first remaining wire, and only its two spans move", () => {
  const { group, update } = createNimitz(new Texture());
  const cables = group.getObjectByName("Arresting cables") as InstancedMesh;
  const end = (i: number) => {
    const m = new Matrix4();
    cables.getMatrixAt(i, m);
    return new Vector3(0, 1, 0).applyMatrix4(m);
  };
  for (const [i, wire] of deckWires.entries()) {
    const p = touchdownAtWire(i);
    for (let t = 0; t < 42; t++) p.step(1 / 60, controls, obstacles);
    const pose = p.recovery.cable()!;
    expect(pose.index).toBe(i);
    const half = sampleWire({ ...wire.center, index: i, y: wireHeight }, pose, 0.5)!;
    expect(half.z).toBeCloseTo((wire.center.z + pose.z) / 2);
    update(p.position, 2, undefined, half);
    const at = new Vector3(half.x, half.y, half.z);
    expect(end(i * 2).distanceTo(at)).toBeLessThan(0.001);
    expect(end(i * 2 + 1).distanceTo(at)).toBeLessThan(0.001);
    const other = (i + 1) % 4;
    expect(end(other * 2).z).toBeCloseTo(deckWires[other].center.z, 4);
    update(p.position, 0);
    expect(end(i * 2).z).toBeCloseTo(wire.center.z, 4);
  }
  clearScenery(group);
});

const taxiPower = { ...controls, throttle: 1 };

for (const assist of [true, false])
  test(`Tomcat taxis after arrest and launches again without resetting the flight (assist ${assist})`, () => {
    const p = practice(assist);
    const tick = (input = controls) => p.step(1 / 60, input, obstacles);
    for (let i = 0; i < 810 && !p.recovery.stopped; i++) tick();
    expect(p.recovery.stopped).toBe(true);
    const atRest = p.position.clone();
    const { flightTime, fuelKg, distance } = p;
    expect(p.toggleHook()).toBe(true);
    for (let i = 0; i < 90; i++) tick(taxiPower);
    expect(p.position.distanceTo(atRest)).toBeLessThan(0.01);
    expect(p.carrierTaxi).toBeUndefined();
    for (let i = 0; i < 300; i++) tick(taxiPower);
    expect(p.carrierTaxi!.speed).toBeGreaterThan(4);
    expect(p.deckMotion?.setup).toBe(0);
    expect(p.carrierLaunch).toBeNull();
    for (let i = 0; i < 42; i++) tick({ ...taxiPower, yaw: -1 });
    expect(p.gearSteering).toBeGreaterThan(0.9);
    for (let i = 0; i < 150; i++) tick({ ...controls, brake: true });
    expect(p.velocity.length()).toBeLessThan(0.05);
    expect(p.throttle).toBe(0);
    let maxSpeed = 0;
    for (let i = 0; i < 1650 && !p.carrierLaunch; i++) {
      const before = p.position.clone();
      tick(taxiPower);
      maxSpeed = Math.max(maxSpeed, p.velocity.length());
      expect(p.position.distanceTo(before)).toBeLessThan(0.13);
    }
    expect(maxSpeed).toBeLessThan(7.1);
    expect(p.carrierLaunch).toBe("held");
    expect(p.awaitingThrottleRelease).toBe(true);
    expect(p.position.z).toBeCloseTo(launchZ, 3);
    expect(p.position.x).toBeCloseTo(nimitz.x + catapult.x, 3);
    expect(p.deckMotion!.setup).toBeLessThan(0.02);
    expect(p.deckMotion!.stroke).toBe(0);
    expect(p.flightTime).toBeGreaterThan(flightTime + 15);
    expect(p.distance).toBeGreaterThan(distance + 90);
    expect(p.fuelKg).toBeLessThan(fuelKg);
    expect(p.recovery.wire).toBeUndefined();
    expect(p.recovery.angle).toBe(0);
    expect(p.toggleHook()).toBe(false);
    for (let i = 0; i < 240; i++) tick(taxiPower);
    expect(p.throttle).toBe(0);
    expect(p.carrierLaunch).toBe("held");
    expect(p.flapPosition).toBeCloseTo(0.65, 2);
    tick();
    expect(p.awaitingThrottleRelease).toBe(false);
    let launches = 0;
    for (let i = 0; i < 730; i++) {
      const pitch = !assist && p.carrierLaunch === "climb" && p.pitch < 0.1 ? 0.12 : 0;
      tick({ ...taxiPower, pitch });
      launches += p.events.filter((e) => e.type === "takeoff").length;
    }
    expect(launches).toBe(1);
    expect(p.health).toBe(100);
    expect(p.grounded).toBe(false);
    expect(p.position.y).toBeGreaterThan(atRest.y + 3);
    expect(p.deckMotion).toBeUndefined();
    expect(p.carrierLaunch).toBeNull();
  });

test("taxi guidance reaches the shuttle from every wire and does not need keyboard throttle", () => {
  for (const i of deckWires.keys()) {
    // Catch on both sides of the lane, including the old port parking conflict.
    const p = touchdownAtWire(i, i % 2 ? -10 : 10);
    for (let f = 0; f < 300 && !p.recovery.stopped; f++) p.step(1 / 60, controls, obstacles);
    expect(p.recovery.wire?.index).toBe(i);
    expect(p.toggleHook()).toBe(true);
    for (let f = 0; f < 96; f++) p.step(1 / 60, controls, obstacles);
    p.throttle = 1;
    for (let f = 0; f < 1800 && !p.carrierLaunch; f++) p.step(1 / 60, controls, obstacles);
    expect(p.carrierLaunch).toBe("held");
    expect(p.throttle).toBe(0);
    expect(p.awaitingThrottleRelease).toBe(false);
    expect(p.health).toBe(100);
  }
});

test("passing the shuttle off-axis, at speed or with the hook down cannot connect", () => {
  for (const mode of ["sideways", "offset", "hook", "fast", "airborne"]) {
    const p = practice();
    p.pitch = p.roll = 0;
    p.yaw = mode === "sideways" ? Math.PI / 2 : 0;
    p.grounded = mode !== "airborne";
    p.position.set(
      nimitz.x + catapult.x + (mode === "offset" ? 2 : 0),
      nimitz.y + (p.grounded ? 2.3 : 20),
      launchZ,
    );
    p.velocity.set(0, 0, mode === "fast" ? -50 : 0);
    if (mode !== "hook") {
      p.recovery.down = false;
      p.recovery.extension = 0;
    }
    p.step(1 / 60, controls, obstacles);
    expect(p.carrierLaunch).toBeNull();
    expect(p.deckMotion?.setup ?? 0).toBe(0);
    expect(p.deckMotion?.stroke ?? 0).toBe(0);
  }
});
