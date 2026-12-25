import * as THREE from "three";
const V = THREE.Vector3;

// Emit indexed geometry directly. Paint variations share one draw per surface finish.
export class Batch {
  positions: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  tint = new THREE.Color();

  vertices(points: THREE.Vector3[], paint: number) {
    const start = this.positions.length / 3;
    this.tint.setHex(paint);
    for (const p of points) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(this.tint.r, this.tint.g, this.tint.b);
    }
    return start;
  }

  // Matching convex profiles, clockwise when viewed from the upper end.
  loft(lower: THREE.Vector3[], upper: THREE.Vector3[], paint: number) {
    const a = this.vertices(lower, paint),
      b = this.vertices(upper, paint);
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      this.indices.push(a + i, b + i, b + j, a + i, b + j, a + j);
      if (i > 0 && j !== 0) this.indices.push(a, a + i, a + j, b, b + j, b + i);
    }
  }

  mesh(name: string, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = !(material instanceof THREE.MeshBasicMaterial);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

export function outline(x: number, y: number, z: number, width: number, depth: number, cut = 0) {
  const l = x - width / 2,
    r = x + width / 2,
    f = z - depth / 2,
    a = z + depth / 2;
  if (!cut) return [new V(l, y, f), new V(r, y, f), new V(r, y, a), new V(l, y, a)];
  return [
    new V(l + cut, y, f),
    new V(r - cut, y, f),
    new V(r, y, f + cut),
    new V(r, y, a - cut),
    new V(r - cut, y, a),
    new V(l + cut, y, a),
    new V(l, y, a - cut),
    new V(l, y, f + cut),
  ];
}
