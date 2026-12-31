// Adds the woman, size sliders and the separate Valkyrie cut to the shared pilot: bun run pilot:woman [in.glb] [out.glb]
// Run it after scripts/refine-pilot.py. The skin and textures stay as they are, and both share every bone and pose.
// Standard proportions follow the US Army's ANSUR II survey (1,986 women, 4,082 men), both scaled to 1.83 m:
// chest 5% deeper with narrower ribs, hips 10% wider, seat 8% larger round, upper arms up to 8% slimmer.
// The sliders run from -1 to 1, serve both figures, and stay inside the 5th to 95th percentile of the survey.
import { Accessor, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { redline, redlineTunic } from "./pilot-redline";
import { addOptics } from "./pilot-optics";
import { tailorTrousers } from "./pilot-trousers";
import { addNightflare } from "./pilot-nightflare";
import { addGarments } from "./pilot-garments";
import { collar, face, helmetTrim, refineHead, tuckStrap } from "./pilot-face";
import { polishKit } from "./pilot-helmet";
import { shapeFigures } from "./pilot-figure";
import { tailorHolster } from "./pilot-holster";
import { refineChest } from "./pilot-chest";
import { Triangle, Vector3 } from "three";
import { smoothstep } from "three/src/math/MathUtils.js";
import { builds, morphs, type Build } from "../src/aircraft/pilot-outfit";
import rig from "../src/aircraft/pilot-rig.json";
import { poseMorphs, type PoseMorph } from "../src/aircraft/pilot-skeleton";

type V = [number, number, number];
/** Keep helmet fittings rigid except for the woman's face, chin strap and unmasked lens fit. */
const KEPT = new Set(["helmet", "trim", "mask", "head", "goggles", "lens", "visor", "callsign", "watch", "dial", "strobe", "beacon"]);
/** Hard things clipped to the vest: moved whole, never bent. */
const HARD: Record<string, string> = { radio: "radio", flares: "flares", flareCaps: "flares" };
/** How far cloth bridges from one side of the bust or seat to the other: 0 follows each form, 1 stretches straight across. Outer layers bridge more, so none sinks into the one below. */
const BRIDGE: Record<string, readonly [bust: number, seat: number]> = { torso: [0.5, 0.75], legs: [0.5, 0.3] };
const ARM = /^(shoulder|upperroll\d|upperarm|elbow|forearm|foreroll\d|hand)_/;

/** Size of the trunk and thighs at each height, against the man's: across, then front to back. */
const TRUNK: readonly V[] = [
  [0.56, 1, 1], [0.66, 1.02, 1.01], [0.76, 1.06, 1.03], [0.86, 1.09, 1.02], [0.93, 1.09, 1], [1.0, 1.05, 0.98],
  [1.08, 0.96, 0.95], [1.15, 0.9, 0.93], [1.21, 0.91, 0.93], [1.3, 0.93, 0.94], [1.4, 0.94, 0.94], [1.48, 0.955, 0.96], [1.56, 1, 1],
];
/** The line the trunk is scaled about, in metres forward. */
const SPINE = -0.025;
const BUST = { x: 0.082, y: 1.3, across: 0.056, above: 0.088, below: 0.052, out: 0.042 };
const SEAT = { x: 0.086, y: 0.925, across: 0.07, above: 0.085, below: 0.056, out: 0.026 };
/** The hose and webbing have a point only every few centimetres: they take a longer, gentler curve over the same height, or they kink. */
const LONG: Record<string, readonly [bust: typeof BUST, seat: typeof SEAT]> = {
  hose: [{ ...BUST, y: 1.27, across: 0.12, above: 0.15, below: 0.16, out: 0.036 }, SEAT],
  harness: [BUST, { ...SEAT, above: 0.12, below: 0.11 }],
};
/** They also sit a little prouder, and the flares lower, clear of the vest and belt that the bust pushes out: at the average, then again for a full step of the slider. */
const CLEAR: Record<string, V> = { flares: [0, -0.009, -0.005], radio: [0, -0.004, -0.007] };
/** What a full step of each slider adds: metres for the bust, seat and shoulders, a share of the girth or width for the rest. */
const MORE: Build = { bust: 0.023, seat: 0.022, hips: 0.045, waist: 0.07, shoulders: 0.01, arms: 0.065, legs: 0.07 };
const AVERAGE = Object.fromEntries(builds.map(({ id }) => [id, 0])) as Build;
/** Size of the sleeve near the armpit, which needs its room to fold, and from the elbow. */
const ARM_SIZE = [0.98, 0.92] as const;

/** Her hands and boots are smaller all round. Hands are slimmed towards the bones, so every finger still bends at its joints. */
const HAND = { slim: 0.13, short: 0.045 }, BOOT = { slim: 0.1, short: 0.07, x: 0.09, z: 0.065 };

const bell = (d: number, width: number) => Math.exp(-0.5 * (d / width) ** 2);
/** Two rounded forms side by side, soft above and fuller below, 0 to 1. */
function pair(x: number, y: number, form: typeof BUST, bridge: number) {
  const across = Math.min(1, bell(x - form.x, form.across) + bell(x + form.x, form.across));
  const over = bell(Math.max(0, Math.abs(x) - form.x), form.across);
  return (across + (over - across) * bridge) * bell(y - form.y, y > form.y ? form.above : form.below);
}
function trunkAt(y: number) {
  const i = TRUNK.findIndex(([at]) => at > y);
  if (i <= 0) return [1, 1] as const;
  const [a, b] = [TRUNK[i - 1], TRUNK[i]], t = smoothstep(y, a[0], b[0]);
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] as const;
}
const joint = (name: string) => (rig.joints as Record<string, number[]>)[name];
/** The nearest point on the arm's bones, and how far down it is: 0 at the shoulder, 2 at the wrist. */
function alongArm(p: V) {
  const side = p[0] < 0 ? "L" : "R", at = ["upperarm", "forearm", "hand"].map((name) => joint(`${name}_${side}`));
  let best = { far: Infinity, on: p, t: 0 };
  for (const i of [0, 1]) {
    const run = at[i + 1].map((v, k) => v - at[i][k]), t = Math.min(1, Math.max(0, run.reduce((sum, v, k) => sum + v * (p[k] - at[i][k]), 0) / run.reduce((sum, v) => sum + v * v, 0)));
    const on = at[i].map((v, k) => v + run[k] * t) as V, far = Math.hypot(...on.map((v, k) => v - p[k]));
    if (far < best.far) best = { far, on, t: i + t };
  }
  return best;
}

