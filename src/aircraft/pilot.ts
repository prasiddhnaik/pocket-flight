import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { AircraftId } from "./aircraft";
import { cockpitSpecs } from "./cockpit-specs";
import { farGeometry, looksFar, type FarModel } from "./far-model";
import rig from "./pilot-rig.json";
import measured from "./pilot-seats.json";
import { PilotSkeleton, type HoldName } from "./pilot-skeleton";
import { disposePilotViews, dress, isolatePilotIndex, marksShown, onOutfit, partOf, seated, settled, shape, wornOf } from "./pilot-outfit";

/** Built by scripts/build-pilot.py and scripts/refine-pilot.py from "Fighter Pilot Character" by SoftNote (CC-BY-4.0). */
export const PILOT_URL = "/assets/pilot/fighter-pilot.glb";
/** Built by scripts/build-far-models.ts from the same file. */
export const PILOT_FAR_URL = "/assets/pilot/fighter-pilot-far.bin";

type V = readonly [number, number, number];
type Q = readonly [number, number, number, number];
type Grip =
  | { kind: "stick"; pivot: V; rest: Q; grip: V }
  | { kind: "yoke"; base: V; rest: Q; wheel: V; wheelRest: Q; grip: V }
  | { kind: "throttle"; at: V }
  | { kind: "fixed"; at: V }
  | { kind: "thigh" };
export type PilotSeat = {
  /** The camera's eye in the aircraft group, in metres: the pilot is fitted to it. */
  eye: V;
  /** Radians the torso leans back from upright. */
  recline: number;
  right: Grip;
  left: Grip;
  pedals: readonly [V, V];
  pedalsMove: boolean;
  /** The figure's height as a fraction of the 1.83 m model, scaled about the eye. */
  size?: number;
  /** The figure's size in outside views, when it differs from the seat view. */
  outsideSize?: number;
  /** From the seat draws the hips, legs, forearms and hands: the chest and shoulders would hide the controls at any size. */
  clearSeatView?: boolean;
  /** How far the elbows point outwards against 0.7 down; less in a narrow cabin. */
  elbows?: number;
  /** Metres the body moves in outside views, where the airframe's own simple seat is showing. */
  outside?: V;
  /** How much of a slimmer body's gap to the seat back it moves to close, 1 for all of it; less where the headrest is near. */
  settle?: number;
};
export type PilotControls = { pitch: number; roll: number; yaw: number; power: number };

// Measured control positions (scripts/measure-pilot-seats.ts) plus each seat's posture.
// The Tern carries its own skinned pilot. Only the other models use the shared seats.
type SharedPilotId = Exclude<AircraftId, "tern">;
const POSTURE: Record<SharedPilotId, { recline: number; eye?: V; size?: number; outsideSize?: number; clearSeatView?: boolean; elbows?: number; outside?: V; settle?: number }> = {
  // 10 cm forward of the old camera so the feet reach the rudder pedals.
  // The canopy is 7 cm above the eye and curves in beside it. Outside, a 1.57 m figure sits lower and back against the
  // seat, under the glass, and its boots stop short in the footwell; from the seat the full-size legs reach the pedals
  // in view. The elbows stay in, off the canopy.
  finch: { recline: 0.06, eye: [-0.3, 1.01, 0.0], elbows: 0.13, clearSeatView: true, outsideSize: 0.86, outside: [0.02, -0.1, 0.02] },
  // The seats of the Heron and the fighters are moved at load to meet the figure (see outside-seats.ts); 0.56 m keeps
  // the helmet 3 cm under the cabin roof.
  heron: { recline: 0.2, eye: [-0.4, 0.56, -1.0], clearSeatView: true },
  // Nearly upright against the jets' upright seat backs; reclining would push the hips off the cushion.
  // Outside, a full-size figure fills the Tomcat's deep seat.
  tomcat: { recline: 0.08, size: 0.9, clearSeatView: true, outsideSize: 1, outside: [0, -0.102, 0.004], settle: 0 },
  f15c: { recline: 0.05 },
  peregrine: { recline: 0.05, clearSeatView: true },
  stormbird: { recline: 0.05, clearSeatView: true },
  // The eye looks down on a low panel: at 1.65 m the knees stay under the sightlines to the tilt panel.
  // Outside, the airframe's seat is further outboard and forward.
  aurelia: { recline: 0.2, size: 0.9, clearSeatView: true, outside: [-0.084, 0.053, -0.16], settle: 0.35 },
};
export const pilotSeats = Object.fromEntries(
  (Object.keys(POSTURE) as SharedPilotId[]).map((id) => {
    const seat = measured[id] as unknown as Omit<PilotSeat, "recline">;
    return [id, { ...seat, ...POSTURE[id], eye: POSTURE[id].eye ?? seat.eye }];
  }),
) as Record<SharedPilotId, PilotSeat>;

