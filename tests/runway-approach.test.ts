import { beforeAll, describe, expect, test } from "bun:test";
import { MathUtils } from "three";
import type { AircraftId } from "../src/aircraft/aircraft";
import { GRAVITY } from "../src/flight/aerodynamics";
import { flightProfiles } from "../src/flight/flight-profiles";
import { flightScenery } from "./helpers/flight-scenery";
import { passedRing } from "../src/flight/mission-rings";
import { flightRoute, missions } from "../src/flight/missions";
import { FlightPhysics } from "../src/flight/physics";
import { GLIDE, runwayAimPoint, setupRunwayApproach, wheelHeight } from "../src/flight/runway-approach";
import { groundHeight, runwayLocal, runways } from "../src/world/terrain";

const { clamp, radToDeg } = MathUtils;
const KNOTS = 1.943844;
const STEP = 1 / 60;
const free = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
const everyAircraft = Object.keys(flightProfiles) as AircraftId[];
const palmBay = runways[0], needlePoint = runways[1];
const fields = [palmBay, needlePoint];

let obstacles: ReturnType<typeof flightScenery>;
beforeAll(() => { obstacles = flightScenery(); });

function onFinal(id: AircraftId, runway: (typeof runways)[number], {
  assist = true, automatic = true, crosswind = runway === palmBay,
} = {}) {
  const p = new FlightPhysics();
  p.aircraftId = id;
  p.beginnerAssist = assist;
  p.setAutomaticConfiguration(automatic);
  p.strongWind = crosswind;
  p.reset(true, runway.short);
  const wind = p.wind.clone();
  setupRunwayApproach(p, runway);
  expect(p.wind).toEqual(wind);
  return p;
}
const local = (p: FlightPhysics, runway: (typeof runways)[number]) => runwayLocal(p.position.x, p.position.z, runway);
/** Height of the wheels above the 3 degree path. */
function aboveGlide(p: FlightPhysics, runway: (typeof runways)[number]) {
  const aim = runwayAimPoint(runway);
  const distance = local(p, runway).z - runwayLocal(aim.x, aim.z, runway).z;
  return wheelHeight(p) - aim.y - distance * Math.tan(GLIDE);
}

test("aim points sit on the centerline pavement past the landing threshold", () => {
  for (const [runway, past] of [[palmBay, 90], [needlePoint, 45]] as const) {
    const aim = runwayAimPoint(runway);
    const at = runwayLocal(aim.x, aim.z, runway);
    expect(at.x).toBeCloseTo(0, 8);
    expect(runway.length / 2 - at.z).toBeCloseTo(past, 8);
    expect(aim.y).toBe(groundHeight(aim.x, aim.z));
  }
});

