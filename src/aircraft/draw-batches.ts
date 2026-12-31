import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { AircraftModel } from "./aircraft";
import { AureliaEffects } from "./aurelia/aurelia-effects";

/** Stops parts too small to fill one shadow-map texel from being drawn into the map. */
export function trimShadowCasters(root: T.Object3D, texel: number) {
  root.updateWorldMatrix(true, true);
  const sphere = new T.Sphere();
  root.traverse((node) => {
    if (!(node instanceof T.Mesh) || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh || !node.castShadow) return;
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    sphere.copy(node.geometry.boundingSphere!).applyMatrix4(node.matrixWorld);
    if (sphere.radius * 2 < texel) node.castShadow = false;
  });
}

const mergeable = (node: T.Object3D): node is T.Mesh<T.BufferGeometry, T.Material> =>
  node instanceof T.Mesh && !(node instanceof T.SkinnedMesh) && !(node instanceof T.InstancedMesh) &&
  !Array.isArray(node.material) && !node.material.transparent && !node.children.length &&
  !Object.keys(node.geometry.morphAttributes).length;

/**
 * Draws parts that never move relative to each other as one mesh per material.
 * `anchors` are the nodes that move, hide or break off; nothing merges across them.
 * Glass keeps separate meshes, because transparent parts are sorted by distance.
 */
export function mergeStaticParts(root: T.Object3D, anchors: ReadonlySet<T.Object3D>) {
  root.updateWorldMatrix(true, true);
  const groups = new Map<string, { anchor: T.Object3D; meshes: T.Mesh<T.BufferGeometry, T.Material>[] }>();
  const visit = (node: T.Object3D, anchor: T.Object3D) => {
    if (anchors.has(node)) anchor = node;
    else if (!node.visible) return;
    if (node !== anchor && mergeable(node)) {
      const { geometry, material } = node;
      const layout = Object.entries(geometry.attributes)
        .map(([name, a]) => `${name}:${a.itemSize}:${a.array.constructor.name}:${a.normalized}`).sort().join();
      const key = [anchor.id, material.uuid, node.castShadow, node.receiveShadow, node.renderOrder, node.frustumCulled, !!geometry.index, layout].join("|");
      const group = groups.get(key) ?? { anchor, meshes: [] };
      group.meshes.push(node);
      groups.set(key, group);
    }
    for (const child of node.children) visit(child, anchor);
  };
  visit(root, root);
  const toAnchor = new T.Matrix4();
  const replaced: T.Mesh[] = [];
  for (const { anchor, meshes } of groups.values()) {
    if (meshes.length < 2) continue;
    const copies = meshes.map((mesh) => {
      const copy = mesh.geometry.clone().applyMatrix4(toAnchor.copy(anchor.matrixWorld).invert().multiply(mesh.matrixWorld));
      // A mirrored part turns its faces inside out unless their winding is flipped too.
      if (toAnchor.determinant() < 0) flipFaces(copy);
      return copy;
    });
    const geometry = mergeGeometries(copies);
    if (!geometry) continue;
    const [first] = meshes;
    const merged = new T.Mesh(geometry, first.material);
    merged.name = `Merged ${first.material.name}`;
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.renderOrder = first.renderOrder;
    merged.frustumCulled = first.frustumCulled;
    merged.onBeforeRender = first.onBeforeRender;
    anchor.add(merged);
    replaced.push(...meshes);
  }
  for (const mesh of replaced) mesh.removeFromParent();
  const kept = new Set<T.BufferGeometry>();
  root.traverse((node) => { if (node instanceof T.Mesh) kept.add(node.geometry); });
  for (const mesh of replaced) if (!kept.has(mesh.geometry)) mesh.geometry.dispose();
  return replaced.length;
}

function flipFaces(geometry: T.BufferGeometry) {
  const { index } = geometry;
  if (!index) {
    const order = Uint32Array.from({ length: geometry.attributes.position.count }, (_, i) => i - (i % 3) + [0, 2, 1][i % 3]);
    for (const a of Object.values(geometry.attributes)) {
      const source = a.array.slice();
      order.forEach((from, to) => { for (let c = 0; c < a.itemSize; c++) a.array[to * a.itemSize + c] = source[from * a.itemSize + c]; });
    }
    return;
  }
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, b);
  }
}

const AURELIA_MOVING = /^(Aileron|Elevator|Flap|Fan|Rudder|Nose_steering|Nose_wheel|Main_wheel|Wing_|LandingGear|Display_|Canopy)/;

/** Cuts the Aurelia's draws for flight. Tools that inspect parts by name load the model without this. */
export function batchAircraft(aircraft: Pick<AircraftModel, "id" | "effects" | "cockpit" | "group" | "wings" | "gear">) {
  if (aircraft.id !== "aurelia") return 0;
  const { effects, cockpit, group } = aircraft;
  const names = new Set([...(cockpit?.replaces ?? []), ...(effects instanceof AureliaEffects ? effects.animatedNodes : [])]);
  // Merged parts stay inside the loaded model, where the detailed cockpit cuts away the old cabin.
  const anchors = new Set<T.Object3D>([...group.children, ...aircraft.wings, aircraft.gear]);
  group.traverse((node) => {
    // Glazing and deck parts keep their names: the cockpit carve looks them up.
    if (AURELIA_MOVING.test(node.name) || names.has(node.name) || cockpit?.carve?.keep.test(node.name)) anchors.add(node);
  });
  return mergeStaticParts(group, anchors);
}
