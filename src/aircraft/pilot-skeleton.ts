import * as T from "three";
import rig from "./pilot-rig.json";

// The pilot's joints by name, for the cockpit, the outfit panel and any script or agent that poses the figure.
// Guide with every joint, sign and limit: docs/aircraft/PILOT_RIG.md. Figure axes: x right, y up, z aft; metres.

export type Side = "L" | "R";
type V = readonly [number, number, number];
/** Degrees from rest, the A-pose in the file. Values outside a joint's range are held at its limit. */
export type JointPose = { bend?: number; spread?: number; twist?: number };
type Range = readonly [number, number];
type Joint = {
  /** What a positive angle does. */
  bend: string; spread?: string; twist?: string;
  limits: { bend: Range; spread?: Range; twist?: Range };
};
const TRUNK = (bend: Range, spread: Range, twist: Range): Joint => ({ bend: "leans forward", spread: "leans to the pilot's right", twist: "turns to the pilot's right", limits: { bend, spread, twist } });
type Limb = "clavicle" | "upperarm" | "forearm" | "hand" | "thigh" | "shin" | "foot";
const LIMB: Record<Limb, Joint> = {
  clavicle: { bend: "pushes the shoulder forward", spread: "raises the shoulder", limits: { bend: [-15, 25], spread: [-10, 30] } },
  upperarm: { bend: "swings the arm forward", spread: "raises the arm away from the body", twist: "turns the elbow outwards", limits: { bend: [-50, 150], spread: [-55, 120], twist: [-80, 80] } },
  forearm: { bend: "folds the elbow", twist: "turns the thumb outwards", limits: { bend: [-20, 145], twist: [-85, 85] } },
  hand: { bend: "curls towards the palm", spread: "tilts towards the thumb", twist: "turns the thumb outwards", limits: { bend: [-65, 75], spread: [-35, 25], twist: [-85, 85] } },
  thigh: { bend: "lifts the knee forward", spread: "moves the leg outwards", twist: "turns the knee outwards", limits: { bend: [-25, 125], spread: [-20, 50], twist: [-40, 40] } },
  shin: { bend: "folds the knee", limits: { bend: [-3, 145] } },
  foot: { bend: "points the toes down", spread: "tips the sole outwards", limits: { bend: [-25, 45], spread: [-15, 15] } },
};
type Trunk = "hips" | "spine" | "chest" | "neck" | "head";
export type JointName = Trunk | `${Limb}_${Side}`;
export const joints: Record<JointName, Joint> = {
  hips: TRUNK([-180, 180], [-180, 180], [-180, 180]),
  spine: TRUNK([-25, 45], [-25, 25], [-25, 25]),
  chest: TRUNK([-15, 25], [-15, 15], [-25, 25]),
  neck: TRUNK([-20, 25], [-20, 20], [-30, 30]),
  head: TRUNK([-35, 35], [-25, 25], [-50, 50]),
  ...(Object.fromEntries((["L", "R"] as const).flatMap((side) => Object.entries(LIMB).map(([name, joint]) => [`${name}_${side}`, joint]))) as Record<`${Limb}_${Side}`, Joint>),
};

/** Where a hand points and faces (the right hand; the left mirrors x), and how far each finger joint bends, in degrees. */
type Hold = { fingers: V; palm: V; bend: V; thumb: V };
export const holds = {
  // Round an upright grip: palm inwards, thumb over the top.
  stick: { fingers: [-0.12, 0.12, -1], palm: [-1, -0.1, 0], bend: [48, 62, 38], thumb: [18, 20, 26] },
  // Over a lever from above.
  throttle: { fingers: [-0.08, -0.32, -1], palm: [-0.3, -1, 0.2], bend: [34, 44, 26], thumb: [12, 14, 16] },
  thigh: { fingers: [-0.3, -0.12, -1], palm: [-0.1, -1, 0.1], bend: [14, 18, 12], thumb: [5, 6, 8] },
} satisfies Record<string, Hold>;
export type HoldName = keyof typeof holds;

