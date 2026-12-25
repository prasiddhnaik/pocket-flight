import { expect, test } from "bun:test";
import {
  Group,
  Mesh,
  BoxGeometry,
  Vector3,
  Box3,
  PerspectiveCamera,
} from "three";
import { sortieSnapshot } from "../src/flight/game-snapshot";
import { FlightPhysics } from "../src/flight/physics";
import { CombatSimulation } from "../src/flight/combat/simulation";
import { InterceptFlight } from "../src/flight/combat/stormwatch-flight";
import {
  interceptors,
  MANUAL_BONUS,
  Stormwatch,
  TOTAL_BANDITS,
} from "../src/flight/combat/stormwatch";
import { rangeLayout } from "../src/world/range-island";
import { isFighter } from "../src/aircraft/weapons/combat-loadouts";
import { captureCombat, ReplayCombat } from "../src/flight/combat/tape";

const dt = 1 / 60;
function setup() {
  const p = new FlightPhysics();
  p.aircraftId = "tern";
  p.reset(true);
  const flight = new InterceptFlight(p);
  const points = [-1, 1].map((x) => ({
    id: String(x),
    position: [x, 0, 0] as [number, number, number],
    loads: ["air-to-air"],
  }));
  const sim = new CombatSimulation(
    points,
    points.map((t) => ({ hardpoint: t.id, store: "air-to-air" })),
    interceptors(),
  );
  const op = new Stormwatch(sim, p);
  function step(pursue = true, roll = 0, pitch = 0) {
    flight.step(
      p,
      dt,
      { pitch, roll, throttle: 0, yaw: 0, brake: false },
      pursue ? op.selected?.position : undefined,
      [],
    );
    sim.step(dt, p, () => 0);
    op.step(dt, p, flight.pursuing);
  }
  return { p, flight, sim, op, step };
}

test("Stormwatch can be won with pursuit and six individual lock releases, including a reload", () => {
  const { p, sim, op, step } = setup();
  const waves = new Set<number>();
  let launches = 0,
    reloading = false;
  for (let i = 0; i < 180 / dt && !op.outcome && !p.crashed; i++) {
    waves.add(op.wave);
    step();
    if (op.incoming) op.flare(p);
    if (op.reload > 0) reloading = true;
    if (sim.locked && !sim.projectiles.some((r) => r.target === sim.lock)) {
      if (sim.trigger("missile", true, p)) launches++;
      sim.trigger("missile", false, p);
    }
  }
  expect(p.crashed).toBe(false);
  expect(op.outcome).toBe("clear");
  expect([...waves]).toEqual([1, 2, 3]);
  expect(sim.destroyed).toBe(TOTAL_BANDITS);
  expect(launches).toBeGreaterThanOrEqual(6);
  expect(op.manualWaves).toBe(0);
  expect(reloading).toBe(true);
  expect(op.score).toBeGreaterThan(4000);
  const score = op.score;
  op.step(dt, p);
  expect(op.score).toBe(score);
});

test("incoming warnings, defensive cooldown and hostile damage are independent of the sandbox", () => {
  const { p, op, step } = setup();
  expect(op.flare(p)).toBe(false);
  for (let i = 0; i < 1200 && !op.incoming; i++) step(false);
  expect(op.incoming).not.toBeNull();
  expect(op.flare(p)).toBe(true);
  step(false);
  expect(op.sim.extras.length).toBe(4);
  expect(op.flare(p)).toBe(false);
  expect(op.hull).toBe(100);
  expect(op.dodged).toBe(1);
  for (let i = 0; i < 180 / dt && !op.outcome; i++) step(false);
  expect(op.outcome).toBe("lost");
  expect(op.hull).toBe(0);
});

test("radar shows live contacts and the warning includes vertical separation", () => {
  const { p, flight, op, step } = setup();
  const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 15000);
  const read = () => {
    camera.position.copy(p.position);
    camera.quaternion.copy(p.quaternion);
    camera.updateMatrixWorld();
    return sortieSnapshot(op, flight, p, camera);
  };
  const start = read();
  expect(start.contacts.map((c) => c.kind)).toEqual(["drone"]);
  expect(start.arrow?.visible).toBe(true);
  for (let i = 0; i < 600 && !op.incoming; i++) step(false);
  expect(op.incoming).not.toBeNull();
  op.incoming!.position.copy(p.position).add(new Vector3(0, 300, -400));
  const threat = read().contacts.find((c) => c.kind === "missile");
  expect(threat?.distance).toBeCloseTo(500);
  expect(op.flare(p)).toBe(true);
  expect(read().contacts).toHaveLength(1);
  expect(read().cooldown).toBeGreaterThan(0);
});

test("pursuit respects the selected contact, resets acquisition on cycle and cannot revive a kill", () => {
  const { op, p, step, sim } = setup();
  const first = op.selected!;
  sim.damage(first.id, 3, first.position);
  for (let i = 0; i < 260; i++) step();
  expect(op.wave).toBe(2);
  const second = op.selected!;
  op.cycle();
  expect(op.selected!.id).not.toBe(second.id);
  expect(sim.lock).toBeNull();
  expect(sim.lockTime).toBe(0);
  for (let i = 0; i < 210; i++) step();
  expect(sim.lock).toBe(op.selected!.id);
  expect(sim.locked).toBe(true);
  // The drones cross and the selected one leaves the seeker cone, then
  // pursuit brings the same drone back into view.
  for (let i = 210; i < 360; i++) step();
  expect(sim.lock).toBeNull();
  expect(op.selected!.id).toBe("SHRIKE");
  for (let i = 360; i < 750; i++) step();
  expect(sim.locked).toBe(true);
  expect(sim.lock).toBe(op.selected!.id);
  expect(first.health).toBe(0);
  op.step(180, p);
  expect(op.outcome).toBe("timeout");
});

