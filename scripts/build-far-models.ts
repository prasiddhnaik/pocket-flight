import { NodeIO } from "@gltf-transform/core";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { fileURLToPath } from "node:url";
import { PropertyBinding } from "three";
import { packFarModel, type FarMesh } from "../src/aircraft/far-model";

// Writes the triangles drawn when an aircraft or its pilot is far from the camera.
// They index the model's own vertices, so the models are never rewritten. Run again after rebuilding either one.
const MODELS = [
  { source: "pilot/fighter-pilot.glb", out: "pilot/fighter-pilot-far.bin", error: 0.01 },
  { source: "stormbird-hx40.gltf", out: "stormbird-hx40-far.bin", error: 0.01 },
];
/** Smaller meshes are not worth a second index. */
const MIN_TRIANGLES = 2000;
const NORMAL_WEIGHT = 0.3;

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const assets = new URL("../public/assets/", import.meta.url);
for (const { source, out, error } of MODELS) {
  const document = await new NodeIO().read(fileURLToPath(new URL(source, assets)));
  const meshes: FarMesh[] = [];
  let before = 0, after = 0;
  for (const node of document.getRoot().listNodes()) {
    const primitives = node.getMesh()?.listPrimitives() ?? [];
    if (primitives.length !== 1) continue;
    const [primitive] = primitives;
    const index = Uint32Array.from(primitive.getIndices()!.getArray()!);
    if (index.length / 3 < MIN_TRIANGLES) continue;
    const position = Float32Array.from(primitive.getAttribute("POSITION")!.getArray()!);
    const normal = Float32Array.from(primitive.getAttribute("NORMAL")!.getArray()!);
    // Outfits show and hide whole parts of the pilot, so no simplified triangle may span two of them.
    const part = primitive.getAttribute("_PART")?.getArray(), kit = primitive.getAttribute("_KIT")?.getArray();
    const groups = new Map<string, number[]>();
    for (let i = 0; i < index.length; i += 3) {
      const key = `${part?.[index[i]]}/${kit?.[index[i]]}`;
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
    before += index.length / 3;
    after += far.length / 3;
    meshes.push({ name: PropertyBinding.sanitizeNodeName(node.getName()), source: index.length, index: Uint32Array.from(far) });
  }
  const names = new Set(meshes.map(({ name }) => name));
  if (names.size !== meshes.length) throw new Error(`${source} repeats a mesh name.`);
  const bytes = packFarModel(error, meshes, (index) => MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index.buffer), index.length, 4, "TRIANGLES"));
  await Bun.write(new URL(out, assets), bytes);
  console.log(`${source}: ${meshes.length} meshes, ${before} -> ${after} triangles, ${(bytes.length / 1024).toFixed(0)} KB`);
}
