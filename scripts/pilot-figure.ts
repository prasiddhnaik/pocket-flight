/** The last pass over both pilots: athletic proportions for him, smoother torso, hip and leg lines for her.
 * Each figure is bent through one smooth field after everything is sewn on, so cloth, webbing, zips and
 * pockets that share a spot move together. Bones, vertex order, hands, boots and headgear stay as they are.
 * Axes: x right, y up, z aft, in metres. Table values are millimetres, or a share of the size where noted. */
import type { Primitive } from "@gltf-transform/core";
import { Ray, Vector3 } from "three";
import { smoothstep } from "three/src/math/MathUtils.js";
import rig from "../src/aircraft/pilot-rig.json";
import { suits } from "../src/aircraft/pilot-suits";
import { defaultWoman } from "../src/aircraft/pilot-outfit";

type V = [number, number, number];
/** `from` is how far the point already is from the shared figure at rest. */
type Move = (p: V, arm: number, part: string, from: Vector3) => V;
const bell = (d: number, width: number) => Math.exp(-0.5 * (d / width) ** 2);

/** A smooth curve through [at, value] knots, level beyond both ends. Rounded knots leave no terraces in the outline. */
function through(...knots: [at: number, value: number][]) {
  const slope = knots.map((_, i) => {
    if (!i || i === knots.length - 1) return 0;
    const [a, b] = [knots[i - 1], knots[i + 1]];
    return (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x: number) => {
    const end = knots.findIndex(([at]) => at > x);
    if (end <= 0) return knots[end ? knots.length - 1 : 0][1];
    const [a, b] = [knots[end - 1], knots[end]], span = b[0] - a[0], k = (x - a[0]) / span;
    return (2 * k ** 3 - 3 * k * k + 1) * a[1] + (k ** 3 - 2 * k * k + k) * span * slope[end - 1]
      + (3 * k * k - 2 * k ** 3) * b[1] + (k ** 3 - k * k) * span * slope[end];
  };
}
type Curve = ReturnType<typeof through>;

/** A soft form on both sides of the trunk or on both legs: where its middle is, how far it fades out in metres, and its height in millimetres.
 * Below zero it is a hollow. `x` 0 is a groove down the middle. */
interface Form { x: number; y: number; across: number; above: number; below: number; rise: number }
/** The same round the sleeve. `t` runs down the arm as in `sleeve`. `turn` is in degrees: 0 on the outside, 90 at the front, -90 at the back. */
interface Muscle { t: number; turn: number; along: number; round: number; rise: number }

interface Figure {
  /** Share added to the width and depth of the trunk about its own middle. */
  wide: Curve;
  deep: Curve;
  /** Moves the outermost cloth and pockets sideways, clear of the middle. */
  outer: Curve;
  /** Moves the front forward and the back aft. */
  front: Curve;
  back: Curve;
  /** Carries the whole trunk forward, front and back alike, so the spine can curve without changing the girth. */
  sway: Curve;
  chestForms: readonly Form[];
  /** How the front of the cloth hangs, in millimetres forward at each height, on lines this far out from the middle. Blends from line to line. */
  drape: readonly (readonly [x: number, forward: Curve])[];
  backForms: readonly Form[];
  muscles: readonly Muscle[];
  /** Share added round each lower leg, and the fullness behind the calf. */
  shin: Curve;
  calf: Curve;
  /** Share added round the sleeve: 0 at the shoulder, 1 at the elbow, 2 at the wrist. */
  sleeve: Curve;
  /** At the point of the shoulder: outwards and up. Then the roundness of the muscle below it, on the outside of the sleeve. */
  shoulder: readonly [out: number, up: number, round: number];
  /** Raises the cloth just below the armpit, which gives the side of the shirt slack when the arm goes up. */
  gusset: number;
  /** Lifts the harness risers off the seat, clear of the seams and pockets under them. */
  risers: number;
  /** Draws the front of the harness waist strap in towards the vest. */
  strap: number;
  /** How far the shirt and waistband close on each other. The fitted suits wear a belt over theirs. */
  waistline: number;
}

/** Front of the thigh: the long muscle down the middle, the drop above the inside of the knee, and the hollow under the kneecap. */
const thighs = (rise: number): Form[] => [
  { x: 0.105, y: 0.72, across: 0.042, above: 0.085, below: 0.075, rise },
  { x: 0.075, y: 0.605, across: 0.02, above: 0.035, below: 0.022, rise: rise * 0.6 },
];

const him: Figure = {
  wide: through([0.8, 0], [0.88, -0.03], [0.96, -0.07], [1.04, -0.085], [1.12, -0.075], [1.17, -0.055], [1.225, -0.005], [1.275, -0.018], [1.33, 0.055], [1.38, 0.085], [1.43, 0.055], [1.49, 0]),
  deep: through([0.9, 0], [1, 0]),
  outer: through([0.44, 0], [0.55, -3], [0.66, -5], [0.78, -7], [0.86, -9], [0.93, -13], [1, -14], [1.06, -13], [1.15, -10], [1.225, -8], [1.31, 0]),
  front: through([0.55, 0], [0.71, 3], [0.84, 0], [0.9, -6], [0.96, -17], [1.02, -20], [1.09, -17], [1.17, -10], [1.26, -3], [1.31, 2], [1.365, 8], [1.43, 3], [1.48, 0]),
  back: through([0.85, 0], [0.93, 3], [1.02, -2], [1.1, -5], [1.17, -7], [1.26, 0], [1.36, 3], [1.45, 0]),
  sway: through([0.95, 0], [1.12, 4], [1.24, 0]),
  chestForms: [
    { x: 0.078, y: 1.358, across: 0.046, above: 0.05, below: 0.032, rise: 15 },
    { x: 0.075, y: 1.283, across: 0.055, above: 0.02, below: 0.03, rise: -6 },
    { x: 0, y: 1.36, across: 0.017, above: 0.05, below: 0.06, rise: -5 },
    { x: 0, y: 1.2, across: 0.012, above: 0.05, below: 0.05, rise: -2 },
    ...thighs(6),
  ],
  backForms: [
    { x: 0.112, y: 1.335, across: 0.036, above: 0.05, below: 0.065, rise: 10 },
    { x: 0.062, y: 1.425, across: 0.034, above: 0.035, below: 0.04, rise: 6 },
    { x: 0, y: 1.27, across: 0.02, above: 0.13, below: 0.12, rise: -8 },
    { x: 0.04, y: 1.15, across: 0.02, above: 0.06, below: 0.05, rise: 2 },
  ],
  muscles: [
    { t: 0.24, turn: 10, along: 0.13, round: 62, rise: 7 },
    { t: 0.5, turn: 0, along: 0.08, round: 50, rise: -4 },
    { t: 0.66, turn: 95, along: 0.14, round: 45, rise: 6 },
    { t: 0.6, turn: -85, along: 0.17, round: 45, rise: 6 },
    { t: 1.22, turn: 30, along: 0.13, round: 70, rise: 6 },
    { t: 1.28, turn: -110, along: 0.13, round: 50, rise: 3 },
  ],
  drape: [],
  shin: through([0.29, 0], [0.335, -0.045], [0.41, 0.005], [0.5, -0.05], [0.57, -0.045], [0.66, 0]),
  calf: through([0.3, 0], [0.35, 1], [0.42, 8], [0.5, 0]),
  sleeve: through([0, 0], [0.25, 0], [0.52, -0.015], [0.8, -0.075], [1, -0.115], [1.22, -0.04], [1.45, -0.095], [1.6, -0.075], [1.75, 0]),
  shoulder: [7, 1, 6],
  gusset: 3,
  risers: 0,
  strap: 0,
  waistline: 1,
};

const herLimbs = {
  shin: through([0.29, 0], [0.335, -0.06], [0.41, 0.012], [0.5, -0.06], [0.58, -0.045], [0.67, 0]),
  calf: through([0.3, 0], [0.35, 1], [0.42, 8], [0.5, 0]),
  sleeve: through([0, 0], [0.2, -0.035], [0.45, -0.08], [0.8, -0.115], [1, -0.125], [1.22, -0.075], [1.45, -0.105], [1.6, -0.075], [1.75, 0]),
  shoulder: [-4, -4, 2] as const,
  gusset: 0,
  risers: 0,
  strap: 0,
  muscles: [
    { t: 0.26, turn: 10, along: 0.11, round: 60, rise: 4 },
    { t: 0.5, turn: 0, along: 0.07, round: 50, rise: -2 },
    { t: 0.66, turn: 95, along: 0.13, round: 45, rise: 2.5 },
    { t: 0.6, turn: -85, along: 0.15, round: 45, rise: 3 },
    { t: 1.22, turn: 30, along: 0.12, round: 70, rise: 3 },
  ],
};
/** Hers: the hollow of the spine between two soft ridges, and the shoulder blades above. */
const herBack: Form[] = [
  { x: 0, y: 1.2, across: 0.018, above: 0.13, below: 0.09, rise: -6 },
  { x: 0.075, y: 1.39, across: 0.036, above: 0.035, below: 0.045, rise: 3 },
];
/** The standard cut keeps the survey's proportions, with a natural waist, a flatter front and the hip as its widest point. */
const standard: Figure = {
  ...herLimbs,
  wide: through([0.84, 0], [0.92, -0.02], [1.0, -0.035], [1.06, -0.055], [1.12, -0.075], [1.17, -0.064], [1.22, -0.02], [1.27, -0.03], [1.32, -0.01], [1.38, 0]),
  deep: through([0.9, 0], [1, 0]),
  outer: through([0.52, 0], [0.64, -4], [0.74, -8], [0.82, -5], [0.88, -4], [0.94, -10], [1.02, -11], [1.1, 0]),
  front: through([0.84, 0], [0.9, -5], [0.96, -14], [1.02, -17], [1.09, -15], [1.17, -6], [1.25, 1], [1.32, 0]),
  back: through([0.86, 0], [0.92, 1], [0.99, -2], [1.08, -6], [1.17, -7], [1.27, 0]),
  sway: through([0.93, 0], [1.03, 3], [1.13, 11], [1.24, 3], [1.34, 0]),
  chestForms: thighs(4),
  drape: [],
  backForms: herBack,
  waistline: 1,
};
/** The fitted cut: the ribs taper into the waist over a long distance, with no shelf below the chest, and the widest point rises from the thigh to the hip. */
const fitted: Figure = {
  ...herLimbs,
  wide: through([0.86, 0], [0.92, 0.01], [0.97, 0.03], [1.03, 0.02], [1.09, 0.02], [1.15, 0.145], [1.185, 0.1], [1.215, 0.015], [1.24, -0.02], [1.27, -0.032], [1.32, -0.015], [1.38, 0]),
  deep: through([0.98, 0], [1.08, 0.02], [1.15, 0.105], [1.19, 0.09], [1.25, 0.02], [1.31, 0]),
  outer: through([0.48, 0], [0.56, -3], [0.65, -7], [0.75, -13], [0.81, -9], [0.86, -1], [0.92, 8], [0.98, 6], [1.05, 1], [1.1, 0]),
  front: through([0.86, 0], [0.95, -4], [1.01, -4], [1.1, 0], [1.21, 4], [1.26, 3], [1.325, -6], [1.4, 0]),
  back: through([0.8, 0], [0.87, 1.5], [0.92, -2], [0.97, -7], [1.02, -6], [1.08, 0]),
  sway: through([0.93, 0], [1.03, 4], [1.13, 11], [1.24, 3], [1.34, 0]),
  chestForms: thighs(4),
  // The jacket bridges the middle of the chest and falls to the belt on one long line. It does not tuck in underneath.
  drape: [
    [0, through([1.1, 0], [1.16, 3], [1.18, 10], [1.2, 13], [1.22, 12], [1.24, 7], [1.265, 0], [1.29, -4], [1.32, -2], [1.36, 0])],
    [0.05, through([1.1, 0], [1.14, 4], [1.18, 12], [1.2, 15], [1.22, 12], [1.24, 6], [1.26, 0], [1.29, -10], [1.32, -13], [1.36, -9], [1.41, 0])],
    [0.085, through([1.1, 0], [1.14, 11], [1.18, 18], [1.21, 19], [1.24, 11], [1.26, 5], [1.285, -5], [1.32, -13], [1.36, -3], [1.4, 0])],
    [0.13, () => 0],
  ],
  backForms: herBack,
  risers: 5,
  strap: 20,
  waistline: 0,
};

const joint = (name: string) => new Vector3(...((rig.joints as Record<string, number[]>)[name] as V));
const [SHOULDER, ELBOW, WRIST] = ["upperarm_R", "forearm_R", "hand_R"].map(joint);
/** The sleeve hangs inside and behind the bones of the upper arm, and closes on them at the wrist. */
const inside = through([0, -30], [0.4, -33], [1, -19], [1.4, -7], [2, 0]);
const behind = through([0, 38], [0.4, 32], [1, 14], [1.4, 7], [2, -4]);
/** The middle of each lower leg. */
const SHIN = { x: 0.088, z: 0.057 };

const TURNS = 72, AXIS = 0.02;
/** The shirt runs this far inside the waistband, and its gathers keep this share of their depth. */
const TUCK = 0.005, FOLD = 0.15;
/** Its hidden tail reaches this much further down, so no gap opens at the lap when the hips fold. */
const TAIL = 0.022;
/** The shirt used to pinch in above the trousers, then the waistband stood out as a ledge below it. Measure both, and return
 * the share each has to grow or shrink by, to meet on one line round the body. The shirt ends just inside. */
function waistline(points: Vector3[], parts: string[], index: ArrayLike<number>, skip: (i: number) => boolean) {
  const faces: Record<string, Vector3[][]> = { torso: [], legs: [] };
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]], cloth = faces[parts[corners[0]]];
    if (!cloth || skip(corners[0])) continue;
    const at = corners.map((c) => points[c]);
    if (at.some((p) => p.y > 1.02 && p.y < 1.21) && at.every((p) => Math.abs(p.x) < 0.26)) cloth.push(at);
  }
  const ray = new Ray(), hit = new Vector3();
  const radius = (cloth: Vector3[][], y: number, turn: number) => {
    const a = (turn / TURNS) * Math.PI * 2;
    ray.set(new Vector3(0, y + 1e-5, AXIS), new Vector3(Math.sin(a), 0, -Math.cos(a)));
    return cloth.reduce((far, [a, b, c]) => (ray.intersectTriangle(a, b, c, false, hit) ? Math.max(far, hit.distanceTo(ray.origin)) : far), 0);
  };
  const round = (line: number[], reach: number) => line.map((_, i) => {
    let sum = 0, whole = 0;
    for (let d = -Math.ceil(reach * 3); d <= reach * 3; d++) {
      const r = line[(i + d + TURNS) % TURNS], share = r ? bell(d, reach) : 0;
      sum += r * share;
      whole += share;
    }
    return whole ? sum / whole : 0;
  });
  const ring = (cloth: Vector3[][], y: number, reach: number) => round(Array.from({ length: TURNS }, (_, i) => radius(cloth, y, i)), reach);
  const above = [1.17, 1.18, 1.19].map((y) => ring(faces.torso, y, 3)), ribs = above[0].map((_, i) => above.reduce((sum, line) => sum + line[i] / 3, 0));
  // A pocket stands out from the waistband at some heights, so take the closest cloth.
  const rims = [1.078, 1.085, 1.092].map((y) => ring(faces.legs, y, 1)), rim = round(ribs.map((_, i) => Math.min(...rims.map((r) => r[i] || Infinity))), 1);
  const line = round(ribs.map((r, i) => (r + rim[i]) / 2), 2);
  if (line.some((r) => !r)) throw new Error("The waistband has moved");
  const START = 1.05, STEP = 0.005, shirt: number[][] = [];
  // From the top down, so a height below the hem repeats the last cloth above it.
  for (let row = 29; row >= 0; row--) {
    const found = ring(faces.torso, START + row * STEP, 1);
    shirt[row] = found.map((r, i) => r || shirt[row + 1][i]);
  }
  const read = (values: number[], turn: number) => {
    const i = Math.floor(turn), k = turn - i;
    return values[(i + TURNS) % TURNS] * (1 - k) + values[(i + 1 + TURNS) % TURNS] * k;
  };
  return ([x, y, z]: V, part: string) => {
    if (y < 0.96 || y > 1.2) return 0;
    const turn = (Math.atan2(x, AXIS - z) / (Math.PI * 2)) * TURNS, meet = read(line, turn);
    if (part !== "torso") return (meet / read(rim, turn) - 1) * smoothstep(y, 0.97, 1.07) * (1 - smoothstep(y, 1.1, 1.19));
    const row = Math.min(28.999, Math.max(0, (y - START) / STEP)), j = Math.floor(row), now = read(shirt[j], turn) * (1 - row + j) + read(shirt[j + 1], turn) * (row - j);
    const from = read(ribs, turn), goal = from + (meet - TUCK - from) * (1 - smoothstep(y, 1.1, 1.175)), far = Math.hypot(x, z - AXIS);
    return ((goal + FOLD * (far - now)) / far - 1) * (1 - smoothstep(y, 1.15, 1.185));
  };
}

