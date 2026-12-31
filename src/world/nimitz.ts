import * as T from "three";
import { createNimitzIsland } from "./nimitz-island";
import { createHull } from "./nimitz-hull";
import { createDeckCrew, createTowTractor } from "./nimitz-crew";
import { createParkedTomcat } from "./nimitz-airwing";
import { Batch, outline } from "./nimitz-geometry";
import {
  bridge,
  catapult,
  deckWires,
  nimitz,
  wireHeight,
  type DeckMotion,
  type WirePose,
} from "./nimitz-layout";
import type { Obstacle } from "./world";

type Spot = [x: number, z: number, yaw: number];
const parkedTomcats: Spot[] = [
  ...[-48, -32, -16, 0, 16, 32, 99, 115].map((z): Spot => [24.7, z, 1.26]),
  // Leave the port-side turn from the angled landing area clear for extended wings.
  [-30.55, 116, -0.06],
];
const tractors: Spot[] = [
  [24, -59, 0.41],
  [19, 43, -0.21],
  [18, 81, 0.16],
  [-36, 14, -0.2],
];
export function carrierObstacles() {
  const result: Obstacle[] = [];
  const add = (x: number, z: number, radius: number, height: number) =>
    result.push({ x: x + nimitz.x, z: z + nimitz.z, radius, y: nimitz.y + height, label: "USS Nimitz" });
  for (let i = -12; i <= 12; i += 6) add(bridge.x, bridge.z + i, 5.9, 21.5);
  add(bridge.x, bridge.z, 2.3, 42);
  for (const [x, z, yaw] of parkedTomcats) {
    for (const d of [-6, 0, 5])
      add(x + d * Math.sin(yaw), z + d * Math.cos(yaw), d < 0 ? 1.7 : 3.75, d === 5 ? 5 : 3.2);
  }
  for (const [x, z] of tractors) add(x, z, 1.45, 1.25);
  return result;
}

function deflector() {
  const batch = new Batch();
  function plate(x: number, y: number, z: number, w: number, h: number, d: number, tint: number) {
    batch.loft(outline(x, y - h / 2, z, w, d), outline(x, y + h / 2, z, w, d), tint);
  }
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 2.22;
    plate(x, -0.12, 2.1, 2.18, 0.21, 4.2, 0x535f66);
    for (let j = 0; j < 8; j++) plate(x, 0.002, 0.27 + 0.52 * j, 2.1, 0.025, 0.46, 0x787975);
    for (const s of [-1, 1]) plate(x + s * 0.93, -0.26, 2.1, 0.12, 0.19, 4.12, 0x94a1a9);
    for (let j = 0; j < 5; j++) plate(x, -0.27, 0.1 + j * 0.98, 2.1, 0.14, 0.08, 0xadb3b7);
    plate(x, 0.02, 4.1, 2.12, 0.09, 0.14, 0xcf973a);
  }
  const mesh = batch.mesh(
    "Jet blast deflector",
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  mesh.matrixAutoUpdate = true;
  mesh.position.set(catapult.x, 0.022, catapult.z + 12);
  return mesh;
}

