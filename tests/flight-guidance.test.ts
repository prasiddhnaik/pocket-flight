import { expect, test } from "bun:test";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { readControls } from "../src/flight/game-input";
import { approachGuidance, flightHint, flightPathMarker, navigationData, objectiveText, routeTarget, screenTarget } from "../src/flight/game-snapshot";
import { carrierMission, freeFlight, missions, returnToIslands } from "../src/flight/missions";
import { FlightPhysics } from "../src/flight/physics";
import { GLIDE, runwayAimPoint, setupRunwayApproach, wheelHeight } from "../src/flight/runway-approach";
import { groundHeight, rangeRunway, runways } from "../src/world/terrain";

const final = missions.find(m => m.id === "approach")!;
const short = missions.find(m => m.id === "short")!;
const palm = runways[0];

test("Tern range guidance switches from flight to service to a fresh takeoff", () => {
  const p = new FlightPhysics();
  p.aircraftId = "tern";
  p.reset(false, false, rangeRunway);
  const cue = (canRearm: boolean) => objectiveText({
    mission: carrierMission, mode: "playing", physics: p, ringIndex: 0,
    hasGun: true, airborne: true, canRearm,
  });
  p.grounded = false;
  expect(cue(true)).toContain("L missile after lock");
  p.grounded = true;
  expect(cue(true)).toContain("Hold B");
  expect(cue(false)).toContain(`${p.profile.rotationKnots} knots`);
  p.throttle = 1;
  expect(cue(true)).toContain("Throttle up");
  p.throttle = 0;
  p.position.x -= 100;
  expect(cue(true)).toContain("Return to the runway");
});

test("X reduces keyboard axes without weakening brakes, throttle or analog controls", () => {
  const keys = new Set(["KeyS", "ArrowLeft", "KeyE", "KeyB", "ShiftLeft"]);
  const touch = {pitch: 0.3, roll: 0, yaw: 0};
  expect(readControls(keys, touch)).toEqual({pitch: 1, roll: -1, yaw: 1, brake: true, throttle: 1});
  keys.add("KeyX");
  expect(readControls(keys, touch)).toEqual({pitch: 0.55, roll: -0.25, yaw: 0.25, brake: true, throttle: 1});
});

test("wind is from the west while ground track is north, with no false bearings at rest", () => {
  const wind = new Vector3(5, 1, 0), velocity = new Vector3(0, -2, -20);
  const nav = navigationData({wind, velocity});
  expect(nav.windFrom).toBe(270);
  expect(nav.track).toBe(0);
  expect(nav.groundSpeed).toBeCloseTo(38.88, 2);
  expect(navigationData({wind: new Vector3(), velocity: new Vector3()})).toMatchObject({track: null, windFrom: null});
});

test("flight path follows world velocity independent of eye position and hides behind the pilot", () => {
  const camera = new PerspectiveCamera(90, 2, 0.1, 1000);
  const velocity = new Vector3(2, -1, -10);
  const marker = flightPathMarker(velocity, camera)!;
  expect(marker.x).toBeCloseTo(0.1);
  expect(marker.y).toBeCloseTo(-0.1);
  camera.position.set(35, 89, -211);
  camera.updateMatrixWorld();
  expect(flightPathMarker(velocity, camera)).toEqual(marker);
  camera.rotation.y = Math.PI;
  camera.updateMatrixWorld();
  expect(flightPathMarker(velocity, camera)).toBeNull();
});

test("offscreen route arrows keep left and right at and behind the camera plane", () => {
  const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 100);
  for (const x of [-5, 5]) for (const z of [0, 10]) {
    const target = screenTarget(new Vector3(x, 0, z), camera, camera.position)!;
    expect(target.visible).toBe(false);
    expect(target.x).toBeCloseTo(Math.sign(x) * 0.86);
    expect(target.angle).toBeCloseTo(Math.sign(x) * 90);
  }
  expect(screenTarget(new Vector3(0, 0, -5), camera, camera.position)).toMatchObject({visible: true, x: 0, y: 0});
});