const PEDAL_TRAVEL = 0.035;
// Leaning moves the neck forward; from the seat it has to stay behind the camera.
const MAX_LEAN = 0.2;
const MAX_LEAN_SEATED_VIEW = 0.07;
const MAX_SHRUG = 0.08;
const MAX_SIDE_LEAN = 0.12;
export const ANKLE_FROM_BALL = new T.Vector3(0, 0.08, 0.12);
const WRIST_FROM_PALM = new T.Vector3(0, -0.035, 0.075);
// A thrust lever is held from above, the wrist just behind and above the grip.
const WRIST_FROM_THROTTLE = new T.Vector3(0, 0.03, 0.065);
const ACROSS = new T.Vector3(1, 0, 0);
const AFT = new T.Vector3(0, 0, -1);
const FOLDED = 1e-3;
const SEAT_VIEW_BONE = /^(hips|thigh_.|knee_.|shin_.|foot_.|upperarm_.|upperroll\d_.|elbow_.|forearm_.|foreroll\d_.|hand_.|(thumb|index|middle|ring|little)\d_.)$/;
const seatViewGeometry = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
/** The distant figure, shared like the full one. */
const farFigure = new WeakMap<T.BufferGeometry, T.BufferGeometry | null>();
/** Metres from the pilot's middle to the nearest of them. */
const REACH = 1;

let source: Promise<GLTF> | null = null;
const fetchPilot = () => new GLTFLoader().loadAsync(PILOT_URL);
export function loadPilot() {
  // Share one retry across all consumers. Leave a later attempt possible
  // if the connection is still down when the retry completes.
  return (source ??= fetchPilot().catch(fetchPilot).then((gltf) => {
    dress(gltf.scene);
    return gltf;
  }).catch((error) => {
    source = null;
    throw error;
  }));
}

const holdOf = (grip: Grip): HoldName => (grip.kind === "stick" || grip.kind === "yoke" ? "stick" : grip.kind === "thigh" ? "thigh" : "throttle");

export const wristOffset = (grip: Grip) => (grip.kind === "throttle" ? WRIST_FROM_THROTTLE : WRIST_FROM_PALM);

/** Bind matrices that pull each upper arm, rolls included, into its elbow, closing the sleeve there as the neck fold closes the collar. */
function seatViewBinds(skeleton: T.Skeleton) {
  return skeleton.boneInverses.map((inverse, i) => {
    const bone = skeleton.bones[i], arm = bone.name.startsWith("upperroll") ? bone.parent! : bone;
    const elbow = arm.children.find((child) => child.name.startsWith("forearm_"))?.position;
    // The rolls stand part of the way down the same bone, in the same frame.
    const point = elbow && (arm === bone ? elbow : elbow.clone().sub(bone.position));
    if (!point) return inverse;
    const fold = new T.Matrix4().makeScale(FOLDED, FOLDED, FOLDED);
    return new T.Matrix4().makeTranslation(point).multiply(fold).multiply(new T.Matrix4().makeTranslation(point.clone().negate())).multiply(inverse);
  });
}

