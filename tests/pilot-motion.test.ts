import { expect, test } from "bun:test";
import { PilotMotion, pilotFlex, samplePilotMotion } from "../src/aircraft/pilot-motion";

test("the harness shortens travel and settles sooner during turns, pose changes and flight", () => {
  for (const action of ["turn", "pose", "flight"]) {
    const sample = (harness: boolean) => {
      const motion = new PilotMotion();
      motion.harness = harness;
      if (action === "turn") motion.turn(0.35);
      if (action === "pose") motion.changePose({}, { bustLift_R: 0.45 }, 0.38);
      const peaks = [0, 0, 0, 0];
      let lastMoving = 0;
      for (let i = 0; i < 180; i++) {
        const load = action === "flight" ? (i < 8 ? 4 : 1) : undefined;
        if (motion.step(1 / 120, load)) lastMoving = i;
        motion.offsets.forEach((value, j) => { peaks[j] = Math.max(peaks[j], Math.abs(value)); });
      }
      expect(motion.offsets).toEqual([0, 0, 0, 0]);
      return { peaks, lastMoving };
    };
    const free = sample(false), held = sample(true);
    expect(held.lastMoving).toBeLessThan(free.lastMoving);
    held.peaks.forEach((peak, i) => {
      expect(peak).toBeGreaterThan(0);
      expect(peak).toBeLessThan(free.peaks[i] * 0.4);
    });
  }
});

test("a load pulse compresses the suit, rebounds, then settles without idle motion", () => {
  const motion = new PilotMotion();
  expect(motion.step(1 / 60, 1)).toBe(false);
  const samples = Array.from({ length: 120 }, (_, i) => {
    motion.step(1 / 60, i < 6 ? 2 : 1);
    return [...motion.offsets];
  });
  for (const i of [0, 2]) {
    expect(Math.min(...samples.map(s => s[i]))).toBeLessThan(-0.04);
    expect(Math.max(...samples.map(s => s[i]))).toBeGreaterThan(0.005);
  }
  expect(motion.offsets).toEqual([0, 0, 0, 0]);
});

test("roll acceleration is asymmetric and extreme loads stay within seated travel", () => {
  const motion = new PilotMotion();
  motion.step(1 / 60, 1, 10);
  expect(motion.offsets[0]).toBeGreaterThan(0);
  expect(motion.offsets[0]).toBeCloseTo(-motion.offsets[1], 9);
  for (const g of [20, -20, Infinity, 1]) {
    for (let frame = 0; frame < 40; frame++) motion.step(1 / 60, g);
    const [bust, , seat] = motion.offsets;
    expect(Math.abs(bust)).toBeLessThanOrEqual(0.58);
    expect(Math.abs(seat)).toBeLessThanOrEqual(0.1);
  }
});

test("turn and pose motion is frame-rate independent and preserves the final pose", () => {
  const pose = { bustLift_R: 0.45 };
  const sample = (hz: number) => {
    const motion = new PilotMotion();
    motion.changePose({}, pose, 0.38);
    motion.turn(0.12);
    for (let i = 0; i < hz / 10; i++) motion.step(1 / hz);
    const at = [...motion.offsets];
    expect(motion.step(4)).toBe(false);
    expect(pilotFlex(motion.offsets, pose).bustLift_R).toBe(0.45);
    return at;
  };
  const low = sample(30), high = sample(120);
  low.forEach((value, i) => {
    expect(Math.abs(value)).toBeGreaterThan(0.01);
    expect(value).toBeCloseTo(high[i], 8);
  });
});

test("replay offsets interpolate from either direction and missing frames are neutral", () => {
  const motion = new PilotMotion();
  motion.step(0.1, 2, 15);
  const a = samplePilotMotion(undefined, motion.offsets, 0.25);
  expect(a).toEqual(samplePilotMotion(motion.offsets, undefined, 0.75));
  expect(a.bustLift_L).toBeCloseTo(motion.offsets[0] / 4);
  motion.reset();
  expect(samplePilotMotion(undefined, undefined, 0.7)).toEqual(pilotFlex(motion.offsets));
});