/** Finger shapes: degrees at the three joints of each finger, and of the thumb. */
const FINGERS = ["index", "middle", "ring", "little"] as const;
type Shape = Record<(typeof FINGERS)[number], V> & { thumb: V };
const all = (v: V, thumb: V): Shape => ({ index: v, middle: v, ring: v, little: v, thumb });
export const shapes = {
  open: all([0, 0, 0], [0, 0, 0]),
  relaxed: all([16, 22, 14], [6, 8, 10]),
  fist: all([72, 85, 55], [30, 38, 46]),
  thumbsUp: all([72, 85, 55], [-14, -8, -12]),
  point: { ...all([72, 85, 55], [30, 38, 46]), index: [4, 4, 2] },
  flat: all([2, 3, 2], [26, 18, 14]),
} satisfies Record<string, Shape>;
export type ShapeName = keyof typeof shapes;
export type HandPose = ShapeName | (Partial<Shape> & { spread?: Partial<Record<keyof Shape, number>> });

/** Signed deformation controls, separate from the proportions saved in the outfit. */
export const poseMorphs = ["bustLift_L", "bustLift_R", "seatLift_L", "seatLift_R"] as const;
export type PoseMorph = (typeof poseMorphs)[number];
type Flex = Partial<Record<PoseMorph, number>>;

