import * as T from "three";

// The island's trees, built to cost almost nothing. Models come from scripts/build-tropical-trees.py.
//
// There is one draw per kind and level, however many trees exist, and no scene object per tree or
// per cell. Trees are grouped once into grid cells; when the camera has moved enough, cells that
// came into view, left it or changed level are swapped in or out of each draw's buffer, and only
// that part goes to the GPU. Lighting is worked out per vertex, so a leaf pixel only
// costs fog and tone mapping, and there is no transparency, so nothing is shaded twice.

export type TreeSite = {
  kind: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  /** Width against height, so copies of a model differ. */
  stretch: number;
  shade: number;
};

const CELL_SIZE = 64;
/** Numbers per tree in a draw's buffer: x, y, z, scale, then cos yaw, sin yaw, stretch, shade. */
export const TREE_STRIDE = 8;
/** Distance, in metres at normal zoom, where each level gives way to the next. */
export const TREE_LEVELS = [90, 280, 700] as const;
/** Undergrowth stops here: beyond it, a shrub is smaller than a pixel worth drawing. */
export const SHRUB_REACH = 300;
/** Cells this close draw even when behind the camera, so their shadows stay on the ground in view. */
const ALWAYS_NEAR = 170;
const REFRESH_DISTANCE = 6;
/** About 3.6 degrees about any axis, as a quaternion dot product. Rolling moves the view's corners too. */
const REFRESH_TURN = 0.9995;
/** Share by which the view can widen or narrow, from zoom, field of view or window shape. */
const REFRESH_WIDTH = 0.01;

/** Far away, gaps between trees are smaller than a pixel, so most of them can go. */
export function keptFraction(distance: number) {
  if (distance < 650) return 1;
  if (distance < 1100) return 0.6;
  return 0.35;
}

export function levelAt(distance: number, levels: number) {
  const level = TREE_LEVELS.findIndex((reach) => distance < reach);
  return Math.min(level < 0 ? TREE_LEVELS.length : level, levels - 1);
}

/** The trees one draw shows, packed at the front of its buffer in no particular order. */
class TreeDraw {
  readonly buffer: Float32Array;
  count = 0;
  /** Slots written since the last upload: the first, and one past the last. */
  changedFrom = Infinity;
  changedTo = 0;
  private readonly trees: Int32Array;
  private readonly holes: number[] = [];

  /** `packed` and `slots` belong to the kind: every tree's numbers, and its slot in whichever draw has it. */
  constructor(private readonly packed: Float32Array, private readonly slots: Int32Array) {
    this.buffer = new Float32Array(packed.length);
    this.trees = new Int32Array(slots.length);
  }

  add(tree: number) {
    this.put(tree, this.holes.pop() ?? this.count++);
  }

  remove(tree: number) {
    this.holes.push(this.slots[tree]);
  }

  /** Moves trees from the end into any holes left over, last hole first so the end is never a hole. */
  close() {
    if (!this.holes.length) return;
    this.holes.sort((a, b) => b - a);
    for (const hole of this.holes) if (hole !== --this.count) this.put(this.trees[this.count], hole);
    this.holes.length = 0;
  }

  uploaded() {
    this.changedFrom = Infinity;
    this.changedTo = 0;
  }

  private put(tree: number, slot: number) {
    this.trees[slot] = tree;
    this.slots[tree] = slot;
    const from = tree * TREE_STRIDE, to = slot * TREE_STRIDE;
    for (let i = 0; i < TREE_STRIDE; i++) this.buffer[to + i] = this.packed[from + i];
    if (slot < this.changedFrom) this.changedFrom = slot;
    if (slot >= this.changedTo) this.changedTo = slot + 1;
  }
}

/** One cell's trees of one kind, and how many of them are in which draw. Level -1 is none. */
type Run = { kind: string; draws: TreeDraw[]; start: number; count: number; level: number; shown: number };
type Cell = { x: number; y: number; z: number; radius: number; runs: Run[]; inView: boolean };

/** Sorts sites into cells once, then keeps draw buffers in step with the view in a few microseconds. */
export class TreeBuckets {
  readonly kinds: string[];
  readonly cells: Cell[] = [];
  /** Per kind, per level: what the next draw should show. */
  readonly draws = new Map<string, TreeDraw[]>();