/** How far the forms lift a point that is `x` out from the middle, in metres. */
const lift = (forms: readonly Form[], x: number, y: number) => forms.reduce((sum, f) =>
  sum + (f.rise / 1000) * bell(x - f.x, f.across) * bell(y - f.y, y > f.y ? f.above : f.below), 0);

/** How far the cloth hangs forward at a point `x` out from the middle, in metres. */
const hang = (lines: Figure["drape"], x: number, y: number) => {
  const end = lines.findIndex(([at]) => at > x);
  if (end <= 0) return 0;
  const [[from, a], [to, b]] = [lines[end - 1], lines[end]], share = smoothstep(x, from, to);
  return (a(y) * (1 - share) + b(y) * share) / 1000;
};

/** Where a point of the finished figure goes. `arm` is the share of it that follows the arm. */
const bend = (f: Figure, waist: ReturnType<typeof waistline>): Move => ([px, y, pz], arm, part, from) => {
  const side = px < 0 ? -1 : 1, trunk = (1 - arm) ** 2, close = f.waistline && trunk ? waist([px - from.x, y - from.y, pz - from.z], part) * f.waistline * trunk : 0;
  const x = Math.abs(px) * (1 + close), z = pz + (pz - AXIS) * close;
  let nx = x + trunk * (x * f.wide(y) + (f.outer(y) / 1000) * smoothstep(x, 0.085, 0.18)), ny = y, nz = z + trunk * (z - 0.022) * f.deep(y);
  nz += (trunk / 1000) * (f.back(y) * smoothstep(z, 0.03, 0.12) - f.front(y) * smoothstep(-z, -0.01, 0.07));
  nz += trunk * (lift(f.backForms, x, y) * smoothstep(z, 0.03, 0.1) - (lift(f.chestForms, x, y) + hang(f.drape, x, y)) * smoothstep(-z, -0.01, 0.06) - f.sway(y) / 1000);
  if (part === "harness") {
    nz += (f.risers / 1000) * trunk * bell(y - 0.9, 0.05) * smoothstep(z, 0.08, 0.14);
    nz += (f.strap / 1000) * trunk * bell(y - 1.224, 0.024) * smoothstep(-z, 0.03, 0.09);
  }
  // The life preserver hangs from the chest. Out past here it would lie on the sleeve, which slides under it.
  if (part === "collar") nx = Math.min(nx, Math.max(x, 0.196));
  if (part === "torso") ny -= TAIL * f.waistline * trunk * (1 - smoothstep(y - from.y, 1.045, 1.095));
  const shin = f.shin(y) * trunk;
  nx += (x - SHIN.x) * shin;
  nz += (z - SHIN.z) * shin + (trunk / 1000) * f.calf(y) * smoothstep(z, 0.05, 0.12);
  const tip = smoothstep(x, 0.13, 0.215) * bell(y - 1.465, 0.042);
  nx += (f.shoulder[0] / 1000) * tip;
  ny += (f.shoulder[1] / 1000) * tip + (f.gusset / 1000) * smoothstep(x, 0.12, 0.165) * bell(y - 1.285, 0.02) * (1 - smoothstep(arm, 0.6, 0.9));
  if (arm > 0) {
    const p = new Vector3(x, y, z), on = new Vector3(), run = new Vector3();
    let far = Infinity, t = 0;
    for (const [i, a, b] of [[0, SHOULDER, ELBOW], [1, ELBOW, WRIST]] as const) {
      const along = b.clone().sub(a), k = Math.min(1, Math.max(0, p.clone().sub(a).dot(along) / along.lengthSq())), spot = a.clone().addScaledVector(along, k);
      if (spot.distanceTo(p) < far) { far = spot.distanceTo(p); t = i + k; on.copy(spot); run.copy(along).normalize(); }
    }
    const middle = on.add(new Vector3(-run.y, run.x, 0).multiplyScalar(inside(t) / 1000));
    middle.z += behind(t) / 1000;
    const off = p.sub(middle);
    off.addScaledVector(run, -off.dot(run));
    // Leave the slack beside the armpit, which folds when the arm comes forward.
    const outside = off.y * run.x - off.x * run.y, slack = (1 - smoothstep(outside, 0.016, 0.042)) * (1 - smoothstep(t, 0.5, 0.64));
    const size = f.sleeve(t) * arm * (1 - slack);
    nx += off.x * size;
    ny += off.y * size;
    nz += off.z * size;
    const round = (f.shoulder[2] / 1000) * arm * bell(t - 0.32, 0.17) * smoothstep(outside, -0.01, 0.05);
    nx -= run.y * round;
    ny += run.x * round;
    // The muscles lie on the cloth's own facing, from the outside round to the front or the back.
    const girth = off.length(), turn = (Math.atan2(-off.z, outside) * 180) / Math.PI, share = arm * (1 - slack) * smoothstep(girth, 0.01, 0.03) / (girth || 1);
    const rise = share && f.muscles.reduce((sum, m) => {
      const around = Math.abs(turn - m.turn) % 360;
      return sum + (m.rise / 1000) * bell(t - m.t, m.along) * bell(Math.min(around, 360 - around), m.round);
    }, 0) * share;
    nx += off.x * rise;
    ny += off.y * rise;
    nz += off.z * rise;
  }
  return [side * nx, ny, nz];
};

