import type { Primitive } from "@gltf-transform/core";
import { smoothstep } from "three/src/math/MathUtils.js";
import rig from "../src/aircraft/pilot-rig.json";

type Point = [number, number, number];

/** Split only the exposed front of the hood. Each midpoint lies on the original
 * triangle until the woman target is applied. The head is rigid on a single bone. */
export function refineFace(mesh: Primitive) {
  const indices = mesh.getIndices()!, part = mesh.getAttribute("_PART")!, head = rig.parts.indexOf("head");
  const position = mesh.getAttribute("POSITION")!, count = position.getCount();
  const at = new Map<number, Point>(), splits = new Map<string, number>(), pairs: [number, number][] = [];
  const triangles: number[] = [];
  function point(i: number) {
    if (!at.has(i)) at.set(i, position.getElement<Point>(i, [0, 0, 0]));
    return at.get(i)!;
  }
  function split(a: number, b: number, c: number) {
    const vertices = [a, b, c];
    let edge = -1, longest = 1;
    for (let i = 0; i < 3; i++) {
      const p = point(vertices[i]), q = point(vertices[(i + 1) % 3]);
      const x = Math.abs(p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
      if (p[2] + q[2] > -0.045 || y < 1.547 || y > 1.693) continue;
      const step = x < 0.03 && y > 1.593 && y < 1.656 ? 0.0022 : 0.0054;
      const ratio = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / step;
      if (ratio > longest) { edge = i; longest = ratio; }
    }
    if (edge < 0) { triangles.push(a, b, c); return; }
    const i = vertices[edge], j = vertices[(edge + 1) % 3], k = vertices[(edge + 2) % 3];
    const key = Math.min(i, j) + ":" + Math.max(i, j);
    let mid = splits.get(key);
    if (mid === undefined) {
      mid = count + pairs.length;
      pairs.push([i, j]);
      splits.set(key, mid);
      const p = point(i), q = point(j);
      at.set(mid, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]);
    }
    split(i, mid, k);
    split(mid, j, k);
  }
  for (let i = 0; i < indices.getCount(); i += 3) {
    const a = indices.getScalar(i), b = indices.getScalar(i + 1), c = indices.getScalar(i + 2);
    if (part.getScalar(a) === head) split(a, b, c);
    else triangles.push(a, b, c);
  }
  if (!pairs.length) return;
  for (const attr of mesh.listAttributes()) {
    const size = attr.getElementSize(), old = attr.getArray()!;
    const values = old instanceof Uint8Array ? new Uint8Array((count + pairs.length) * size) : new Float32Array((count + pairs.length) * size);
    values.set(old);
    for (const [n, [a, b]] of pairs.entries()) for (let k = 0; k < size; k++)
      values[(count + n) * size + k] = (values[a * size + k] + values[b * size + k]) / 2;
    attr.setArray(values);
  }
  indices.setArray(count + pairs.length > 65535 ? new Uint32Array(triangles) : new Uint16Array(triangles));
}

const bell = (x: number, width: number) => Math.exp(-0.5 * (x / width) ** 2);

/** Profile in millimetres, blended back into the hood inside the helmet and at the collar. */
export function face([x, y, z]: Point): Point {
  const u = Math.abs(x * 1000), h = y * 1000 - 1612;
  const blend = smoothstep(-z, 0.023, 0.059) * smoothstep(h, -65, -35) * (1 - smoothstep(h, 47, 72));
  if (!blend) return [x, y, z];
  const jaw = bell(h + 36, 20);
  const profile = 92 - 0.0106 * u * u - 0.0025 * h * h
    + 8 * bell(u, 18) * bell(h + 20, 9) - 27 * smoothstep(-h, 25, 48)
    + 7 * bell(u - 34, 14) * bell(h - 23, 16) + 4 * bell(u, 21) * bell(h, 11);
  const nose = 12 * bell(u, 6) * bell(h - 38, 15) + 11 * bell(u, 7.6) * bell(h - 25, 6)
    + 7 * bell(u - 10, 4.2) * bell(h - 22, 4) - 4 * bell(u - 7, 2.7) * bell(h - 19, 1.9);
  const line = h - 2.9 * (u / 22) ** 2 - 0.65 * bell(u, 3);
  const mouth = (1 - smoothstep(u, 10, 23)) * (
    5 * bell(line - 3.6, 2.2) + 5.6 * bell(line + 3.7, 2.8) - 1.8 * bell(line, 0.9)
    + 1.4 * bell(u - 4, 2) * bell(h - 8, 4));
  return [x * (1 - 0.31 * jaw * blend), y + 0.008 * jaw * blend * smoothstep(u, 15, 52), z - blend * (z + (profile + nose + mouth) / 1000)];
}
