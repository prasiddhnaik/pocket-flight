/** Even out the chest of the flight suit and vest before anything is shaped or sewn on. The download fans a few long
 * triangles across it, which kink once her figure bends them. Splits long edges, then turns the slivers round.
 * New points lie on the old faces, so his shape holds. `rounded` says how far each one moves out on her. */
import type { Primitive } from "@gltf-transform/core";
import { MathUtils, Vector3 } from "three";
import rig from "../src/aircraft/pilot-rig.json";
import { addMidpoints } from "./pilot-surface";

/** Longest edge on each cloth, in metres, and how fast it grows away from the chest. */
const STEP: Record<string, number> = { torso: 0.013, vest: 0.012 }, GROW = 0.45;
/** The most a new point may move off its old face, in metres. The webbing over it has little more room than this. */
const ROUND = 0.003;
/** Points facing further apart than this share a hem or a pocket edge, which stays sharp. */
const CREASE = 0.75;
/** Cloth that follows the arm by more than this share is the armhole. It keeps its long faces, which fold when the arm goes up. */
const SLEEVE = 0.2;
/** A turned edge may shift the print by this share of its length. Any more puts a step in the seams. */
const SLIDE = 0.02;

const key = (p: Vector3) => p.toArray().map((c) => Math.round(c * 1e6)).join("/");
const pair = (a: string | number, b: string | number) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** How far a point is outside the chest: the front and flanks from the lowest rib to the collarbone, clear of the sleeves. */
const outside = ({ x, y, z }: Vector3) => Math.hypot(Math.max(0, Math.abs(x) - 0.165), Math.max(0, 1.18 - y, y - 1.44), Math.max(0, z - 0.03));

export function refineChest(mesh: Primitive, limb: (bone: number) => boolean) {
  const read = (name: string) => mesh.getAttribute(name)!, part = read("_PART"), sewn = read("_SEWN"), indices = mesh.getIndices()!, index = indices.getArray()!;
  const vector = (name: string, i: number) => new Vector3().fromArray(read(name).getElement(i, []));
  const start = part.getCount(), steps = new Map(Object.entries(STEP).map(([name, step]) => [rig.parts.indexOf(name), step]));
  const sleeve = (i: number) => read("WEIGHTS_0").getElement(i, []).reduce((sum, w, k) => sum + (limb(read("JOINTS_0").getElement(i, [])[k]) ? w : 0), 0);
  const cloth = (i: number) => steps.has(part.getScalar(i)) && sewn.getScalar(i) < 0.5;

  // Every copy of a point across a UV seam has to land on the same spot, so they share one facing.
  const at: Vector3[] = [], arm: number[] = [], curved: Vector3[] = [], facing: (Vector3 | null)[] = [], welded = new Map<string, number[]>(), uses = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3) {
    if (!cloth(index[i])) continue;
    const corners = [index[i], index[i + 1], index[i + 2]];
    for (const c of corners) if (!at[c]) {
      at[c] = vector("POSITION", c);
      curved[c] = at[c].clone();
      arm[c] = sleeve(c);
      welded.set(key(at[c]), [...(welded.get(key(at[c])) ?? []), c]);
    }
    corners.forEach((c, k) => {
      const edge = pair(key(at[c]), key(at[corners[(k + 1) % 3]]));
      uses.set(edge, (uses.get(edge) ?? 0) + 1);
    });
  }
  for (const copies of welded.values()) {
    const normals = copies.map((c) => vector("NORMAL", c)), mean = normals.reduce((sum, n) => sum.add(n), new Vector3()).normalize();
    for (const c of copies) facing[c] = normals.every((n) => n.dot(mean) > 0.9) ? mean : null;
  }

  const rimmed = new Set([...uses].filter(([, count]) => count !== 2).flatMap(([edge]) => edge.split("|")));

  const pairs: [number, number][] = [], shared = new Map<string, number>(), rims = new Set<string>();
  /** The middle of an edge on a curve that leaves each end square to its facing. */
  function midpoint(i: number, j: number) {
    const edge = pair(i, j), old = shared.get(edge);
    if (old !== undefined) return old;
    const m = start + pairs.length, rim = rims.has(edge) || (i < start && j < start && uses.get(pair(key(at[i]), key(at[j]))) !== 2);
    if (rim) rims.add(pair(i, m)).add(pair(m, j));
    shared.set(edge, m);
    pairs.push([i, j]);
    at[m] = at[i].clone().add(at[j]).divideScalar(2);
    arm[m] = (arm[i] + arm[j]) / 2;
    curved[m] = curved[i].clone().add(curved[j]).divideScalar(2);
    const [a, b] = [facing[i], facing[j]];
    facing[m] = a && b ? a.clone().add(b).normalize() : null;
    if (a && b && !rim && a.dot(b) > CREASE) {
      const run = curved[j].clone().sub(curved[i]);
      curved[m].addScaledVector(a, -run.dot(a) / 8).addScaledVector(b, run.dot(b) / 8);
    }
    return m;
  }
  const faces: number[][] = [], rest: number[] = [];
  function split(face: number[], step: number) {
    let longest = 1, edge = -1;
    face.forEach((c, k) => {
      const next = face[(k + 1) % 3], a = at[c], b = at[next];
      if (Math.max(arm[c], arm[next]) > SLEEVE) return;
      const ratio = a.distanceTo(b) / (step + GROW * outside(a.clone().add(b).divideScalar(2)));
      if (ratio > longest) [longest, edge] = [ratio, k];
    });
    if (edge < 0) return void faces.push(face);
    const [i, j, k] = [0, 1, 2].map((n) => face[(edge + n) % 3]), m = midpoint(i, j);
    split([i, m, k], step);
    split([m, j, k], step);
  }
  for (let i = 0; i < index.length; i += 3) {
    const face = [index[i], index[i + 1], index[i + 2]];
    if (cloth(face[0])) split(face, steps.get(part.getScalar(face[0]))!);
    else rest.push(...face);
  }

  addMidpoints(mesh, pairs);
  turnSlivers(faces, at, (i) => read("TEXCOORD_0").getElement(i, []));
  indices.setArray(new Uint32Array([...rest, ...faces.flat()]));
  fair(faces, at, curved, facing, (i) => i < start && [...welded.get(key(at[i]))!].some((c) => rimmed.has(key(at[c]))));
  return (i: number) => {
    const out = at[i] && curved[i].clone().sub(at[i]), far = out?.length();
    return far ? out.multiplyScalar((ROUND / far) * Math.tanh(far / ROUND)) : null;
  };
}

