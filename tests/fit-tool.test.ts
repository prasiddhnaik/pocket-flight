import { expect, test } from "bun:test";
import * as T from "three";
import { crossings, faces, skinPoints, Tree, insideDepth, hidden, solidTrees } from "../scripts/fit/geometry";
import { load, state } from "../scripts/fit/load";
import { joints, poses } from "../scripts/fit/checks";
import { limits } from "../scripts/fit/limits";
import { Pilot, pilotSeats } from "../src/aircraft/pilot";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { fit } from "../scripts/fit";
import { raycastEveryTriangle } from "./helpers/raycast-every-triangle";

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
test("triangle crossings distinguish separation and a true crossing", () => {
  const a = new T.Triangle(v(-1, 0, 0), v(1, 0, 0), v(0, 1, 0));
  expect(crossings(a, new T.Triangle(v(0, 0.2, -1), v(0, 0.2, 1), v(0, 0.8, 1)))).toBe(true);
  expect(crossings(a, new T.Triangle(v(0, 0.2, 2), v(0, 0.2, 3), v(0, 0.8, 3)))).toBe(false);
});
test("solid depth requires six outward hits and nearest-surface corroboration", () => {
  const box = new T.Mesh(new T.BoxGeometry(2, 2, 2));
  const tree = new Tree(faces(box).faces);
  expect(insideDepth(v(0.1, 0.2, 0.3), tree)).toBeCloseTo(0.7);
  expect(insideDepth(v(1.1, 0, 0), tree)).toBe(0);
  expect(insideDepth(v(0, 0, 0), new Tree(faces(new T.Mesh(new T.PlaneGeometry(2, 2))).faces))).toBe(0);
});
test("inward imported shells and thin rotated solids do not inflate depth", () => {
  const mesh = new T.Mesh(new T.BoxGeometry(2, 0.02, 2));
  mesh.rotation.set(0.4, 0.5, 0.6);
  const triangles = faces(mesh).faces.map((f) => ({ ...f, triangle: new T.Triangle(f.triangle.a, f.triangle.c, f.triangle.b) }));
  const shells = solidTrees(triangles);
  expect(shells.length).toBe(1);
  expect(insideDepth(v(0, 0, 0), shells[0].tree)).toBeCloseTo(0.01, 5);
});
test("hidden rays stop at the target and use the current drawn index", () => {
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2));
  expect(hidden(v(0, 0, 1), v(0, 0, -1), new Tree(faces(mesh).faces))).toBe(true);
  expect(hidden(v(0, 0, 1), v(0, 0, 0.5), new Tree(faces(mesh).faces))).toBe(false);
  mesh.geometry.setIndex([]);
  expect(hidden(v(0, 0, 1), v(0, 0, -1), new Tree(faces(mesh).faces))).toBe(false);
});
test("the tree finds the same first surface as a three.js raycast", () => {
  // Flat walls, a sphere and a tilted ring give shared edges, zero-thickness boxes and slivers.
  const solids = [new T.Mesh(new T.BoxGeometry(2, 1.5, 2.5, 3, 2, 4)), new T.Mesh(new T.SphereGeometry(0.7, 14, 9)), new T.Mesh(new T.TorusGeometry(1.4, 0.2, 7, 18))];
  solids[1].position.set(0.31, 0.2, -0.17);
  solids[2].rotation.set(0.4, 0.5, 0.6);
  const list = solids.flatMap((solid) => faces(solid).faces);
  const corners = list.flatMap(({ triangle: t }) => [t.a, t.b, t.c, t.a.clone().lerp(t.b, 0.5), t.getMidpoint(v(0, 0, 0))]);
  const tree = new Tree([...list]), raycast = raycastEveryTriangle(list);
  let hits = 0;
  const compare = (origin: T.Vector3, direction: T.Vector3) => {
    const { distance: expected, ray } = raycast(origin, direction);
    if (expected !== undefined) hits++;
    expect(tree.hit(ray, Infinity, 0)?.distance).toBe(expected);
    if (!expected) return;
    // A limit only drops surfaces at or beyond it.
    expect(tree.hit(ray, expected, 0)).toBeUndefined();
    expect(tree.hit(ray, expected + 1e-9, 0)?.distance).toBe(expected);
  };
  for (const eye of [v(0, 0, 0), v(0.13, -0.22, 0.41), v(3, 2.1, -1.7)]) for (const at of corners) compare(eye, at.clone().sub(eye).normalize());
  // Straight down and straight back, as the seat checks cast, including from exactly on a wall or an edge.
  for (const at of corners) for (const direction of [v(0, -1, 0), v(0, 0, 1)]) { compare(at, direction); compare(at.clone().addScaledVector(direction, -4), direction); }
  expect(hits).toBeGreaterThan(5000);
});
test("skin points are the drawn vertices the triangle check uses", async () => {
  const { pilot } = await load("f15c");
  const plain = (points: ReturnType<typeof skinPoints>) => points.map((p) => [p.part, ...p.at.toArray()].join());
  const points = skinPoints(pilot.root);
  expect(points.length).toBeGreaterThan(1000);
  expect(plain(points)).toEqual(plain(faces(pilot.root, true).points));
  pilot.dispose();
});
test("quick real Aurelia seat pose uses game driver and catches a bad knee in memory", async () => {
  const { pilot, scene, driver, group } = await load("aurelia");
  const pose = poses[1].c;
  const throttle = scene.getObjectByName("Throttle_left")!;
  const before = throttle.position.clone();
  driver.update(state(pose), 1);
  expect(throttle.position.distanceTo(before)).toBeGreaterThan(0);
  pilot.update(pose); group.updateMatrixWorld(true);
  expect(joints(pilot, pose)[0].knee).toBeGreaterThan(110);
  const skin = faces(pilot.root, true);
  expect(skin.faces.length).toBeGreaterThan(1000);
  const original = pilotSeats.aurelia;
  try {
    pilotSeats.aurelia = { ...original, size: 1, eye: [-0.32, 1.455, -6.1], pedals: [[-0.44, 0.55, -6.35], [-0.2, 0.55, -6.35]] };
    const bad = new Pilot(new T.Group(), "aurelia", loadGeometryOnly(new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url)));
    await bad.ready;
    bad.setFirstPerson(true); bad.update(pose);
    expect(Math.min(...joints(bad, pose).map((j) => j.knee))).toBeLessThan(limits.aurelia.knee);
    bad.dispose();
  } finally { pilotSeats.aurelia = original; pilot.dispose(); driver.dispose?.(); }
});
test("every cockpit fit check reads its committed fit map", async () => {
  for (const id of ["f15c", "peregrine", "stormbird", "aurelia"] as const) {
    const { map, pilot } = await load(id);
    pilot.dispose();
    expect(map?.id, `${id} fit map`).toBe(id);
  }
});
async function fitCommand(...args: string[]) {
  const child = Bun.spawn([process.execPath, "scripts/fit.ts", ...args], { stdout: "pipe", stderr: "pipe" });
  return { code: await child.exited, output: await new Response(child.stdout).text() };
}
test("fit --strict passes a fitting airframe and fails one that needs review", async () => {
  // The attack Finch has no seat-view check of its own, so the command runs in half the time.
  const finch = await fitCommand("finch-attack", "--strict");
  expect(finch.output).toContain("finch-attack: PASS");
  expect(finch.code).toBe(0);
  // A full-size Finch pilot in the old outside position puts the helmet through the canopy.
  const seat = pilotSeats.finch, saved = { outside: seat.outside, outsideSize: seat.outsideSize };
  try {
    Object.assign(seat, { outside: [0, 0, 0], outsideSize: 1 });
    expect(await fit(["finch-attack", "--strict"])).toBe(1);
  } finally {
    Object.assign(seat, saved);
  }
}, 60_000);