  constructor(sites: readonly TreeSite[], levels: Record<string, number>) {
    this.kinds = Object.keys(levels);
    const grouped = new Map<string, TreeSite[]>();
    for (const site of sites) {
      const key = `${Math.floor(site.x / CELL_SIZE)},${Math.floor(site.z / CELL_SIZE)}`;
      const list = grouped.get(key) ?? [];
      list.push(site);
      grouped.set(key, list);
    }
    const packed = new Map<string, Float32Array>();
    const cursor = new Map<string, number>();
    for (const kind of this.kinds) {
      const total = sites.filter((site) => site.kind === kind).length;
      const data = new Float32Array(total * TREE_STRIDE), slots = new Int32Array(total);
      packed.set(kind, data);
      cursor.set(kind, 0);
      this.draws.set(kind, Array.from({ length: levels[kind] }, () => new TreeDraw(data, slots)));
    }
    for (const list of grouped.values()) {
      let x = 0,
        y = 0,
        z = 0;
      for (const site of list) {
        x += site.x;
        y += site.y;
        z += site.z;
      }
      x /= list.length;
      y /= list.length;
      z /= list.length;
      let radius = 0;
      const runs: Run[] = [];
      for (const kind of this.kinds) {
        const own = list.filter((site) => site.kind === kind);
        if (!own.length) continue;
        const start = cursor.get(kind)!;
        const data = packed.get(kind)!;
        own.forEach((site, i) => {
          const at = (start + i) * TREE_STRIDE;
          data[at] = site.x;
          data[at + 1] = site.y;
          data[at + 2] = site.z;
          data[at + 3] = site.scale;
          data[at + 4] = Math.cos(site.yaw);
          data[at + 5] = Math.sin(site.yaw);
          data[at + 6] = site.stretch;
          data[at + 7] = site.shade;
          radius = Math.max(radius, Math.hypot(site.x - x, site.y - y, site.z - z) + site.scale * (kind === "palm" ? 12 : 3.4));
        });
        runs.push({ kind, draws: this.draws.get(kind)!, start, count: own.length, level: -1, shown: 0 });
        cursor.set(kind, start + own.length);
      }
      this.cells.push({ x, y, z, radius, runs, inView: false });
    }
  }

  get buffers() {
    return new Map(Array.from(this.draws, ([kind, row]) => [kind, row.map((draw) => draw.buffer)]));
  }

  get counts() {
    return new Map(Array.from(this.draws, ([kind, row]) => [kind, row.map((draw) => draw.count)]));
  }

  /** Puts every cell in view into the draw for its level, touching only cells that changed. */
  fill(position: T.Vector3, frustum: T.Frustum, zoom = 1) {
    const sphere = TreeBuckets.sphere;
    for (const cell of this.cells) {
      const distance = sphere.center.set(cell.x, cell.y, cell.z).distanceTo(position);
      sphere.radius = cell.radius;
      const inView = distance <= ALWAYS_NEAR || frustum.intersectsSphere(sphere);
      if (!inView && !cell.inView) continue;
      cell.inView = inView;
      const seen = distance / zoom;
      const kept = keptFraction(seen);
      const coarseness = levelAt(seen, Infinity);
      for (const run of cell.runs) {
        const drawn = inView && !(run.kind === "shrub" && seen > SHRUB_REACH);
        const level = drawn ? Math.min(coarseness, run.draws.length - 1) : -1;
        const shown = drawn ? Math.ceil(run.count * kept) : 0;
        if (level === run.level && shown === run.shown) continue;
        // Thinning at the same level only moves the difference.
        const same = level === run.level ? Math.min(shown, run.shown) : 0;
        for (let i = same; i < run.shown; i++) run.draws[run.level].remove(run.start + i);
        for (let i = same; i < shown; i++) run.draws[level].add(run.start + i);
        run.level = level;
        run.shown = shown;
      }
    }
    for (const row of this.draws.values()) for (const draw of row) draw.close();
  }

  private static sphere = new T.Sphere();
}