// The panel rotates around its deck hinge. Each support pivots at its
// footing, with the exposed piston spanning the rest of the moving gap.
function createLaunchEquipment(panel: T.Mesh) {
  const root = new T.Group();
  root.name = "Catapult equipment";
  const steel = new T.MeshStandardMaterial({ color: 0x78848d, metalness: 0.32, roughness: 0.41 });
  const chrome = new T.MeshStandardMaterial({ color: 0xc7d2d9, metalness: 0.36, roughness: 0.26 });
  const ochre = new T.MeshStandardMaterial({ color: 0xffb12a, roughness: 0.54 });
  const shoe = new T.Mesh(new T.BoxGeometry(0.29, 0.14, 1.14), steel);
  shoe.name = "Launch shuttle";
  root.add(shoe);
  const saddle = new T.Mesh(new T.BoxGeometry(0.25, 0.11, 0.32), ochre);
  saddle.position.set(0, 0.08, 0.12);
  shoe.add(saddle);
  const coupling = new T.Mesh(new T.BoxGeometry(0.102, 0.091, 0.55).translate(0, 0, 0.275), chrome);
  coupling.name = "Shuttle coupling";
  coupling.position.set(0, 0.08, 0.14);
  shoe.add(coupling);
  const cylinder = (radius: number) => new T.CylinderGeometry(radius, radius, 1, 10).translate(0, 0.5, 0);
  const sleeves = new T.InstancedMesh(cylinder(0.118), steel, 4);
  const rams = new T.InstancedMesh(cylinder(0.068), chrome, 4);
  sleeves.name = "Deflector cylinders";
  rams.name = "Deflector pistons";
  let lastLift = 0;
  root.add(sleeves, rams);
  const up = new T.Vector3(0, 1, 0),
    axis = new T.Vector3(),
    base = new T.Vector3();
  const matrix = new T.Matrix4(),
    scale = new T.Vector3(1, 1, 1),
    rotation = new T.Quaternion();
  function update(z: number, hookup: number, lift: number, motion?: DeckMotion) {
    shoe.position.set(catapult.x, 0.052, z);
    coupling.rotation.x = -0.38 * hookup;
    coupling.visible = hookup > 0.01;
    const tucked = motion
      ? T.MathUtils.smoothstep(motion.recovery, 0.28, 0.6) *
        (1 - T.MathUtils.smoothstep(motion.recovery, 4.3, 4.74))
      : 0;
    shoe.position.y -= 0.16 * tucked;
    sleeves.visible = rams.visible = lift > 0.005;
    if (!sleeves.visible || lift === lastLift) return;
    lastLift = lift;
    for (let i = 0; i < 4; i++) {
      const x = catapult.x + (i - 1.5) * 3.32;
      base.set(x, -0.12, panel.position.z + 4.09);
      axis.set(0, 2.24 * Math.sin(-panel.rotation.x), 2.24 * Math.cos(-panel.rotation.x) - 4.09);
      const length = axis.length();
      rotation.setFromUnitVectors(up, axis.normalize());
      scale.y = 1.78;
      sleeves.setMatrixAt(i, matrix.compose(base, rotation, scale));
      scale.y = length - 1.7;
      rams.setMatrixAt(i, matrix.compose(base.addScaledVector(axis, 1.7), rotation, scale));
    }
    sleeves.computeBoundingSphere();
    rams.computeBoundingSphere();
    sleeves.instanceMatrix.needsUpdate = rams.instanceMatrix.needsUpdate = true;
  }
  return { root, update };
}

// No per-frame allocations or timeline state. Scrubbing a replay reconstructs
// the same deflector angle and condensation from aircraft position and time.
function softDisc() {
  const data = new Uint8Array(64 * 64 * 4).fill(255);
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
    data[i * 4 + 3] = Math.round(255 * Math.max(0, 1 - r * r) ** 3);
  }
  const map = new T.DataTexture(data, 64, 64);
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function steamTrail(map: T.Texture) {
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(384 * 3), 3);
  geometry.setAttribute("position", positions);
  const mist = new T.Points(
    geometry,
    new T.PointsMaterial({
      size: 5.2,
      map,
      transparent: true,
      depthWrite: false,
      opacity: 0.19,
      color: 0xe8f0f2,
    }),
  );
  mist.name = "Shuttle steam";
  mist.frustumCulled = false;
  function update(distance: number, time: number, trackStart: number, motion?: DeckMotion) {
    mist.visible = !!motion && motion.stroke > 0 && motion.recovery < 3.1;
    if (!mist.visible || !motion) return;
    const { stroke, recovery } = motion;
    const { smoothstep } = T.MathUtils;
    mist.material.opacity = 0.25 * smoothstep(stroke, 0, 0.18) * (1 - smoothstep(recovery, 0.45, 3.1));
    // Each puff originates at a fixed slot. Derive its age from the time
    // the accelerating carriage passed it, so the cloud stays behind.
    const count = Math.min(
      positions.count,
      1 + Math.floor((distance / catapult.stroke) * (positions.count - 1)),
    );
    for (let i = 0; i < count; i++) {
      const d = (catapult.stroke * i) / (positions.count - 1);
      const age = stroke * (1 - Math.sqrt(d / Math.max(distance, 0.01))) + recovery;
      const spread = 0.22 + Math.min(3, age * 1.22);
      const curl = Math.sin(2.35 * time + d * 0.73);
      const seed = i * (i + 19.31);
      positions.setXYZ(
        i,
        catapult.x + age * 0.82 + spread * (0.6 * curl + 0.54 * Math.cos(seed * 3.17)),
        0.12 + age * (0.56 + 0.23 * Math.sin(seed * 1.73) + 0.18 * curl),
        trackStart - d + spread * 0.7 * Math.sin(seed * 2.31),
      );
    }
    geometry.setDrawRange(0, count);
    positions.needsUpdate = true;
  }
  return { mist, update };
}

