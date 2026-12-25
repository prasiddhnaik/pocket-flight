import { expect, test } from "bun:test";
import { FlightPhysics } from "../src/flight/physics";
import type { Controls } from "../src/flight/physics";
import { flightProfiles } from "../src/flight/flight-profiles";
import type { AircraftId } from "../src/aircraft/aircraft";

const neutral: Controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
const ids = Object.keys(flightProfiles) as AircraftId[];
const HZ = 120;
const degrees = (radians: number) => (radians * 180) / Math.PI;
// A high speed each aircraft can hold level, as a multiple of its clean stall.
const fast = (id: AircraftId) =>
  flightProfiles[id].stallSpeed * (id === "heron" ? 2 : id === "finch" ? 2.6 : 3.2);

function airborne(id: AircraftId, speed: number, assist: boolean) {
  const p = new FlightPhysics();
  p.aircraftId = id;
  p.reset(true);
  p.position.set(0, 900, 2000);
  p.windOverride = p.wind.set(0, 0, 0).clone();
  p.beginnerAssist = assist;
  p.initializeAirStart(speed);
  return p;
}
function fly(p: FlightPhysics, seconds: number, input: Partial<Controls> = {}, each?: () => void, hz = HZ) {
  for (let n = 0; n < Math.round(seconds * hz); n++) {
    p.step(1 / hz, { ...neutral, ...input });
    each?.();
  }
}
/** Assisted cruise after a power change, so the saved trim is out of date. */
function assistedCruise(id: AircraftId) {
  const p = airborne(id, Math.max(flightProfiles[id].trimSpeed, flightProfiles[id].stallSpeed * 1.7), true);
  fly(p, 1, { throttle: -0.6 });
  fly(p, 5);
  return p;
}
function rolling(id: AircraftId, speed: number, assist: boolean) {
  const p = new FlightPhysics();
  p.aircraftId = id;
  p.reset();
  p.windOverride = p.wind.set(0, 0, 0).clone();
  p.beginnerAssist = assist;
  fly(p, 0.25);
  p.velocity.set(-Math.sin(p.yaw) * speed, 0, -Math.cos(p.yaw) * speed);
  return p;
}

for (const id of ids) {
  test(`${id}: a quarter-second full-stick tap at speed is a correction, not a stall`, () => {
    for (const pitch of [1, -1]) {
      const peaks = [30, 120].map((hz) => {
        const p = airborne(id, fast(id), false);
        let change = 0, stalled = false;
        const watch = () => {
          change = Math.max(change, Math.abs(p.loadFactor - 1));
          stalled ||= p.stall;
        };
        fly(p, 0.25, { pitch }, watch, hz);
        fly(p, 1.75, {}, watch, hz);
        expect(stalled).toBe(false);
        return change;
      });
      expect(peaks[1]).toBeGreaterThan(0.6);
      expect(peaks[1]).toBeLessThan(3.5);
      expect(Math.abs(peaks[0] - peaks[1])).toBeLessThan(0.35);
    }
  });

  test(`${id}: manual stick still stalls the wing when slow and loops when fast`, () => {
    const slow = airborne(id, flightProfiles[id].stallSpeed * 1.4, false);
    let stalled = false;
    fly(slow, 3, { pitch: 1 }, () => { stalled ||= slow.stall; });
    expect(stalled).toBe(true);

    const p = airborne(id, fast(id), false);
    let turned = 0;
    // Heron has less power and loops on a partial pull, short of its stall.
    fly(p, 24, { pitch: id === "heron" ? 0.4 : 1, throttle: 1 }, () => { turned += p.angularVelocity.x / HZ; });
    expect(turned).toBeGreaterThan(Math.PI * 2);
    expect(p.peakLoad).toBeGreaterThan(id === "heron" ? 3 : 5);
    expect(p.peakLoad).toBeLessThan(8);
    expect(p.crashed).toBe(false);
  });

  test(`${id}: switching assist off in level flight keeps the attitude`, () => {
    const p = assistedCruise(id);
    const { pitch, roll, elevatorTrim: saved } = p;
    fly(p, 1);
    // Assist leaves the saved trim alone. Only the handoff replaces it.
    expect(p.elevatorTrim).toBe(saved);
    p.beginnerAssist = false;
    let drift = 0, load = 0;
    fly(p, 3, {}, () => {
      drift = Math.max(drift, Math.abs(p.pitch - pitch), Math.abs(p.roll - roll));
      load = Math.max(load, Math.abs(p.loadFactor - 1));
    });
    expect(degrees(drift)).toBeLessThan(2.5);
    expect(load).toBeLessThan(0.2);
  });

  test(`${id}: a handoff during a maneuver stores level trim and passes the stick through`, () => {
    const level = assistedCruise(id), turning = assistedCruise(id), pulling = assistedCruise(id);
    fly(turning, 1, { roll: 1 });
    fly(pulling, 0.4, { pitch: 1 });
    for (const p of [level, turning, pulling]) p.beginnerAssist = false;
    level.step(1 / HZ, neutral);
    turning.step(1 / HZ, neutral);
    const elevator = pulling.surfaces.pitch;
    fly(pulling, 0.05, { pitch: -1 });
    expect(Math.abs(turning.elevatorTrim - level.elevatorTrim)).toBeLessThan(0.02);
    expect(Math.abs(pulling.elevatorTrim - level.elevatorTrim)).toBeLessThan(0.02);
    expect(pulling.surfaces.pitch).toBeLessThan(elevator - 0.1);

    // Later trim presses belong to the pilot.
    level.elevatorTrim += 0.02;
    const trimmed = level.elevatorTrim;
    fly(level, 0.5);
    expect(level.elevatorTrim).toBe(trimmed);
  });

  test(`${id}: ground steering turns with the pedals and keeps the wheels down`, () => {
    for (const assist of [true, false])
      for (const speed of [5, 15, 25, 35])
        for (const yaw of [1, -1]) {
          const p = rolling(id, speed, assist);
          let bank = 0, turn = 0;
          fly(p, 1.5, { yaw }, () => {
            bank = Math.max(bank, Math.abs(p.roll));
            turn -= (p.angularVelocity.y * yaw) / HZ;
          });
          // Full manual rudder near flying speed used to lift a wheel by up to 26 degrees.
          expect(degrees(bank)).toBeLessThan(8);
          expect(p.health).toBe(100);
          // The assisted rudder used to hold full deflection against the turn.
          expect(p.surfaces.yaw * yaw).toBeGreaterThan(0);
          // At least half of a steady 0.3 g turn at rolling speed.
          if (speed >= 15) expect(turn).toBeGreaterThan(((0.3 * 9.80665) / speed) * 1.5 * 0.5);
        }
  });
}

test("the nosewheel keeps its taxi lock and narrows with speed", () => {
  for (const id of ids) {
    const lock = (speed: number) => {
      const p = rolling(id, speed, true);
      fly(p, 1, { yaw: 1 });
      return Math.abs(p.gearSteering);
    };
    expect(lock(3)).toBeGreaterThan(0.95);
    expect(lock(25)).toBeLessThan(0.12);
  }
});

test("changing assist on the ground leaves the saved trim alone", () => {
  const p = rolling("peregrine", 0, true);
  p.elevatorTrim = 0.07;
  fly(p, 0.5);
  p.beginnerAssist = false;
  fly(p, 0.5);
  expect(p.elevatorTrim).toBe(0.07);
});
