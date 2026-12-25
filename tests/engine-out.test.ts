import { beforeAll, describe, expect, test } from "bun:test";
import { MathUtils } from "three";
import type { AircraftId } from "../src/aircraft/aircraft";
import { aircraftStallSpeed, GRAVITY } from "../src/flight/aerodynamics";
import { glideKnots, setupEngineOut } from "../src/flight/engine-out";
import { flightProfiles } from "../src/flight/flight-profiles";
import { flightScenery } from "./helpers/flight-scenery";
import { FlightPhysics } from "../src/flight/physics";
import { runwayAimPoint, wheelHeight } from "../src/flight/runway-approach";
import { groundAt, runwayLocal, runways } from "../src/world/terrain";

const { clamp } = MathUtils;
const KNOTS = 1.943844;
const STEP = 1 / 60;
const free = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
const everyAircraft = Object.keys(flightProfiles) as AircraftId[];
const palmBay = runways[0];
const aim = runwayAimPoint(palmBay);

let obstacles: ReturnType<typeof flightScenery>;
beforeAll(() => { obstacles = flightScenery(); });

function engineOut(id: AircraftId, assist: boolean) {
  const p = new FlightPhysics();
  p.aircraftId = id;
  p.beginnerAssist = assist;
  p.setAutomaticConfiguration(assist);
  p.reset(true);
  setupEngineOut(p);
  return p;
}
const cleanStall = (p: FlightPhysics) => aircraftStallSpeed(p.design, p.loadedMass);

for (const id of everyAircraft) {
  describe(id, () => {
    test("starts in a trimmed glide over open sea with the engine gone", () => {
      for (const assist of [true, false]) {
        const p = engineOut(id, assist);
        expect([p.engineOut, p.throttle, p.enginePower, p.damage.engine]).toEqual([true, 0, 0, 0.9]);
        expect(p.damage).toMatchObject({ gear: 0, wing: 0, propeller: 0 });
        expect([p.grounded, p.crashed, p.stall]).toEqual([false, false, false]);
        expect(groundAt(p.position.x, p.position.z).water).toBe(true);
        // The game turns aircraft back 4,000 m from the middle of the map.
        expect(Math.hypot(p.position.x, p.position.z)).toBeLessThan(3800);
        expect(runwayLocal(p.position.x, p.position.z, palmBay).x).toBeCloseTo(0, 6);
        expect(Math.atan2(-p.velocity.x, -p.velocity.z)).toBeCloseTo(palmBay.heading, 6);
        expect(wheelHeight(p) - aim.y).toBeCloseTo(180, 0);
        expect(p.velocity.y).toBeLessThan(0);
        expect(Math.abs(p.airspeed * KNOTS - glideKnots(p))).toBeLessThan(1.5);
        expect(p.velocity.clone().sub(p.wind).length()).toBeCloseTo(p.airspeed, 6);
        expect([p.jet ? p.gearPosition : 0, p.flapPosition]).toEqual([0, 0]);
      }
    });

    test("glides hands off, clean and without thrust", () => {
      for (const assist of [true, false]) {
        const p = engineOut(id, assist);
        const start = p.position.clone(), speed = p.airspeed, sink = p.velocity.y;
        for (let n = 0; n < 12 / STEP; n++) {
          // Holding the throttle open must not bring any power back.
          p.step(STEP, { ...free, throttle: 1 }, obstacles);
          expect([p.installedThrust, p.enginePower]).toEqual([0, 0]);
          expect(p.stall).toBe(false);
          expect(Math.abs(p.airspeed - speed) * KNOTS).toBeLessThan(4);
          expect([p.jet ? p.gearPosition : 0, p.flapPosition]).toEqual([0, 0]);
        }
        expect(Math.abs(p.position.x - start.x)).toBeLessThan(3);
        expect((p.position.y - start.y) / 12 / sink).toBeGreaterThan(0.9);
        expect((p.position.y - start.y) / 12 / sink).toBeLessThan(1.1);
      }
    });

    test("recommends a safe speed close to the longest glide", () => {
      const p = engineOut(id, true);
      const { aerodynamics: a, geometry: g } = p.design;
      const speed = glideKnots(p) / KNOTS;
      const ratio = (v: number) => {
        const lift = (2 * p.loadedMass * GRAVITY) / (1.21 * v ** 2 * g.wingArea);
        return lift / (a.cd0 + lift ** 2 / (Math.PI * (g.span ** 2 / g.wingArea) * a.efficiency));
      };
      const longest = Math.max(...Array.from({ length: 200 }, (_, i) => ratio(cleanStall(p) * (1 + i / 100))));
      expect(ratio(speed) / longest).toBeGreaterThan(0.85);
      // Below 1.5 times the stall speed, automatic gear and flaps come out and shorten the glide.
      expect(speed / cleanStall(p)).toBeGreaterThan(p.hasFlaps ? 1.65 : 1.35);
      const before = glideKnots(p);
      p.loadedMass *= 1.21;
      expect(Math.abs(glideKnots(p) - before * 1.1)).toBeLessThan(1.5);
    });

    for (const [name, assist, flying] of [
      ["with assist", true, {}],
      ["manually", false, {}],
      ["manually when flown 10 knots fast", false, { knots: 10 }],
      ["with assist when flown 5 knots slow without speed brakes", true, { knots: -5, speedBrake: false }],
    ] as const)
      test(`lands at Palm Bay ${name}`, () => {
        const p = engineOut(id, assist);
        const touchdown = land(p, flying);
        const stop = runwayLocal(p.position.x, p.position.z, palmBay);
        expect(touchdown.runway).toBe("Palm Bay");
        expect(touchdown.sink).toBeLessThan(4.5);
        expect(p.crashed).toBe(false);
        // The dead engine alone leaves 78%.
        expect(p.health).toBeGreaterThan(70);
        expect(p.velocity.length()).toBeLessThanOrEqual(1);
        expect(Math.abs(stop.z)).toBeLessThan(palmBay.length / 2);
        expect(Math.abs(stop.x)).toBeLessThan(palmBay.width / 2);
      }, 30000);
  });
}