test("mission guidance follows checkpoints, then the runway, and leaves free flight alone", () => {
  const first = missions[0];
  expect(routeTarget(first, 0)).toBe(first.rings[0]);
  expect(routeTarget(first, first.rings.length)).toEqual(runwayAimPoint(palm));
  expect(freeFlight.id).toBe("free");
  expect(routeTarget(freeFlight, 0)).toBeNull();
  const p = new FlightPhysics();
  p.reset(true);
  setupRunwayApproach(p, palm);
  expect(approachGuidance(p, first, 0)).toBeNull();
  expect(approachGuidance(p, first, first.rings.length)?.whiteLights).toBe(2);
  p.engineOut = p.stall = true;
  expect(approachGuidance(p, final, 0)).toBeNull();
  expect(flightHint(p)).toContain("Lower the nose");
  expect(flightHint(p)).not.toContain("power");
});

for (const [mission, r] of [[final, palm], [short, runways[1]]] as const) {
  test(`${r.name} glide lights, lateral correction, gear check and flare use runway coordinates`, () => {
    const p = new FlightPhysics();
    p.aircraftId = "f15c";
    p.reset(true, r.short);
    setupRunwayApproach(p, r);
    const cue = () => approachGuidance(p, mission, 0);
    expect(cue()).toEqual({whiteLights: 2, correction: "CENTERED", flare: false, brakeEarly: false, gearUp: false});
    const aim = runwayAimPoint(r);
    const along = new Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
    const across = new Vector3(along.z, 0, -along.x);
    const offset = p.position.y - wheelHeight(p);
    for (const [deviation, whiteLights] of [[-1,0],[-0.25,1],[0,2],[0.25,3],[1,4]]) {
      p.position.copy(aim).addScaledVector(along, 500);
      p.position.y += offset + 500 * Math.tan(GLIDE + MathUtils.degToRad(deviation));
      expect(cue()?.whiteLights).toBe(whiteLights);
    }
    p.position.addScaledVector(across, 6);
    expect(cue()?.correction).toBe("FLY LEFT 6 M");
    p.position.addScaledVector(across, -12);
    expect(cue()?.correction).toBe("FLY RIGHT 6 M");
    p.gearPosition = 0;
    expect(cue()?.gearUp).toBe(true);
    p.gearPosition = 1;
    p.position.copy(aim).addScaledVector(along, 210);
    p.position.y += offset + 210 * Math.tan(GLIDE);
    expect(cue()?.brakeEarly).toBe(r.short);
    p.position.y -= 3;
    expect(cue()?.brakeEarly).toBe(false);
    p.position.copy(aim).addScaledVector(along, 25);
    p.position.y += offset + 2;
    expect(cue()?.flare).toBe(true);
    p.grounded = true;
    expect(cue()).toBeNull();
    p.grounded = false;
    p.velocity.negate();
    expect(cue()).toBeNull();
  });
}

test("Palm Bay's full runway width has terrain clearance on short final", () => {
  const aim = runwayAimPoint(palm);
  for (let x = -13; x <= 13; x++) for (let z = palm.z + palm.length / 2; z <= 710; z += 2) {
    const clearance = aim.y + (z - aim.z) * Math.tan(GLIDE) - groundHeight(palm.x + x, z);
    expect(clearance).toBeGreaterThan(4);
  }
});

test("the island boundary turns the aircraft and its air-relative velocity together, once", () => {
  const p = new FlightPhysics();
  p.reset(true);
  p.position.set(0, 500, -4100);
  p.pitch = 0.12;
  p.roll = 0.15;
  p.yaw = 0;
  p.updateQuaternion();
  p.wind.set(8, 0, -1);
  p.velocity.set(8, 4, -100);
  const airflow = () => p.velocity.clone().sub(p.wind).applyQuaternion(p.quaternion.clone().invert());
  const initial = airflow();
  let turning = false;
  for (let step = 0; step < 680; step++) {
    const yaw = p.yaw;
    turning = returnToIslands(p, 1 / 60, turning);
    expect(Math.abs(yaw - p.yaw)).toBeLessThan(0.006);
    expect(airflow().distanceTo(initial)).toBeLessThan(1e-8);
    if (!step) expect(turning).toBe(true);
  }
  expect(turning).toBe(false);
  expect(p.velocity.z).toBeGreaterThan(95);
  expect([p.pitch, p.roll]).toEqual([0.12, 0.15]);
});
