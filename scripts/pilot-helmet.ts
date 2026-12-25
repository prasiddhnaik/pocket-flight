import type { Primitive } from "@gltf-transform/core";
import { CylinderGeometry, LatheGeometry, MathUtils, SphereGeometry, Vector2, type BufferGeometry } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { headgear, trim } from "../src/aircraft/pilot-suits";
import { roundSurface, samplesOf, closeNeck } from "./pilot-surface";

/** One continuous reflection across each painted panel, on both pilots. Keep
 * the hard breaks around the ear cups and the lower rim. The life preserver's
 * padded lobes use the same treatment once refineHead has split them. */
export function polishKit(mesh: Primitive) {
  // The cheek panel stops a hair short of the ledge above it. Drop the ledge to meet it.
  const pos = mesh.getAttribute("POSITION")!, shell = samplesOf(mesh, "helmet");
  for (const { rest, normal, indices } of shell) {
    if (normal.y > -0.5 || Math.abs(rest.y - 1.6275) > 0.004 || Math.abs(rest.x) < 0.074 || Math.abs(rest.z) > 0.022) continue;
    for (const i of indices) pos.setElement(i, [rest.x, rest.y - 0.0018, rest.z]);
  }
  roundSurface(mesh, samplesOf(mesh, "helmet"), { crease: 0.65, passes: 24, limit: 0.0016 }, (p) => p.rest.y > 1.62);
  roundSurface(mesh, samplesOf(mesh, "collar"), { crease: 0.3, passes: 5, limit: 0.005 });
  closeNeck(mesh);
}

/** Closed pads in the same millimetre frame as the fitted garments. The
 * strap runs through the cushion. Its two anchors are on the ear cups. The
 * chin cushion and cheek pads fit her face. The rest is bolted to both shells. */
export function helmetLiner() {
  const pieces: [mask: number, finish: number, geometry: BufferGeometry][] = [];
  const blank = new SphereGeometry(1, 32, 48);
  const pad = mergeVertices(blank.deleteAttribute("uv").deleteAttribute("normal"));
  const p = pad.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const t = -p.getY(i);
    const seam = Math.exp(-(((Math.abs(t) - 0.78) / 0.055) ** 2));
    const loft = (1 - 0.25 * seam) / Math.pow(Math.max(0.04, 1 - t * t), 0.26);
    const height = 4.6 * p.getX(i) * loft, depth = 11.5 * p.getZ(i) * loft;
    p.setXYZ(i, 32 * t, 1570.4 + 8.7 * t * t + 0.85 * height - 0.53 * depth,
      -64 + 14 * t * t + 0.53 * height + 0.85 * depth);
  }
  pad.computeVertexNormals();
  pieces.push([0, trim.rubber, pad]);
  for (const side of [-1, 1]) {
    // The ear seals sit between the liner and the hard shell, behind the cheek.
    const ear = new SphereGeometry(1, 36, 32).scale(13, 58, 35);
    ear.rotateY(side * 0.25).translate(side * 69 - 1, 1658, -20);
    const points = ear.getAttribute("position");
    for (let i = 0; i < points.count; i++) {
      const taper = 1 - MathUtils.smoothstep(points.getY(i), 1613, 1648);
      points.setX(i, points.getX(i) - side * 14 * taper);
    }
    ear.computeVertexNormals();
    pieces.push([0, trim.rubber, ear]);
    // A keeper binds the folded tail of the visor strap to the band.
    const keeper = new RoundedBoxGeometry(5.8, 18.5, 9, 1, 2.2);
    keeper.rotateX(-0.15).translate(side * 110.2 - 1.05, 1677, 14);
    pieces.push([headgear, trim.rubber, keeper]);
    const fasten = (g: BufferGeometry) => g.rotateZ(-side * 1.86).rotateY(side * 0.22)
      .translate(side * 79.8 - 1.05, 1602, -10);
    const rim = [[3.6, -6], [9, -6], [10.9, -2.4], [10.9, 1.2], [9.5, 2.6], [6.7, 2.6], [5.9, 1.7], [5.9, 0], [3.6, -6]];
    pieces.push([headgear, trim.rubber, fasten(new LatheGeometry(rim.map(([r, h]) => new Vector2(r, h)), 40))]);
    pieces.push([headgear, trim.steel, fasten(new CylinderGeometry(5.3, 6.4, 3, 36).translate(0, 1.2, 0))]);
    pieces.push([headgear, trim.rubber, fasten(new CylinderGeometry(2.4, 2.7, 2.4, 6).translate(0, 3.1, 0))]);
  }
  return pieces;
}