/** Her bare right arm, measured inside the sleeve in millimetres. `t` runs as in `alongArm`; the middle is offset from the bones
 * out and then aft, and the half-widths are in the same two directions. Deltoid, elbow, forearm belly, then a wrist that fits in the glove. */
const LIMB = ([
  [0, -29, 38, 48, 62], [0.1, -30, 38, 52, 62], [0.2, -32, 37, 51, 59], [0.32, -35, 34, 48, 53], [0.5, -31, 30, 42, 47], [0.7, -28, 25, 39, 43], [0.9, -23, 18, 36, 38], [1.05, -17, 12, 36, 37],
  [1.2, -12, 10, 38, 38], [1.35, -8, 8, 36, 37], [1.5, -3, 4, 31, 34], [1.65, 3, 0, 26, 31], [1.8, 7, -2, 22, 29], [2, 7, -5, 21, 28],
] as const).map(([t, out, aft, wide, deep]) => {
  const from = new Vector3(...joint(t < 1 ? "upperarm_R" : "forearm_R")), run = new Vector3(...joint(t < 1 ? "forearm_R" : "hand_R")).sub(from);
  const middle = from.addScaledVector(run, t < 1 ? t : t - 1), [o, a] = around(run);
  return { t, middle: middle.addScaledVector(o, out / 1000).addScaledVector(a, aft / 1000), size: new Vector3(wide / 1000, deep / 1000, 0) };
});
/** The two directions across a limb that runs along `run`: outwards, then aft. */
function around(run: Vector3) {
  const aft = new Vector3(0, 0, 1).projectOnPlane(run).normalize();
  return [new Vector3().crossVectors(aft, run).normalize(), aft] as const;
}
/** The middle, direction and size of the bare arm at `t`, on one smooth curve through every station. */
function limbAt(t: number) {
  const end = LIMB.findIndex((s) => s.t > t);
  const i = end === -1 ? LIMB.length - 2 : Math.max(0, end - 1);
  const [a, b] = [LIMB[i], LIMB[i + 1]], before = LIMB[i - 1] ?? a, after = LIMB[i + 2] ?? b, span = b.t - a.t, k = Math.min(1, Math.max(0, (t - a.t) / span));
  const curve = (key: "middle" | "size", slope: boolean) => {
    const [p, q] = [a[key], b[key]], into = q.clone().sub(before[key]).multiplyScalar(span / (b.t - before.t)), out = after[key].clone().sub(p).multiplyScalar(span / (after.t - a.t));
    const [h0, h1, h2, h3] = slope ? [6 * k * k - 6 * k, 3 * k * k - 4 * k + 1, 6 * k - 6 * k * k, 3 * k * k - 2 * k] : [2 * k ** 3 - 3 * k * k + 1, k ** 3 - 2 * k * k + k, 3 * k * k - 2 * k ** 3, k ** 3 - k * k];
    return new Vector3().addScaledVector(p, h0).addScaledVector(into, h1).addScaledVector(q, h2).addScaledVector(out, h3).divideScalar(slope ? span : 1);
  };
  return { middle: curve("middle", false), run: curve("middle", true), size: curve("size", false) };
}
/** Pockets, zips and cuffs keep this share of their depth on the bare arm: enough to hold the layers in order, too little to see. */
const RELIEF = 0.06;

