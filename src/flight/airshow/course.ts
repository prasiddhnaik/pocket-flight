import * as T from "three";
import { V } from "../../../scripts/tern-debut/coast";
import { islands } from "../../../scripts/tern-debut/rocks";
import { water } from "../../../scripts/tern-debut/water";
import { gates, type Routine } from "./routine";

export function course(scene: T.Scene) {
  const land = islands(true),
    sea = water(true);
  const rings = new T.Group();
  const loop = new T.TorusGeometry(9.8, 0.21, 7, 80);
  for (const point of gates) {
    const ring = new T.Mesh(
      loop,
      new T.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    ring.position.copy(point);
    rings.add(ring);
  }
  scene.add(sea.mesh);
  const cast = new T.Raycaster();
  const points = [
    V(0, 0, 8.4),
    V(5.72, 0, -3.45),
    V(-5.72, 0, -3.45),
    V(0, 2.7, -6.6),
  ];
  const previous = points.map(() => V());
  let revision = -1;
  // Sweep the nose, tail and wing tips over the actual rendered coastline,
  // including frames which span several simulation steps.
  function contact(r: Routine, q: T.Quaternion) {
    const at = V(r.x, r.y, r.z);
    const check =
      revision === r.revision &&
      (Math.abs(r.x) > 10 || Math.abs(r.z - 674) < 40);
    revision = r.revision;
    for (const [i, p] of points.entries()) {
      const tip = p.clone().applyQuaternion(q).add(at);
      const delta = tip.clone().sub(previous[i]);
      if (check && delta.lengthSq() > 0) {
        cast.far = delta.length();
        cast.set(previous[i], delta.normalize());
        if (cast.intersectObjects(land.children, true).length)
          r.miss("Clipped the rocks");
      }
      previous[i].copy(tip);
    }
  }
  // Leave the terrain transforms in course coordinates for raycasting.
  land.updateMatrixWorld(true);
  const group = new T.Group();
  scene.add(group);
  group.add(land, rings);
  function draw(r: Routine, q: T.Quaternion, spray: number) {
    group.visible = sea.mesh.visible = r.act === 2;
    if (!group.visible) return;
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    contact(r, q);
    group.position.set(-r.x, -r.y, -r.z);
    sea.update(r.y, r.z, r.x, spray);
    for (const [i, o] of rings.children.entries()) {
      const d = o.position.z - r.z;
      o.visible = i >= r.gate && d > 3 && d < 540;
      const mat = (o as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>).material;
      if (i === r.gate) mat.color.setRGB(3.6, 1.47, 0.19);
      else mat.color.setRGB(0.72, 1.65, 1.94);
      mat.opacity =
        T.MathUtils.smoothstep(d, 3, 20) *
        (1 - T.MathUtils.smoothstep(d, 300, 540));
    }
  }
  return { draw, dispose: () => sea.mesh.getRenderTarget().dispose() };
}
