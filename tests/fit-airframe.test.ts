import { expect, test } from "bun:test";
import * as T from "three";
import { airframe, checkAirframe, headroom } from "../scripts/fit/airframe";
import { poses } from "../scripts/fit/checks";
import { skinPoints, type Face, type Tree } from "../scripts/fit/geometry";
import { pilotSeats, type PilotSeat } from "../src/aircraft/pilot";
import { raycastEveryTriangle } from "./helpers/raycast-every-triangle";

for (const id of ["finch", "finch-attack", "heron"] as const)
  test(`${id}: the pilot fits the airframe's own seat, canopy and controls`, async () => {
    const report = await checkAirframe(id);
    expect(report.issues).toEqual([]);
    expect(report.verdict).toBe("PASS");
  }, 30_000);

async function misplacedFinch(outside: NonNullable<PilotSeat["outside"]>, outsideSize: number) {
  const saved = pilotSeats.finch;
  try {
    pilotSeats.finch = { ...saved, outside, outsideSize };
    const report = await checkAirframe("finch");
    expect(report.verdict).toBe("REVIEW");
    return report.issues;
  } finally {
    pilotSeats.finch = saved;
  }
}

test("a full-size Finch pilot in the old outside position is caught through the canopy", async () => {
  const issues = await misplacedFinch([0, 0, 0], 1);
  for (const { name } of poses)
    expect(issues).toContain(`${name} outside: head through the canopy by 10.9 cm`);
}, 30_000);

test("a low, forward Finch pilot is caught in the cushion and away from the seat back", async () => {
  // Reference clearances from the original full-mesh raycast, rounded to the nearest mm.
  const issues = await misplacedFinch([0, -0.19, -0.06], 0.86);
  for (const { name } of poses) {
    expect(issues).toContain(`${name} outside: hips 9.2 cm into the cushion`);
    expect(issues).toContain(`${name} outside: back 8.8 cm from the seat back`);
  }
}, 30_000);

test("the canopy gap matches a raycast against every canopy triangle", async () => {
  const triangles = (tree: Tree): Face[] => tree.children.length ? tree.children.flatMap(triangles) : tree.items;
  for (const id of ["finch", "finch-attack", "heron"] as const) {
    const { group, pilot, glass } = await airframe(id);
    pilot.setFirstPerson(false); pilot.update(poses[1].c); group.updateMatrixWorld(true);
    const eye = new T.Vector3(...pilot.seat.eye).add(new T.Vector3(...(pilot.seat.outside ?? [0, 0, 0])));
    // Every triangle is slow, so take an even spread of the drawn head and chest.
    const sample = skinPoints(pilot.root).filter((p) => /^(head|chest)$/.test(p.part)).filter((p, i) => i % 97 === 0 && p.at.distanceTo(eye) >= 0.03 && p.at.distanceTo(eye) <= 0.6);
    const raycast = raycastEveryTriangle(triangles(glass));
    let gap = Infinity, hits = 0;
    for (const { at } of sample) {
      const offset = at.clone().sub(eye), length = offset.length(), { distance, ray } = raycast(eye, offset.normalize());
      expect(glass.hit(ray, Infinity, 0)?.distance).toBe(distance);
      if (distance === undefined) continue;
      hits++;
      gap = Math.min(gap, distance - length);
    }
    expect(hits).toBeGreaterThan(200);
    expect(headroom(eye, sample, glass)).toBeCloseTo(gap, 12);
    pilot.dispose();
  }
}, 30_000);