/** Draw the sleeve down to the bare arm inside it. The cloth's folds go with it, and the wrist ends inside the glove. */
function armStation(p: V, start: number) {
  const flip = p[0] < 0 ? -1 : 1, at = new Vector3(p[0] * flip, p[1], p[2]);
  // Slide to the station whose cross-section holds the point, so the elbow has no seam between its two bones.
  let t = start;
  for (let i = 0; i < 12; i++) {
    const { middle, run } = limbAt(t);
    t = Math.min(2, Math.max(0, t + at.clone().sub(middle).dot(run) / run.lengthSq()));
  }
  return { t, flip, at };
}

/** How far the bare arm has replaced the sleeve at a point. */
const bared = (start: number, arm: number, rolled: boolean) =>
  smoothstep(arm, 0.3, 0.95) * (rolled ? smoothstep(start, 0.56, 0.7) : smoothstep(start, 0, 0.1));
function uncovered(p: V, arm: number, rolled: boolean): V {
  if (!arm) return p;
  // The ribs beside the armpit follow the arm a little, but are no part of it.
  const start = alongArm(p).t, amount = bared(start, arm, rolled);
  if (!amount) return p;
  const { t, flip, at } = armStation(p, start);
  const { middle, run, size } = limbAt(t), [out, aft] = around(run), off = at.clone().sub(middle);
  const far = Math.hypot(off.dot(out) / size.x, off.dot(aft) / size.y) || 1;
  const skin = middle.addScaledVector(off, (1 + RELIEF * (far - 1.25)) / far);
  // This target is added to her standard arm, so leave out what that has already taken off the sleeve.
  const sleeve = shaped(p, "torso", arm);
  return [skin.x * flip, skin.y, skin.z].map((v, k) => p[k] + (v - sleeve[k]) * amount) as V;
}

/** The bare arm's own facing. The sleeve's would keep the shading of pockets and hems that are no longer there. */
function uncoveredFacing(p: V, n: V, arm: number, rolled: boolean): V {
  const start = alongArm(p).t, amount = bared(start, arm, rolled);
  if (!amount) return n;
  const { t, flip, at } = armStation(p, start);
  const { middle, run } = limbAt(t), [out, aft] = around(run), off = at.sub(middle), angle = Math.atan2(off.dot(aft), off.dot(out));
  const skin = (station: number, turn: number) => {
    const { middle, run, size } = limbAt(station), [out, aft] = around(run), scale = 1 / Math.hypot(Math.cos(turn) / size.x, Math.sin(turn) / size.y);
    return middle.addScaledVector(out, Math.cos(turn) * scale).addScaledVector(aft, Math.sin(turn) * scale);
  };
  const face = skin(t + 0.01, angle).sub(skin(t - 0.01, angle)).cross(skin(t, angle + 0.01).sub(skin(t, angle - 0.01))).normalize();
  if (face.dot(off) < 0) face.negate();
  face.x *= flip;
  return new Vector3(...n).lerp(face, amount).normalize().toArray();
}

