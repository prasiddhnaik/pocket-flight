// Canopies: glass that is dark from outside but clear from the seat, and frames that stand clear of the glass and skin.
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AircraftId } from "./aircraft";

/** Rubber seals round the edge of each pane, as thick as the radius in metres. */
const seals: Partial<Record<AircraftId, { frame: string; panes: [glass: RegExp, radius: number, spacing: number][] }>> = {
  // The model's own frames lie half inside the skin and show as torn black edges.
  heron: { frame: "Window_frames", panes: [[/^(Windshield|Crew_window_(Left|Right))$/, 0.0075, 0.02], [/^Cabin_window_/, 0.005, 0.035]] },
  finch: { frame: "Canopy_•_Cabin_•_satin_graphite", panes: [[/^Glass_/, 0.0085, 0.02]] },
};

export function fitCanopy(scene: T.Object3D, id: AircraftId) {
  scene.updateMatrixWorld(true);
  if (id === "stormbird") scene.traverse((node) => { if (node instanceof T.Mesh && node.name === "Canopy_mesh_4") node.geometry = settleGlass(node.geometry.clone()); });
  const seal = seals[id];
  const frame = seal && scene.getObjectByName(seal.frame);
  if (!seal || !(frame instanceof T.Mesh)) return;
  const toFrame = frame.matrixWorld.clone().invert(), beads: T.BufferGeometry[] = [];
  scene.traverse((node) => {
    const pane = node instanceof T.Mesh && seal.panes.find(([glass]) => glass.test(node.name));
    if (pane) beads.push(bead(paneEdge(node.geometry, toFrame.clone().multiply(node.matrixWorld)), pane[1], pane[2]));
  });
  if (id === "finch") {
    // The hoops and spine stay; the seals join them.
    const own = frame.geometry.clone();
    for (const name of Object.keys(own.attributes)) if (!/^(position|normal|uv)$/.test(name)) own.deleteAttribute(name);
    beads.push(own);
  }
  frame.geometry = mergeGeometries(beads.map((one) => one.index ? one.toNonIndexed() : one));
}

/**
 * The Stormbird's glass and arch share one surface and flicker, so the glass draws in 3 mm under the frame.
 * Its reflections also tear along uneven facets, so each face of the bubble takes the smooth direction of an ellipsoid.
 */
function settleGlass(geometry: T.BufferGeometry) {
  const { min, max } = new T.Box3().setFromBufferAttribute(geometry.attributes.position as T.BufferAttribute), middle = (min.z + max.z) / 2;
  geometry.translate(0, -min.y, -middle).scale(0.994, 0.995, 0.9985);
  const { position, normal } = geometry.attributes, half = new T.Vector3(max.x, max.y - min.y, (max.z - min.z) / 2);
  const smooth = new T.Vector3(), own = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    smooth.fromBufferAttribute(position, i).divide(half).divide(half).normalize();
    const facing = smooth.dot(own.fromBufferAttribute(normal, i));
    // The rim's flat faces keep their own.
    if (Math.abs(facing) > 0.6) normal.setXYZ(i, ...smooth.multiplyScalar(Math.sign(facing)).toArray());
  }
  return geometry.translate(0, min.y, middle);
}

/** The longest open edge of a pane, in order. */
export function paneEdge(geometry: T.BufferGeometry, matrix = new T.Matrix4()) {
  const positions = geometry.getAttribute("position"), index = geometry.index;
  const points: T.Vector3[] = [], welded = new Map<string, number>(), next = new Map<number, number>(), open = new Set<string>();
  const corner = (i: number) => {
    const point = new T.Vector3().fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(matrix);
    const key = point.toArray().map((value) => Math.round(value * 1e4)).join();
    if (!welded.has(key)) welded.set(key, points.push(point) - 1);
    return welded.get(key)!;
  };
  for (let i = 0; i < (index ?? positions).count; i += 3) {
    const triangle = [corner(i), corner(i + 1), corner(i + 2)];
    triangle.forEach((from, k) => {
      const to = triangle[(k + 1) % 3];
      if (from !== to && !open.delete(`${to},${from}`)) open.add(`${from},${to}`);
    });
  }
  for (const edge of open) { const [from, to] = edge.split(",").map(Number); next.set(from, to); }
  let longest: T.Vector3[] = [], reach = 0;
  while (next.size) {
    const loop: T.Vector3[] = [];
    for (let at = next.keys().next().value; at !== undefined && next.has(at);) { loop.push(points[at]); const to = next.get(at); next.delete(at); at = to; }
    const length = loop.reduce((sum, point, i) => sum + point.distanceTo(loop[(i + 1) % loop.length]), 0);
    if (length > reach) { longest = loop; reach = length; }
  }
  return longest;
}

function bead(edge: T.Vector3[], radius: number, spacing: number) {
  const outline = new T.CurvePath<T.Vector3>();
  edge.forEach((point, i) => outline.add(new T.LineCurve3(point, edge[(i + 1) % edge.length])));
  const count = Math.max(16, Math.round(outline.getLength() / spacing));
  const even = outline.getSpacedPoints(count).slice(0, count);
  return new T.TubeGeometry(new T.CatmullRomCurve3(even, true), count, radius, 6, true);
}

const outsideGlass = new WeakMap<T.Material, { tint: T.Color; opacity: number; reflection: number }>();
/** From the seat the glass keeps a trace of its tint; from outside, all of it. */
export function clearGlass(aircraft: T.Object3D, inside: boolean) {
  aircraft.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof T.MeshPhysicalMaterial) || !material.transparent || !/glass|glazing/i.test(material.name)) continue;
      if (!outsideGlass.has(material)) outsideGlass.set(material, { tint: material.blendColor.clone(), opacity: material.opacity, reflection: material.envMapIntensity });
      const { tint, opacity, reflection } = outsideGlass.get(material)!;
      // Finished glass filters what lies behind it by its blend colour; the rest is plain alpha.
      material.blendColor.copy(tint);
      if (inside) material.blendColor.multiplyScalar(1 / Math.max(tint.r, tint.g, tint.b, 1e-4)).lerp(new T.Color(1, 1, 1), 0.85).multiplyScalar(0.97);
      material.opacity = inside ? opacity * 0.2 : opacity;
      material.envMapIntensity = inside ? reflection * 0.08 : reflection;
    }
  });
}
