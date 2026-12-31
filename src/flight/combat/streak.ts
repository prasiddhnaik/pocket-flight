import * as T from "three";

const POINTS = 112;
const LIFE = 0.9;
const HALF_WIDTH = 0.55;
const HOT = new T.Color("#ffe9cf");
const COOL = new T.Color("#a8673c");

/** Fading line of light along a path. Starts narrow and spreads as it cools. */
export class Streak {
  readonly mesh: T.Mesh;
  private readonly path: { point: T.Vector3; age: number }[] = [];
  private readonly positions = new Float32Array(POINTS * 6 * 3);
  private readonly colors = new Float32Array(POINTS * 6 * 3);
  constructor(material: T.Material) {
    // Two crossed strips, each bright along its middle and black at its edges.
    const index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++)
      for (const strip of [0, 3])
        for (const side of [0, 1]) {
          const a = i * 6 + strip + side, b = a + 6;
          index.push(a, a + 1, b, b, a + 1, b + 1);
        }
    const geometry = new T.BufferGeometry().setIndex(index);
    geometry.setAttribute("position", new T.BufferAttribute(this.positions, 3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute("color", new T.BufferAttribute(this.colors, 3).setUsage(T.DynamicDrawUsage));
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.name = "Streak";
    this.mesh.frustumCulled = false;
  }
  add(point: T.Vector3) {
    if (this.path.at(-1)?.point.distanceToSquared(point)! < 1) return;
    this.path.push({ point: point.clone(), age: 0 });
    if (this.path.length > POINTS) this.path.shift();
  }
  /** False once the last of the light has gone. */
  update(dt: number) {
    for (const step of this.path) step.age += dt;
    while (this.path.length && this.path[0].age > LIFE) this.path.shift();
    const along = new T.Vector3(), across = new T.Vector3(), up = new T.Vector3(), at = new T.Vector3(), color = new T.Color();
    this.path.forEach(({ point, age }, i) => {
      along.subVectors(this.path[Math.min(i + 1, this.path.length - 1)].point, this.path[Math.max(i - 1, 0)].point).normalize();
      across.set(0, 1, 0).cross(along);
      if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
      across.normalize();
      up.crossVectors(along, across);
      const left = 1 - age / LIFE;
      [across, up].forEach((direction, strip) => {
        for (const side of [-1, 0, 1]) {
          const k = (i * 6 + strip * 3 + side + 1) * 3;
          at.copy(point).addScaledVector(direction, side * HALF_WIDTH * (0.12 + 0.88 * (1 - left))).toArray(this.positions, k);
          color.lerpColors(COOL, HOT, left ** 3).multiplyScalar(side ? 0 : left ** 1.6).toArray(this.colors, k);
        }
      });
    });
    const { geometry } = this.mesh;
    geometry.setDrawRange(0, Math.max(0, this.path.length - 1) * 24);
    geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true;
    return this.path.length > 0;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