test("manual bonuses reset by wave and Osprey uses its one defensive burst on a long shot", () => {
  const { p, sim, op, step } = setup();
  const clear = () => {
    for (const t of sim.targets) if (t.health) sim.damage(t.id, 3, t.position);
    step(false);
  };
  clear();
  expect(op.manualWaves).toBe(1);
  expect(op.score).toBe(600 + MANUAL_BONUS);
  for (let i = 0; i < 220; i++) step(false);
  step();
  clear();
  expect(op.manualWaves).toBe(1);
  for (let i = 0; i < 220; i++) step(false);
  expect(op.wave).toBe(3);
  op.cycle();
  op.cycle();
  expect(op.selected?.id).toBe("OSPREY");
  for (let i = 0; i < 180 && !sim.locked; i++) step();
  expect(sim.trigger("missile", true, p)).toBe(true);
  const first = sim.projectiles[0];
  sim.trigger("missile", false, p);
  for (let i = 0; i < 150 && !sim.extras.some((r) => r.id <= -6); i++) step();
  expect(first.target).toBeNull();
  expect(sim.extras.filter((r) => r.id <= -6)).toHaveLength(4);
  expect(op.selected?.id).toBe("OSPREY");
  expect(sim.locked).toBe(false);
  for (let i = 0; i < 1100 && !sim.locked; i++) step();
  expect(sim.trigger("missile", true, p)).toBe(true);
  for (let i = 0; i < 125; i++) step();
  expect(sim.extras.filter((r) => r.id <= -6)).toHaveLength(0);
});

test("the speed brake tightens a pursuit turn without losing the selected contact", () => {
  const run = (brake: boolean) => {
    const { p, flight, op } = setup();
    const target = op.selected!;
    target.position.copy(p.position).add(new Vector3(1500, 0, 0));
    for (let i = 0; i < 60; i++)
      flight.step(
        p,
        dt,
        { pitch: 0, roll: 0, throttle: 0, yaw: 0, brake },
        target.position,
        [],
      );
    expect(flight.pursuing).toBe(true);
    expect(op.selected).toBe(target);
    return p;
  };
  const fast = run(false),
    tight = run(true);
  expect(tight.airspeed).toBeLessThan(fast.airspeed);
  expect(Math.abs(tight.yaw)).toBeGreaterThan(Math.abs(fast.yaw));
  expect(tight.airbrakePosition).toBeGreaterThan(0.9);
});

test("arcade banking, return guidance and collision leave normal flight settings intact", () => {
  const { p, flight, step } = setup();
  expect(isFighter("tern")).toBe(true);
  expect(isFighter("finch-attack")).toBe(false);
  p.beginnerAssist = false;
  for (let i = 0; i < 60; i++) step(false, 1);
  expect(p.yaw).toBeLessThan(-0.25);
  expect(p.roll).toBeLessThan(-1);
  p.position.x = rangeLayout.centre.x + 5000;
  step(false);
  expect(flight.returning).toBe(true);
  p.position.set(3600, 8, -4700);
  p.pitch = -0.65;
  for (let i = 0; i < 45 && !p.crashed; i++) step(false, 0, -1);
  expect(p.crashed).toBe(true);
  p.reset(false);
  expect(p.beginnerAssist).toBe(false);
  expect(p.grounded).toBe(true);
});

test("a saved intercept can rewind across a drone kill and play incoming missile trails", () => {
  const { p, op, sim, step } = setup();
  const jet = new Group();
  for (const side of [-1, 1]) {
    const store = new Mesh(new BoxGeometry(0.3, 0.3, 1));
    store.userData.weaponStore = true;
    store.position.x = side;
    jet.add(store);
  }
  for (let i = 0; i < 1100 && !op.incoming; i++) step(false);
  const tape = () => captureCombat(sim, [], true);
  const first = tape(),
    target = op.selected!;
  expect(first.rounds.some((r) => r[0] === -1)).toBe(true);
  sim.damage(target.id, 3, p.position);
  step(false);
  const frames = [
    { t: 0, combat: first },
    { t: dt, combat: tape() },
  ];
  const replay = new ReplayCombat(
    "peregrine",
    jet,
    () => 0,
    () => false,
    undefined,
    true,
  );
  const model = replay.visuals.group.getObjectByName("Combat_" + target.id)!;
  expect(model).toBeInstanceOf(Mesh);
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  expect(size.x).toBeCloseTo(19.3, 1);
  expect(size.z).toBeGreaterThan(14);
  expect(size.y).toBeLessThan(4);
  const geometry = (model as Mesh).geometry;
  for (const name of ["position", "normal", "color"]) {
    const attr = geometry.getAttribute(name);
    expect(attr.count).toBeGreaterThan(60);
    expect(attr.array.every(Number.isFinite)).toBe(true);
  }
  replay.pose(frames, dt, 800);
  expect(model.visible).toBe(false);
  replay.pose(frames, 0, 800);
  expect(model.visible).toBe(true);
  expect(
    model.position.distanceTo(new Vector3().fromArray(first.tracks![0])),
  ).toBeLessThan(0.01);
  replay.dispose();
});
