import * as T from "three";
import type { AircraftId } from "./aircraft";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/** Rigid airframes with a second index for large meshes. Keep these meshes intact when batching. */
export const farAirframes: Partial<Record<AircraftId, string>> = {
  f15c: "f15c-eagle",
  heron: "heron-ut9",
  peregrine: "peregrine-hx27",
  tern: "tern-27",
  tomcat: "tomcat-205",
};
export const FAR_MIN_TRIANGLES = 5000;

/** One mesh's distant triangles over its own vertices. `source` is the full index length they were made from. */
export type FarMesh = { name: string; source: number; index: Uint32Array };
export type FarModel = { /** Metres a distant surface may stand from the real one. */ error: number; meshes: Map<string, FarMesh> };
type Header = { error: number; meshes: { name: string; source: number; count: number; bytes: number }[] };

// File: header length, JSON header padded to 4 bytes, then each index compressed in turn.
export function packFarModel(error: number, meshes: FarMesh[], encode: (index: Uint32Array) => Uint8Array) {
  const parts = meshes.map(({ index }) => encode(index));
  const header: Header = { error, meshes: meshes.map(({ name, source, index }, i) => ({ name, source, count: index.length, bytes: parts[i].length })) };
  const text = new TextEncoder().encode(JSON.stringify(header));
  const file = new Uint8Array(4 + text.length + parts.reduce((sum, part) => sum + part.length, 0));
  new DataView(file.buffer).setUint32(0, text.length, true);
  file.set(text, 4);
  let at = 4 + text.length;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}
export async function unpackFarModel(file: ArrayBuffer): Promise<FarModel> {
  await MeshoptDecoder.ready;
  const length = new DataView(file).getUint32(0, true);
  const { error, meshes } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Header;
  let at = 4 + length;
  return {
    error,
    meshes: new Map(meshes.map(({ name, source, count, bytes }) => {
      const index = new Uint32Array(count);
      MeshoptDecoder.decodeGltfBuffer(new Uint8Array(index.buffer), count, 4, new Uint8Array(file, at, bytes), "TRIANGLES");
      at += bytes;
      return [name, { name, source, index }];
    })),
  };
}

const loads = new Map<string, Promise<FarModel>>();
export function loadFarModel(url: string) {
  let load = loads.get(url);
  if (!load) loads.set(url, (load = fetch(url).then(async (response) => {
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return unpackFarModel(await response.arrayBuffer());
  })));
  return load;
}

const nearGeometry = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
/** The full-detail geometry behind a distant one, or the geometry itself. */
export const nearOf = (geometry: T.BufferGeometry) => nearGeometry.get(geometry) ?? geometry;

/** The mesh's distant geometry, sharing every vertex buffer; null when the file was made from another version of the model. */
export function farGeometry(near: T.BufferGeometry, mesh: FarMesh | undefined) {
  if (!mesh || near.index?.count !== mesh.source) return null;
  const far = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(near.attributes)) far.setAttribute(name, attribute);
  Object.assign(far.morphAttributes, near.morphAttributes);
  far.morphTargetsRelative = near.morphTargetsRelative;
  far.setIndex(new T.BufferAttribute(mesh.index, 1));
  if (!near.boundingSphere) near.computeBoundingSphere();
  far.boundingSphere = near.boundingSphere!.clone();
  nearGeometry.set(far, near);
  return far;
}

const position = new T.Vector3();
/** Farthest a distant surface may drift on screen, in drawn pixels. */
const MAX_DRIFT = 0.5;
/** Share by which the view must pass the switching distance again to switch back. */
const HYSTERESIS = 0.1;
/** Whether `error` metres is too small to see on an object reaching `reach` metres from `root`. */
export function looksFar(error: number, camera: T.PerspectiveCamera, root: T.Object3D, reach: number, pixels: number, wasFar: boolean) {
  // The hangar enlarges aircraft, which enlarges the error with them.
  const scale = root.matrixWorld.getMaxScaleOnAxis();
  const distance = camera.position.distanceTo(position.setFromMatrixPosition(root.matrixWorld)) - reach * scale;
  const drift = (error * scale * pixels) / (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2) * Math.max(distance, 1e-3));
  return drift < MAX_DRIFT * (wasFar ? 1 + HYSTERESIS : 1);
}
/** Swaps a model's heavy meshes for their distant versions as the camera moves away. */
export class FarParts {
  private far = false;
  private parts: { mesh: T.Mesh; near: T.BufferGeometry; far: T.BufferGeometry }[] = [];
  constructor(private root: T.Object3D, private model: FarModel) {
    root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return;
      const near: T.BufferGeometry = mesh.geometry, far = farGeometry(near, model.meshes.get(mesh.name));
      if (far) this.parts.push({ mesh, near, far });
    });
    // Measured over these parts only: flames and trails reach much further than the airframe.
    root.updateWorldMatrix(true, true);
    const toRoot = root.matrixWorld.clone().invert(), sphere = new T.Sphere();
    for (const { mesh, far } of this.parts) {
      sphere.copy(far.boundingSphere!).applyMatrix4(mesh.matrixWorld).applyMatrix4(toRoot);
      this.reach = Math.max(this.reach, sphere.center.length() + sphere.radius);
    }
  }
  /** Metres from the root to the farthest of the parts, before the root's own scale. */
  private reach = 0;
  get count() {
    return this.parts.length;
  }
  update(camera: T.PerspectiveCamera, pixels: number) {
    const far = looksFar(this.model.error, camera, this.root, this.reach, pixels, this.far);
    if (far === this.far) return;
    this.far = far;
    for (const part of this.parts) part.mesh.geometry = far ? part.far : part.near;
  }
  /** Restores the full model, so disposing it frees everything. */
  dispose() {
    for (const { mesh, near, far } of this.parts) { mesh.geometry = near; far.dispose(); }
    this.parts = [];
  }
}
