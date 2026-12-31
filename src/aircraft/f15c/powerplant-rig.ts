import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { F15C_MUZZLE } from "../../flight/cannon";
import { F15C_NOZZLE } from "./design";
import { gunBlur, gunCurves, gunShake, type GunCurves } from "./gun-spool";

const nozzlePart = /^(?:(?:Convergent_petal|Divergent_petal|Nozzle_actuator|Nozzle_link|Nozzle_hinge)_(Left|Right)_\d+|(?:Nozzle_throat|Nozzle_exit|Afterburner_liner)_(Left|Right))$/;
/** Nozzle travel, in metres, too small to see. The damped engine power never quite settles. */
const NOZZLE_STEP = 1e-4;
const rotorPart = /^(?:Gun_(?:barrel|muzzle_face)_[1-6]|M61_(?:front_retainer|rear_retainer|center_hub))$/;
const smooth = (z: number, a: number, b: number) => {
  const t = MathUtils.clamp((z - a) / (b - a), 0, 1);
  return [t * t * (3 - 2 * t), 6 * t * (1 - t) / (b - a)];
};
export function nozzleAperture(power: number, burner: number) {
  // Estimated visual travel; the production engine's area-control schedule is
  // not simulated. Preserve rest at shutdown, contract dry, then open in AB.
  const dry = MathUtils.smoothstep(power, .05, .88), wet = MathUtils.clamp(burner, 0, 1);
  return { throat: MathUtils.lerp(-.012 * dry, .025, wet), exit: MathUtils.lerp(-.035 * dry, .035, wet) };
}
type NozzleMesh = {
  mesh: Mesh; original: BufferGeometry; geometry: BufferGeometry;
  positions: BufferAttribute; normals: BufferAttribute;
  rest: Float32Array; restNormals: Float32Array; profile: Float32Array;
};
export class F15CPowerplantRig {
  readonly rotor = new Group();
  readonly movingRoots: Object3D[] = [];
  private nozzles: NozzleMesh[] = [];
  private batches: { mesh: Mesh; parts: NozzleMesh[] }[] = [];
  private rotorParents: { mesh: Object3D; parent: Object3D }[] = [];
  private blurParts: { mesh: Mesh; material: MeshStandardMaterial; original: MeshStandardMaterial }[] = [];
  private throat = NaN;
  private exit = NaN;
  constructor(root: Object3D, private readonly curves: GunCurves = gunCurves([])) {
    const nodes: Object3D[] = [];
    root.traverse(node => nodes.push(node));
    for (const node of nodes) {
      const match = node.name.match(nozzlePart);
      if (!(node instanceof Mesh) || !match) continue;
      const original = node.geometry, geometry = original.clone();
      node.geometry = geometry;
      const positions = geometry.getAttribute("position") as BufferAttribute;
      const normals = geometry.getAttribute("normal") as BufferAttribute;
      positions.setUsage(DynamicDrawUsage); normals.setUsage(DynamicDrawUsage);
      const rest = Float32Array.from(positions.array), restNormals = Float32Array.from(normals.array);
      const profile = new Float32Array(positions.count * 7);
      const centerX = (match[1] ?? match[2]) === "Right" ? F15C_NOZZLE.x : -F15C_NOZZLE.x;
      for (let i = 0; i < positions.count; i++) {
        const x = rest[i * 3] - centerX, y = rest[i * 3 + 1] - F15C_NOZZLE.y, z = rest[i * 3 + 2];
        const r = Math.hypot(x, y), [a, da] = smooth(z, F15C_NOZZLE.stations[0], F15C_NOZZLE.stations[1]), [b, db] = smooth(z, F15C_NOZZLE.stations[1], F15C_NOZZLE.stations[2]);
        profile.set([x / r, y / r, r, a * (1 - b), b, da * (1 - b) - a * db, db], i * 7);
      }
      geometry.computeBoundingBox(); geometry.boundingBox!.expandByScalar(.036);
      geometry.computeBoundingSphere(); geometry.boundingSphere!.radius += .036;
      this.nozzles.push({ mesh: node, original, geometry, positions, normals, rest, restNormals, profile });
      this.movingRoots.push(node);
    }
    const barrels = nodes.filter(node => rotorPart.test(node.name) && node.parent);
    this.rotor.name = "F15C_gun_rotor";
    if (barrels.length) {
      barrels[0].parent!.add(this.rotor);
      this.rotor.position.copy(F15C_MUZZLE);
      root.updateWorldMatrix(true, true);
      for (const mesh of barrels) {
        this.rotorParents.push({ mesh, parent: mesh.parent! });
        this.rotor.attach(mesh);
      }
      this.movingRoots.push(this.rotor);
    }
    // At speed the barrels are replaced by a blurred cylinder, so they cannot appear to run backward.
    for (const name of ["Gun_barrel_blur", "Gun_blur_bores"]) {
      const mesh = root.getObjectByName(name);
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) continue;
      const original = mesh.material, material = original.clone();
      material.transparent = true;
      mesh.material = material;
      this.blurParts.push({ mesh, material, original });
    }
    this.apply(0, 0, 0);
  }
  /** In flight the petals share draws. Each actuator still writes its own slice of the buffers. */
  batchNozzles() {
    if (this.batches.length) return;
    const groups = new Map<string, NozzleMesh[]>();
    for (const part of this.nozzles) {
      const { mesh } = part;
      // The inspection view measures each exit ring by name.
      if (!mesh.parent || !mesh.visible || mesh.children.length || mesh.name.startsWith("Nozzle_exit_") || Array.isArray(mesh.material) || mesh.material.transparent) continue;
      mesh.updateMatrix();
      const key = [mesh.parent.id, mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, mesh.frustumCulled, mesh.matrix.elements].join("|");
      const group = groups.get(key) ?? [];
      group.push(part);
      groups.set(key, group);
    }
    for (const parts of groups.values()) {
      if (parts.length < 2) continue;
      const geometry = mergeGeometries(parts.map(part => part.geometry));
      if (!geometry) continue;
      const first = parts[0].mesh;
      const batch = first.clone(false);
      batch.name = "Nozzle petals and linkages";
      batch.onBeforeRender = first.onBeforeRender;
      batch.geometry = geometry;
      geometry.computeBoundingSphere();
      geometry.boundingSphere!.radius += .036;
      for (const [key, name] of [["positions", "position"], ["normals", "normal"]] as const) {
        const attribute = geometry.getAttribute(name) as BufferAttribute;
        attribute.setUsage(DynamicDrawUsage);
        let offset = 0;
        for (const part of parts) {
          const length = part[key].array.length;
          part[key].array = attribute.array.subarray(offset, offset + length);
          offset += length;
        }
      }
      first.parent!.add(batch);
      this.batches.push({ mesh: batch, parts });
      this.movingRoots.push(batch);
      for (const { mesh } of parts) mesh.removeFromParent();
    }
  }
  apply(power: number, burner: number, gunAngle: number, gunSpeed = 0) {
    this.rotor.rotation.z = -gunAngle;
    const blur = gunBlur(gunSpeed);
    const [shakeX, shakeY] = gunShake(this.curves, gunSpeed, gunAngle);
    this.rotor.position.set(F15C_MUZZLE.x + shakeX, F15C_MUZZLE.y + shakeY, F15C_MUZZLE.z);
    this.rotor.visible = blur < 1;
    for (const { mesh, material } of this.blurParts) {
      mesh.visible = blur > 0;
      material.opacity = blur;
      mesh.position.x = shakeX;
      mesh.position.y = shakeY;
    }
    const { throat, exit } = nozzleAperture(power, burner);
    if (throat === this.throat && exit === this.exit) return;
    const closed = throat === 0 && exit === 0;
    if (!closed && Math.abs(throat - this.throat) < NOZZLE_STEP && Math.abs(exit - this.exit) < NOZZLE_STEP) return;
    this.throat = throat; this.exit = exit;
    for (const { positions, normals, rest, restNormals, profile } of this.nozzles) {
      const p = positions.array, n = normals.array;
      if (closed) { p.set(rest); n.set(restNormals); }
      else for (let j = 0, k = 0; j < rest.length; j += 3, k += 7) {
        const ux = profile[k], uy = profile[k + 1], r = profile[k + 2];
        const d = profile[k + 3] * throat + profile[k + 4] * exit;
        const dz = profile[k + 5] * throat + profile[k + 6] * exit;
        p[j] = rest[j] + ux * d; p[j + 1] = rest[j + 1] + uy * d;
        // Inverse-transpose Jacobian keeps the authored faceted/smooth normals.
        const nr = restNormals[j] * ux + restNormals[j + 1] * uy;
        const nt = (-restNormals[j] * uy + restNormals[j + 1] * ux) / (1 + d / r);
        const nx = nr * ux - nt * uy, ny = nr * uy + nt * ux, nz = restNormals[j + 2] - dz * nr;
        const scale = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        n[j] = nx * scale; n[j + 1] = ny * scale; n[j + 2] = nz * scale;
      }
      positions.needsUpdate = true; normals.needsUpdate = true;
    }
    for (const { mesh: { geometry } } of this.batches) {
      geometry.attributes.position.needsUpdate = geometry.attributes.normal.needsUpdate = true;
    }
  }
  dispose() {
    for (const { mesh, parts } of this.batches) {
      mesh.parent?.add(...parts.map(part => part.mesh));
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.batches = [];
    for (const { mesh, original, geometry } of this.nozzles) { mesh.geometry = original; geometry.dispose(); }
    this.rotor.rotation.set(0, 0, 0);
    this.rotor.updateWorldMatrix(true, true);
    for (const { mesh, parent } of this.rotorParents) parent.attach(mesh);
    this.rotor.removeFromParent();
    for (const { mesh, material, original } of this.blurParts) { mesh.material = original; material.dispose(); mesh.visible = false; }
    this.blurParts = [];
    this.nozzles = []; this.rotorParents = [];
  }
}
