import type { Primitive } from "@gltf-transform/core";
import { Triangle, Vector3 } from "three";
import { smoothstep } from "three/src/math/MathUtils.js";
import rig from "../src/aircraft/pilot-rig.json";

type Point = [number, number, number];

/** Grade the spacing gradually across lids, nose and mouth. A sudden change
 * leaves sliver triangles that can fold when the eyelid bulges out. */
function spacing(x: number, y: number) {
  const eye = Math.max(Math.abs(x - 0.031) - 0.017, Math.abs(y - rig.eye[1] - 0.001) - 0.011);
  const lip = Math.max(x - 0.022, Math.abs(y - 1.612) - 0.009);
  const nose = Math.max(x - 0.021, Math.abs(y - 1.632) - 0.019);
  return Math.min(
    0.0033 + 0.0011 * smoothstep(y, 1.584, 1.617),
    0.00095 + 0.00345 * smoothstep(eye, 0, 0.014),
    0.0009 + 0.0035 * smoothstep(lip, 0, 0.012),
    0.0015 + 0.0029 * smoothstep(nose, 0, 0.014),
  );
}

/** Split the front of the hood, helmet and strap, which are rigid on the head
 * joint, and the life preserver. Each midpoint lies on the original triangle
 * until polishKit rounds the shell and lobes, or the woman morph the face. */
