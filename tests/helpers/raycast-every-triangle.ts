import * as T from "three";
import type { Face } from "../../scripts/fit/geometry";

/** A plain three.js raycast against every triangle: the slow reference for the fit checks' tree.
 * Returns the first distance, and the ray as the mesh cast it: moving a ray into local space normalizes it again. */
export function raycastEveryTriangle(list: Face[]) {
  const positions = new Float64Array(list.flatMap(({ triangle: t }) => [t.a, t.b, t.c].flatMap((p) => p.toArray())));
  const mesh = new T.Mesh(new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(positions, 3)), new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const caster = new T.Raycaster();
  return (origin: T.Vector3, direction: T.Vector3) => {
    caster.set(origin, direction);
    return { distance: caster.intersectObject(mesh)[0]?.distance, ray: caster.ray.clone().applyMatrix4(mesh.matrixWorld) };
  };
}
