import { expect, test } from "bun:test";
import * as T from "three";
import { airframe, airframeIds, checkAirframe, headroom } from "../scripts/fit/airframe";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { moveSeats } from "../src/aircraft/outside-seats";
import { poses } from "../scripts/fit/checks";
import { skinPoints, type Face, type Tree } from "../scripts/fit/geometry";
import { pilotSeats, type PilotSeat } from "../src/aircraft/pilot";
import { raycastEveryTriangle } from "./helpers/raycast-every-triangle";

for (const id of airframeIds)
  test(`${id}: the pilot fits the airframe's own seat, canopy and controls`, async () => {
    // `bun run fit` tries the locker's other pilots as well.
    const report = await checkAirframe(id, []);
    expect(report.issues).toEqual([]);
    expect(report.verdict).toBe("PASS");
  }, 30_000);

async function misplaced(id: "finch" | "tomcat" | "f15c", change: Partial<PilotSeat>, others: string[] = []) {
  const saved = pilotSeats[id];
  try {
    pilotSeats[id] = { ...saved, ...change };
    const report = await checkAirframe(id, others);
    expect(report.verdict).toBe("REVIEW");
    return report.issues;
  } finally {
    pilotSeats[id] = saved;
  }
}

const depth = (issues: string[], start: string) => Number(issues.find((issue) => issue.startsWith(start))?.slice(start.length).match(/[\d.]+/)?.[0]);

test("a full-size Finch pilot in the old outside position is caught through the canopy", async () => {
  const issues = await misplaced("finch", { outside: [0, 0, 0], outsideSize: 1 });
  for (const { name } of poses) expect(depth(issues, `${name} outside: head or arms through the canopy by`)).toBeWithin(9.5, 11.5);
}, 30_000);

test("elbows pushed out through the Finch's canopy are caught from the seat", async () => {
  const issues = await misplaced("finch", { elbows: 0.6 });
  expect(issues.some((issue) => issue.startsWith("cruise seat: head or arms through the canopy"))).toBe(true);
}, 30_000);

test("a low, forward Finch pilot is caught in the cushion and away from the seat back", async () => {
  // Reference clearances from the original full-mesh raycast, rounded to the nearest mm.
  const issues = await misplaced("finch", { outside: [0, -0.19, -0.06] });
  for (const { name } of poses) {
    expect(issues).toContain(`${name} outside: hips 8.9 cm into the cushion`);
    expect(issues).toContain(`${name} outside: back 8.8 cm from the seat back`);
  }
}, 30_000);

test("a slim pilot left forward of the seat back is caught, and one pushed into the headrest", async () => {
  const forward = await misplaced("f15c", { settle: 0 }, ["Black Widow"]);
  expect(forward.length).toBeGreaterThan(0);
  expect(forward.every((issue) => /^Black Widow [\w-]+ outside: back [\d.]+ cm from the seat back$/.test(issue))).toBe(true);
  const back = await misplaced("tomcat", { settle: 1 }, ["Black Widow"]);
  expect(back.some((issue) => /^Black Widow [\w-]+ outside: helmet [\d.]+ cm into the headrest$/.test(issue))).toBe(true);
}, 30_000);

test("a pilot floating over the seat is caught", async () => {
  // Where the Tomcat's pilot sat before, 7 to 10 cm up, and an F-15C pilot lifted 10 cm.
  for (const [id, outside] of [["tomcat", [0, 0, 0.05]], ["f15c", [0, 0.1, 0]]] as const) {
    const issues = await misplaced(id, { outside: [...outside], outsideSize: undefined });
    for (const { name } of poses) expect(issues.some((issue) => issue.startsWith(`${name} outside: hovers`))).toBe(true);
  }
}, 30_000);

test("moving a seat carries whole parts and leaves the rest of the aircraft alone", async () => {
  // The Peregrine's floor is meant to slope; everything else moves rigidly or not at all.
  for (const [id, file] of [["heron", "heron-ut9.glb"], ["f15c", "f15c-eagle.glb"], ["peregrine", "peregrine-hx27.glb"], ["stormbird", "stormbird-hx40.gltf"]] as const) {
    const { scene } = await loadGeometryOnly(new URL(`../public/assets/${file}`, import.meta.url));
    const before = new Map<T.Mesh, T.BufferGeometry>();
    scene.traverse((node) => { if (node instanceof T.Mesh) before.set(node, node.geometry); });
    moveSeats(scene, id);
    let moved = 0;
    const torn: string[] = [];
    for (const [mesh, old] of before) {
      if (mesh.geometry === old) continue;
      const from = old.attributes.position, to = mesh.geometry.attributes.position, index = old.index!;
      const shifted = (i: number) => from.getX(i) !== to.getX(i) || from.getY(i) !== to.getY(i) || from.getZ(i) !== to.getZ(i);
      for (let i = 0; i < index.count; i += 3) {
        const corners = [0, 1, 2].filter((k) => shifted(index.getX(i + k))).length;
        moved += Number(corners === 3);
        if (corners % 3 && !mesh.name.includes("Duct_interiors")) torn.push(mesh.name);
      }
    }
    expect({ id, torn: [...new Set(torn)] }).toEqual({ id, torn: [] });
    expect(moved).toBeGreaterThan(1000);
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