/** Even out the curve through the new points and the old ones, in and out only, so the texture stays put. Each round of
 * smoothing is followed by one that swells it back, which keeps the size. Hems and creases do not move. */
function fair(faces: number[][], at: Vector3[], curved: Vector3[], facing: (Vector3 | null)[], fixed: (i: number) => boolean) {
  const spots = new Map<string, { copies: Set<number>; near: Set<string> }>(), name = at.map(key);
  for (const face of faces) face.forEach((c, k) => {
    const spot = spots.get(name[c]) ?? { copies: new Set<number>(), near: new Set<string>() };
    spot.copies.add(c);
    spot.near.add(name[face[(k + 1) % 3]]).add(name[face[(k + 2) % 3]]);
    spots.set(name[c], spot);
  });
  const first = (spot: string) => curved[spots.get(spot)!.copies.values().next().value!];
  const free = [...spots.values()].flatMap(({ copies, near }) => {
    const all = [...copies], n = facing[all[0]], reach = 1 - MathUtils.smoothstep(outside(at[all[0]]), 0, 0.04);
    return n && reach && !all.some((c) => !facing[c] || fixed(c)) ? [{ all, near: [...near], n, reach }] : [];
  });
  for (let pass = 0; pass < 24; pass++) {
    const share = pass % 2 ? -0.53 : 0.5;
    const next = free.map(({ all, near, n, reach }) => {
      const middle = near.reduce((sum, q) => sum.add(first(q)), new Vector3()).divideScalar(near.length);
      return n.clone().multiplyScalar(middle.sub(curved[all[0]]).dot(n) * share * reach);
    });
    free.forEach(({ all }, i) => all.forEach((c) => curved[c].add(next[i])));
  }
}

/** Swap the shared edge of two faces wherever that opens up their sharpest corners. Keeps UV seams, folds and the texture's direction. */
function turnSlivers(faces: number[][], at: Vector3[], uv: (i: number) => number[]) {
  const corner = (p: number, a: number, b: number) => at[a].clone().sub(at[p]).angleTo(at[b].clone().sub(at[p]));
  const square = ([a, b, c]: number[]) => at[b].clone().sub(at[a]).cross(at[c].clone().sub(at[a]));
  const flat = (face: number[]) => { const [a, b, c] = face.map(uv); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
  /** How far the texture would slide where the old edge crosses the new one, as a share of the new edge. */
  const slide = (a: number, b: number, c: number, d: number) => {
    const u = at[b].clone().sub(at[a]), v = at[d].clone().sub(at[c]), w = at[a].clone().sub(at[c]);
    const uu = u.dot(u), along = u.dot(v), vv = v.dot(v), span = uu * vv - along * along, s = (along * v.dot(w) - vv * u.dot(w)) / span, t = (uu * v.dot(w) - along * u.dot(w)) / span;
    const [A, B, C, D] = [a, b, c, d].map(uv), gap = [0, 1].map((k) => A[k] + (B[k] - A[k]) * s - C[k] - (D[k] - C[k]) * t);
    return Math.hypot(...gap) / Math.hypot(D[0] - C[0], D[1] - C[1]);
  };
  for (let pass = 0; pass < 12; pass++) {
    const edges = new Map<string, number[]>(), busy = new Set<number>();
    let turned = 0;
    faces.forEach((face, f) => face.forEach((c, k) => { const edge = pair(c, face[(k + 1) % 3]); edges.set(edge, [...(edges.get(edge) ?? []), f]); }));
    for (const [edge, sides] of edges) {
      if (sides.length !== 2 || sides.some((f) => busy.has(f))) continue;
      const [f, g] = sides, [p, q] = edge.split("|").map(Number), k = faces[f].findIndex((c) => c !== p && c !== q);
      const c = faces[f][k], a = faces[f][(k + 1) % 3], b = faces[f][(k + 2) % 3], d = faces[g].find((v) => v !== p && v !== q)!;
      if (edges.has(pair(c, d)) || outside(at[a]) > 0.05 || corner(c, a, b) + corner(d, a, b) < Math.PI + 0.02) continue;
      const before = [faces[f], faces[g]], after = [[c, a, d], [c, d, b]], normals = [...before, ...after].map(square);
      if (normals.some((n) => n.length() < 1e-10 || n.angleTo(normals[0]) > MathUtils.degToRad(12))) continue;
      if (after.some((face) => flat(face) * flat(before[0]) <= 0) || flat(before[0]) * flat(before[1]) <= 0) continue;
      if (slide(a, b, c, d) > SLIDE) continue;
      [faces[f], faces[g]] = after;
      busy.add(f).add(g);
      turned++;
    }
    if (!turned) return;
  }
}