const PLACE = `
attribute vec4 placeA;
attribute vec4 placeB;
vec3 treeTurn(vec3 v) { return vec3(placeB.x * v.x + placeB.y * v.z, v.y, placeB.x * v.z - placeB.y * v.x); }
vec3 treePlace(vec3 v) { return treeTurn(vec3(v.x * placeB.z, v.y, v.z * placeB.z)) * placeA.w + placeA.xyz; }
`;
const vertexShader = `
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
${PLACE}
attribute vec3 color;
uniform vec3 sunDirection, sunLight, skyLight, groundLight;
varying vec3 vColour;
void main() {
  vec3 n = treeTurn(normal);
  // Leaves pass light, so the sun wraps a little way round the crown.
  float sun = max(0., dot(n, sunDirection) * .78 + .22);
  vec3 light = mix(groundLight, skyLight, .5 + .5 * n.y) + sunLight * sun;
  // Each tree leans a little warm or cool, by where it stands.
  float warm = fract(placeA.x * .37 + placeA.z * .71);
  vColour = color * mix(vec3(.94, 1.02, .96), vec3(1.08, 1., .84), warm) * placeB.w * light * RECIPROCAL_PI;
  vec4 mvPosition = viewMatrix * vec4(treePlace(position), 1.);
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
varying vec3 vColour;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vColour, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Which levels of each kind throw a shadow. Far trees and undergrowth do not need to. */
const CASTS_SHADOW: Record<string, number> = { broadleaf: 2, round: 2, tall: 2, palm: 2, shrub: 0 };

export class TreeField extends T.Group {
  private readonly buckets: TreeBuckets;
  private readonly draws: { draw: TreeDraw; mesh: T.Mesh; geometry: T.InstancedBufferGeometry; buffer: T.InstancedInterleavedBuffer }[] = [];
  private readonly lit = {
    sunDirection: { value: new T.Vector3(0, 1, 0) },
    sunLight: { value: new T.Vector3() },
    skyLight: { value: new T.Vector3() },
    groundLight: { value: new T.Vector3() },
  };
  private readonly lastPosition = new T.Vector3(Infinity, 0, 0);
  private readonly lastTurn = new T.Quaternion();
  private readonly eye = new T.Vector3();
  private readonly turn = new T.Quaternion();
  private readonly scaling = new T.Vector3();
  private readonly frustum = new T.Frustum();
  private readonly viewProjection = new T.Matrix4();
  private lastZoom = 0;
  private lastWide = 0;
  private lastTall = 0;
  private lastCamera: T.Camera | null = null;
  private sun: T.DirectionalLight | null = null;
  private sky: T.HemisphereLight | null = null;
  private readonly scene: T.Scene;
  private readonly previousHook: T.Scene["onBeforeRender"];

  constructor(scene: T.Scene, models: ReadonlyMap<string, T.BufferGeometry>, sites: readonly TreeSite[]) {
    super();
    this.name = "Tree field";
    const levels: Record<string, number> = {};
    for (const name of models.keys()) {
      const [kind, level] = name.split("_");
      levels[kind] = Math.max(levels[kind] ?? 0, Number(level) + 1);
    }
    this.buckets = new TreeBuckets(sites, levels);
    const material = (side: T.Side) => {
      const made = new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side,
        fog: true,
        uniforms: T.UniformsUtils.merge([T.UniformsLib.fog]),
      });
      Object.assign(made.uniforms, this.lit);
      return made;
    };
    const solid = material(T.FrontSide),
      // Palm fronds are single sheets, seen from both sides.
      sheet = material(T.DoubleSide);
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    depth.onBeforeCompile = (shader) => {
      shader.vertexShader = PLACE + shader.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = treePlace(position);");
    };
    depth.customProgramCacheKey = () => "tree-field-depth";
    for (const kind of this.buckets.kinds) {
      this.buckets.draws.get(kind)!.forEach((draw, level) => {
        const source = models.get(`${kind}_${level}`)!;
        const geometry = new T.InstancedBufferGeometry();
        geometry.setIndex(source.index);
        for (const name of ["position", "normal", "color"]) geometry.setAttribute(name, source.getAttribute(name));
        const buffer = new T.InstancedInterleavedBuffer(draw.buffer, TREE_STRIDE);
        buffer.setUsage(T.DynamicDrawUsage);
        // Until the renderer really uploads, which it skips while the trees are hidden, changes add up.
        buffer.onUpload(() => draw.uploaded());
        geometry.setAttribute("placeA", new T.InterleavedBufferAttribute(buffer, 4, 0));
        geometry.setAttribute("placeB", new T.InterleavedBufferAttribute(buffer, 4, 4));
        geometry.instanceCount = 0;
        const mesh = new T.Mesh(geometry, kind === "palm" ? sheet : solid);
        mesh.name = `${kind} level ${level}`;
        mesh.frustumCulled = false;
        mesh.castShadow = level < (CASTS_SHADOW[kind] ?? 0);
        mesh.customDepthMaterial = depth;
        this.add(mesh);
        this.draws.push({ draw, mesh, geometry, buffer });
      });
    }
    // This must run before the renderer gathers its draw list. That is when it uploads buffers
    // and reads visibility, so anything later would draw a frame of stale trees.
    this.scene = scene;
    this.previousHook = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      this.previousHook.apply(scene, args);
      this.prepare(scene, args[2]);
    };
  }

  private prepare(scene: T.Object3D, camera: T.Camera) {
    this.updateLights(scene);
    // The renderer has just brought the camera's matrices up to date.
    camera.matrixWorld.decompose(this.eye, this.turn, this.scaling);
    const zoom = (camera as T.PerspectiveCamera).zoom ?? 1;
    const wide = camera.projectionMatrix.elements[0], tall = camera.projectionMatrix.elements[5];
    if (
      camera === this.lastCamera &&
      zoom === this.lastZoom &&
      Math.abs(wide / this.lastWide - 1) < REFRESH_WIDTH &&
      Math.abs(tall / this.lastTall - 1) < REFRESH_WIDTH &&
      this.eye.distanceToSquared(this.lastPosition) < REFRESH_DISTANCE * REFRESH_DISTANCE &&
      Math.abs(this.turn.dot(this.lastTurn)) > REFRESH_TURN
    )
      return;
    this.lastCamera = camera;
    this.lastZoom = zoom;
    this.lastWide = wide;
    this.lastTall = tall;
    this.lastPosition.copy(this.eye);
    this.lastTurn.copy(this.turn);
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.buckets.fill(this.eye, this.frustum, zoom);
    for (const { draw, mesh, geometry, buffer } of this.draws) {
      geometry.instanceCount = draw.count;
      mesh.visible = draw.count > 0;
      const end = Math.min(draw.changedTo, draw.count);
      if (draw.changedFrom >= end) continue;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(draw.changedFrom * TREE_STRIDE, (end - draw.changedFrom) * TREE_STRIDE);
      buffer.needsUpdate = true;
    }
  }

  private updateLights(scene: T.Object3D) {
    if (!this.sun || !this.sky) {
      for (const child of scene.children) {
        if (child instanceof T.DirectionalLight) this.sun = child;
        if (child instanceof T.HemisphereLight) this.sky = child;
      }
    }
    const { sunDirection, sunLight, skyLight, groundLight } = this.lit;
    if (this.sun) {
      sunDirection.value.subVectors(this.sun.position, this.sun.target.position).normalize();
      const c = this.sun.color, i = this.sun.intensity;
      sunLight.value.set(c.r * i, c.g * i, c.b * i);
    }
    if (this.sky) {
      const i = this.sky.intensity;
      skyLight.value.set(this.sky.color.r * i, this.sky.color.g * i, this.sky.color.b * i);
      groundLight.value.set(this.sky.groundColor.r * i, this.sky.groundColor.g * i, this.sky.groundColor.b * i);
    }
  }

  /** Trees drawn in the last refresh, per kind and level, for checks and tuning. */
  get drawn() {
    return Object.fromEntries(this.buckets.counts);
  }

  dispose() {
    this.scene.onBeforeRender = this.previousHook;
    const materials = new Set<T.Material>();
    this.traverse((node) => {
      if (!(node instanceof T.Mesh)) return;
      materials.add(node.material as T.Material);
      if (node.customDepthMaterial) materials.add(node.customDepthMaterial);
      node.geometry.dispose();
    });
    materials.forEach((material) => material.dispose());
    this.removeFromParent();
  }
}