/** The field's own turn at a point, which carries the surface's facing with it. */
function turned(p: V, n: Vector3, move: (p: V) => V) {
  const h = 1e-3, u = new Vector3(...(Math.abs(n.y) < 0.9 ? [0, 1, 0] : [1, 0, 0]) as V).cross(n).normalize(), v = n.clone().cross(u);
  const carry = (d: Vector3) => {
    const [a, b] = [h, -h].map((s) => new Vector3(...move([p[0] + d.x * s, p[1] + d.y * s, p[2] + d.z * s])));
    return a.sub(b);
  };
  return carry(u).cross(carry(v)).normalize();
}

/** The waist strap of the harness is cut to go over the vest. Without one it stood off the ribs like a hoop. This measures the
 * gap on each woman's cut and returns how far each strap point can come in, in metres. Buckles keep their place on the webbing. */
const BAND = { from: 1.105, to: 1.27, gap: 0.004, turn: 0.16, rise: 0.022 } as const;
function snug(cloth: Vector3[][], straps: Map<number, Vector3>) {
  const ray = new Ray(), hit = new Vector3(), at = [...straps].filter(([, p]) => p.y > BAND.from && p.y < BAND.to);
  const loose = at.map(([i, p]) => {
    const far = Math.hypot(p.x, p.z - AXIS);
    ray.set(new Vector3(0, p.y + 1e-5, AXIS), new Vector3(p.x / far, 0, (p.z - AXIS) / far));
    const skin = cloth.reduce((most, [a, b, c]) => (ray.intersectTriangle(a, b, c, false, hit) ? Math.max(most, hit.distanceTo(ray.origin)) : most), 0);
    return { i, y: p.y, turn: Math.atan2(p.x, AXIS - p.z), gap: skin ? far - skin : 0, side: smoothstep(Math.abs(p.x), 0.05, 0.095) };
  });
  const near = (a: (typeof loose)[number], b: (typeof loose)[number]) => {
    const turn = Math.abs(a.turn - b.turn);
    return bell(Math.min(turn, Math.PI * 2 - turn), BAND.turn / 2) * bell(a.y - b.y, BAND.rise / 2);
  };
  // The closest webbing nearby sets the pull, so stacked layers stay stacked. Then even it out along the strap.
  const least = loose.map((a) => Math.max(0, loose.reduce((min, b) => (near(a, b) > 0.5 ? Math.min(min, b.gap) : min), a.gap) - BAND.gap));
  return new Map(loose.map((a) => {
    let sum = 0, whole = 0;
    loose.forEach((b, k) => { const share = near(a, b); sum += least[k] * share; whole += share; });
    return [a.i, (sum / whole) * a.side * smoothstep(a.y, BAND.from, 1.14) * (1 - smoothstep(a.y, 1.235, BAND.to))] as const;
  }));
}

