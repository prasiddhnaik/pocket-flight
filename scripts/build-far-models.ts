import { NodeIO } from "@gltf-transform/core";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { fileURLToPath } from "node:url";
import { Mesh, PropertyBinding, SkinnedMesh, Vector3 } from "three";
import { loadGeometryOnly } from "./geometry-loader";
import { FAR_MIN_TRIANGLES, farAirframes, packFarModel, type FarMesh } from "../src/aircraft/far-model";

// Writes the triangles drawn when an aircraft or its pilot is far from the camera.
// They index the model's own vertices, so the models are never rewritten. Run again after rebuilding either one.
const MODELS = [
  { id: "pilot", source: "pilot/fighter-pilot.glb", out: "pilot/fighter-pilot-far.bin", error: 0.01 },
  { id: "stormbird", source: "stormbird-hx40.gltf", out: "stormbird-hx40-far.bin", error: 0.01 },
];
/** Smaller meshes are not worth a second index. */
const MIN_TRIANGLES = 2000;
const NORMAL_WEIGHT = 0.3;

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const assets = new URL("../public/assets/", import.meta.url);
// Pass aircraft IDs to rebuild just those files, e.g. bun run far:build heron.
const selected = new Set(process.argv.slice(2));
for (const id of selected)
  if (!MODELS.some(model => model.id === id) && !Object.hasOwn(farAirframes, id)) throw new Error(`Unknown model: ${id}`);
for (const { id, source, out, error } of MODELS) {
  if (selected.size && !selected.has(id)) continue;
  const document = await new NodeIO().read(fileURLToPath(new URL(source, assets)));
  const meshes: FarMesh[] = [];
  for (const node of document.getRoot().listNodes()) {
    const primitives = node.getMesh()?.listPrimitives() ?? [];
    if (primitives.length !== 1) continue;
    const [primitive] = primitives;
    const index = Uint32Array.from(primitive.getIndices()!.getArray()!);
    if (index.length / 3 < MIN_TRIANGLES) continue;
    const position = Float32Array.from(primitive.getAttribute("POSITION")!.getArray()!);
    const normal = Float32Array.from(primitive.getAttribute("NORMAL")!.getArray()!);
    // Outfits show and hide whole parts of the pilot, so no simplified triangle may span two of them.
    const part = primitive.getAttribute("_PART")?.getArray(), kit = primitive.getAttribute("_KIT");
    const groups = new Map<string, number[]>();
    for (let i = 0; i < index.length; i += 3) {
      const key = `${part?.[index[i]]}/${kit?.getElement(index[i], [])}`;
      let group = groups.get(key);
      if (!group) groups.set(key, (group = []));
      group.push(index[i], index[i + 1], index[i + 2]);
    }
    const far: number[] = [];
    for (const group of groups.values()) {
      const [kept] = MeshoptSimplifier.simplifyWithAttributes(
        Uint32Array.from(group), position, 3, normal, 3, [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT], null, 0, error, ["ErrorAbsolute", "Prune"],
      );
      for (const vertex of kept) far.push(vertex);
    }
    meshes.push({ name: PropertyBinding.sanitizeNodeName(node.getName()), source: index.length, index: Uint32Array.from(far) });
  }
  await writeModel(source, out, error, meshes);
}

// Use the runtime loader for quantized, multi-material GLBs. Each primitive gets its own Three.js name.
for (const [id, asset] of Object.entries(farAirframes)) {
  if (selected.size && !selected.has(id)) continue;
  const source = asset + ".glb", error = 0.002;
  const { scene } = await loadGeometryOnly(new URL(source, assets), true);
  scene.updateMatrixWorld(true);
  const meshes: FarMesh[] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh) || node instanceof SkinnedMesh) return;
    const { index, attributes } = node.geometry;
    if (!index || index.count < FAR_MIN_TRIANGLES * 3) return;
    // The Tomcat only shows the instrument panel in the close view.
    for (let p = node.parent; p; p = p.parent) if (p.name === "CabinDetails") return;
    const scale = node.matrixWorld.getMaxScaleOnAxis();
    const point = new Vector3();
    const positions = new Float32Array(attributes.position.count * 3);
    const normals = new Float32Array(positions.length);
    for (let i = 0; i < attributes.position.count; i++) {
      point.fromBufferAttribute(attributes.position, i).multiplyScalar(scale).toArray(positions, 3 * i);
      point.fromBufferAttribute(attributes.normal, i).toArray(normals, 3 * i);
    }
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(index.array), positions, 3, normals, 3, [NORMAL_WEIGHT, NORMAL_WEIGHT, NORMAL_WEIGHT], null, 0, error, ["ErrorAbsolute"],
    );
    if (kept.length <= index.count * 0.8) meshes.push({ name: node.name, source: index.count, index: kept });
  });
  await writeModel(source, asset + "-far.bin", error, meshes);
}

async function writeModel(source: string, out: string, error: number, meshes: FarMesh[]) {
  const before = meshes.reduce((sum, mesh) => sum + mesh.source / 3, 0);
  const after = meshes.reduce((sum, mesh) => sum + mesh.index.length / 3, 0);
  const names = new Set(meshes.map(({ name }) => name));
  if (names.size !== meshes.length) throw new Error(`${source} repeats a mesh name.`);
  const bytes = packFarModel(error, meshes, (index) => MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index.buffer), index.length, 4, "TRIANGLES"));
  await Bun.write(new URL(out, assets), bytes);
  console.log(`${source}: ${meshes.length} meshes, ${before} -> ${after} triangles, ${(bytes.length / 1024).toFixed(0)} KB`);
}
