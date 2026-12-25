import { expect, test } from "bun:test";
import * as T from "three";
import { TREE_STRIDE, TreeBuckets, TreeField, type TreeSite } from "../src/world/tree-field";

const levels: Record<string, number> = { broadleaf: 4, round: 4, tall: 4, palm: 3, shrub: 2 };
const kinds = Object.keys(levels);
const forest = Array.from({ length: 6000 }, (_, i): TreeSite => ({
  kind: kinds[i % kinds.length],
  x: ((i * 73.1) % 1740) - 870,
  y: (i * 7) % 90,
  z: ((i * 41.7) % 1700) - 850,
  scale: 1 + (i % 9) / 5,
  yaw: i,
  stretch: 1,
  shade: 0.8 + (i % 7) / 20,
}));

function plant(sites: readonly TreeSite[]) {
  const scene = new T.Scene();
  const models = new Map<string, T.BufferGeometry>();
  for (const kind of kinds)
    for (let level = 0; level < levels[kind]; level++) {
      const model = new T.BoxGeometry();
      model.setAttribute("color", model.getAttribute("position"));
      models.set(`${kind}_${level}`, model);
    }
  const field = new TreeField(scene, models, sites);
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.2, 11000);
  const refresh = () => {
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    scene.onBeforeRender({} as T.WebGLRenderer, scene, camera, new T.BufferGeometry(), new T.Material(), new T.Group());
  };
  return { field, camera, refresh };
}

const placesOf = (mesh: T.Object3D) => {
  const geometry = (mesh as T.Mesh).geometry as T.InstancedBufferGeometry;
  return { count: geometry.instanceCount, buffer: (geometry.getAttribute("placeA") as T.InterleavedBufferAttribute).data };
};

/** Does what three's WebGLAttributes does, so tests see the bytes the GPU would hold. */
function fakeGpu() {
  const held = new Map<T.InterleavedBuffer, { data: Float32Array; version: number }>();
  const sent = { trees: 0, uploads: 0 };
  return {
    sent,
    held,
    draw(field: TreeField) {
      for (const mesh of field.children) {
        if (!mesh.visible) continue;
        const { buffer } = placesOf(mesh);
        const source = buffer.array as Float32Array;
        const copy = held.get(buffer);
        if (!copy) held.set(buffer, { data: source.slice(), version: buffer.version });
        else if (copy.version < buffer.version) {
          const ranges = buffer.updateRanges.length ? buffer.updateRanges : [{ start: 0, count: source.length }];
          for (const { start, count } of ranges) {
            copy.data.set(source.subarray(start, start + count), start);
            sent.trees += count / TREE_STRIDE;
            sent.uploads++;
          }
          copy.version = buffer.version;
          buffer.clearUpdateRanges();
        } else continue;
        buffer.onUploadCallback();
      }
    },
  };
}

const rows = (data: Float32Array, count: number) =>
  Array.from({ length: count }, (_, i) => data.subarray(i * TREE_STRIDE, (i + 1) * TREE_STRIDE).join()).sort();

/** What a field that had never drawn before would show from here. */
function expectSameAsFresh(field: TreeField, camera: T.PerspectiveCamera, gpu: ReturnType<typeof fakeGpu>, sites: readonly TreeSite[]) {
  const fresh = plant(sites);
  fresh.camera.copy(camera);
  fresh.refresh();
  field.children.forEach((mesh, i) => {
    const own = placesOf(mesh), other = placesOf(fresh.field.children[i]);
    expect([mesh.name, mesh.visible, own.count]).toEqual([mesh.name, other.count > 0, other.count]);
    if (own.count) expect(rows(gpu.held.get(own.buffer)!.data, own.count)).toEqual(rows(other.buffer.array as Float32Array, other.count));
  });
}

/** A fast, rolling flight across the forest, far enough each step that every step refreshes. */
function pose(camera: T.PerspectiveCamera, step: number) {
  const angle = step * 0.03;
  camera.position.set(Math.cos(angle) * 520, 160 + 60 * Math.sin(step * 0.05), Math.sin(angle * 1.7) * 520);
  camera.lookAt(-Math.sin(angle) * 900, 20, Math.cos(angle) * 900);
  camera.rotateZ(Math.sin(step * 0.09));
}

