/** Add the visible pieces of the cropped jacket and halter to the existing skinned draw call. */
import type { Accessor, Primitive } from "@gltf-transform/core";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import rig from "../src/aircraft/pilot-rig.json";
import { suits, trim } from "../src/aircraft/pilot-suits";

type Point = [number, number, number];
type Pattern = {
  vertices: [keyof typeof trim | "torso", Point, Point, [string, number][]][];
  indices: number[];
  changes: Record<string, [number, ...Point][]>;
};

export function addNightflare(body: Primitive, joints: string[]) {
  const bytes = readFileSync(new URL("./nightflare.json.gz", import.meta.url));
  const { vertices, indices, changes }: Pattern = JSON.parse(gunzipSync(bytes).toString());
  const start = body.getAttribute("POSITION")!.getCount();
  const extend = (accessor: Accessor, count: number) => {
    const original = accessor.getArray()!;
    const Kind = original.constructor as new (length: number) => typeof original;
    const result = new Kind(original.length + count * accessor.getElementSize());
    result.set(original);
    accessor.setArray(result);
  };
  for (const accessor of body.listAttributes()) extend(accessor, vertices.length);
  // Only sizing deltas exist on the exposed torso and top. Zero padding keeps the
  // shell, cuffs and zipper rigid under the figure and secondary motion controls.
  for (const target of body.listTargets()) {
    for (const accessor of target.listAttributes()) extend(accessor, vertices.length);
    for (const [i, x, y, z] of changes[target.getName()] ?? [])
      target.getAttribute("POSITION")!.setElement(start + i, [x, y, z]);
  }
  const jointIds = new Map(joints.map((name, i) => [name, i]));
  vertices.forEach(([kind, position, normal, bones], i) => {
    const skin = [0, 0, 0, 0], weights = [0, 0, 0, 0];
    bones.forEach(([name, weight], k) => {
      const id = jointIds.get(name);
      if (id === undefined) throw new Error("Unknown Nightflare joint " + name);
      skin[k] = id;
      weights[k] = weight;
    });
    const v = start + i;
    body.getAttribute("POSITION")!.setElement(v, position);
    body.getAttribute("NORMAL")!.setElement(v, normal);
    body.getAttribute("JOINTS_0")!.setElement(v, skin);
    body.getAttribute("WEIGHTS_0")!.setElement(v, weights);
    body.getAttribute("COLOR_0")!.setElement(v, [1, 1, 1]);
    body.getAttribute("_PART")!.setScalar(v, rig.parts.indexOf(kind === "torso" ? "torso" : "tailoring"));
    body.getAttribute("_KIT")!.setElement(v, [suits.nightflare, kind === "torso" ? 0 : trim[kind]]);
  });
  const index = body.getIndices()!, first = index.getCount();
  extend(index, indices.length);
  index.getArray()!.set(indices.map(i => start + i), first);
}