function smallerHand(p: V): V {
  const side = p[0] < 0 ? "L" : "R", wrist = joint(`hand_${side}`), flip = side === "R" ? -1 : 1;
  const along = [rig.hand.fingers[0] * flip, rig.hand.fingers[1], rig.hand.fingers[2]], amount = smoothstep(along.reduce((sum, v, k) => sum + v * (p[k] - wrist[k]), 0), -0.005, 0.045);
  if (!amount) return p;
  let whole = 0;
  const on: V = [0, 0, 0];
  for (const finger of Object.keys(rig.fingers)) {
    const at = [wrist, ...[1, 2, 3].map((i) => joint(`${finger}${i}_${side}`))];
    at.push(at[3].map((v, k) => v + (v - at[2][k]) * 1.1));
    for (let i = 0; i < 4; i++) {
      const run = at[i + 1].map((v, k) => v - at[i][k]), t = Math.min(1, Math.max(0, run.reduce((sum, v, k) => sum + v * (p[k] - at[i][k]), 0) / run.reduce((sum, v) => sum + v * v, 0)));
      const near = at[i].map((v, k) => v + run[k] * t), pull = 1 / (Math.hypot(...near.map((v, k) => v - p[k])) + 0.002) ** 6;
      whole += pull;
      near.forEach((v, k) => (on[k] += v * pull));
    }
  }
  return p.map((v, k) => v + ((on[k] / whole - v) * HAND.slim + (wrist[k] - v) * HAND.short) * amount) as V;
}
/** Boots, and the trouser hem and anything strapped just above them. */
function smallerBoot([x, y, z]: V, amount = 1): V {
  const middle = Math.sign(x) * BOOT.x;
  return [x + (middle - x) * BOOT.slim * amount, y, z + (BOOT.z - z) * BOOT.short * amount];
}