test("after a long flight the GPU holds exactly the trees a fresh field would draw, level by level", () => {
  const { field, camera, refresh } = plant(forest);
  const gpu = fakeGpu();
  for (let step = 0; step < 240; step++) {
    pose(camera, step);
    refresh();
    gpu.draw(field);
    if (step % 20 === 0) expectSameAsFresh(field, camera, gpu, forest);
  }
});

test("a refresh sends only the trees that changed, not every tree in view", () => {
  const { field, camera, refresh } = plant(forest);
  const gpu = fakeGpu();
  let shown = 0, drawn = 0;
  for (let step = 0; step < 230; step++) {
    camera.position.set(-800 + step * 7, 210, 80);
    camera.lookAt(camera.position.x + 100, 200, 90);
    refresh();
    gpu.draw(field);
    // The first draw creates the buffers; after that, a full rewrite would send every tree shown.
    if (!step) continue;
    for (const mesh of field.children) {
      if (!mesh.visible) continue;
      shown += placesOf(mesh).count;
      drawn++;
    }
  }
  expect(gpu.sent.trees).toBeGreaterThan(0);
  expect(gpu.sent.trees).toBeLessThan(shown * 0.5);
  expect(gpu.sent.uploads).toBeLessThanOrEqual(drawn);
});

test("nothing is uploaded when a refresh finds the same trees", () => {
  const { field, camera, refresh } = plant([forest[1]]);
  const gpu = fakeGpu();
  const { x, y, z } = forest[1];
  for (const nudge of [0, 10, 20]) {
    camera.position.set(x, y + 20 + nudge, z);
    refresh();
    gpu.draw(field);
  }
  expect(field.drawn.round).toEqual([1, 0, 0, 0]);
  expect(gpu.sent.uploads).toBe(0);
});

test("changes made while nothing is drawn still reach the GPU later", () => {
  const { field, camera, refresh } = plant(forest);
  const gpu = fakeGpu();
  for (let step = 0; step < 90; step++) {
    pose(camera, step);
    refresh();
    // Scenery hidden for a while: the hook still runs, but three uploads nothing.
    if (step < 10 || step > 60) gpu.draw(field);
  }
  expectSameAsFresh(field, camera, gpu, forest);
});

test("a tree keeps its slot while its level and cell stay in view", () => {
  const buckets = new TreeBuckets(forest, levels);
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(new T.PerspectiveCamera(60, 2, 0.2, 11000).projectionMatrix, new T.Matrix4()),
  );
  buckets.fill(new T.Vector3(0, 100, 0), frustum);
  const before = buckets.buffers.get("round")!.map((data) => data.slice());
  buckets.fill(new T.Vector3(0, 100, 0), frustum);
  expect(buckets.buffers.get("round")).toEqual(before);
});

test("a parked camera that widens its view, changes shape or rolls gets the trees at the new edges", () => {
  const change: Record<string, (camera: T.PerspectiveCamera) => void> = {
    // Chase to cockpit eases the view from about 50 to 82 degrees after the camera has stopped moving.
    widen: (camera) => { camera.fov = 82; },
    resize: (camera) => { camera.aspect = 2.6; },
    roll: (camera) => { camera.rotateZ(Math.PI / 2); },
  };
  for (const [name, apply] of Object.entries(change)) {
    const { field, camera, refresh } = plant(forest);
    const gpu = fakeGpu();
    camera.position.set(-700, 60, 0);
    camera.lookAt(0, 40, 0);
    refresh();
    gpu.draw(field);
    const before = JSON.stringify(field.drawn);
    apply(camera);
    refresh();
    gpu.draw(field);
    expect([name, JSON.stringify(field.drawn) === before]).toEqual([name, false]);
    expectSameAsFresh(field, camera, gpu, forest);
  }
});

test("a camera that has barely moved does no work", () => {
  const { field, camera, refresh } = plant(forest);
  camera.position.set(0, 200, 0);
  refresh();
  const versions = () => field.children.map((mesh) => placesOf(mesh).buffer.version);
  const before = versions();
  camera.position.x += 2;
  camera.rotateY(0.01);
  camera.fov += 0.05;
  refresh();
  expect(versions()).toEqual(before);
});