const LIMB = /^(shoulder|upperroll\d|upperarm|elbow|forearm|foreroll\d|hand)_/;
/** Rigid on the head or the wrist, or fitted to a hand or foot that stays put. */
const STILL = new Set(["helmet", "trim", "mask", "head", "goggles", "lens", "visor", "callsign", "watch", "dial", "strobe", "beacon", "gloves", "boots"]);
/** Hard things clipped to the vest and the leg move whole. */
const RIGID: Record<string, string> = { radio: "radio", flares: "flares", flareCaps: "flares", pistol: "pistol", knifeGrip: "knifeGrip", paper: "paper" };

// Lower the trouser waist and belt as one, keeping the top edge concealed
// inside the leather. The dip is deepest at the buckle, level across the back.
const nightflareWaist: Move = ([x, y, z]) => {
  const fitted = smoothstep(y, 0.9, 1.08) * (1 - smoothstep(y, 1.12, 1.225));
  const front = smoothstep(-z, -0.075, 0.08);
  const dip = 0.012 + 0.019 * front * bell(x, 0.088);
  const taper = 1 - 0.044 * fitted;
  return [x * taper, y - dip * fitted, AXIS + (z - AXIS) * taper];
};

/** Bend one finished mesh. `bared(p, arm, target)` says how far a bare arm has already replaced the sleeve at a point of the original. */
export function shapeFigures(mesh: Primitive, joints: string[], bared: (p: V, arm: number, target: "bareArms" | "rolledSleeves") => number) {
  const read = (name: string) => mesh.getAttribute(name)!, position = read("POSITION"), normal = read("NORMAL"), part = read("_PART"), kit = mesh.getAttribute("_KIT");
  const targets = new Map(mesh.listTargets().map((t) => [t.getName(), { at: t.getAttribute("POSITION")!, n: t.getAttribute("NORMAL")! }]));
  const target = (name: string) => targets.get(name)!;
  const count = position.getCount(), parts = Array.from({ length: count }, (_, i) => rig.parts[Math.round(part.getScalar(i))]);
  const vector = (a: { getElement(i: number, out: number[]): number[] }, i: number) => new Vector3(...(a.getElement(i, [0, 0, 0]) as V));
  const arms = Array.from({ length: count }, (_, i) => {
    const w = read("WEIGHTS_0").getElement(i, []);
    return Math.min(1, read("JOINTS_0").getElement(i, []).reduce((sum, j, k) => sum + (LIMB.test(joints[j]) ? w[k] : 0), 0));
  });
  const add = (a: { getElement(i: number, out: number[]): number[]; setElement(i: number, v: number[]): unknown }, i: number, d: Vector3, share = 1) => {
    if (d.lengthSq() > 1e-12) a.setElement(i, vector(a, i).addScaledVector(d, share).toArray());
  };
  /** Every vertex on each figure, before any of them moves. */
  const rest = Array.from({ length: count }, (_, i) => {
    const p = vector(position, i), n = vector(normal, i), w = p.clone().add(vector(target("woman").at, i)), wn = n.clone().add(vector(target("woman").n, i));
    const s = w.clone().add(vector(target("valkyrie").at, i)), sn = wn.clone().add(vector(target("valkyrie").n, i));
    for (const [name, share] of Object.entries(defaultWoman.build)) if (share) {
      s.addScaledVector(vector(target(name).at, i), share);
      sn.addScaledVector(vector(target(name).n, i), share);
    }
    return { p, n, w, wn, s, sn };
  });
  // The patches and visor are separate meshes, well clear of the waist.
  const waist = kit ? waistline(rest.map(({ p }) => p), parts, mesh.getIndices()!.getArray()!, (i) => kit.getElement(i, [])[0] > 0) : () => 0;
  const [man, plain, cut] = [him, standard, fitted].map((f) => bend(f, waist));
  const middles = new Map<string, { p: Vector3; w: Vector3; s: Vector3; n: number }>();
  rest.forEach(({ p, w, s }, i) => {
    const group = RIGID[parts[i]];
    if (!group) return;
    const m = middles.get(group) ?? { p: new Vector3(), w: new Vector3(), s: new Vector3(), n: 0 };
    m.p.add(p); m.w.add(w); m.s.add(s); m.n++;
    middles.set(group, m);
  });
  for (const m of middles.values()) for (const p of [m.p, m.w, m.s]) p.divideScalar(m.n);

  let moved = 0;
  /** Where each vertex ends up on her standard and fitted cuts. */
  const ends = rest.map(({ w, s }): [Vector3, Vector3] => [w.clone(), s.clone()]);
  const step = (i: number, p: Vector3, n: Vector3, move: Move, whole?: Vector3) => {
    const from = whole ?? p, shift = from.clone().sub(whole ? middles.get(RIGID[parts[i]])!.p : rest[i].p), go = (q: V) => move(q, whole ? 0 : arms[i], parts[i], shift);
    const by = new Vector3(...go(from.toArray())).sub(from);
    if (by.length() < 2e-5) return { by: new Vector3(), n: new Vector3() };
    const length = n.length();
    return { by, n: whole || !length ? new Vector3() : turned(p.toArray(), n.clone().divideScalar(length), go).multiplyScalar(length).sub(n) };
  };
  for (let i = 0; i < count; i++) {
    if (STILL.has(parts[i])) continue;
    const { p, n, w, wn, s, sn } = rest[i], arm = arms[i], whole = middles.get(RIGID[parts[i]]);
    // Pieces sewn to her suits alone keep their rest coordinates, which their seams are painted in.
    const hers = !!kit && kit.getElement(i, [])[0] > 0;
    const m = hers ? { by: new Vector3(), n: new Vector3() } : step(i, p, n, man, whole?.p), a = step(i, w, wn, plain, whole?.w), b = step(i, s, sn, cut, whole?.s);
    if (m.by.lengthSq() || a.by.lengthSq() || b.by.lengthSq()) moved++;
    ends[i][0].add(a.by);
    ends[i][1].add(b.by);
    add(position, i, m.by);
    if (m.n.lengthSq()) normal.setElement(i, n.clone().add(m.n).normalize().toArray());
    // Her targets start from his rest position, so take his change back out of them.
    add(target("woman").at, i, a.by.clone().sub(m.by));
    add(target("woman").n, i, a.n.clone().sub(vector(normal, i).sub(n)));
    add(target("valkyrie").at, i, b.by.clone().sub(a.by));
    add(target("valkyrie").n, i, b.n.clone().sub(a.n));
    if (kit && s.y > 0.88 && s.y < 1.24 && Math.abs(s.x) < 0.24 &&
        (parts[i] === "legs" || kit.getElement(i, [])[0] === (suits.redline | suits.nightflare))) {
      const waist = step(i, ends[i][1], sn.clone().add(b.n), nightflareWaist);
      add(target("nightflareWaist").at, i, waist.by);
      add(target("nightflareWaist").n, i, waist.n);
    }
    // These bring the webbing in from a different place, so bend it where it ends up.
    for (const name of ["harnessWithoutVest", "fittedWebbing"]) {
      const extra = vector(target(name).at, i);
      if (extra.lengthSq()) add(target(name).at, i, step(i, s.clone().add(extra), sn, cut).by.sub(b.by));
    }
    // A bare arm is measured from life. Leave it alone where it has replaced the sleeve.
    for (const name of ["bareArms", "rolledSleeves"] as const) {
      const share = parts[i] === "torso" && arm ? bared(p.toArray(), arm, name) : 0;
      if (!share) continue;
      add(target(name).at, i, b.by, -share);
      add(target(name).n, i, b.n, -share);
    }
  }
  if (!kit) return moved;
  // Both of her cuts share this target, so take the smaller pull of the two.
  const index = mesh.getIndices()!.getArray()!, free = target("harnessWithoutVest").at;
  const [plainPull, cutPull] = ([0, 1] as const).map((cut) => {
    const cloth: Vector3[][] = [], straps = new Map<number, Vector3>();
    for (let i = 0; i < index.length; i += 3) {
      const corners = [index[i], index[i + 1], index[i + 2]];
      if (parts[corners[0]] !== "torso" || kit.getElement(corners[0], [])[0] > 0) continue;
      const at = corners.map((c) => ends[c][cut]);
      if (at.every((p) => Math.abs(p.x) < 0.26) && at.some((p) => p.y > BAND.from - 0.02 && p.y < BAND.to + 0.02)) cloth.push(at);
    }
    ends.forEach((at, i) => { if (parts[i] === "harness") straps.set(i, at[cut].clone().add(vector(free, i))); });
    return snug(cloth, straps);
  });
  for (const [i, pull] of cutPull) {
    const p = ends[i][1].clone().add(vector(free, i)), by = Math.min(pull, plainPull.get(i) ?? 0);
    if (by > 2e-5) add(free, i, new Vector3(p.x, 0, p.z - AXIS).normalize(), -by);
  }
  return moved;
}