/** An arm placed by its wrist, in the figure's frame. `elbow`, `fingers` and `palm` are directions: where the elbow points, the fingers point and the palm faces. */
export type ArmGoal = { wrist: V; elbow: V; fingers: V; palm: V };
export type PilotPose = {
  joints?: Partial<Record<JointName, JointPose>>;
  /** Placed after the joints, so it overrides upperarm, forearm and hand angles on that side. */
  arms?: Partial<Record<Side, ArmGoal>>;
  hands?: Partial<Record<Side, HandPose>>;
  flex?: Flex;
};
const both = (name: Limb, pose: JointPose) => ({ [`${name}_L`]: pose, [`${name}_R`]: pose });
const relaxedArm = { ...both("upperarm", { spread: -30, bend: 4 }), ...both("forearm", { bend: 14 }) };
const herStance: PilotPose["joints"] = {
  hips: { spread: -2.5 }, spine: { spread: 2.5 }, chest: { spread: 1.5 }, neck: { spread: -1 },
  // Solved so that both soles lie flat, level with each other and closer than the man's.
  thigh_R: { spread: -6.5 }, foot_R: { spread: 6.25, bend: -0.75 }, thigh_L: { spread: 2.75, bend: 9, twist: 6 }, shin_L: { bend: 11 }, foot_L: { spread: 2.9, bend: -3.5 },
};
const herArms = { ...both("upperarm", { spread: -34, bend: 2 }), ...both("forearm", { bend: 17 }) };
export const poses = {
  rest: {},
  stand: { joints: relaxedArm, hands: { L: "relaxed", R: "relaxed" } },
  /** The woman's: weight on the right leg, shoulders tipped against the hips, the left hand on her hip. Her gestures keep the squarer `herStance`. */
  herStand: {
    joints: {
      hips: { spread: -3.5, twist: -4 }, spine: { spread: 5.5, twist: 3 }, chest: { spread: 4.5, twist: 3 }, neck: { spread: -3 }, head: { spread: -4, twist: -6 },
      // Solved for flat soles, as above. More tilt at the hips would lift the right boot off the floor.
      thigh_R: { spread: -6.5, bend: -1.25, twist: 6 }, shin_R: { bend: -2 }, foot_R: { spread: 3, bend: 0.25 },
      thigh_L: { spread: 3.75, bend: 11.75, twist: 10 }, shin_L: { bend: 10 }, foot_L: { spread: 2.25, bend: 1.25 },
      upperarm_R: { spread: -29, bend: 3 }, forearm_R: { bend: 18 },
    },
    arms: { L: { wrist: [-0.242, 1.08, 0], elbow: [-1, 0, 0.45], fingers: [0.72, -0.4, -0.6], palm: [0.68, -0.3, 0.6] } },
    hands: { R: "relaxed", L: { index: [14, 22, 12], middle: [18, 24, 14], ring: [22, 26, 16], little: [26, 28, 16], thumb: [0, 4, 6] } },
  },
  // Bring the shorter glove to the visor rim with a straight wrist and the thumb tucked in.
  herSalute: {
    joints: { ...herStance, ...herArms },
    arms: { R: { wrist: [0.213, 1.612, -0.11], elbow: [1, -0.43, -0.36], fingers: [-0.84, 0.475, 0.22], palm: [-0.45, -0.89, -0.1] } },
    hands: { L: "relaxed", R: { thumb: [-25, -5, 3], spread: { thumb: -22, index: -5, middle: -1, ring: 3, little: 9 } } },
  },
  // Raise the forearm and turn the palm in so the extended thumb points straight up.
  herThumbsUp: {
    joints: { ...herStance, ...herArms },
    arms: { R: { wrist: [0.258, 1.411, -0.327], elbow: [0.37, -1, 0.38], fingers: [-0.38, 0.79, -0.48], palm: [-0.9, -0.12, 0.56] } },
    hands: { L: "relaxed", R: {
      thumb: [-26, -5, 3], index: [80, 90, 51], middle: [82, 93, 55], ring: [84, 92, 55], little: [85, 92, 55],
      spread: { thumb: 25, index: -10, middle: -4, ring: 5, little: 15 },
    } },
  },
  seated: { joints: { ...both("thigh", { bend: 88 }), ...both("shin", { bend: 82 }), ...both("upperarm", { spread: -28, bend: 26 }), ...both("forearm", { bend: 62 }) }, hands: { L: "relaxed", R: "relaxed" } },
  salute: { joints: relaxedArm, arms: { R: { wrist: [0.265, 1.6, -0.13], elbow: [1, -0.35, -0.1], fingers: [-0.85, 0.5, 0.3], palm: [-0.45, -0.72, 0.3] } }, hands: { L: "relaxed", R: "flat" } },
  thumbsUp: { joints: { ...relaxedArm, head: { bend: 3, twist: 8 } }, arms: { R: { wrist: [0.25, 1.3, -0.34], elbow: [0.4, -1, 0.2], fingers: [-0.35, 0.1, -1], palm: [-1, 0, 0.35] } }, hands: { L: "relaxed", R: "thumbsUp" } },
  wave: { joints: { ...relaxedArm, head: { spread: 6, twist: 10 } }, arms: { R: { wrist: [0.44, 1.77, -0.1], elbow: [1, -0.7, 0], fingers: [0.12, 1, 0], palm: [0, 0, -1] } }, hands: { L: "relaxed", R: "open" } },
} satisfies Record<string, PilotPose>;
export type PoseName = keyof typeof poses;

const RIGHT = new T.Vector3(1, 0, 0), UP = new T.Vector3(0, 1, 0), FORWARD = new T.Vector3(0, 0, -1);
const mirrored = (v: readonly number[], flip: boolean) => new T.Vector3(flip ? -v[0] : v[0], v[1], v[2]);
/** The frame of a hand from the way its fingers point and its palm faces. */
function handFrame(fingers: T.Vector3, palm: T.Vector3) {
  const along = fingers.clone().normalize(), out = palm.clone().addScaledVector(along, -palm.dot(along)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(along, out, along.clone().cross(out)));
}
/** The part of a turn that is about one axis. */
function twistOf(q: T.Quaternion, axis: T.Vector3) {
  const along = axis.x * q.x + axis.y * q.y + axis.z * q.z;
  const twist = new T.Quaternion(axis.x * along, axis.y * along, axis.z * along, q.w);
  return twist.lengthSq() < 1e-12 ? twist.identity() : twist.normalize();
}
/** The rig file records the left hand at rest. */
const restHand = (side: Side) => [mirrored(rig.hand.fingers, side === "R"), mirrored(rig.hand.palm, side === "R")] as const;
const CHILD: Partial<Record<Limb, Limb>> = { clavicle: "upperarm", upperarm: "forearm", forearm: "hand", thigh: "shin", shin: "foot" };