// Two taut spans per wire, sharing a movable vertex at the shoe.
function arrestingCables() {
  const mesh = new T.InstancedMesh(
    new T.CylinderGeometry(0.046, 0.046, 1, 10).translate(0, 0.5, 0),
    new T.MeshStandardMaterial({ color: 0x242933, roughness: 0.52, metalness: 0.26 }),
    deckWires.length * 2,
  );
  mesh.name = "Arresting cables";
  mesh.receiveShadow = mesh.castShadow = true;
  const along = new T.Vector3(0, 1, 0),
    anchor = new T.Vector3(),
    direction = new T.Vector3();
  const scale = new T.Vector3(1, 1, 1),
    rotation = new T.Quaternion(),
    matrix = new T.Matrix4();
  function span(i: number, end: { x: number; z: number }, x: number, y: number, z: number) {
    anchor.set(end.x, wireHeight, end.z);
    direction.set(x, y, z).sub(anchor);
    scale.y = direction.length();
    rotation.setFromUnitVectors(along, direction.normalize());
    mesh.setMatrixAt(i, matrix.compose(anchor, rotation, scale));
  }
  function setWire(index: number, pose?: WirePose) {
    const wire = deckWires[index];
    const { x, z } = pose ?? wire.center;
    const y = pose?.y ?? wireHeight;
    span(index * 2, wire.left, x, y, z);
    span(index * 2 + 1, wire.right, x, y, z);
  }
  deckWires.forEach((_, index) => setWire(index));
  mesh.computeBoundingSphere();
  let active: number | undefined;
  function update(pose?: WirePose) {
    if (!pose && active === undefined) return;
    if (active !== undefined && active !== pose?.index) setWire(active);
    if (pose) setWire(pose.index, pose);
    mesh.computeBoundingSphere();
    mesh.instanceMatrix.needsUpdate = true;
    active = pose?.index;
  }
  return { mesh, update };
}

