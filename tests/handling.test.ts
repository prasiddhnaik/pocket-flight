import { expect, test } from "bun:test";
import { FlightPhysics } from "../src/flight/physics";
import { flightProfiles } from "../src/flight/flight-profiles";
import type { AircraftId } from "../src/aircraft/aircraft";

const neutral = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: false };
const ids = Object.keys(flightProfiles) as AircraftId[];
function airborne(id: AircraftId) {
  const p = new FlightPhysics();
  p.aircraftId = id;
  p.reset(true);
  p.position.y = 500;
  p.beginnerAssist = false;
  return p;
}
test("engine output ramps smoothly and resets with the aircraft", () => {
  for (const id of ids) {
    const p = airborne(id);
    p.throttle = 1;
    p.enginePower = 0;
    p.step(1 / 60, neutral);
    expect(p.enginePower).toBeGreaterThan(0);
    expect(p.enginePower).toBeLessThan(0.08);
    for (let n = 0; n < 300; n++) p.step(1 / 60, neutral);
    expect(p.enginePower).toBeGreaterThan(0.99);
    p.reset();
    expect(p.enginePower).toBe(0);
  }
});
test("fleet handling differs and remains consistent across simulation steps", () => {
  const banks = new Map<AircraftId, number>();
  for (const id of ids) {
    const results = [30, 60, 120].map((hz) => {
      const p = airborne(id);
      for (let n = 0; n < hz / 2; n++)
        p.step(1 / hz, { ...neutral, roll: 0.65, yaw: 0.2 });
      expect(p.crashed).toBe(false);
      return p;
    });
    expect(Math.abs(results[0].roll - results[2].roll)).toBeLessThan(0.025);
    expect(Math.abs(results[0].yaw - results[2].yaw)).toBeLessThan(0.01);
    banks.set(id, Math.abs(results[1].roll));
  }
  expect(banks.get("peregrine")!).toBeGreaterThan(banks.get("aurelia")! * 1.5);
  expect(banks.get("stormbird")!).toBeGreaterThan(banks.get("finch")! * 1.2);
});
test("beginner assist levels the fleet faster than natural roll and yaw stability", () => {
  for (const id of ids) {
    const manual = airborne(id),
      assisted = airborne(id);
    manual.roll = assisted.roll = 0.5;
    assisted.beginnerAssist = true;
    for (let n = 0; n < 180; n++) {
      manual.step(1 / 60, neutral);
      assisted.step(1 / 60, neutral);
    }
    expect(Math.abs(assisted.roll)).toBeLessThan(0.06);
    expect(Math.abs(manual.roll)).toBeGreaterThan(0.2);
    expect(Math.abs(manual.roll)).toBeGreaterThan(Math.abs(assisted.roll) * 4);
  }
});
test("Stormbird takes off with its deployed gear and new engine response", () => {
  const p = new FlightPhysics();
  p.aircraftId = "stormbird";
  p.reset();
  for (let n = 0; n < 1200 && p.grounded; n++)
    p.step(1 / 60, {
      ...neutral,
      throttle: 1,
      pitch: p.airspeed > 39 && p.pitch < 0.14 ? 0.3 : 0,
    });
  expect(p.grounded).toBe(false);
  expect(p.health).toBe(100);
});

for (const id of ids) {
  test(`${id}: holding a bank turns without rolling over and release levels the wings`, () => {
    for (const side of [-1, 1]) {
      const p = airborne(id);
      p.beginnerAssist = true;
      p.position.set(0, 800, 2000);
      p.windOverride = p.wind.set(0, 0, 0).clone();
      p.initializeAirStart(Math.max(p.design.trimSpeed, p.stallSpeed * 1.7));
      let bank = 0, slip = 0, loss = 0, stalled = false;
      for (let n = 0; n < 600; n++) {
        p.step(1 / 60, { ...neutral, roll: n < 240 ? side : 0 });
        bank = Math.max(bank, Math.abs(p.roll));
        slip = Math.max(slip, Math.abs(p.aerodynamics!.beta));
        loss = Math.max(loss, 800 - p.position.y);
        stalled ||= p.stall;
        if (n === 239) {
          expect(-side * p.roll).toBeGreaterThan(0.7);
          expect(side * p.velocity.x).toBeGreaterThan(12);
        }
      }
      expect(bank).toBeLessThan(Math.PI / 3);
      expect(slip).toBeLessThan(0.05);
      expect(stalled).toBe(false);
      expect(loss).toBeLessThan(12);
      expect(Math.abs(p.roll)).toBeLessThan(0.025);
    }
  });
}

for (const id of ids) {
  test(`${id}: sustained assisted pitch avoids a vertical dive and eases out under the ceiling`, () => {
    for (const pitch of [-1, 1]) {
      const p = airborne(id);
      p.beginnerAssist = true;
      p.position.set(-400, pitch === 1 ? 1680 : 1250, 1900);
      p.windOverride = p.wind.set(0, 0, 0).clone();
      p.initializeAirStart(Math.max(p.design.trimSpeed, p.stallSpeed * 1.9));
      let peak = 0, steepest = 0, stalled = false;
      for (let n = 0; n < 600; n++) {
        const before = p.velocity.y;
        p.step(1 / 60, { ...neutral, pitch, throttle: pitch === 1 ? 1 : 0 });
        peak = Math.max(peak, Math.abs(p.velocity.y - before) * 60);
        steepest = Math.min(steepest, p.pitch);
        stalled ||= p.stall;
      }
      expect(stalled).toBe(false);
      expect(steepest).toBeGreaterThan(-0.65);
      expect(peak).toBeLessThan(50);
      if (pitch > 0) {
        expect(p.position.y).toBeGreaterThan(1750);
        expect(p.position.y).toBeLessThanOrEqual(1800);
      } else expect(p.position.y).toBeLessThan(1050);
    }
  });
}