/** Where a point of the man goes on the woman. `arm` is the share of it that follows the arm. Axes: x right, y up, z aft. */
export function shaped(p: V, part: string, arm: number, more = AVERAGE, fitGear = true): V {
  if (KEPT.has(part)) return p;
  if (part === "gloves") return smallerHand(p);
  if (part === "boots") return smallerBoot(p);
  const [x, y] = p, ahead = -p[2], trunk = (1 - arm) ** 2, [bustBridge, seatBridge] = BRIDGE[part] ?? [1, 1], [bust, seat] = LONG[part] ?? [BUST, SEAT];
  const [width, depth] = trunkAt(y), middle = more.waist * MORE.waist * bell(y - 1.14, 0.075);
  const across = width + middle + more.hips * MORE.hips * bell(y - 0.92, y > 0.92 ? 0.07 : 0.13), deep = depth + middle;
  let nx = x + x * (across - 1) * trunk, nz = ahead + (ahead - SPINE) * (deep - 1) * trunk;
  nz += (bust.out + more.bust * MORE.bust) * pair(x, y, bust, bustBridge) * smoothstep(ahead, -0.07, 0.05) * trunk;
  nz -= (seat.out + more.seat * MORE.seat) * pair(x, y, seat, seatBridge) * smoothstep(-ahead, 0.01, 0.12) * trunk;
  nx += Math.sign(x) * more.shoulders * MORE.shoulders * bell(y - 1.47, 0.05) * smoothstep(Math.abs(x), 0.09, 0.19);
  let ny = y;
  // Shape the cloth between the panels and draw in the band below them. Keep the
  // outer contour inside the existing build range, including at either slider stop.
  if (fitGear && (part === "torso" || part === "vest" || part === "vestZip")) {
    const front = smoothstep(ahead, 0.015, 0.075) * trunk;
    const centre = bell(x, 0.033) * bell(y - 1.31, 0.077);
    const band = bell(y - 1.192, 0.039) * bell(x, 0.16);
    nz -= front * ((0.016 + 0.004 * more.bust) * centre + 0.012 * band);
  }
  if (fitGear && part === "legs") {
    // Curve the rear yoke down to the centre seam and taper the cloth at the waist.
    const back = smoothstep(-ahead, 0.085, 0.145) * trunk;
    const seam = bell(x, 0.032) * bell(y - 0.899, 0.059);
    const fold = bell(y - 0.923, 0.026);
    nz += back * (0.034 * seam + 0.012 * fold);
    ny += back * 0.012 * bell(y - 0.94, 0.064);
  }
  // Keep the front gear close to the vest through the centre stick's aft arc.
  // The hose curves back to the belt, the collar ends higher and both buckles sit flatter.
  if (fitGear) {
    const snug = (1 + more.bust) * smoothstep(y, 0.93, 1.01) * smoothstep(ahead, 0.04, 0.12);
    if (part === "hose") nz -= snug * 0.029 * bell(y - 1.146, 0.068);
    if (part === "collar") ny += snug * 0.009 * bell(y - 1.285, 0.04);
    if (part === "harness") {
      // The Y strap and clasp follow the recessed zip between the vest panels.
      const centre = bell(x, 0.057);
      const clasp = bell(y - 1.307, 0.054) * centre;
      const shoulder = bell(y - 1.423, 0.059);
      const front = smoothstep(ahead, 0.015, 0.075);
      nz -= front * ((0.008 + 0.001 * more.bust) * clasp + (0.005 - 0.001 * more.bust) * shoulder);
      nz -= snug * centre * (0.010 * bell(y - 1.28, 0.04) + 0.004 * bell(y - 1.05, 0.055));
      nz += front * (0.005 + 0.004 * more.bust) * bell(y - 1.204, 0.033) * bell(x, 0.079);
      // Draw the risers into the hollow of the back and wrap the leg loops under the seat.
      const back = smoothstep(-ahead, 0.056, 0.139);
      const outer = smoothstep(Math.abs(x), 0.108, 0.178);
      nx -= Math.sign(x) * 0.012 * outer * bell(y - 0.822, 0.065);
      // Snug the rear risers against the hips. The centre loop bridges both thighs,
      // so draw its middle forward without narrowing the buckles at either end.
      const rise = smoothstep(Math.abs(x), 0.046, 0.09);
      const hip = bell(y - 0.991, 0.071) * rise;
      const outerStrap = smoothstep(-ahead, 0.138, 0.16);
      nx -= Math.sign(x) * back * 0.005 * hip * outerStrap;
      nz += back * (0.027 * bell(y - 1.096, 0.046) - (0.022 - 0.012 * outerStrap) * hip
        + 0.010 * bell(y - 0.968, 0.021) * smoothstep(-ahead, 0.133, 0.148) * rise
        + 0.034 * bell(y - 0.818, 0.049) + 0.009 * bell(y - 0.893, 0.039)
        + 0.052 * bell(y - 0.824, 0.032) * bell(x, 0.046) * outerStrap
        + 0.014 * bell(y - 0.744, 0.028) * smoothstep(-ahead, 0.11, 0.127));
      // Keep the front tails flat against the belt and the diagonal straps on the thighs.
      nz -= front * (0.018 * centre * bell(y - 1.054, 0.043) * smoothstep(ahead, 0.138, 0.16)
        + (0.010 + 0.012 * smoothstep(ahead, 0.099, 0.114)) * bell(y - 0.843, 0.043)
        - 0.017 * bell(y - 0.977, 0.052) + 0.009 * bell(y - 0.958, 0.023) * bell(x, 0.03));
    }
  }
  // Round each leg's own bones, from the top of the boot to the hip. The inside gives less, or the thighs would meet.
  const girth = more.legs * MORE.legs * smoothstep(y, 0.3, 0.42) * (1 - smoothstep(y, 0.78, 0.92)) * trunk;
  if (girth) {
    const side = x < 0 ? "L" : "R", [hip, knee, ankle] = ["thigh", "shin", "foot"].map((name) => joint(`${name}_${side}`)), [top, end] = y > knee[1] ? [hip, knee] : [knee, ankle];
    const t = (y - top[1]) / (end[1] - top[1]), out = x - (top[0] + (end[0] - top[0]) * t);
    nx += out * girth * (out * x > 0 ? 1 : 0.4);
    nz += (ahead + top[2] + (end[2] - top[2]) * t) * girth;
  }
  if (arm > 0) {
    const { on, t } = alongArm(p), past = smoothstep(t, 0.5, 1), slim = (ARM_SIZE[0] + (ARM_SIZE[1] - ARM_SIZE[0]) * past - 1 + more.arms * MORE.arms * past) * arm * (1 - smoothstep(t, 1.2, 1.9));
    nx += (x - on[0]) * slim;
    ny += (y - on[1]) * slim;
    nz -= (p[2] - on[2]) * slim;
  }
  const [hx, , hz] = smallerBoot(p, (1 - smoothstep(y, 0.25, 0.42)) * trunk);
  return [nx + hx - x, ny, -nz + hz - p[2]];
}

/** Valkyrie's fitted suit is a separate additive target. Keep the hip joints, sleeves,
 * helmet and lower legs fixed. The pocket hardware follows its attachment point. */