/** Holds the recommended speed, levels off low over the sea, then flies the final, flares and brakes with the pilot's controls. */
function land(p: FlightPhysics, { knots = 0, speedBrake = true }: { knots?: number; speedBrake?: boolean }) {
  const { aerodynamics: aero, geometry, moments, neutralPointZ } = p.design;
  const FINAL_SLOPE = 0.06, LEVEL = 22;
  const glide = (glideKnots(p) + knots) / KNOTS, descent = p.velocity.y;
  const flap = p.hasFlaps ? 0.65 : 0;
  const slowest = 1.2 * aircraftStallSpeed(p.design, p.loadedMass, 1.225, flap);
  const trimAlpha = p.pitch - Math.asin((p.velocity.y - p.wind.y) / p.airspeed);
  const mostAlpha = ((aero.clMax - aero.cl0) / aero.liftSlope) * 0.85 - geometry.incidence;
  // Elevator needed to hold each radian away from the trimmed angle of attack.
  const stiffness = (aero.liftSlope * (neutralPointZ - p.massProperties.cg.z)) /
    (geometry.meanAerodynamicChord * moments.elevator);
  /** Drag over weight with the gear and flaps out. */
  const landingDrag = (speed: number) => {
    const lift = (2 * p.loadedMass * GRAVITY) / (1.225 * geometry.wingArea * speed ** 2);
    const parasite = aero.cd0 + (p.jet ? aero.gearDrag : 0) + aero.flapDrag * flap ** 2;
    return parasite / lift + lift / (Math.PI * (geometry.span ** 2 / geometry.wingArea) * aero.efficiency);
  };
  let onFinal = false, extended = p.automaticConfiguration, alphaError = 0;
  let touchdown: { runway?: string; sink: number } = { sink: Infinity };
  for (let n = 0; n < 120 / STEP && !p.crashed && !(p.grounded && p.velocity.length() <= 1); n++) {
    const { x, z } = runwayLocal(p.position.x, p.position.z, palmBay);
    const distance = Math.max(0, p.position.z - aim.z), height = wheelHeight(p) - aim.y;
    const speed = p.airspeed;
    onFinal ||= height < clamp(distance * FINAL_SLOPE, LEVEL, 60);

    // Pitch for speed in the glide, then for height on final.
    let climb = descent + (speed - glide) * 0.9;
    if (onFinal) {
      const path = Math.min(distance * FINAL_SLOPE, LEVEL);
      climb = clamp((path < LEVEL ? p.velocity.z * FINAL_SLOPE : 0) - (height - path) * 0.5, p.velocity.z * 0.12, 4);
      if (distance < 250 && height < 12) climb = Math.max(climb, -0.6 - height / 2.4);
    }
    const lift = GRAVITY * Math.cos(Math.asin(clamp(p.velocity.y / speed, -1, 1))) + clamp((climb - p.velocity.y) * 1.2, -4, 5);
    const liftCoefficient = (p.loadedMass * lift) / (0.6 * speed ** 2 * geometry.wingArea);
    const wanted = clamp(
      (liftCoefficient - aero.cl0 - aero.flapLift * p.flapPosition) / aero.liftSlope - geometry.incidence, -0.1, mostAlpha);
    const error = wanted - (p.aerodynamics?.alpha ?? trimAlpha);
    alphaError = clamp(alphaError + error * STEP * 0.8, -0.4, 0.4);
    const pitch = p.beginnerAssist
      ? (error * 3) / p.profile.pitchRate
      : stiffness * (wanted - trimAlpha) + error * 3 + alphaError - p.angularVelocity.x * 1.2;

    const bank = -p.roll;
    const steer = clamp(-(0.0125 * x + 0.09 * p.velocity.x), -0.3, 0.3) * (height < 4 ? 0.3 : 1);
    const roll = clamp(p.grounded
      ? -bank * 5 + p.angularVelocity.z * 1.5
      : p.beginnerAssist ? (steer - bank) * 3 + steer : (steer - bank) * 1.4 + p.angularVelocity.z * 0.5, -1, 1);
    const yaw = clamp(p.yaw * 1.2 - (0.01 * x + 0.03 * p.velocity.x), -0.5, 0.5) - roll * 0.6;

    // Compare the height and speed left with what the rest of the approach uses up, gear and flaps out.
    const spare = height + (speed ** 2 - slowest ** 2) / (2 * GRAVITY)
      - distance * landingDrag(Math.sqrt((speed ** 2 + slowest ** 2) / 2));
    if (!extended && onFinal && (spare > 0 || distance < 400)) {
      p.toggleGear();
      p.cycleFlaps();
      extended = true;
    }
    p.step(STEP, {
      pitch: p.grounded ? 0 : clamp(pitch, -1, 1),
      roll,
      yaw: p.grounded ? clamp(yaw, -1, 1) : 0,
      throttle: 0,
      brake: p.grounded || (speedBrake && onFinal && spare > 4 && speed > slowest),
    }, obstacles);
    const landing = p.events.find((e) => e.type === "landing");
    if (landing && touchdown.sink === Infinity)
      touchdown = { runway: landing.runway, sink: landing.sink ?? Infinity };
  }
  return touchdown;
}