const restJoints: Record<string, number[]> = rig.joints;
const restDirection = (from: string, to: string) => new T.Vector3().fromArray(restJoints[to]).sub(new T.Vector3().fromArray(restJoints[from])).normalize();

/** The figure's bones, measured at rest. Every position and direction is in `root`'s frame, before `root`'s own scale. */
export class PilotSkeleton {
  readonly bones = new Map<string, T.Bone>();
  readonly lengths: { upperarm: number; forearm: number; thigh: number; shin: number };
  private readonly cloth: T.SkinnedMesh[] = [];
  /** By name, since the Tern swaps in its own copies of some bones. */
  private readonly local = new Map<string, T.Quaternion>();
  private readonly rest = new Map<string, T.Quaternion>();
  /** The way each limb bone runs, in its own frame. */
  private readonly length = new Map<string, T.Vector3>();
  private readonly transform = new T.Matrix4();
  private readonly translation = new T.Vector3();
  private readonly scale = new T.Vector3();
  constructor(readonly root: T.Object3D) {
    root.traverse((node) => {
      if (node instanceof T.Bone) this.bones.set(node.name, node);
      if (node instanceof T.SkinnedMesh && node.morphTargetDictionary?.bustLift_L !== undefined) this.cloth.push(node);
    });
    for (const [name, bone] of this.bones) {
      this.local.set(name, bone.quaternion.clone());
      this.rest.set(name, this.rotation(bone));
    }
    for (const side of ["L", "R"] as const)
      for (const [from, to] of [["upperarm", "forearm"], ["forearm", "hand"]] as const) this.length.set(`${from}_${side}`, this.bone(`${to}_${side}`).position.clone().normalize());
    const length = (a: string, b: string) => this.position(this.bone(a)).distanceTo(this.position(this.bone(b)));
    this.lengths = { upperarm: length("upperarm_L", "forearm_L"), forearm: length("forearm_L", "hand_L"), thigh: length("thigh_L", "shin_L"), shin: length("shin_L", "foot_L") };
  }
  bone(name: string) {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`The pilot has no ${name} bone.`);
    return bone;
  }
  /** A node's transform relative to the root, from local matrices only. */
  toRoot(node: T.Object3D, m = new T.Matrix4()) {
    m.copy(node.matrix);
    for (let p = node.parent; p && p !== this.root; p = p.parent) m.premultiply(p.matrix);
    return m;
  }
  position(node: T.Object3D) {
    return new T.Vector3().setFromMatrixPosition(this.toRoot(node, this.transform));
  }
  rotation(node: T.Object3D) {
    const q = new T.Quaternion();
    this.toRoot(node, this.transform).decompose(this.translation, q, this.scale);
    return q;
  }
  /** Rotates a bone by q in the root's frame. */
  turn(bone: T.Bone, q: T.Quaternion) {
    const parent = bone.parent ? this.rotation(bone.parent) : new T.Quaternion();
    bone.quaternion.copy(parent.invert().multiply(q).multiply(this.rotation(bone)));
    bone.updateMatrix();
  }
  aim(bone: T.Bone, from: T.Vector3, to: T.Vector3) {
    this.turn(bone, new T.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()));
  }
  /** Back to the A-pose in the file. */
  reset() {
    this.flex({});
    for (const [name, q] of this.local) {
      const bone = this.bone(name);
      bone.quaternion.copy(q);
      bone.scale.setScalar(1);
      bone.updateMatrix();
    }
  }
  /** A joint's local rotation after turning it by q, given in the figure's frame at rest. */
  private turned(bone: T.Bone, q: T.Quaternion) {
    const rest = this.rest.get(bone.name)!;
    const above = bone.parent instanceof T.Bone ? this.rest.get(bone.parent.name)! : rest.clone().multiply(this.local.get(bone.name)!.clone().invert());
    return above.clone().invert().multiply(q).multiply(rest);
  }
  /** The unit axes a joint's bend, spread and twist turn about, in the figure's frame at rest. */
  axes(name: JointName) {
    const [part, side] = name.split("_") as [Limb | Trunk, Side | undefined];
    if (!side) return { bend: RIGHT.clone().negate(), spread: FORWARD.clone(), twist: UP.clone().negate() };
    const sign = side === "R" ? 1 : -1, out = RIGHT.clone().multiplyScalar(sign);
    if (part === "hand") {
      const [along, palm] = restHand(side), bend = along.clone().cross(palm).normalize();
      return { bend, spread: palm.clone().multiplyScalar(-sign).normalize(), twist: along.clone().multiplyScalar(sign).normalize() };
    }
    if (part === "foot") return { bend: RIGHT.clone().negate(), spread: FORWARD.clone().multiplyScalar(-sign), twist: UP.clone().multiplyScalar(-sign) };
    const child = CHILD[part as Limb]!, along = restDirection(`${part}_${side}`, `${child}_${side}`);
    const toward = part === "shin" ? FORWARD.clone().negate() : FORWARD;
    const towards = (goal: T.Vector3) => along.clone().cross(goal).normalize();
    return { bend: towards(toward), spread: towards(part === "clavicle" ? UP : part === "upperarm" ? out.clone().add(UP) : out), twist: along.clone().multiplyScalar(sign) };
  }
  /** Turns one joint from rest: twist about its own length, then spread, then bend. */
  joint(name: JointName, pose: JointPose) {
    const bone = this.bone(name), axes = this.axes(name), { limits } = joints[name];
    const about = (key: "bend" | "spread" | "twist") => {
      const range = limits[key];
      return new T.Quaternion().setFromAxisAngle(axes[key], T.MathUtils.degToRad(range ? T.MathUtils.clamp(pose[key] ?? 0, range[0], range[1]) : 0));
    };
    bone.quaternion.copy(this.turned(bone, about("bend").multiply(about("spread")).multiply(about("twist"))));
    bone.updateMatrix();
  }
  /** Bends the fingers of one hand: a named shape, or degrees at each joint. */
  fingers(side: Side, shape: HandPose) {
    const degrees = typeof shape === "string" ? shapes[shape] : shape;
    const spread = typeof shape === "string" ? undefined : shape.spread;
    const [along, palm] = restHand(side), axis = along.clone().cross(palm).normalize();
    for (const [finger, count] of Object.entries(rig.fingers) as [keyof Shape, number][])
      for (let i = 0; i < count; i++) {
        const bone = this.bone(`${finger}${i + 1}_${side}`);
        const curl = new T.Quaternion().setFromAxisAngle(axis, T.MathUtils.degToRad(degrees[finger]?.[i] ?? 0));
        const fan = spread?.[finger];
        if (i === 0 && fan) {
          const angle = T.MathUtils.clamp(fan, -25, 25) * (side === "L" ? 1 : -1);
          curl.premultiply(new T.Quaternion().setFromAxisAngle(palm, T.MathUtils.degToRad(angle)));
        }
        bone.quaternion.copy(this.turned(bone, curl));
        bone.updateMatrix();
      }
  }
  /** Two-bone reach: the wrist or ankle goes to `target`, the elbow or knee bends towards `pole`. Out of range, the limb straightens towards it. */
  reach(limb: "arm" | "leg", side: Side, target: T.Vector3, pole: T.Vector3, ease = true) {
    const [top, middle, tip] = limb === "arm" ? (["upperarm", "forearm", "hand"] as const) : (["thigh", "shin", "foot"] as const);
    const upper = this.bone(`${top}_${side}`), lower = this.bone(`${middle}_${side}`), end = this.bone(`${tip}_${side}`);
    const l1 = this.lengths[top], l2 = this.lengths[middle], a = this.position(upper);
    const toTarget = target.clone().sub(a);
    const d = T.MathUtils.clamp(toTarget.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const dir = toTarget.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const joint = a.clone().addScaledVector(dir, along).addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    this.aim(upper, this.position(lower).sub(a), joint.clone().sub(a));
    if (limb === "arm") {
      // An elbow folds one way only: roll the arm until its hinge lies across the bend. A shoulder has the freedom; a hip in a seat does not.
      const run = joint.clone().sub(a).normalize(), across = bend.clone().cross(dir);
      const hinge = this.axes(`forearm_${side}`).bend.applyQuaternion(this.rotation(upper).multiply(this.rest.get(upper.name)!.clone().invert())).projectOnPlane(run);
      this.turn(upper, new T.Quaternion().setFromAxisAngle(run, Math.atan2(hinge.clone().cross(across).dot(run), hinge.dot(across))));
    }
    const reached = a.clone().addScaledVector(dir, d);
    this.aim(lower, this.position(end).sub(joint), reached.sub(joint));
    if (ease) this.ease();
  }
  /** Points a hand along its grip, whatever the forearm is doing. */
  hold(side: Side, name: HoldName, ease = true) {
    const { fingers, palm } = holds[name], flip = side === "L";
    this.orient(side, mirrored(fingers, flip), mirrored(palm, flip), ease);
  }
  /** Turns a hand so its fingers point and its palm faces the given ways. */
  orient(side: Side, fingers: T.Vector3, palm: T.Vector3, ease = true) {
    const bone = this.bone(`hand_${side}`);
    const target = handFrame(fingers, palm).multiply(handFrame(...restHand(side)).invert()).multiply(this.rest.get(bone.name)!);
    this.turn(bone, target.multiply(this.rotation(bone).invert()));
    if (ease) this.ease();
  }
  /** Closes the fingers round a grip. */
  close(side: Side, name: HoldName) {
    const { bend, thumb }: Hold = holds[name];
    this.fingers(side, all(bend, thumb));
  }
  /**
   * Sets the helper bones, which nothing else should pose. Knees, elbows and shoulders have one that gives half of the
   * joint's turn, swelling at the arm to keep the fold as thick as the limb; the rolls share a twist out along the arm.
   */
  ease() {
    for (const side of ["L", "R"] as const) {
      const change = (name: string) => this.local.get(name)!.clone().invert().multiply(this.bone(name).quaternion);
      const set = (name: string, q: T.Quaternion, swell = 0) => {
        const bone = this.bone(`${name}_${side}`);
        bone.quaternion.copy(this.local.get(bone.name)!).multiply(q);
        bone.scale.setScalar(1 / Math.cos(swell / 5));
        bone.updateMatrix();
      };
      const part = (q: T.Quaternion, amount: number) => new T.Quaternion().slerp(q, amount);
      for (const [helper, joint] of [["knee", "shin"], ["elbow", "forearm"]] as const) {
        const q = change(`${joint}_${side}`);
        // A sitting knee is already thick with its pads, and has a stick or panel close by.
        set(helper, part(q, 0.5), helper === "elbow" ? q.angleTo(new T.Quaternion()) : 0);
      }
      const arm = change(`upperarm_${side}`), roll = twistOf(arm, this.length.get(`upperarm_${side}`)!), swing = arm.clone().multiply(roll.clone().invert());
      set("shoulder", part(swing, 0.5), swing.angleTo(new T.Quaternion()));
      set("upperroll1", roll.clone().invert());
      set("upperroll2", part(roll.clone().invert(), 0.5));
      const hand = this.bone(`hand_${side}`).quaternion.clone().multiply(this.local.get(`hand_${side}`)!.clone().invert());
      const wring = twistOf(hand, this.length.get(`forearm_${side}`)!);
      set("foreroll1", part(wring, 0.5));
      set("foreroll2", wring);
    }
  }
  /** A raised arm lifts its shoulder with it, by a quarter of its rise, unless the pose sets the clavicle. The arm still points where it was told. */
  private shrug(side: Side, arm?: ArmGoal) {
    const bone = this.bone(`upperarm_${side}`), aimed = this.rotation(bone), upper = this.position(bone), to = arm ? new T.Vector3(...arm.wrist).add(new T.Vector3(...arm.elbow).normalize().multiplyScalar(0.15)) : this.position(this.bone(`forearm_${side}`));
    const rise = T.MathUtils.radToDeg(Math.asin(to.sub(upper).normalize().y)) + 15;
    if (rise <= 0) return;
    this.joint(`clavicle_${side}`, { spread: rise / 4 });
    this.turn(bone, aimed.multiply(this.rotation(bone).invert()));
  }
  /** Pose the suit without moving the skeleton or changing saved sizes. */
  flex(values: Flex) {
    for (const mesh of this.cloth) {
      const weights = mesh.morphTargetInfluences!, index = mesh.morphTargetDictionary!;
      for (const key of poseMorphs) {
        const value = values[key] ?? 0;
        weights[index[key]] = weights[index.woman] && Number.isFinite(value) ? T.MathUtils.clamp(value, -1, 1) : 0;
      }
    }
  }

  /** Sets a whole pose from rest. Joints left out stay at rest, but a raised arm lifts its shoulder. */
  pose(pose: PoseName | PilotPose) {
    const next: PilotPose = typeof pose === "string" ? poses[pose] : pose;
    this.reset();
    const lift: Flex = {};
    for (const [name, turn] of Object.entries(next.joints ?? {}) as [JointName, JointPose][]) this.joint(name, turn);
    for (const side of ["L", "R"] as const) {
      const arm = next.arms?.[side], hand = next.hands?.[side];
      if (!next.joints?.[`clavicle_${side}`]) this.shrug(side, arm);
      if (arm) {
        this.reach("arm", side, new T.Vector3(...arm.wrist), new T.Vector3(...arm.elbow));
        this.orient(side, new T.Vector3(...arm.fingers), new T.Vector3(...arm.palm));
      }
      if (hand) this.fingers(side, hand);
      // A lifted shoulder draws up the carrier. Hip flexion stretches the seat panel.
      const elbow = this.position(this.bone(`forearm_${side}`)), shoulder = this.position(this.bone(`upperarm_${side}`));
      lift[`bustLift_${side}`] = T.MathUtils.smoothstep((elbow.y - shoulder.y) / this.lengths.upperarm, -0.65, 0.75);
      lift[`seatLift_${side}`] = -T.MathUtils.smoothstep(next.joints?.[`thigh_${side}`]?.bend ?? 0, 10, 110);
    }
    const flex = { ...lift, ...next.flex };
    this.flex(flex);
    this.ease();
    return flex;
  }
}

/** A standing pose as the figure stands it: the woman keeps her own stance from the waist down. */
export function standing(pose: Exclude<PoseName, "rest" | "seated">, figure: "man" | "woman"): PilotPose {
  if (figure === "man") return poses[pose];
  if (pose === "stand") return poses.herStand;
  if (pose === "salute") return poses.herSalute;
  if (pose === "thumbsUp") return poses.herThumbsUp;
  const own: PilotPose = poses[pose];
  return { ...own, joints: { ...herStance, ...own.joints } };
}