for (const id of everyAircraft) {
  describe(id, () => {
    test("First light clears the departure ring at rotation speed with full and fine pitch", () => {
      const gate = flightRoute(missions[0], id).rings[0];
      for (const pull of [1, 0.25]) {
        const p = new FlightPhysics();
        p.aircraftId = id;
        p.reset();
        let cleared = false;
        const previous = p.position.clone();
        for (let n = 0; n < 30 / STEP && p.position.z < gate.z + 20; n++) {
          previous.copy(p.position);
          const pitch = p.airspeed * KNOTS >= p.profile.rotationKnots ? pull : 0;
          p.step(STEP, { ...free, pitch, throttle: 1 }, obstacles);
          cleared ||= !p.grounded && passedRing(previous, p.position, gate);
        }
        expect(p.health).toBe(100);
        expect(cleared).toBe(true);
      }
    });

    test("starts on the glide path, configured, on speed and crabbed into the wind", () => {
      for (const runway of fields) for (const automatic of [true, false]) {
        const p = onFinal(id, runway, { automatic });
        expect(p.grounded).toBe(false);
        expect(aboveGlide(p, runway)).toBeCloseTo(0, 1);
        expect(local(p, runway).x).toBeCloseTo(0, 6);
        expect(Math.abs(p.airspeed * KNOTS - p.profile.approachKnots)).toBeLessThan(3);
        expect(p.airspeed).toBeGreaterThan(p.stallSpeed * 1.25);
        // The ground track follows the runway while the nose points into the relative wind.
        expect(Math.atan2(-p.velocity.x, -p.velocity.z)).toBeCloseTo(runway.heading, 6);
        expect(Math.asin(-p.velocity.y / p.velocity.length())).toBeCloseTo(GLIDE, 6);
        const airflow = p.velocity.clone().sub(p.wind);
        expect(airflow.length()).toBeCloseTo(p.airspeed, 6);
        expect(Math.abs(airflow.applyQuaternion(p.quaternion.clone().invert()).x)).toBeLessThan(0.1);
        const crab = radToDeg(p.yaw - runway.heading);
        expect(crab).toBeGreaterThan(runway === palmBay ? 6 : 0);
        expect(crab).toBeLessThan(runway === palmBay ? 18 : 2);
        expect([p.gearPosition, p.gearTarget]).toEqual([1, 1]);
        expect(p.flapPosition).toBe(p.hasFlaps ? 1 : 0);
        expect(p.flapCommand).toBeCloseTo(p.hasFlaps ? 1 : 0, 8);
        expect(p.throttle).toBeGreaterThan(0.05);
        expect(p.throttle).toBeLessThan(0.5);
      }
    });

    test("holds the approach hands off for ten seconds", () => {
      for (const runway of fields) for (const assist of [true, false]) {
        const p = onFinal(id, runway, { assist });
        const speed = p.airspeed;
        for (let n = 0; n < 10 / STEP; n++) {
          p.step(STEP, free, obstacles);
          expect(p.stall).toBe(false);
          expect(Math.abs(local(p, runway).x)).toBeLessThan(5);
          expect(Math.abs(p.airspeed - speed) * KNOTS).toBeLessThan(9);
        }
        expect(p.health).toBe(100);
        expect(p.velocity.y).toBeLessThan(0);
        expect([p.gearPosition, p.gearCommand]).toEqual([1, true]);
        expect(p.flapPosition).toBeGreaterThan(p.hasFlaps ? 0.95 : -1);
        // Outside the strong gusts, both the starting trim and the assist hold 3 degrees.
        if (runway === needlePoint) expect(Math.abs(aboveGlide(p, runway))).toBeLessThan(3);
      }
    });

    test("manual gear and flap commands answer from the landing configuration", () => {
      const p = onFinal(id, palmBay, { automatic: false });
      expect(p.toggleGear()).toBe(p.jet);
      expect(p.gearTarget).toBe(p.jet ? 0 : 1);
      expect(p.toggleGear()).toBe(p.jet);
      expect(p.gearTarget).toBe(1);
      const flaps = [0, 1, 2].map(() => (p.cycleFlaps(), p.flapCommand));
      expect(flaps).toEqual(p.hasFlaps ? [0, 0.65, 1] : [0, 0, 0]);
    });

    test("goes around on full throttle", () => {
      for (const runway of fields) {
        const p = onFinal(id, runway);
        for (let n = 0; n < 15 / STEP; n++) p.step(STEP, free, obstacles);
        const start = p.position.y;
        let lowest = start;
        for (let n = 0; n < 15 / STEP; n++) {
          p.step(STEP, { ...free, throttle: 1, pitch: p.pitch < 0.17 ? 0.3 : 0 }, obstacles);
          lowest = Math.min(lowest, p.position.y);
          expect(p.stall).toBe(false);
        }
        expect(p.health).toBe(100);
        expect(p.grounded).toBe(false);
        expect(p.slowingToLand).toBe(false);
        expect(start - lowest).toBeLessThan(12);
        expect(p.position.y).toBeGreaterThan(start + 15);
      }
    });

    for (const [runway, crosswind] of [[palmBay, false], [palmBay, true], [needlePoint, false]] as const)
      for (const assist of [true, false])
        test(`lands at ${runway.name} ${assist ? "with assist" : "manually"} in ${crosswind ? "crosswind" : "light wind"}`, () => {
          const p = onFinal(id, runway, { assist, automatic: assist, crosswind });
          const { touchdown, slowest } = land(p, runway);
          const stop = local(p, runway);
          const aim = runwayAimPoint(runway);
          expect(Math.abs(touchdown.z - runwayLocal(aim.x, aim.z, runway).z)).toBeLessThan(40);
          expect(Math.abs(touchdown.x)).toBeLessThan(4);
          expect(touchdown.sink).toBeLessThan(3.5);
          expect(slowest).toBeGreaterThan(1.1);
          expect(p.crashed).toBe(false);
          expect(p.health).toBeGreaterThan(90);
          expect(p.velocity.length()).toBeLessThanOrEqual(1);
          expect(Math.abs(stop.z)).toBeLessThan(runway.length / 2);
          expect(Math.abs(stop.x)).toBeLessThan(runway.width / 2);
        }, 30000);
  });
}

