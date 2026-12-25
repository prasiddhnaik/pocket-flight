// Flies fixed camera paths over the real forest and prints what the tree field costs the CPU and the GPU upload.
// Run: bun scripts/measure-tree-field.ts
import * as T from "three";
import { plantForest } from "../src/world/environment-assets";
import { TREE_STRIDE, TreeField } from "../src/world/tree-field";

const FRAMES = 60 * 60;
const levels = { broadleaf: 4, round: 4, tall: 4, shrub: 2 };
const sites = plantForest([]);

const circle = (speed: number, radius: number, height: number, roll: number, fov: number) => (time: number, camera: T.PerspectiveCamera) => {
  const angle = (speed * time) / radius, x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
  camera.fov = fov;
  camera.position.set(x, height, z);
  camera.lookAt(x - Math.sin(angle) * 100, height - 6, z + Math.cos(angle) * 100);
  camera.rotateZ(roll * Math.sin(time * 1.3));
};
const paths = {
  "Finch chase, 45 m/s": circle(45, 480, 190, 0, 53),
  "Finch cockpit, rolling": circle(45, 480, 190, 0.7, 68),
  "Jet chase, 200 m/s": circle(200, 700, 260, 0, 58),
  "Jet cockpit, rolling": circle(200, 700, 260, 1.2, 82),
};

const results = Object.entries(paths).map(([path, pose]) => {
  const scene = new T.Scene();
  const models = new Map<string, T.BufferGeometry>();
  for (const [kind, count] of Object.entries(levels))
    for (let level = 0; level < count; level++) models.set(`${kind}_${level}`, new T.BoxGeometry());
  for (const model of models.values()) model.setAttribute("color", model.getAttribute("position"));
  const field = new TreeField(scene, models, sites);
  const fill = field["buckets"].fill.bind(field["buckets"]);
  const times: number[] = [];
  field["buckets"].fill = (...args) => {
    const start = performance.now();
    fill(...args);
    times.push((performance.now() - start) * 1000);
  };
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.2, 11000);
  const versions = new Map<T.InterleavedBuffer, number>();
  let sent = 0, uploads = 0, full = 0, fullUploads = 0;
  for (let frame = 0; frame < FRAMES; frame++) {
    pose(frame / 60, camera);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const refreshes = times.length;
    scene.onBeforeRender({} as T.WebGLRenderer, scene, camera, new T.BufferGeometry(), new T.Material(), new T.Group());
    const refreshed = times.length > refreshes;
    for (const mesh of field.children) {
      if (!mesh.visible) continue;
      const geometry = (mesh as T.Mesh).geometry as T.InstancedBufferGeometry;
      const buffer = (geometry.getAttribute("placeA") as T.InterleavedBufferAttribute).data;
      const version = versions.get(buffer);
      // Creating a buffer costs the same however it is filled afterwards, so it is left out.
      if (version !== undefined && refreshed) {
        full += geometry.instanceCount;
        fullUploads++;
      }
      if (version === buffer.version) continue;
      if (version !== undefined) {
        for (const range of buffer.updateRanges) sent += range.count / TREE_STRIDE;
        uploads += buffer.updateRanges.length;
      }
      versions.set(buffer, buffer.version);
      buffer.clearUpdateRanges();
      buffer.onUploadCallback();
    }
  }
  field.dispose();
  const kilobytes = (trees: number) => ((trees * TREE_STRIDE * 4) / 1024 / times.length).toFixed(1);
  return {
    path,
    refreshes: times.length,
    "KB per refresh": kilobytes(sent),
    "KB if fully rewritten": kilobytes(full),
    "uploads per refresh": (uploads / times.length).toFixed(1),
    "uploads if fully rewritten": (fullUploads / times.length).toFixed(1),
    "median fill, microseconds": times.sort((a, b) => a - b)[times.length >> 1].toFixed(1),
  };
});
console.log(`${sites.length} trees and shrubs, ${FRAMES} frames per path`);
console.table(results);
