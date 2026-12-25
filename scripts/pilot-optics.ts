/** The classic visor fitted to the shared helmet. Model in millimetres in the
 * rig's rest frame, with the glass facing -Z. It replaces the marked export's
 * pinched lens on both pilots and keeps its head joint. */
import { Accessor, type Document, type Primitive } from "@gltf-transform/core";
import * as T from "three";
import { ParametricGeometry } from "three/addons/geometries/ParametricGeometry.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { optic } from "../src/aircraft/pilot-suits";

type Finish = (typeof optic)[keyof typeof optic];
const width = 72, height = 26, thickness = 2.6;

/** The upper edge fits the brow strip and the lower edge follows the oxygen
 * mask. Sweep the lens around the head with a second curve from brow to nose. */
function surface(s: number, t: number, out: T.Vector3) {
  // Roll off the sweep at the temples, where the existing clips end 62 mm
  // forward of the origin. Leave the optical centre and the brow unchanged.
  const u = 2 * s - 1, angle = 1.33 * u - 0.115 * u ** 7, x = 96 * Math.sin(angle);
  const brow = 1758 - 78 * u ** 2 + 30 * u ** 4;
  const bridge = 1659 + 24 * Math.exp(-(Math.abs(x / 33) ** 1.7)) + 4 * u ** 12;
  const y = T.MathUtils.lerp(brow, bridge, t);
  const depth = 38 + 96 * Math.cos(angle) - 0.0057 * (y - 1705) ** 2
    - 6 * t ** 3 * (1 - u * u) - 24 * u * u * (1 - u * u) * (1 - t) ** 2;
  return out.set(x - 1.05, y, -depth);
}

type Piece = { finish: Finish; geometry: T.BufferGeometry };
function lens(): Piece[] {
  const outer = new ParametricGeometry(surface, width, height);
  const inner = outer.clone(), p = inner.getAttribute("position"), n = inner.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    const normal = new T.Vector3().fromBufferAttribute(n, i);
    const back = new T.Vector3().fromBufferAttribute(p, i).addScaledVector(normal, -thickness);
    p.setXYZ(i, back.x, back.y, back.z);
    n.setXYZ(i, -normal.x, -normal.y, -normal.z);
  }
  const index = inner.index!.array;
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];

  // Walk once round the cut edge. The return joins the two optical surfaces
  // even under the rubber channel, including the short ends inside the clamps.
  const outline: number[] = [];
  for (let i = 0; i < width; i++) outline.push(i);
  for (let j = 0; j < height; j++) outline.push(j * (width + 1) + width);
  for (let i = width; i > 0; i--) outline.push(height * (width + 1) + i);
  for (let j = height; j > 0; j--) outline.push(j * (width + 1));
  const edge = new T.BufferGeometry(), points: number[] = [], uv: number[] = [], faces: number[] = [];
  const front = outer.getAttribute("position"), steps = 10;
  const at = (i: number) => new T.Vector3().fromBufferAttribute(front, outline[(i + outline.length) % outline.length]);
  for (let i = 0; i <= outline.length; i++) {
    const a = at(i), b = new T.Vector3().fromBufferAttribute(p, outline[i % outline.length]);
    const across = a.clone().sub(b).normalize();
    const outward = at(i + 1).sub(at(i - 1)).normalize().cross(across).normalize();
    for (let j = 0; j <= steps; j++) {
      // A continuous half-round gasket closes the actual thickness of the lens.
      const angle = (Math.PI * j) / steps;
      const v = a.clone().lerp(b, 0.5 - 0.5 * Math.cos(angle)).addScaledVector(outward, 2.15 * Math.sin(angle));
      points.push(...v.toArray());
      uv.push(i / outline.length, j / steps);
      if (i === outline.length || j === steps) continue;
      const first = i * (steps + 1) + j, next = first + steps + 1;
      faces.push(first, first + 1, next, next, first + 1, next + 1);
    }
  }
  edge.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  edge.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  edge.setIndex(faces);
  edge.computeVertexNormals();
  return [
    { finish: optic.glass, geometry: outer },
    { finish: optic.glass, geometry: inner },
    { finish: optic.seal, geometry: edge },
  ];
}

/** Each clamp fits the strap already on the shell. The stepped rings have
 * real bevels and a recessed centre so grazing light catches the fasteners. */