/** The triangles drawn from the seat over the mesh's own vertices: one extra index, shared like the geometry itself. */
function seatViewOf(mesh: T.SkinnedMesh, whole: T.BufferGeometry) {
  let drawn = seatViewGeometry.get(whole);
  if (drawn) return drawn;
  const joints = whole.getAttribute("skinIndex"), weights = whole.getAttribute("skinWeight"), index = whole.index!;
  // A vertex also tied to the chest would stretch from a folded joint back up to the shoulders.
  const kept = (vertex: number) => [0, 1, 2, 3].every((k) => weights.getComponent(vertex, k) < 0.01 || SEAT_VIEW_BONE.test(mesh.skeleton.bones[joints.getComponent(vertex, k)].name));
  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (kept(a) && kept(b) && kept(c)) triangles.push(a, b, c);
  }
  drawn = partOf(whole, triangles);
  seatViewGeometry.set(whole, drawn);
  return drawn;
}

/** The pilot's palm target for one hand, in the aircraft group, mirroring cockpitDriver's control motion. */
export function gripTarget(id: AircraftId, grip: Grip, c: PilotControls, out = new T.Vector3()) {
  const spec = cockpitSpecs[id];
  const pitch = c.pitch * (spec?.stick.pitch ?? (id === "tomcat" ? 0.19 : 0)), roll = c.roll * (spec?.stick.roll ?? (id === "tomcat" ? -0.19 : 0));
  const turn = (axis: T.Vector3, angle: number) => new T.Quaternion().setFromAxisAngle(axis, angle);
  if (grip.kind === "stick") {
    const q = new T.Quaternion(...grip.rest).multiply(turn(ACROSS, pitch)).multiply(turn(AFT, roll));
    return out.set(...grip.grip).applyQuaternion(q).add(new T.Vector3(...grip.pivot));
  }
  if (grip.kind === "yoke") {
    const wheel = new T.Vector3(...grip.grip).applyQuaternion(new T.Quaternion(...grip.wheelRest).multiply(turn(AFT, roll))).add(new T.Vector3(...grip.wheel));
    return out.copy(wheel).applyQuaternion(new T.Quaternion(...grip.rest).multiply(turn(ACROSS, pitch))).add(new T.Vector3(...grip.base));
  }
  if (grip.kind === "throttle") {
    out.set(...grip.at);
    if (id === "tomcat") out.z -= -0.065 + c.power * 0.16;
    if (spec) out.z -= spec.throttle.idle + c.power * spec.throttle.travel;
    return out;
  }
  if (grip.kind === "fixed") return out.set(...grip.at);
  throw new Error("A hand resting on the thigh has no control target.");
}