/** Flies the glide path, flares and brakes using only the pilot's controls. */
function land(p: FlightPhysics, runway: (typeof runways)[number]) {
  const { aerodynamics: aero, geometry, moments, neutralPointZ } = p.design;
  const speed = p.airspeed, power = p.throttle;
  const shortJet = runway.short && p.aircraftId === "f15c";
  const aim = runwayAimPoint(runway);
  const aimZ = runwayLocal(aim.x, aim.z, runway).z;
  const trimAlpha = p.pitch - Math.asin((p.velocity.y - p.wind.y) / speed);
  const trimLift = (p.loadedMass * GRAVITY) / (0.5 * 1.225 * speed ** 2 * geometry.wingArea) / aero.liftSlope;
  const mostAlpha = ((aero.clMax - aero.cl0) / aero.liftSlope) * 0.85 - geometry.incidence;
  // Elevator needed to hold each radian away from the trimmed angle of attack.
  const stiffness = (aero.liftSlope * (neutralPointZ - p.massProperties.cg.z)) /
    (geometry.meanAerodynamicChord * moments.elevator);
  const cos = Math.cos(runway.heading), sin = Math.sin(runway.heading);
  let touchdown = { x: NaN, z: NaN, sink: NaN };
  let slowest = Infinity, gustLift = 0;
  for (let n = 0; n < 100 / STEP && !p.crashed && !(p.grounded && p.velocity.length() <= 1); n++) {
    const { x, z } = local(p, runway);
    const across = p.velocity.x * cos - p.velocity.z * sin;
    const along = -(p.velocity.x * sin + p.velocity.z * cos);
    const height = wheelHeight(p) - aim.y;
    const low = aboveGlide(p, runway);
    const flare = along * Math.tan(GLIDE) * 2.2;
    const alpha = p.aerodynamics?.alpha ?? trimAlpha;

    let sink = -along * Math.tan(GLIDE) - clamp(low * 0.4, -2, 2);
    // The Eagle cannot wait for wheel contact at Needle Point. Idle, use
    // the speed brake about 210 m out and ease back as flying speed falls.
    const braking = shortJet && z - aimZ < 210;
    const flaring = z < runway.length / 2 + (shortJet ? 40 : -10) && height < flare;
    if (flaring) sink = Math.max(sink, shortJet ? -0.4 - height / 3 : -0.6 - height / 2.4);
    const lift = clamp((sink - p.velocity.y) * 1.3, -3, 3);
    gustLift = clamp(gustLift + lift * STEP * 0.15, -1.2, 1.2);
    const wanted = clamp(trimAlpha + trimLift * ((speed / p.airspeed) ** 2 - 1 + (lift + gustLift) / GRAVITY), -0.1, mostAlpha);
    const pitch = p.beginnerAssist
      ? ((wanted - alpha) * 3) / p.profile.pitchRate
      : (braking ? 0.04 * (speed - p.airspeed) : 0) + stiffness * (wanted - trimAlpha) + (wanted - alpha) * 1.2 - p.angularVelocity.x * 0.7;

    const bank = -p.roll;
    const steer = clamp(-(0.0125 * x + 0.09 * across), -0.3, 0.3) * (height < 4 ? 0.3 : 1);
    // On the ground the ailerons keep the upwind wing down while the rudder cancels their steering.
    const roll = clamp(p.grounded
      ? -bank * 5 + p.angularVelocity.z * 1.5
      : p.beginnerAssist ? (steer - bank) * 3 + steer : (steer - bank) * 1.4 + p.angularVelocity.z * 0.5, -1, 1);
    const yaw = clamp((p.yaw - runway.heading) * 1.2 - (0.01 * x + 0.03 * across), -0.5, 0.5) - roll * 0.6;
    const throttle = braking || p.grounded || (flaring && height < flare / 2)
      ? 0
      : clamp(power + (speed - p.airspeed) * 0.06 - low * 0.012, 0, 0.65);

    if (!p.grounded && Number.isNaN(touchdown.z)) slowest = Math.min(slowest, p.airspeed / p.stallSpeed);
    p.step(STEP, {
      pitch: p.grounded ? 0 : clamp(pitch, -1, 1),
      roll,
      yaw: p.grounded ? clamp(yaw, -1, 1) : 0,
      throttle: clamp((throttle - p.throttle) * 20, -1, 1),
      brake: p.grounded || braking,
    }, obstacles);
    const landing = p.events.find((e) => e.type === "landing");
    if (landing && Number.isNaN(touchdown.z)) {
      expect(landing.centerlineOffset).toBeDefined();
      expect(Math.abs(landing.centerlineOffset! - Math.abs(x))).toBeLessThan(0.3);
      touchdown = { x, z, sink: landing.sink ?? Infinity };
    }
  }
  return { touchdown, slowest };
}