function clamp(side: number): Piece[] {
  const pieces: Piece[] = [];
  function mount(finish: Finish, g: T.BufferGeometry, y = 1684) {
    // Cant the plate towards the cut edge and nest it against the strap.
    g.rotateZ(-side * Math.PI / 2).translate(-side * 97, 0, 0)
      .rotateY(side * 0.22).translate(side * 97 - 1.05, y, -57.8);
    pieces.push({ finish, geometry: g });
  }
  function ring(finish: Finish, profile: [number, number][]) {
    mount(finish, new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), 48));
  }
  mount(optic.seal, mergeVertices(new RoundedBoxGeometry(41, 9, 31, 2, 4).translate(0, 97, 0)));
  ring(optic.graphite, [[14, 99], [14, 102.1], [13.1, 103.15], [10.6, 103.15]]);
  ring(optic.titanium, [[10.6, 103.15], [10.1, 103.7], [9.3, 103.7], [8.8, 103.15]]);
  ring(optic.seal, [[8.8, 103.15], [8.3, 102.7], [6.4, 102.7], [5.8, 103.3]]);
  ring(optic.titanium, [[5.8, 103.3], [5.1, 104.45], [3.2, 104.45], [2.7, 104.1], [2.7, 102.6], [3.55, 100.1], [14, 99]]);
  mount(optic.graphite, new T.CylinderGeometry(3.2, 3.2, 2.4, 6).translate(0, 101.8, 0));
  for (const y of [1667.8, 1700.2])
    mount(optic.brass, new T.CylinderGeometry(1.55, 2.2, 2.9, 20).translate(0, 101.45, 0), y);
  return pieces;
}

export function addOptics(doc: Document, mesh: Primitive) {
  const pieces = [...lens(), ...clamp(-1), ...clamp(1)];
  const attrs = { POSITION: "position", NORMAL: "normal", TEXCOORD_0: "uv" } as const;
  const count = pieces.reduce((sum, piece) => sum + piece.geometry.getAttribute("position").count, 0);
  const finish = new Float32Array(count);
  const triangles: number[] = [];
  let start = 0;
  for (const [slot, piece] of pieces.entries()) {
    const { geometry: g } = piece;
    g.scale(0.001, 0.001, 0.001);
    const size = g.getAttribute("position").count;
    finish.fill(piece.finish, start, start + size);
    // The front and rear each get half the top of the UV sheet. Keep each
    // fitting in a separate tile below for editing and painting in Blender.
    const uv = g.getAttribute("uv");
    const tile = slot - 2;
    // Three maps each box face and each cylinder cap across the entire tile.
    // Separate these charts so the metal can take individually painted marks.
    for (const [j, group] of g.groups.entries()) {
      const island = new Set<number>();
      for (let k = group.start; k < group.start + group.count; k++) island.add(g.index?.getX(k) ?? k);
      for (const k of island) uv.setXY(k, ((j % 3) + 0.02 + 0.96 * uv.getX(k)) / 3, (Math.floor(j / 3) + 0.02 + 0.96 * uv.getY(k)) / 2);
    }
    for (let i = 0; i < size; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      if (slot < 2) uv.setXY(i, 0.005 + 0.5 * slot + u * 0.49, 0.405 + v * 0.59);
      else uv.setXY(i, 0.004 + (tile % 6) / 6 + u * 0.157, 0.004 + Math.floor(tile / 6) * 0.13 + v * 0.12);
    }
    for (let i = 0; i < (g.index?.count ?? size); i++) triangles.push(start + (g.index?.getX(i) ?? i));
    start += size;
  }
  for (const name of mesh.listSemantics()) {
    const attr = mesh.getAttribute(name)!, old = attr.getArray()!, size = attr.getElementSize();
    const joined = old instanceof Uint8Array ? new Uint8Array(count * size) : new Float32Array(count * size);
    let offset = 0;
    if (Object.hasOwn(attrs, name)) {
      for (const { geometry } of pieces) {
        const a = geometry.getAttribute(attrs[name as keyof typeof attrs]);
        joined.set(a.array, offset);
        offset += a.array.length;
      }
    } else {
      // All of the hardware uses the original glass's head joint and weights.
      for (; offset < joined.length; offset += size) joined.set(old.subarray(0, size), offset);
    }
    attr.setArray(joined);
  }
  mesh.getIndices()!.setArray(count > 65535 ? new Uint32Array(triangles) : new Uint16Array(triangles));
  mesh.setAttribute("_OPTIC", doc.createAccessor().setType(Accessor.Type.SCALAR).setArray(finish).setBuffer(doc.getRoot().listBuffers()[0]));
}
