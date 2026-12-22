import type { Primitive } from "@gltf-transform/core";
import { smoothstep } from "three/src/math/MathUtils.js";
import rig from "../src/aircraft/pilot-rig.json";
import { redlineCut as cut } from "../src/aircraft/pilot-suits";

type Point = [number, number, number];
const bell = (x: number, span: number) => Math.exp(-((x / span) ** 2));

/** Match the rolled edge and inset lace in pilot-suit-material.ts.
 * The envelope fades to zero at the collar, armholes and hem. */
export function redline([x, y, z]: Point): Point {
  const u = Math.abs(x);
  const weight =
    smoothstep(-z, 0.02, 0.065) * smoothstep(y, 1.19, 1.248) * (1 - smoothstep(y, 1.416, 1.48)) * (1 - smoothstep(u, 0.12, 0.155));
  if (!weight) return [x, y, z];
  const lapel = u - cut.width * smoothstep(y, cut.base, cut.widest) + cut.fold * smoothstep(y, cut.widest, cut.collar);
  const lace = lapel + cut.lace;
  const edge = 0.0035 * bell(lapel - 0.004, 0.007) + 0.0012 * bell(lace, 0.0035) * smoothstep(u, 0, 0.02);
  const fullness = bell(y - 1.318, 0.078) * (0.01 * bell(u - 0.038, 0.029) - 0.006 * bell(u, 0.012));
  // Smooth away the folds and raised placket of the zipped base suit.
  const surface = 0.089 - 0.04 * smoothstep(y, 1.3, 1.475) - 1.28 * u * u;
  const ease = smoothstep(-z, 0.027, 0.054) * (1 - smoothstep(u, 0.098, 0.137));
  return [
    x - weight * 0.005 * Math.sign(x) * bell(u - 0.035, 0.03) * smoothstep(u, 0, 0.024),
    y,
    z - weight * (edge + fullness + ease * (surface + z)),
  ];
}

/** Copy the tunic once, subdividing only across the neckline. The original
 * triangles and every vertex of the standard pilot keep their exact indices. */
export function redlineTunic(mesh: Primitive) {
  const position = mesh.getAttribute("POSITION")!,
    indices = mesh.getIndices()!,
    part = mesh.getAttribute("_PART")!;
  const start = position.getCount(),
    pairs: [number, number][] = [],
    shared = new Map<string, number>();
  const points: Point[] = [],
    triangles = Array.from(indices.getArray()!);
  function midpoint(i: number, j: number) {
    const key = Math.min(i, j) + ":" + Math.max(i, j);
    const old = shared.get(key);
    if (old !== undefined) return old;
    const index = start + pairs.length;
    shared.set(key, index);
    pairs.push([i, j]);
    if (i === j) points.push(position.getElement<Point>(i, [0, 0, 0]));
    else {
      const a = points[i - start],
        b = points[j - start];
      points.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    }
    return index;
  }
  function split(a: number, b: number, c: number) {
    const vertices = [a, b, c];
    let edge = -1,
      longest = 1;
    for (let i = 0; i < 3; i++) {
      const p = points[vertices[i] - start],
        q = points[vertices[(i + 1) % 3] - start];
      const x = Math.abs(p[0] + q[0]) / 2,
        y = (p[1] + q[1]) / 2;
      if (y < 1.19 || y > 1.48 || x > 0.16 || p[2] + q[2] > -0.04) continue;
      const step = x < 0.046 && y < 1.4 ? 0.004 : 0.008;
      const ratio = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / step;
      if (ratio > longest) {
        edge = i;
        longest = ratio;
      }
    }
    if (edge < 0) {
      triangles.push(a, b, c);
      return;
    }
    const i = vertices[edge],
      j = vertices[(edge + 1) % 3],
      k = vertices[(edge + 2) % 3],
      m = midpoint(i, j);
    split(i, m, k);
    split(m, j, k);
  }
  const torso = rig.parts.indexOf("torso");
  for (let i = 0; i < indices.getCount(); i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2];
    if (part.getScalar(a) === torso) split(midpoint(a, a), midpoint(b, b), midpoint(c, c));
  }
  const count = start + pairs.length;
  for (const attr of mesh.listAttributes()) {
    const size = attr.getElementSize(),
      old = attr.getArray()!;
    const data = old instanceof Uint8Array ? new Uint8Array(count * size) : new Float32Array(count * size);
    data.set(old);
    for (const [i, [a, b]] of pairs.entries())
      for (let k = 0; k < size; k++) data[(start + i) * size + k] = (data[a * size + k] + data[b * size + k]) / 2;
    attr.setArray(data);
  }
  // Joint IDs are categorical. Merge by bone before keeping the four strongest influences.
  const joints = mesh.getAttribute("JOINTS_0")!.getArray()!,
    weights = mesh.getAttribute("WEIGHTS_0")!.getArray()!;
  for (const [i, [a, b]] of pairs.entries()) {
    if (a === b) continue;
    const merged = new Map<number, number>();
    for (const corner of [a, b])
      for (let n = corner * 4; n < corner * 4 + 4; n++) merged.set(joints[n], (merged.get(joints[n]) ?? 0) + weights[n]);
    const keep = [...merged].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = keep.reduce((sum, [, w]) => sum + w, 0);
    for (let k = 0; k < 4; k++) {
      const n = (start + i) * 4 + k;
      joints[n] = keep[k]?.[0] ?? 0;
      weights[n] = (keep[k]?.[1] ?? 0) / total;
    }
  }
  indices.setArray(new Uint32Array(triangles));
  return start;
}
