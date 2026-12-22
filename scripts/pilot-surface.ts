/** Round off faceted hard parts and padded cloth without adding seams. Every
 * copy of a point across a UV seam moves together, so nothing opens up. */
import type { Primitive } from "@gltf-transform/core";
import { MathUtils, Vector3 } from "three";
import rig from "../src/aircraft/pilot-rig.json";

export type Sample = { rest: Vector3; at: Vector3; normal: Vector3; indices: number[]; edges: Map<Sample, number> };

/** The welded surface of one part, with how many faces share each edge. */
export function samplesOf(mesh: Primitive, name: string) {
  const pos = mesh.getAttribute("POSITION")!, normal = mesh.getAttribute("NORMAL")!, part = mesh.getAttribute("_PART")!, id = rig.parts.indexOf(name);
  const samples = new Map<string, Sample>(), byIndex = new Map<number, Sample>();
  for (let i = 0; i < pos.getCount(); i++) {
    if (part.getScalar(i) !== id) continue;
    const rest = new Vector3().fromArray(pos.getElement(i, []));
    const key = rest.toArray().map((c) => Math.round(c * 1e6)).join("/");
    let p = samples.get(key);
    if (!p) samples.set(key, (p = { rest, at: rest.clone(), normal: new Vector3(), indices: [], edges: new Map() }));
    p.indices.push(i);
    p.normal.add(new Vector3().fromArray(normal.getElement(i, [])));
    byIndex.set(i, p);
  }
  const index = mesh.getIndices()!.getArray()!;
  for (let i = 0; i < index.length; i += 3) {
    if (!byIndex.has(index[i])) continue;
    for (let j = 0; j < 3; j++) {
      const a = byIndex.get(index[i + j])!, b = byIndex.get(index[i + (j + 1) % 3])!;
      a.edges.set(b, (a.edges.get(b) ?? 0) + 1);
      b.edges.set(a, (b.edges.get(a) ?? 0) + 1);
    }
  }
  for (const p of samples.values()) p.normal.normalize();
  return [...samples.values()];
}

/** Average the facing of the smooth points, then draw each point onto its
 * neighbours' tangent planes so the outline follows the same curve as the
 * shading. Creases and open edges stay put. Distances are in metres. */
export function roundSurface(mesh: Primitive, points: Sample[], { crease, passes, limit }: { crease: number; passes: number; limit: number }, pick: (p: Sample) => boolean = () => true) {
  const free = points.filter((p) => pick(p) && [...p.edges].every(([q, n]) => n === 2 && p.normal.dot(q.normal) > crease));
  for (let pass = 0; pass < passes; pass++) {
    const next = free.map((p) => {
      const n = p.normal.clone().multiplyScalar(3);
      for (const q of p.edges.keys()) n.addScaledVector(q.normal, MathUtils.smoothstep(p.normal.dot(q.normal), crease + 0.15, 1));
      return n.normalize();
    });
    free.forEach((p, i) => p.normal.copy(next[i]));
  }
  // Ease off towards each fixed edge. Two panels that meet at a ledge then keep their joint closed.
  const moving = new Set(free), fixed = points.filter((p) => !moving.has(p)).map((p) => p.rest);
  const reach = free.map((p) => limit * MathUtils.smoothstep(Math.min(...fixed.map((q) => q.distanceTo(p.rest))), 0.001, 0.012));
  const gap = new Vector3();
  for (let pass = 0; pass < 24; pass++) {
    const next = free.map((p, i) => {
      const step = new Vector3();
      for (const q of p.edges.keys()) {
        gap.copy(q.at).sub(p.at);
        step.addScaledVector(p.normal, gap.dot(p.normal) / 2).addScaledVector(q.normal, gap.dot(q.normal) / 2);
      }
      return step.multiplyScalar(0.6 / p.edges.size).add(p.at).sub(p.rest).clampLength(0, reach[i]).add(p.rest);
    });
    free.forEach((p, i) => p.at.copy(next[i]));
  }
  const pos = mesh.getAttribute("POSITION")!, normal = mesh.getAttribute("NORMAL")!;
  for (const p of free) for (const i of p.indices) {
    pos.setElement(i, p.at.toArray());
    normal.setElement(i, p.normal.toArray());
  }
  return free.length;
}

/** The suit's neck came with one face missing beside the zip, which showed
 * the dark inside of the cloth as a spike on both pilots. Sew it shut. */
export function closeNeck(mesh: Primitive) {
  const corners = [[-0.0054, 1.5268, -0.022], [-0.0432, 1.4789, -0.0402], [-0.0161, 1.5265, -0.0212]].map((p) => new Vector3(...p));
  const pos = mesh.getAttribute("POSITION")!, part = mesh.getAttribute("_PART")!, indices = mesh.getIndices()!, index = Array.from(indices.getArray()!), torso = rig.parts.indexOf("torso");
  const at = new Vector3(), corner = (i: number) => corners.findIndex((p) => p.distanceTo(at.fromArray(pos.getElement(i, []))) < 2e-4);
  // Take each corner's copy from a face along the gap, so the weave runs straight across it.
  const face = [-1, -1, -1];
  for (let i = 0; i < index.length; i += 3) {
    if (part.getScalar(index[i]) !== torso) continue;
    const three = index.slice(i, i + 3), found = three.map(corner);
    if (found.includes(1) && found.filter((c) => c >= 0).length > 1) found.forEach((c, k) => { if (c >= 0) face[c] = three[k]; });
  }
  if (face.includes(-1)) throw new Error("The gap beside the zip has moved");
  indices.setArray(index.concat(face).some((i) => i > 65535) ? new Uint32Array([...index, ...face]) : new Uint16Array([...index, ...face]));
}
