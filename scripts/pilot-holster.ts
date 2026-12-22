import type { Accessor, Primitive } from "@gltf-transform/core";
import { Box3, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Shape, type Triangle, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import rig from "../src/aircraft/pilot-rig.json";
import { trim } from "../src/aircraft/pilot-suits";

type Point = [number, number, number];
type Finish = (typeof trim)[keyof typeof trim];
const outward = new Vector3(-0.42, 0, -0.91).normalize();
const profile = [[-12.5, -1.3], [-12.5, 0.9], [-11.6, 1.6], [-10, 1.6], [-9.4, 0.9],
  [9.4, 0.9], [10, 1.6], [11.6, 1.6], [12.5, 0.9], [12.5, -1.3]];

// The marked export has two single-sided 25 mm bands. Keep the measured
// contour of each and turn the edges back onto the thigh, with a raised binding.
function band(points: Vector3[]) {
  const centre = new Box3().setFromPoints(points).getCenter(new Vector3());
  const angle = (p: Vector3) => Math.atan2(p.z - centre.z, p.x - centre.x);
  const ring = points.sort((a, b) => angle(a) - angle(b));
  const positions: number[] = [], triangles: number[] = [];
  for (const [i, p] of ring.entries()) {
    const radius = p.clone().sub(centre).setY(0).normalize();
    for (const [j, [y, distance]] of profile.entries()) {
      positions.push(...p.clone().addScaledVector(radius, distance).setY(centre.y + 12.5 + y).toArray());
      const a = i * profile.length, b = ((i + 1) % ring.length) * profile.length, k = (j + 1) % profile.length;
      triangles.push(a + j, a + k, b + k, a + j, b + k, b + j);
    }
  }
  const g = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions, 3)).setIndex(triangles);
  g.computeVertexNormals();
  return g;
}

/** Build on the measured backplate of the original left thigh rig. Dimensions in mm.
 * Local X runs towards the grip, Y is up, Z faces away from the leg. */