export function createNimitz(map: T.Texture) {
  const group = new T.Group();
  group.name = "USS Nimitz (CVN-68)";
  group.position.set(nimitz.x, nimitz.y, nimitz.z);
  const island = createNimitzIsland();
  island.position.set(bridge.x, 0, bridge.z);
  const panel = deflector();
  const cables = arrestingCables();
  group.add(cables.mesh);
  const disc = softDisc();
  const trail = steamTrail(disc);
  const shadows: T.Matrix4[] = [];
  const details = new T.Group();
  details.name = "Flight deck crew and equipment";
  group.add(createHull(map), island, details, panel, trail.mist);
  function places(model: T.Group, spots: Spot[], width = 1.5, length = 1.24, parent = details) {
    for (const [x, z, yaw] of spots)
      shadows.push(
        new T.Matrix4()
          .makeRotationY(yaw)
          .scale(new T.Vector3(width, 1, length))
          .setPosition(x, 0.035, z),
      );
    model.updateMatrixWorld(true);
    model.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      const mesh = new T.InstancedMesh(part.geometry, part.material, spots.length);
      mesh.name = model.name;
      mesh.castShadow = mesh.receiveShadow = true;
      spots.forEach(([x, z, yaw], i) => {
        mesh.setMatrixAt(
          i,
          new T.Matrix4().makeRotationY(yaw).setPosition(x, 0, z).multiply(part.matrixWorld),
        );
      });
      parent.add(mesh);
    });
  }
  places(createParkedTomcat(), parkedTomcats, 11.4, 21, group);
  places(createTowTractor(), tractors, 3.8, 6.6);
  places(createDeckCrew("green", "stand"), [
    [14, 36, -0.9],
    [14, 34, -2],
  ]);
  places(createDeckCrew("blue", "stand"), [
    [21, -59, -1.23],
    [21, -57, -0.5],
    [20, 44, 1.65],
    [-34, 13, 1.3],
  ]);
  places(createDeckCrew("purple", "stand"), [
    [18, -11, -1.49],
    [17, -10, 2.74],
    [19, 84, 1.1],
  ]);
  // Keep the angled lane clear during a recovery or a go-around.
  const permanentShadows = shadows.length;
  const launchParty = new T.Group();
  launchParty.name = "Launch crew";
  details.add(launchParty);
  const director = createDeckCrew("yellow", "signal");
  const arms: T.Object3D[] = [];
  for (const [x, z, yaw] of [
    [4.3, -57, 2.22],
    [-22, -51, -2.1],
  ]) {
    const crew = director.clone();
    crew.position.set(x, 0, z);
    crew.rotation.y = yaw;
    launchParty.add(crew);
    arms.push(crew.getObjectByName("Arm -1")!, crew.getObjectByName("Arm 1")!);
    shadows.push(new T.Matrix4().makeScale(1.5, 1, 1.24).setPosition(x, 0.035, z));
  }
  places(
    createDeckCrew("green", "kneel"),
    [
      [4, -49, 1.75],
      [-22, -43, -1.4],
    ],
    1.5,
    1.24,
    launchParty,
  );
  places(
    createDeckCrew("green", "stand"),
    [
      [-24, -45, -1.3],
      [5.5, -47, 1.17],
    ],
    1.5,
    1.24,
    launchParty,
  );
  const shade = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: disc,
      color: 0x0c1820,
      opacity: 0.58,
      transparent: true,
      depthWrite: false,
    }),
    shadows.length,
  );
  shadows.forEach((m, i) => shade.setMatrixAt(i, m));
  shade.name = "Deck contact shadows";
  group.add(shade);
  const equipment = createLaunchEquipment(panel);
  details.add(equipment.root);
  function update(focus: T.Vector3, time: number, motion?: DeckMotion, wire?: WirePose) {
    const dx = focus.x - nimitz.x,
      dz = focus.z - nimitz.z;
    const range = Math.hypot(dx, dz, focus.y - nimitz.y);
    group.visible = range < 3600;
    if (!group.visible) return;
    details.visible = range < 800;
    launchParty.visible = !!motion;
    shade.count = motion ? shadows.length : permanentShadows;
    cables.update(wire);
    const { smoothstep, clamp } = T.MathUtils;
    const recovery = motion?.recovery ?? 0;
    const travel = recovery > 0 ? catapult.stroke : motion?.stroke ? clamp(catapult.z - dz, 0, catapult.stroke) : 0;
    const start = catapult.z - 5.8;
    const attachedZ = motion ? catapult.z + motion.axleZ - 0.64 : start;
    const lift = motion ? smoothstep(motion.setup, 0.08, 1.72) * (1 - smoothstep(recovery, 0.42, 2.64)) : 0;
    panel.rotation.x = -1.08 * lift;
    const hookup = motion ? smoothstep(motion.setup, 0, 0.56) * (1 - smoothstep(recovery, 0.06, 0.34)) : 0;
    const trackStart = T.MathUtils.lerp(start, attachedZ, motion ? smoothstep(motion.setup, 0, 0.54) : 0);
    const shuttleZ = trackStart - travel;
    equipment.update(
      T.MathUtils.lerp(shuttleZ, start, smoothstep(recovery, 1.02, 4.68)),
      hookup,
      lift,
      motion,
    );
    const ready = motion ? smoothstep(motion.setup, 0.15, 1.05) * (1 - smoothstep(recovery, 0.05, 0.94)) : 0;
    const signal = motion ? smoothstep(motion.power, 0.67, 0.89) : 0;
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      const reach = i % 2 === 0 ? 1.22 : 2.32;
      arm.rotation.x = -T.MathUtils.lerp(2.84, reach * signal, ready);
      arm.rotation.z = (i % 2 === 0 ? 1 : -1) * (0.21 * signal * ready - 0.33 * (1 - ready));
    }
    trail.update(travel, time, trackStart, motion);
  }
  update(group.position, 0);
  return { group, update };
}