/** A seated, rigged pilot whose hands and feet follow the controls. */
export class Pilot {
  readonly root = new T.Group();
  /** The figure's joints, once loaded. The cockpit pose is set again on the next update. */
  skeleton: PilotSkeleton | null = null;
  private meshes: { mesh: T.SkinnedMesh; whole: T.BufferGeometry; inverses: T.Matrix4[]; folded: T.Matrix4[] }[] = [];
  private firstPerson = false;
  private far: FarModel | null = null;
  private disposed = false;
  private marks: T.Object3D | null = null;
  private stopListening: () => void = () => {};
  private controls: PilotControls = { pitch: 0, roll: 0, yaw: 0, power: 0 };
  readonly seat: PilotSeat;
  readonly ready: Promise<void>;
  private eyeLocal = new T.Vector3();
  private eye = new T.Vector3();
  constructor(aircraft: T.Object3D, readonly id: SharedPilotId, model: Promise<{ scene: T.Object3D }> = loadPilot()) {
    this.seat = pilotSeats[id];
    this.root.name = "Pilot";
    aircraft.add(this.root);
    this.ready = model.then((gltf) => {
      if (this.disposed) return;
      const figure = clone(gltf.scene);
      figure.traverse((node) => {
        if (node instanceof T.Mesh) {
          node.frustumCulled = false;
          node.castShadow = node.receiveShadow = true;
        }
        if (node.name === "Pilot_marks") this.marks = node;
        if (node instanceof T.SkinnedMesh) this.meshes.push({ mesh: node, whole: isolatePilotIndex(node), inverses: node.skeleton.boneInverses, folded: seatViewBinds(node.skeleton) });
      });
      this.root.add(figure);
      this.root.scale.setScalar(this.size);
      this.root.updateMatrixWorld(true);
      const skeleton = (this.skeleton = new PilotSkeleton(this.root));
      this.stopListening = onOutfit(() => this.show());
      // Fit the seated figure to the eye: the posture never changes, so this happens once.
      const head = skeleton.bone("head");
      this.eyeLocal.copy(head.worldToLocal(this.root.localToWorld(new T.Vector3(...rig.eye))));
      this.show();
    });
  }
  /** Puts the body in the seat for the current view and poses it. */
  private show() {
    const skeleton = this.skeleton;
    if (!skeleton || this.disposed) return;
    this.root.scale.setScalar(this.size);
    this.posture(skeleton);
    this.root.position.set(...this.seat.eye).sub(this.eyeLocal.clone().applyMatrix4(skeleton.toRoot(skeleton.bone("head"))).multiplyScalar(this.size));
    if (!this.firstPerson) {
      const { down, back } = settled();
      this.root.position.add(new T.Vector3(...(this.seat.outside ?? [0, 0, 0]))).add(new T.Vector3(0, -down, back * (this.seat.settle ?? 1)));
    }
    const body = seated();
    if (this.marks) this.marks.visible = marksShown();
    const clear = this.firstPerson && this.seat.clearSeatView;
    for (const { mesh, whole, inverses, folded } of this.meshes) {
      const worn = wornOf(this.farOf(mesh.name, whole) ?? whole);
      mesh.geometry.setIndex((clear ? seatViewOf(mesh, worn) : worn).index);
      shape(mesh, body);
      mesh.skeleton.boneInverses = clear ? folded : inverses;
    }
    this.update(this.controls);
  }
  private get size() {
    return (this.firstPerson ? undefined : this.seat.outsideSize) ?? this.seat.size ?? 1;
  }
  private posture(skeleton: PilotSkeleton) {
    skeleton.reset();
    skeleton.close("L", holdOf(this.seat.left));
    skeleton.close("R", holdOf(this.seat.right));
    const lean = new T.Quaternion().setFromAxisAngle(ACROSS, this.seat.recline);
    skeleton.turn(skeleton.bone("hips"), lean);
    // Head level with the horizon again; the neck stays with the collar on the chest.
    skeleton.turn(skeleton.bone("head"), lean.clone().invert());
  }
  /** Moves hands and feet to the controls. Cheap enough for every frame. */
  update(c: PilotControls) {
    this.controls = c;
    const skeleton = this.skeleton;
    if (!skeleton || this.disposed) return;
    this.posture(skeleton);
    const offset = this.root.position;
    // The rig works in the figure's own 1.83 m; everything aimed at the aircraft comes through here.
    const local = (v: T.Vector3) => v.sub(offset).divideScalar(this.size);
    const knees: T.Vector3[] = [], hips: T.Vector3[] = [];
    this.seat.pedals.forEach((pedal, i) => {
      const side = i === 0 ? "L" : "R", sign = i === 0 ? -1 : 1;
      const ball = new T.Vector3(...pedal);
      if (this.seat.pedalsMove) ball.z -= sign * c.yaw * PEDAL_TRAVEL;
      const thigh = skeleton.bone(`thigh_${side}`), shin = skeleton.bone(`shin_${side}`);
      skeleton.reach("leg", side, local(ball.add(ANKLE_FROM_BALL)), new T.Vector3(sign * 0.15, 1, -0.4), false);
      hips.push(skeleton.position(thigh));
      knees.push(skeleton.position(shin));
    });
    const arm = skeleton.lengths.upperarm + skeleton.lengths.forearm;
    const hands = ([[this.seat.left, "L", -1], [this.seat.right, "R", 1]] as const).map(([grip, side, sign]) => {
      const palm =
        grip.kind === "thigh"
          ? hips[side === "L" ? 0 : 1].clone().lerp(knees[side === "L" ? 0 : 1], 0.7).add(new T.Vector3(0, 0.07, 0))
          : local(gripTarget(this.id, grip, c).add(wristOffset(grip)).add(new T.Vector3(sign * 0.01, 0, 0)));
      return { side, sign, wrist: grip.kind === "thigh" ? palm.add(WRIST_FROM_PALM).add(new T.Vector3(sign * 0.01, 0, 0)) : palm };
    });
    const short = () => Math.max(0, ...hands.map((h) => skeleton.position(skeleton.bone(`upperarm_${h.side}`)).distanceTo(h.wrist) - arm + 0.01));
    // Controls beyond arm's length: lean forward from the waist, keeping the head level...
    const lean = Math.min(this.firstPerson ? MAX_LEAN_SEATED_VIEW : MAX_LEAN, short() / 0.5);
    if (lean > 0) {
      const forward = new T.Quaternion().setFromAxisAngle(ACROSS, -lean);
      skeleton.turn(skeleton.bone("spine"), forward);
      skeleton.turn(skeleton.bone("head"), forward.invert());
    }
    // ...and drop a shoulder towards a low lever still out of reach.
    const far = hands.map((h) => ({ ...h, gap: skeleton.position(skeleton.bone(`upperarm_${h.side}`)).distanceTo(h.wrist) - arm + 0.01 })).sort((a, b) => b.gap - a.gap)[0];
    if (far.gap > 0) {
      const side = new T.Quaternion().setFromAxisAngle(AFT, far.sign * Math.min(this.firstPerson ? MAX_LEAN_SEATED_VIEW : MAX_SIDE_LEAN, far.gap / 0.5));
      skeleton.turn(skeleton.bone("spine"), side);
      skeleton.turn(skeleton.bone("head"), side.invert());
    }
    for (const { side, sign, wrist } of hands) {
      // ...then push the shoulder out towards the grip.
      const clavicle = skeleton.bone(`clavicle_${side}`), shoulder = skeleton.position(skeleton.bone(`upperarm_${side}`));
      const gap = shoulder.distanceTo(wrist) - arm + 0.01;
      if (gap > 0) {
        const base = skeleton.position(clavicle);
        const moved = shoulder.clone().addScaledVector(wrist.clone().sub(shoulder).normalize(), Math.min(MAX_SHRUG, gap));
        skeleton.aim(clavicle, shoulder.sub(base), moved.sub(base));
      }
      skeleton.reach("arm", side, wrist, new T.Vector3(sign * (this.seat.elbows ?? 0.6), -0.7, 0.3), false);
      skeleton.hold(side, holdOf(side === "L" ? this.seat.left : this.seat.right), false);
    }
    // Sleeve and knee helpers depend on the finished pose only.
    skeleton.ease();
    const head = skeleton.bone("head");
    this.eye.copy(this.eyeLocal).applyMatrix4(skeleton.toRoot(head));
    // From the seat the camera sits inside the helmet: the head, collar and hose fold away with the neck.
    for (const name of ["neck", "head"]) {
      skeleton.bone(name).scale.setScalar(this.firstPerson ? 1e-3 : 1);
      skeleton.bone(name).updateMatrix();
    }
  }
  /** A bone's origin in the aircraft group; the eye when no bone is named. */
  locate(name?: string) {
    // Where the eye was before the head folded away.
    const point = name && this.skeleton ? this.skeleton.position(this.skeleton.bone(name)) : this.eye.clone();
    return point.multiplyScalar(this.size).add(this.root.position);
  }
  private farOf(name: string, whole: T.BufferGeometry) {
    if (!this.far || this.firstPerson) return null;
    let figure = farFigure.get(whole);
    if (figure === undefined) farFigure.set(whole, (figure = farGeometry(whole, this.far.meshes.get(name))));
    return figure;
  }
  /** Draws the simpler figure from `model` whenever the camera is too far away to tell. */
  setDetail(model: FarModel, camera: T.PerspectiveCamera, pixels: number) {
    if (!this.skeleton) return;
    const far = looksFar(model.error, camera, this.root, REACH, pixels, !!this.far);
    if (far === !!this.far) return;
    this.far = far ? model : null;
    this.show();
  }
  setFirstPerson(on: boolean) {
    if (on === this.firstPerson) return;
    this.firstPerson = on;
    this.show();
  }
  /** Release only this seat's view of the shared pilot. */
  dispose() {
    this.disposed = true;
    this.stopListening();
    this.root.removeFromParent();
    disposePilotViews(this.root);
  }
}