function casework(centre: Vector3, bands: Vector3[][]) {
  const up = new Vector3(0, 1, 0);
  const frame = new Matrix4().makeBasis(up.clone().cross(outward), up, outward).setPosition(centre);
  let part = rig.parts.indexOf("holster");
  const pieces: { part: number; finish: Finish; g: BufferGeometry }[] = [];
  function mount(finish: Finish, g: BufferGeometry) {
    g.deleteAttribute("uv");
    pieces.push({ part, finish, g: mergeVertices(g.applyMatrix4(frame)) });
  }
  function plate(finish: Finish, outline: [number, number][], back: number, face: number, bevel: number) {
    const path = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
    const g = new ExtrudeGeometry(path, { depth: face - back - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
    mount(finish, g.translate(0, 0, back + bevel));
  }
  function pad(finish: Finish, size: Point, at: Point, radius = 1, angle = 0) {
    mount(finish, new RoundedBoxGeometry(...size, 1, radius).rotateZ(angle).translate(...at));
  }
  function stud(x: number, y: number, z: number, r: number, finish: Finish) {
    const cap = (radius: number, height: number, at: number) =>
      new CylinderGeometry(radius * 0.88, radius, height, 16).rotateX(Math.PI / 2).translate(x, y, at);
    mount(trim.rubber, cap(r + 1.1, 1.9, z + 0.5));
    mount(finish, cap(r, 1.9, z + 1.9));
    pad(trim.rubber, [r * 1.15, 0.75, 0.4], [x, y, z + 2.82], 0.15, 0.45);
  }
  for (const ring of bands) pieces.push({ part, finish: trim.webbing, g: band(ring) });

  // The pad has clipped corners, ears for both straps and a raised perimeter.
  const padEdge: [number, number][] = [[-41, 51], [-29, 68], [13, 68], [44, 44], [44, 26], [33, 13], [30, -25],
    [41, -34], [41, -51], [22, -68], [-25, -68], [-41, -50], [-41, -34], [-34, -24], [-34, 13], [-41, 24]];
  plate(trim.rubber, padEdge, -6, 4, 2.6);
  plate(trim.leather, padEdge.map(([x, y]) => [x * 0.96, y * 0.97]), 3, 6, 1);
  for (const y of [-43, 35]) {
    for (const x of [-35, 36]) {
      pad(trim.rubber, [10, 28, 4], [x, y, 7], 1.8);
      pad(trim.leather, [7, 23, 3], [x, y, 9]);
    }
  }
  // Form the flared mouth and tapered shell in layers. The inset channels
  // follow the shell instead of projecting a texture over the leg bands.
  plate(trim.rubber, [[-24, 55], [-6, 59], [17, 43], [34, 29], [27, 14], [18, 6], [14, -62],
    [8, -72], [-16, -72], [-24, -61], [-27, 18]], 5, 37, 4.5);
  plate(trim.polymer, [[-21, 54], [-7, 57], [14, 41], [30, 29], [25, 17], [14, 8], [11, -61],
    [6, -69], [-15, -69], [-21, -60], [-24, 19]], 34, 40, 2);
  plate(trim.rubber, [[-16, 48], [-10, 50], [-3, 41], [-5, -54], [-9, -62], [-16, -56]], 39, 43, 1.5);
  pad(trim.polymer, [5, 83, 3], [-11, -6, 43], 1.4);
  for (const y of [-47, -39, -31]) pad(trim.rubber, [9, 3, 2.8], [4, y, 40], 1, 0.27);
  stud(18, 27, 40, 4.4, trim.steel);
  stud(-10, -54, 43, 2.9, trim.steel);
  // A folded keeper crosses the top of the case and snaps against the face.
  pad(trim.leather, [18, 51, 4.5], [-11, 69, 5], 1.8);
  pad(trim.leather, [18, 5, 40], [-11, 94, 23], 2);
  pad(trim.leather, [18, 57, 5], [-11, 66, 42], 2);
  pad(trim.leather, [17, 24, 4], [-9, 42, 45], 1.8);
  stud(-9, 41, 47, 5.6, trim.brass);
  for (const x of [-14.6, -3.4]) pad(trim.inlay, [0.9, 33, 0.8], [x, 70, 44.6], 0.3);

  // Only the exposed silhouette of the holstered prop is needed. The inset,
  // dark metal heel and stippled grip catch different highlights in profile.
  part = rig.parts.indexOf("pistol");
  pad(trim.gunmetal, [24, 42, 24], [-13, 66, 21], 3);
  pad(trim.rubber, [11, 6, 10], [-14, 88, 21], 1.4);
  for (let y = 60; y < 83; y += 4.5) pad(trim.polymer, [6, 1.8, 1.8], [-22, y, 33], 0.7, -0.18);
  plate(trim.rubber, [[-12, 49], [12, 42], [21, 44], [25, 48], [39, 50], [54, 55], [67, 56], [61, 86],
    [44, 85], [30, 81], [17, 74], [10, 73], [3, 78], [-9, 79]], 8, 34, 3);
  plate(trim.polymer, [[9, 52], [24, 51], [58, 60], [54, 82], [39, 80], [10, 68]], 33, 35.5, 1);
  plate(trim.grip, [[14, 55], [23, 54], [54, 62], [51, 79], [39, 77], [14, 66]], 35, 36.4, 0.6);
  pad(trim.gunmetal, [5.6, 37, 31], [65, 71, 21], 1.8, 0.21);
  pad(trim.rubber, [4.2, 36, 30], [69, 72, 21], 1.7, 0.21);
  for (const x of [28, 34, 40, 46]) pad(trim.polymer, [2.6, 3, 20], [x, 37.5 + 0.29 * x, 21], 1.2, 0.21);
  stud(7, 60, 34, 2.3, trim.steel);
  stud(47, 69, 36.4, 2.3, trim.gunmetal);
  return pieces;
}

/** The fitted leg lacks the cargo pocket. Measure the new circumference at
 * both edges of each band, retaining its thickness and the rigid case. */
export function fitHolster(mesh: Primitive, faces: Triangle[], worn: (i: number) => Vector3, strap: Accessor) {
  const parts = mesh.getAttribute("_PART")!, kit = mesh.getAttribute("_KIT")!;
  const cloth = faces.filter(f => f.a.x < 0 && f.a.y < 0.77);
  const hit = new Vector3();
  function takeUp(p: Vector3) {
    let distance = Infinity;
    for (const face of cloth) distance = Math.min(distance, face.closestPointToPoint(p, hit).distanceToSquared(p));
    // Retain a little clearance for the larger folds at the slider extremes.
    return Math.max(0, Math.sqrt(distance) - 0.0036);
  }
  let depth = Infinity;
  for (let i = 0; i < parts.getCount(); i++) {
    if (rig.parts[parts.getScalar(i)] !== "holster" || kit.getElement(i, [])[1] !== trim.webbing) continue;
    const low = worn(i), high = worn(i + profile.length - 1);
    const direction = new Vector3(low.x + 0.098, 0, low.z - 0.032).normalize();
    const bottom = takeUp(low), top = takeUp(high);
    // Only the webbing directly under the plate should move the case.
    if (direction.dot(outward) > 0.98) depth = Math.min(depth, bottom, top);
    for (const [j, [height]] of profile.entries()) {
      const pull = bottom + (top - bottom) * (height + 12.5) / 25;
      strap.setElement(i + j, direction.clone().multiplyScalar(-pull).toArray());
    }
    i += profile.length - 1;
  }
  if (!Number.isFinite(depth)) throw new Error("Missing holster attachment");
  const shift = outward.clone().multiplyScalar(-depth).toArray();
  for (let i = 0; i < parts.getCount(); i++) {
    const part = rig.parts[parts.getScalar(i)];
    if (part === "pistol" || (part === "holster" && kit.getElement(i, [])[1] !== trim.webbing)) strap.setElement(i, shift);
  }
}

/** Replace only the marked block-out, before calculating any morph. The existing
 * holster switch, thigh joint, shared materials and separate sidearm all survive. */
export function tailorHolster(mesh: Primitive) {
  const part = mesh.getAttribute("_PART")!, position = mesh.getAttribute("POSITION")!, index = mesh.getIndices()!;
  const id = rig.parts.indexOf("holster"), keep: number[] = [], remap = new Map<number, number>();
  const original: Vector3[] = [];
  let sample = -1;
  for (let i = 0; i < position.getCount(); i++) {
    if (part.getScalar(i) === id) {
      original.push(new Vector3(...position.getElement<Point>(i, [0, 0, 0])).multiplyScalar(1000));
      sample = i;
    } else if (part.getScalar(i) !== rig.parts.indexOf("pistol")) {
      remap.set(i, keep.length);
      keep.push(i);
    }
  }
  const bands = [612, 690].map(y => {
    const edge = original.filter(p => Math.abs(p.y - (y - 12.5)) < 0.01);
    return [...new Map(edge.map(p => [p.toArray().map(Math.round).join(), p])).values()];
  });
  const plate = original.filter(p => Math.abs(p.y - 581) < 0.01 || Math.abs(p.y - 729) < 0.01);
  if (bands.some(points => points.length !== 40) || !plate.length) throw new Error("Missing marked thigh bands or backing plate");
  const pieces = casework(new Box3().setFromPoints(plate).getCenter(new Vector3()), bands);
  const indices = Array.from(index.getArray()!).filter(i => remap.has(i)).map(i => remap.get(i)!);
  const start = keep.length, finishes: number[] = [], vertices: number[] = [], normals: number[] = [], parts: number[] = [];
  for (const { part, finish, g } of pieces) {
    const p = g.getAttribute("position"), n = g.getAttribute("normal"), offset = start + finishes.length;
    for (const i of g.index!.array) indices.push(offset + i);
    for (let i = 0; i < p.count; i++) {
      vertices.push(p.getX(i) / 1000, p.getY(i) / 1000, p.getZ(i) / 1000);
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      finishes.push(finish);
      parts.push(part);
    }
  }
  for (const attr of mesh.listAttributes()) {
    const old = attr.getArray()!, size = attr.getElementSize(), length = (start + finishes.length) * size;
    const data = old instanceof Uint8Array ? new Uint8Array(length) : new Float32Array(length);
    for (let i = 0; i < start + finishes.length; i++) {
      const from = keep[i] ?? sample;
      for (let j = 0; j < size; j++) data[i * size + j] = old[from * size + j];
    }
    if (attr === position) data.set(vertices, start * 3);
    if (attr === part) data.set(parts, start);
    if (attr === mesh.getAttribute("NORMAL")) data.set(normals, start * 3);
    attr.setArray(data);
  }
  index.setArray(new Uint32Array(indices));
  return (kit: Accessor) => {
    finishes.forEach((finish, i) => kit.setElement(start + i, [0, finish]));
  };
}