function tailored([x, y, z]: V, part: string, arm: number): V {
  const trunk = (1 - arm) ** 2 * (1 - smoothstep(Math.abs(x), 0.23, 0.31));
  const waist = bell(y - 1.153, y < 1.153 ? 0.081 : 0.052);
  const hips = bell(y - 0.963, 0.088);
  const chest = bell(y - 1.332, 0.07);
  const front = smoothstep(-z, 0, 0.08);
  // Leave slack at the armhole for the raised-arm pose.
  const armhole = smoothstep(y, 1.17, 1.236) * smoothstep(Math.abs(x), 0.09, 0.14) * bell(z, 0.07);
  const width = (0.179 * waist + 0.082 * chest) * (1 - armhole) + 0.182 * hips;
  // Keep the carrier's padded back against the seat, even with the suit drawn in.
  const back = part === "vest" || part === "harness" ? 0.08 : 0.182;
  const depth = 0.218 * waist + 0.106 * hips * front + back * chest * (1 - front);
  const lift = 0.021 * front * bell(y - 1.295, 0.086);
  // The waist strap bridges the vest hem instead of pinching into the belt.
  const belt = part === "harness" ? bell(y - 1.188, 0.038) * smoothstep(Math.abs(x), 0.026, 0.09) : 0;
  // Lower the square shoulder cap and taper its outside edge. Fade before
  // the armpit so reaching up keeps the gusset and the original joint centre.
  const cap = (part === "torso" || part === "patch") ? smoothstep(Math.abs(x), 0.132, 0.244)
    * smoothstep(y, 1.355, 1.477) * (1 - smoothstep(Math.abs(x), 0.254, 0.316)) : 0;
  return [
    x - x * (width - 0.034 * belt) * trunk - Math.sign(x) * 0.012 * cap,
    y + lift * trunk - 0.008 * cap,
    z - (z - 0.022) * (depth - 0.081 * belt) * trunk,
  ];
}

/** Take up the space normally filled by the padded vest. Leave the leg loops alone. */
function harnessWithoutVest([x, y, z]: V): V {
  const belt = smoothstep(y, 1.078, 1.156) * (1 - smoothstep(y, 1.207, 1.27));
  const shoulder = smoothstep(y, 1.394, 1.52);
  const front = smoothstep(-z, 0.01, 0.084) * smoothstep(y, 1.078, 1.17);
  const back = smoothstep(z, 0.02, 0.14) * smoothstep(y, 1.083, 1.15);
  return [
    x * (1 - 0.136 * belt - 0.052 * shoulder),
    y - 0.013 * shoulder,
    z + front * (0.016 + 0.005 * belt - 0.003 * shoulder)
      - back * (0.011 + 0.016 * smoothstep(y, 1.19, 1.23)),
  ];
}

const isPoseMorph = (name: string): name is PoseMorph => poseMorphs.some((key) => key === name);

/** Local lifts rotate the contour up around its base, fading to zero by the centre seam.
 * Garments and sewn details take the same displacement as the suit beneath them. */
function lifted([x, y, z]: V, control: PoseMorph, arm: number): V {
  const upper = control.startsWith("bust"), form = upper ? BUST : SEAT;
  const side = control.endsWith("_R") ? x : -x;
  const facing = smoothstep(upper ? -z : z, 0.024, 0.091);
  const weight = smoothstep(side, 0, 0.047) * bell(side - form.x, form.across * 1.24)
    * bell(y - form.y, upper ? 0.075 : 0.067) * facing * (1 - arm) ** 2;
  const lift = weight * (upper ? 0.014 : 0.018);
  return [x, y + lift, z + (upper ? 1 : -1) * lift * (y - form.y) / 0.115];
}

/** Without the oxygen mask the lower rim can sit below the eyes. Hold the brow and both pivots fixed. */
function lowerVisor([x, y, z]: V): V {
  const drop = 0.021 * (1 - smoothstep(y, 1.68, 1.742)) * smoothstep(-z, 0.07, 0.132);
  return [x, y - drop, z];
}

const STEP = 1e-3;
/** The surface's new facing: its two tangents are carried along and crossed. */
function facing(p: V, n: V, move: (p: V) => V): V {
  const cross = (a: number[], b: number[]): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u);
  const carried = (d: V) => { const a = move(p.map((c, k) => c + d[k] * STEP) as V), b = move(p.map((c, k) => c - d[k] * STEP) as V); return a.map((c, k) => c - b[k]); };
  return unit(cross(carried(u), carried(v)));
}