export function refineHead(mesh: Primitive) {
  const indices = mesh.getIndices()!, part = mesh.getAttribute("_PART")!;
  const head = rig.parts.indexOf("head"), helmet = rig.parts.indexOf("helmet"), trim = rig.parts.indexOf("trim"), collar = rig.parts.indexOf("collar");
  const position = mesh.getAttribute("POSITION")!, count = position.getCount();
  const at = new Map<number, Point>(), splits = new Map<string, number>(), pairs: [number, number][] = [];
  const triangles: number[] = [];
  function point(i: number) {
    if (!at.has(i)) at.set(i, position.getElement<Point>(i, [0, 0, 0]));
    return at.get(i)!;
  }
  function split(a: number, b: number, c: number, id: number) {
    const vertices = [a, b, c];
    let edge = -1, longest = 1;
    for (let i = 0; i < 3; i++) {
      const p = point(vertices[i]), q = point(vertices[(i + 1) % 3]);
      const x = Math.abs(p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
      if (id === helmet && y < 1.62 || id === trim && y > 1.61) continue;
      if (id === head && (p[2] + q[2] > -0.045 || y < 1.538 || y > 1.704)) continue;
      const step = id === collar ? 0.019 : id === helmet ? 0.009 : id === trim ? 0.003 : spacing(x, y);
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
    split(i, mid, k, id);
    split(mid, j, k, id);
  }
  for (let i = 0; i < indices.getCount(); i += 3) {
    const a = indices.getScalar(i), b = indices.getScalar(i + 1), c = indices.getScalar(i + 2);
    const id = part.getScalar(a);
    if (id === head || id === helmet || id === trim || id === collar) split(a, b, c, id);
    else triangles.push(a, b, c);
  }
  if (!pairs.length) return;
  for (const attr of mesh.listAttributes()) {
    if (attr === mesh.getAttribute("JOINTS_0")) continue;
    const size = attr.getElementSize(), old = attr.getArray()!;
    const values = old instanceof Uint8Array ? new Uint8Array((count + pairs.length) * size) : new Float32Array((count + pairs.length) * size);
    values.set(old);
    for (const [n, [a, b]] of pairs.entries()) for (let k = 0; k < size; k++)
      values[(count + n) * size + k] = (values[a * size + k] + values[b * size + k]) / 2;
    if (attr === mesh.getAttribute("NORMAL")) {
      for (let i = count * 3; i < values.length; i += 3) {
        const length = Math.hypot(values[i], values[i + 1], values[i + 2]) || 1;
        for (let k = 0; k < 3; k++) values[i + k] /= length;
      }
    }
    attr.setArray(values);
  }
  mergeWeights(mesh, count, pairs);
  indices.setArray(count + pairs.length > 65535 ? new Uint32Array(triangles) : new Uint16Array(triangles));
}

/** A new point takes half of each end's bones. Keep the four that carry most. */
function mergeWeights(mesh: Primitive, count: number, pairs: [number, number][]) {
  const joints = mesh.getAttribute("JOINTS_0")!, weights = mesh.getAttribute("WEIGHTS_0")!, old = joints.getArray()!;
  const joined = new Uint8Array((count + pairs.length) * 4);
  joined.set(old);
  joints.setArray(joined);
  for (const [n, ends] of pairs.entries()) {
    const bones = new Map<number, number>();
    for (const end of ends) {
      const w = weights.getElement(end, []);
      joints.getElement(end, []).forEach((j, k) => bones.set(j, (bones.get(j) ?? 0) + w[k] / 2));
    }
    const four = [...bones].sort((a, b) => b[1] - a[1]).slice(0, 4), total = four.reduce((sum, [, w]) => sum + w, 0);
    while (four.length < 4) four.push([0, 0]);
    joints.setElement(count + n, four.map(([j]) => j));
    weights.setElement(count + n, four.map(([, w]) => w / total));
  }
}

const bell = (x: number, width: number) => Math.exp(-0.5 * (x / width) ** 2);

/** Profile in millimetres. The upper and lower lids sit over the convex
 * cornea, inside a recessed orbit. The shader follows the same lid curves. */
function orbit(x: number, h: number) {
  const dx = x - 31, dy = h + 1612 - rig.eye[1] * 1000;
  const u = dx / 15.6, almond = Math.max(0, 1 - u * u);
  // The upper lid peaks towards the nose and the lower lid towards the temple.
  const lid = dy - 1.5 * u, top = lid - almond * (6.1 - 0.9 * u), bottom = lid + almond * (4.1 + 0.7 * u);
  const socket = -8.6 * bell(dx, 17) * bell(dy, 11);
  const brow = 3.0 * bell(dx, 18) * bell(lid - 15, 6.5);
  const globe = 6.6 * bell(dx, 10.8) * bell(dy, 7.2);
  const lids = 1.5 * bell(top - 0.7, 1.5) - 1.25 * bell(top - 4.1, 1.4) + 0.8 * bell(bottom + 0.6, 1.4) - 0.35 * bell(bottom + 4.6, 2);
  return socket + brow + globe + lids * (1 - smoothstep(Math.abs(u), 0.66, 1.08));
}

export function face([x, y, z]: Point): Point {
  const u = Math.abs(x * 1000), h = y * 1000 - 1612;
  // Follow the whole circumference to the temples. A planar front blended
  // into the old hood creates a sharp, vertical ridge beside the eyes.
  const angle = Math.atan2(x, -0.76 * z);
  const forward = Math.cos(angle);
  const front = smoothstep(forward, 0.05, 0.68);
  const neck = 1 - smoothstep(h, -56, -3);
  const jaw = bell(h + 24, 21);
  // A gently tapered jaw with the angle higher at the ear. Under the chin
  // the profile turns back into the throat instead of following the hood.
  const chin = h - 0.0043 * u * u;
  const under = 1 - smoothstep(chin, -54, -23);
  const depth = (90 - 0.00064 * h * h) * forward;
  const temple = -3.0 * bell(u - 53, 12) * bell(h - 53, 14);
  const cheek = 4.6 * bell(u - 33, 18) * bell(h - 30, 18) - 1.5 * bell(u - 45, 16) * bell(h + 2, 20);
  const muzzle = 5.4 * bell(u, 20) * bell(h - 1, 14) - 2.3 * bell(u, 12) * bell(h + 11, 4);
  const point = 5.6 * bell(u, 14) * bell(h + 26, 9);
  const bridge = 10.6 * bell(u, 7.2) * bell(h - 40, 15);
  const tip = 12.2 * bell(u, 7.3) * bell(h - 26.5, 7.1) + 3.8 * bell(u, 3.3) * bell(h - 19, 4);
  const wing = 7.4 * bell(u - 10.6, 3.7) * bell(h - 22.5, 4) - 3.3 * bell(u - 6.4, 2.2) * bell(h - 19, 1.65);
  const philtrum = (0.6 * bell(u - 4.2, 2.0) - 0.5 * bell(u, 2.8)) * bell(h - 12, 5);
  // Match the lipstick in pilotPortrait. A soft roll around the mouth, a
  // central tubercle and a small difference in the lift of the two corners.
  const line = h - (2.3 + 19 * x) * (u / 24) ** 2 - 0.48 * bell(u, 3.8);
  const corner = -1.6 * bell(u - 23, 3.5) * bell(line, 2.8);
  const fold = -0.84 * bell(u - 19 + 0.41 * (h - 11), 2.7) * bell(h - 11, 7);
  const mouth = corner + fold + (1 - smoothstep(u, 8, 24.5)) * (
    4.1 * bell(line - 3.3, 2.8) + 5.0 * bell(line + 4.2, 3.4) - 2.9 * bell(line, 1.0)
    + 0.7 * bell(u, 4.2) * bell(line - 2.2, 2.0) + 0.6 * bell(u - 5, 3.0) * bell(h - 7, 2.2));
  const features = temple + cheek + muzzle + point + bridge + tip + wing + philtrum + mouth + orbit(u, h);
  const profile = depth + front * features;
  // The nape flows into the skull behind the ear. On the front, leave
  // room for the chin and the soft plane below it before turning inward.
  const throat = 45 * forward - 14;
  const nape = 1 - smoothstep(h, -32, 16);
  const throatWeight = under * front + nape * (1 - front);
  const ahead = profile + (throat - profile) * throatWeight;
  const taper = 0.14 * neck + 0.145 * jaw + 0.09 * bell(h - 4, 20) + 0.035 * bell(h - 40, 24);
  const base = 1 - smoothstep(h, -79, -56);
  const blend = 1 - smoothstep(h, 76, 112);
  const drop = base * (0.025 + 0.013 * forward);
  return [x * (1 - taper - 0.12 * base), y - drop, z - blend * (z + ahead / 1000) + 0.009 * forward * base];
}

/** Tuck the loose ends of the visor straps back against the shell on both
 * pilots. Only take in the folded end under the keeper. Let the band follow
 * the crown again behind the ear so it stays clear of the paint. */
export function tuckStrap(mesh: Primitive) {
  const position = mesh.getAttribute("POSITION")!, normal = mesh.getAttribute("NORMAL")!, part = mesh.getAttribute("_PART")!, trim = rig.parts.indexOf("trim");
  for (let i = 0; i < position.getCount(); i++) {
    if (part.getScalar(i) !== trim) continue;
    const [x, y, z] = position.getElement<Point>(i, [0, 0, 0]);
    if (y <= 1.61) continue;
    // The rounded shell comes up to meet the band, so lift it by the same amount.
    const across = (x: number, z: number) => {
      const end = Math.max(0, Math.abs(x + 0.00105) - 0.104);
      const tuck = smoothstep(z, -0.032, -0.021) * (1 - smoothstep(z, 0.024, 0.046));
      const lift = 0.0015 * smoothstep(Math.abs(x), 0.09, 0.098) * smoothstep(z, -0.032, -0.01);
      return x - Math.sign(x) * (0.48 * end * tuck - lift);
    };
    const step = 1e-4, wide = (across(x + step, z) - across(x - step, z)) / (2 * step), slant = (across(x, z + step) - across(x, z - step)) / (2 * step);
    position.setElement(i, [across(x, z), y, z]);
    const [nx, ny, nz] = normal.getElement<Point>(i, [0, 0, 0]), turned = [nx / wide, ny, nz - (slant / wide) * nx], length = Math.hypot(...turned);
    normal.setElement(i, turned.map((v) => v / length));
  }
  // Two slivers along the band's edge now face away from their shading. Turn their corners to match.
  const index = mesh.getIndices()!.getArray()!, corner = (i: number) => new Vector3().fromArray(position.getElement(i, []));
  for (let i = 0; i < index.length; i += 3) {
    const three = [index[i], index[i + 1], index[i + 2]];
    if (part.getScalar(three[0]) !== trim || three.some((c) => position.getElement(c, [])[1] < 1.61)) continue;
    const face = new Triangle(...(three.map(corner) as [Vector3, Vector3, Vector3])).getNormal(new Vector3());
    const shade = three.map((c) => new Vector3().fromArray(normal.getElement(c, [])));
    if (shade.reduce((sum, n) => sum + n.dot(face), 0) >= 0) continue;
    three.forEach((c, k) => normal.setElement(c, shade[k].addScaledVector(face, 0.5).normalize().toArray()));
  }
}

/** Her chin strap spans the old mask. Take up slack without crossing the centre. */
export function helmetTrim([x, y, z]: Point): Point {
  if (y > 1.61) return [x, y, z];
  const centre = 1 - smoothstep(Math.abs(x), 0.008, 0.064);
  const side = smoothstep(Math.abs(x), 0.008, 0.046) * (1 - smoothstep(Math.abs(x), 0.048, 0.067));
  return [x * (1 - 0.16 * centre), y + 0.014 * centre + 0.010 * side, z - 0.026 * centre];
}

/** Draw in the high collar beneath the helmet. Blend out before the shoulder
 * so the suit, vest and harness anchor points keep their original fit. */
export function collar([x, y, z]: Point): Point {
  const top = smoothstep(y, 1.485, 1.553) * (1 - smoothstep(Math.abs(x), 0.069, 0.116));
  const back = smoothstep(z, 0.018, 0.1);
  return [x * (1 - 0.22 * top), y, z - 0.021 * top * back];
}