/** For each point sewn to the vest: the corners of the cloth face under it, and its share of each. */
function sewnOn(points: V[], parts: string[], sewn: (i: number) => boolean, index: ArrayLike<number>) {
  const cloth: { corners: number[]; face: Triangle }[] = [], at = points.map((p) => new Vector3(...p));
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]];
    if (corners.every((c) => parts[c] === "vest" && !sewn(c))) cloth.push({ corners, face: new Triangle(...(corners.map((c) => at[c]) as [Vector3, Vector3, Vector3])) });
  }
  const spot = new Vector3(), under = new Map<number, { corners: number[]; shares: number[] }>();
  points.forEach((_, i) => {
    if (!sewn(i)) return;
    let best = Infinity;
    for (const { corners, face } of cloth) {
      const far = face.closestPointToPoint(at[i], spot).distanceToSquared(at[i]);
      if (far >= best) continue;
      const shares = face.getBarycoord(spot, new Vector3());
      if (shares) { best = far; under.set(i, { corners, shares: shares.toArray() }); }
    }
  });
  return under;
}

const asset = fileURLToPath(new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url));
const marked = fileURLToPath(new URL("../output/pilot-wardrobe/marked.glb", import.meta.url));
export async function shapeWoman(input: string, output: string) {
  if (resolve(output) === marked) throw new Error("Keep the marked pilot for future edits. Run bun run pilot:woman with no arguments or give a separate output file.");
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(input), root = doc.getRoot(), buffer = root.listBuffers()[0];
  if (!root.listMeshes().some((mesh) => mesh.listPrimitives().some((p) => p.getAttribute("_SEWN")))) {
    throw new Error("Expected the marked Blender export from refine-pilot.py. See docs/aircraft/PILOT_RIG.md.");
  }
  let moved = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(), joints = node.getSkin()?.listJoints().map((j) => j.getName());
    if (!mesh || !joints) continue;
    for (const primitive of mesh.listPrimitives()) {
      for (const target of primitive.listTargets()) target.dispose();
      if (primitive.getAttribute("_PART")!.getScalar(0) === rig.parts.indexOf("visor")) addOptics(doc, primitive);
      if (primitive.getAttribute("_SEWN")) {
        refineHead(primitive);
        tuckStrap(primitive);
        polishKit(primitive);
      }
      const finishHolster = primitive.getAttribute("_SEWN") ? tailorHolster(primitive) : null;
      // The holster renumbers the points, so it has to come first.
      const rounded = finishHolster ? refineChest(primitive, (bone) => ARM.test(joints[bone])) : () => null;
      const tunic = finishHolster ? redlineTunic(primitive) : Infinity;
      const read = (name: string) => primitive.getAttribute(name)!, positions = read("POSITION"), normals = read("NORMAL"), count = positions.getCount();
      const points = Array.from({ length: count }, (_, i) => positions.getElement<V>(i, [0, 0, 0])), parts = Array.from({ length: count }, (_, i) => rig.parts[Math.round(read("_PART").getScalar(i))]);
      const centres = new Map<string, V>();
      for (const group of new Set(Object.values(HARD))) {
        const own = points.filter((_, i) => HARD[parts[i]] === group);
        if (own.length) centres.set(group, [0, 1, 2].map((k) => own.reduce((sum, p) => sum + p[k], 0) / own.length) as V);
      }
      const mark = primitive.getAttribute("_SEWN"), under = mark ? sewnOn(points, parts, (i) => mark.getScalar(i) > 0.5, primitive.getIndices()!.getArray()!) : new Map() as ReturnType<typeof sewnOn>;
      primitive.setAttribute("_SEWN", null);
      // Only the size sliders are deltas from the average. Other targets start at rest.
      const steps = morphs.map((name): [string, Build | null, Build] =>
        name in AVERAGE ? [name, AVERAGE, { ...AVERAGE, [name]: 1 }] : [name, null, AVERAGE]);
      for (const [target, before, after] of steps) {
        // Keep the shared targets (including their normals) identical for the man.
        const fitGear = target === "woman" || target === "bust";
        const sleeves = target === "bareArms" || target === "rolledSleeves";
        const control = isPoseMorph(target) ? target : null;
        const dp = new Float32Array(count * 3), dn = new Float32Array(count * 3);
        const accessory = target === "fittedWebbing" || target === "jacketLap" || target === "nightflareWaist";
        for (let i = 0; !accessory && i < count; i++) {
          const p = points[i], part = parts[i], hard = centres.get(HARD[part]);
          if (target === "harnessWithoutVest" && part !== "harness") continue;
          if (sleeves && part !== "torso") continue;
          const sculpt = part === "head" && target === "woman";
          const strap = part === "trim" && target === "woman";
          const visor = part === "visor" && target === "woman";
          if ((!sculpt && !strap && !visor && KEPT.has(part)) || ((target === "valkyrie" || control) && (part === "gloves" || part === "boots" || (control && part === "patch")))) continue;
          const index = read("JOINTS_0").getElement(i, []), weight = read("WEIGHTS_0").getElement(i, []), arm = hard ? 0 : Math.min(1, index.reduce((sum, j, k) => sum + (ARM.test(joints[j]) ? weight[k] : 0), 0));
          const n = normals.getElement<V>(i, [0, 0, 0]), at = hard ?? p;
          const move = (q: V, sliders: Build) => {
            if (sleeves) return uncovered(q, arm, target === "rolledSleeves");
            if (sculpt) return face(q);
            if (strap) return helmetTrim(q);
            if (visor) return lowerVisor(q);
            if (control) return lifted(q, control, arm);
            if (target === "valkyrie") return tailored(q, part, arm);
            if (target === "harnessWithoutVest") return harnessWithoutVest(q);
            const base = shaped(q, part, arm, sliders, fitGear);
            if (target === "woman" && part === "torso" && q[1] > 1.485) return collar(base);
            if (i < tunic || target !== "woman") return base;
            const opened = redline(q);
            return base.map((v, k) => v + opened[k] - q[k]) as V;
          };
          const from = before ? move(at, before) : at;
          const round = target === "woman" ? rounded(i)?.toArray() : null;
          const to = move(at, after).map((v, k) => v + (fitGear ? CLEAR[HARD[part]]?.[k] ?? 0 : 0) + (round?.[k] ?? 0));
          if (Math.hypot(...to.map((v, k) => v - from[k])) < (before ? 1.5e-4 : 2e-5)) continue; // Too little to see, and every point kept is a download.
          moved++;
          const faces = (sliders: Build | null) => (hard || !sliders ? n : sleeves ? uncoveredFacing(p, n, arm, target === "rolledSleeves") : facing(p, n, (q) => move(q, sliders))), was = faces(before), now = faces(after);
          for (let k = 0; k < 3; k++) { dp[i * 3 + k] = to[k] - from[k]; dn[i * 3 + k] = now[k] - was[k]; }
        }
        for (const [i, { corners, shares }] of under) for (let k = 0; k < 3; k++) dp[i * 3 + k] = corners.reduce((sum, c, j) => sum + shares[j] * dp[c * 3 + k], 0);
        const delta = (name: string, array: Float32Array<ArrayBuffer>) => doc.createAccessor(name).setType(Accessor.Type.VEC3).setArray(array).setSparse(true).setBuffer(buffer);
        primitive.addTarget(doc.createPrimitiveTarget(target).setAttribute("POSITION", delta(target, dp)).setAttribute("NORMAL", delta(`${target}-normal`, dn)));
      }
      if (mark) {
        addGarments(doc, primitive, joints, tunic);
        finishHolster?.(primitive.getAttribute("_KIT")!);
        tailorTrousers(primitive);
      }
      shapeFigures(primitive, joints, (p, arm, target) => arm ? bared(alongArm(p).t, arm, target === "rolledSleeves") : 0);
      if (mark) addNightflare(primitive, joints);
      // The importer's second and third UV and colour sets, which no material reads.
      for (const spare of ["TEXCOORD_1", "TEXCOORD_2", "COLOR_1", "COLOR_2"]) primitive.setAttribute(spare, null);
    }
    mesh.setWeights(morphs.map(() => 0)).setExtras({ ...mesh.getExtras(), targetNames: [...morphs] });
  }
  for (const accessor of root.listAccessors()) if (accessor.listParents().every((parent) => parent === root)) accessor.dispose();
  const triangles = root.listMeshes().flatMap((mesh) => mesh.listPrimitives()).reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
  if (triangles > rig.triangleBudget) throw new Error(`Pilot exceeds the ${rig.triangleBudget} triangle budget (${triangles})`);
  await io.write(output, doc);
  if (resolve(output) === asset && triangles !== rig.triangles) {
    const file = Bun.file(new URL("../src/aircraft/pilot-rig.json", import.meta.url));
    await Bun.write(file, (await file.text()).replace(/"triangles":\s*\d+/, `"triangles": ${triangles}`));
  }
  return { moved, triangles, bytes: Bun.file(output).size };
}

if (import.meta.main) {
  // Keep the marked source so successive shape edits always start on the same topology.
  const input = process.argv[2] ?? marked;
  if (!(await Bun.file(input).exists())) throw new Error(`Missing ${input}. Run refine-pilot.py as described in docs/aircraft/PILOT_RIG.md.`);
  console.log(JSON.stringify(await shapeWoman(input, process.argv[3] ?? process.argv[2] ?? asset)));
}
