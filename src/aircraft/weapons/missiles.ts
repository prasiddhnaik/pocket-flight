import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { aircraftSky } from "../aircraft-finish";

// Air-to-air missiles, shared by parked aircraft, combat mounts and rounds in
// flight. All of them are fictional. Rime is the original heat seeker. Rime II
// swaps its nose fins for body strakes and steers with vanes in the exhaust.
// Halcyon is the long-range round: a ramjet fed by two belly intakes.
// Jolt is the experimental one, finished like a flight-test prototype.
// Metres, centred on the body, nose toward -Z.

export type MissileId = "rime" | "rime-2" | "halcyon" | "jolt";
export const missileSize: Readonly<Record<MissileId, { length: number; radius: number }>> = {
  rime: { length: 2.87, radius: 0.0635 },
  "rime-2": { length: 2.94, radius: 0.0665 },
  halcyon: { length: 3.65, radius: 0.089 },
  jolt: { length: 3.1, radius: 0.072 },
};

const PAINT = "#949c9f", PALE = "#bfc1ba", DARK = "#3b4145", STEEL = "#8d8a84", BURNT = "#5b4a40", BLACK = "#0b0c0d", GLASS = "#1a1412";
type Profile = [radius: number, z: number][];

function tint(geometry: T.BufferGeometry, color: string) {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  if (plain !== geometry) geometry.dispose();
  const c = new T.Color(color), count = plain.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
  plain.setAttribute("color", new T.BufferAttribute(colors, 3));
  plain.deleteAttribute("uv");
  return plain;
}

/** Revolved shell, (radius, z) from the nose aft. Close points hold a crisp edge. */
function shell(profile: Profile, segments = 32) {
  return new T.LatheGeometry(profile.map(([r, z]) => new T.Vector2(r, z)), segments).rotateX(Math.PI / 2);
}

/** Fin with a sharp-edged diamond section. `plan` runs [z, radial height] around the outline. */
function fin(plan: [number, number][], thickness: number, roll: number) {
  const cz = plan.reduce((sum, [z]) => sum + z, 0) / plan.length;
  const cy = plan.reduce((sum, [, y]) => sum + y, 0) / plan.length;
  const points: number[] = [];
  for (const side of [-1, 1]) {
    // A thick plateau inside a thin rim catches light like a ground bevel.
    const rim = plan.map(([z, y]) => new T.Vector3(side * thickness * 0.12, y, z));
    const flat = plan.map(([z, y]) => new T.Vector3(side * thickness * 0.5, cy + (y - cy) * 0.94, cz + (z - cz) * 0.72));
    const face = (a: T.Vector3, b: T.Vector3, c: T.Vector3) => {
      for (const p of side > 0 ? [a, b, c] : [a, c, b]) points.push(p.x, p.y, p.z);
    };
    for (let i = 0; i < plan.length; i++) {
      const j = (i + 1) % plan.length;
      face(rim[i], flat[j], rim[j]);
      face(rim[i], flat[i], flat[j]);
      if (i > 1) face(flat[0], flat[i], flat[i - 1]);
    }
  }
  // Close the thin rim between the two faces.
  for (let i = 0; i < plan.length; i++) {
    const [az, ay] = plan[i], [bz, by] = plan[(i + 1) % plan.length], t = thickness * 0.12;
    points.push(-t, ay, az, t, ay, az, t, by, bz, -t, ay, az, t, by, bz, -t, by, bz);
  }
  const geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry.rotateZ(roll);
}
const cross = (offset = Math.PI / 4) => [0, 1, 2, 3].map((i) => offset + (i * Math.PI) / 2);

function box(w: number, h: number, l: number, y: number, z: number, roll = 0, x = 0) {
  return new T.BoxGeometry(w, h, l).translate(x, y, z).rotateZ(roll);
}

/** Lofts rings of [x, y, z]; every ring has the same point count. */
function loft(rings: T.Vector3[][]) {
  const points: number[] = [];
  for (let i = 1; i < rings.length; i++)
    for (let j = 0, n = rings[i].length; j < n; j++) {
      const a = rings[i - 1][j], b = rings[i - 1][(j + 1) % n], c = rings[i][(j + 1) % n], d = rings[i][j];
      for (const p of [a, b, c, a, c, d]) points.push(p.x, p.y, p.z);
    }
  const geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

type Parts = { skin: T.BufferGeometry; paint: T.BufferGeometry[]; metal: T.BufferGeometry[] };

function nozzle(r: number, L: number, throat: number): T.BufferGeometry[] {
  return [
    tint(shell([[r * 0.985, L - 0.035], [r * 0.93, L - 0.004], [r * 0.9, L], [r * 0.82, L], [throat, L - 0.09]], 24), BURNT),
    tint(shell([[throat, L - 0.09], [0.0005, L - 0.1]], 24), BLACK),
  ];
}
const hangers = (r: number, at: number[]) =>
  at.map((z) => tint(box(0.026, 0.034, 0.07, r + 0.008, z), STEEL));

function rime(): Parts {
  const { length: L, radius: r } = missileSize.rime;
  return {
    skin: shell([[0.044, 0.045], [0.052, 0.09], [r - 0.003, 0.16], [r, 0.22], [r, L - 0.035]]),
    paint: cross().flatMap((roll) => [
      tint(fin([[0.31, r - 0.004], [0.43, 0.185], [0.475, 0.185], [0.5, r - 0.004]], 0.012, roll), DARK),
      tint(fin([[L - 0.46, r - 0.004], [L - 0.24, 0.275], [L - 0.05, 0.275], [L - 0.04, r - 0.004]], 0.011, roll), PALE),
      // Spinning tabs at the fin tips steady the roll.
      tint(new T.CylinderGeometry(0.017, 0.017, 0.014, 12).rotateZ(Math.PI / 2).translate(0, 0.262, L - 0.052).rotateZ(roll), STEEL),
    ]),
    metal: [
      tint(shell([[0.0005, 0], [0.018, 0.006], [0.033, 0.022], [0.0405, 0.045]], 24), GLASS),
      tint(shell([[0.0405, 0.043], [0.0455, 0.043], [0.046, 0.058]], 24), STEEL),
      ...nozzle(r, L, 0.026),
      ...hangers(r, [0.95, 1.5, 2.2]),
    ],
  };
}

function rime2(): Parts {
  const { length: L, radius: r } = missileSize["rime-2"];
  const vanes = cross(0).map((roll) =>
    tint(fin([[L - 0.012, 0.024], [L - 0.012, 0.05], [L + 0.034, 0.047], [L + 0.034, 0.028]], 0.008, roll), BURNT));
  return {
    skin: shell([[0.053, 0.062], [0.0605, 0.12], [0.065, 0.2], [r, 0.28], [r, L - 0.2], [r + 0.0035, L - 0.19], [r + 0.0035, L - 0.03]]),
    paint: [
      ...cross().flatMap((roll) => [
        tint(fin([[0.98, r - 0.003], [1.2, r + 0.042], [2.24, r + 0.042], [2.28, r - 0.003]], 0.009, roll), PAINT),
        // Steering fins turn on a stub, so a sliver of daylight shows at the root.
        tint(fin([[L - 0.27, r + 0.011], [L - 0.165, 0.2], [L - 0.055, 0.2], [L - 0.045, r + 0.011]], 0.013, roll), DARK),
      ]),
      // Cable raceway along the belly.
      tint(new T.CapsuleGeometry(0.0095, 1.82, 3, 8).rotateX(Math.PI / 2).scale(1.5, 1, 1).translate(0, -r, 1.62), PAINT),
    ],
    metal: [
      tint(shell([[0.0005, 0], [0.016, 0.0035], [0.03, 0.014], [0.0405, 0.031], [0.047, 0.056]], 32), GLASS),
      tint(shell([[0.047, 0.053], [0.0535, 0.053], [0.0545, 0.066], [0.0535, 0.07]], 32), STEEL),
      ...cross().map((roll) => tint(new T.CylinderGeometry(0.013, 0.013, 0.02, 10).translate(0, r + 0.007, L - 0.125).rotateZ(roll), STEEL)),
      ...nozzle(r + 0.003, L, 0.03),
      ...vanes,
      ...hangers(r, [1.02, 1.56, 2.26]),
    ],
  };
}

/** One of Halcyon's intakes: a raked, boxy scoop faired into the tail. */
function intake(roll: number, r: number, L: number) {
  const ring = (z: number, rake: number, low: number, high: number, half: number) =>
    Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.45;
      const y = (Math.sign(s) * Math.abs(s) ** e + 1) / 2;
      // The outer lip sits behind the inner one.
      return new T.Vector3(Math.sign(c) * Math.abs(c) ** e * half, low + (high - low) * y, z + rake * y);
    });
  const lip = r + 0.011, top = r + 0.083, front = 1.62;
  const outer = [
    ring(front, 0.085, lip, top, 0.043),
    ring(front + 0.012, 0.085, lip - 0.002, top + 0.003, 0.0455),
    ring(front + 0.2, 0.06, r - 0.02, top + 0.005, 0.047),
    ring(L - 0.42, 0, r - 0.02, top + 0.003, 0.046),
    ring(L - 0.2, 0, r - 0.025, r + 0.05, 0.039),
    ring(L - 0.1, 0, r - 0.03, r - 0.002, 0.028),
  ];
  const inner = [ring(front + 0.26, 0.02, lip + 0.018, top - 0.012, 0.032), ring(front + 0.07, 0.07, lip + 0.007, top - 0.006, 0.037), outer[0]];
  const end = inner[0], centre = end.reduce((sum, p) => sum.add(p), new T.Vector3()).divideScalar(end.length);
  const plug = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(
    end.flatMap((p, i) => [centre, end[(i + 1) % end.length], p].flatMap((q) => q.toArray())), 3));
  plug.computeVertexNormals();
  return {
    paint: [
      tint(loft(outer).rotateZ(roll), PAINT),
      // Wedge that lifts the scoop clear of the slow air along the body.
      tint(box(0.03, 0.03, 0.2, r + 0.004, front + 0.13, roll), DARK),
    ],
    metal: [tint(loft(inner).rotateZ(roll), STEEL), tint(plug.rotateZ(roll), BLACK)],
  };
}

function halcyon(): Parts {
  const { length: L, radius: r } = missileSize.halcyon;
  // Von Karman nose, the usual shape for a fast radar missile.
  const nose = Array.from({ length: 19 }, (_, i): [number, number] => {
    const t = i / 18, a = Math.acos(1 - 2 * t * t);
    return [Math.max(0.0005, (r / Math.sqrt(Math.PI)) * Math.sqrt(a - Math.sin(2 * a) / 2)), 0.56 * t * t];
  });
  const scoops = [Math.PI * 0.75, -Math.PI * 0.75].map((roll) => intake(roll, r, L));
  return {
    skin: shell([...nose, [r, 0.6], [r, L - 0.035]], 40),
    paint: [
      ...cross().map((roll, i) => {
        // The lower pair rides on the intake fairings.
        const root = i === 1 || i === 2 ? r + 0.044 : r + 0.008;
        return tint(fin([[L - 0.44, root], [L - 0.23, 0.29], [L - 0.09, 0.29], [L - 0.06, root]], 0.014, roll), DARK);
      }),
      ...scoops.flatMap((scoop) => scoop.paint),
      tint(new T.CapsuleGeometry(0.012, 2.1, 3, 8).rotateX(Math.PI / 2).scale(1.7, 1, 1).translate(0, -r, 2.2), PAINT),
    ],
    metal: [
      tint(shell([[0.0005, -0.012], [0.004, -0.004], [0.007, 0.004]], 12), STEEL),
      ...cross().slice(0, 1).concat(cross()[3]).map((roll) => tint(new T.CylinderGeometry(0.016, 0.016, 0.024, 10).translate(0, r + 0.006, L - 0.2).rotateZ(roll), STEEL)),
      ...scoops.flatMap((scoop) => scoop.metal),
      ...nozzle(r, L, 0.055),
      ...hangers(r, [1.25, 1.62, 2.75]),
    ],
  };
}

function jolt(): Parts {
  const { length: L, radius: r } = missileSize.jolt;
  const SHELL = "#767b7c", SCORCHED = "#35302d", TILE = "#4a4541";
  // Small dark ports set flush in a ring.
  const ports = (z: number) => Array.from({ length: 12 }, (_, i) =>
    tint(box(0.013, 0.004, 0.03, r + 0.0005, z, (i * Math.PI) / 6), BLACK));
  return {
    skin: shell([[r, 0.94], [r, 2.62]], 40),
    paint: [
      // Heat-darkened nose, fading back in steps to painted metal.
      tint(shell([[0.0005, 0], [0.007, 0.012], [0.026, 0.18], [0.046, 0.4], [0.052, 0.52]], 40), SCORCHED),
      tint(shell([[0.052, 0.52], [0.053, 0.522], [0.069, 0.78], [r, 0.94]], 40), TILE),
      tint(shell([[r, 2.62], [r + 0.004, 2.64], [r + 0.004, L - 0.032]], 40), SHELL),
      ...cross().map((roll) => tint(fin([[L - 0.49, r - 0.002], [L - 0.22, 0.23], [L - 0.11, 0.23], [L - 0.05, r - 0.002]], 0.016, roll), TILE)),
      tint(new T.CapsuleGeometry(0.009, 1.4, 3, 8).rotateX(Math.PI / 2).scale(1.6, 1, 1).translate(0, -r, 1.8), SHELL),
    ],
    metal: [
      tint(shell([[0.052, 0.51], [0.054, 0.52], [0.055, 0.534]], 40), BURNT),
      tint(shell([[0.071, 0.9], [r + 0.001, 0.92], [r + 0.001, 0.95]], 40), STEEL),
      ...[2.66, 2.98, 3.04].map(z => tint(shell([[0.077, z], [0.077, z + 0.012]], 40), DARK)),
      ...cross().map(roll => tint(box(0.023, 0.012, 0.33, 0.077, 2.86, roll), STEEL)),
      ...ports(1.03), ...ports(1.09), ...ports(2.5),
      ...nozzle(r + 0.004, L, 0.036),
      ...hangers(r, [1.24, 1.58, 2.3]),
    ],
  };
}
const builders: Record<MissileId, () => Parts> = { rime, "rime-2": rime2, halcyon, jolt };

// Markings are printed into the body paint, so seams and scuffs cross them.
const W = 2048, H = 512;
function seabird(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size / 48, size / 48);
  g.beginPath();
  g.arc(0, 0, 23, 0, Math.PI * 2);
  g.lineWidth = 2.6;
  g.stroke();
  g.fill(new Path2D("M-19 -3C-11 -12-5 -9 0 -1C5 -9 11 -12 19 -3C12 -6 7 -3 3 5L8 13L0 9L-8 13L-3 5C-7 -3-12 -6-19 -3Z"));
  g.restore();
}
function lightning(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size / 48, size / 48);
  g.fill(new Path2D("M-24 -7L6 -15L1 -3L24 -9L-7 15L-1 2Z"));
  g.restore();
}
function hazard(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size / 48, size / 48);
  g.lineJoin = "round";
  g.lineWidth = 4;
  g.stroke(new Path2D("M0 -20L22 18L-22 18Z"));
  g.fill(new Path2D("M-2.6 -8H2.6L1.6 7H-1.6ZM-2.4 10H2.4V14H-2.4Z"));
  g.restore();
}
const wear = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function print(id: MissileId) {
  const make = () => {
    const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
    const g = canvas?.getContext?.("2d");
    if (!canvas || !g || typeof Path2D === "undefined") return null;
    canvas.width = W;
    canvas.height = H;
    return { canvas, g };
  };
  const color = make(), relief = make();
  if (!color || !relief) return null;
  const { length: L } = missileSize[id], { g } = color, b = relief.g;
  const sci = id === "jolt";
  const at = (z: number) => (z / L) * W, random = wear(id.length * 977 + 11);
  g.fillStyle = sci ? "#8a9091" : id === "rime" ? PALE : PAINT;
  g.fillRect(0, 0, W, H);
  b.fillStyle = "#808080";
  b.fillRect(0, 0, W, H);
  const zone = (from: number, to: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(at(from), 0, at(to) - at(from), H);
  };
  if (id === "halcyon") {
    zone(0, 0.62, "#c9c5b6");
    zone(0.6, 0.64, "#6d7376");
    zone(L - 0.62, L, "#858b8c");
  } else if (!sci) {
    zone(0, id === "rime" ? 0.24 : 0.34, "#666d71");
    zone(L - 0.24, L, "#7b8182");
  }
  // Warhead yellow, motor brown.
  const live = id === "halcyon" ? [1.02, 2.02] : [0.74, 1.3];
  if (!sci) {
    zone(live[0], live[0] + 0.05, "#c39a26");
    zone(live[1], live[1] + 0.05, "#6b4630");
  } else {
    zone(0.95, 1.14, "#666b69");
    zone(1.96, 2.44, "#a7aaa3");
    zone(2.44, 2.62, "#605f5b");
    for (const z of [1.17, 1.88, 1.92]) zone(z, z + 0.024, "#da6023");
    for (const y of [128, 384]) {
      for (const c of [g, b]) {
        c.strokeStyle = "#464947";
        c.lineWidth = 2;
        c.beginPath();
        c.roundRect(at(2.1), y - 42, 174, 84, 12);
        c.stroke();
        c.fillStyle = "#444744";
        for (const x of [10, 164]) for (const dy of [-32, 32])
          c.fillRect(at(2.1) + x - 2, y + dy - 2, 5, 5);
      }
    }
    for (const z of [1.03, 1.09, 2.5]) for (let i = 0; i < 12; i++) {
      const x = at(z), y = i * H / 12;
      const stain = g.createLinearGradient(x, y, x + 65, y);
      stain.addColorStop(0, "rgba(32,21,14,.65)");
      stain.addColorStop(1, "rgba(32,21,14,0)");
      g.fillStyle = stain;
      g.fillRect(x, y - 9, 65, 18);
    }
  }
  // Broad handling stains first, so ink sits over them.
  for (let i = 0; i < 90; i++) {
    const x = random() * W, y = random() * H, w = 40 + random() * 240;
    g.fillStyle = random() < 0.6 ? `rgba(40,38,34,${0.012 + random() * 0.03})` : `rgba(255,252,240,${0.02 + random() * 0.03})`;
    g.beginPath();
    g.ellipse(x, y, w, 4 + random() * 18, 0, 0, Math.PI * 2);
    g.fill();
  }
  const ink = "#22272a", red = "#9c3426";
  const name = id === "halcyon" ? "HALCYON" : id === "rime-2" ? "RIME II" : sci ? "JOLT" : "RIME";
  const start = sci ? 1.27 : id === "halcyon" ? 1.16 : 1.38, motor = id === "halcyon" ? 2.14 : 1.86;
  // One set per side. The starboard set is turned round, so both read upright.
  for (const y of [H * 0.25, H * 0.75]) {
    const starboard = y < H / 2;
    const block = (z: number, length: number, draw: () => void) => {
      g.save();
      g.translate(at(starboard ? z + length : z), y);
      if (starboard) g.rotate(Math.PI);
      g.textBaseline = "middle";
      draw();
      g.restore();
    };
    const text = (words: string, x: number, dy: number, size: number) => {
      g.font = `700 ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      g.fillText(words, x, dy);
    };
    block(start, sci ? 0.31 : 0.42, () => {
      g.fillStyle = g.strokeStyle = ink;
      (sci ? lightning : seabird)(g, 26, 0, 52);
      text(name, 62, -9, 34);
      text(id === "halcyon" ? "AAM-L  LOT 07  SER 0418" : id === "rime-2" ? "AAM-S2  LOT 12  SER 2261" : sci ? "AAM-X  TEST ARTICLE 003" : "AAM-S  LOT 31  SER 0907", 62, 18, 13);
    });
    if (sci) block(1.62, 0.28, () => {
      g.fillStyle = g.strokeStyle = red;
      hazard(g, 20, 0, 36);
      text("SIDE JETS", 46, -8, 15);
      text("KEEP PORTS CLEAR", 46, 10, 12);
    });
    else block(motor, 0.3, () => {
      g.fillStyle = g.strokeStyle = red;
      hazard(g, 20, 0, 38);
      text("ROCKET MOTOR", 46, -8, 15);
      text("KEEP CLEAR OF TAIL", 46, 10, 12);
    });
    if (!sci) block(L - 0.54, 0.1, () => {
      g.fillStyle = ink;
      text("NO STEP", 0, 0, 13);
    });
    if (id !== "rime" && !sci)
      // Fuze windows: small dark panes that look out past the nose.
      for (const dy of [-64, 0, 64]) {
        const x = at(id === "halcyon" ? 0.78 : 0.54);
        g.fillStyle = "#14181b";
        b.fillStyle = "#505050";
        for (const c of [g, b]) c.fillRect(x, y + dy - 11, 46, 22);
      }
    // Lift points.
    g.strokeStyle = ink;
    g.lineWidth = 2;
    for (const z of [L * 0.31, L * 0.66]) {
      const tip = starboard ? -34 : 34, foot = starboard ? -50 : 50;
      g.beginPath();
      g.moveTo(at(z), y + tip);
      g.lineTo(at(z) - 9, y + foot);
      g.lineTo(at(z) + 9, y + foot);
      g.closePath();
      g.stroke();
    }
  }
  const seams = sci ? [0.98, 1.14, 1.95, 2.44, 2.56] : id === "halcyon" ? [0.62, 0.98, 1.09, 1.98, L - 0.62, L - 0.3] : [0.34, 0.46, 0.7, 0.82, 1.27, L - 0.34, L - 0.2];
  for (const z of seams) {
    g.fillStyle = "rgba(24,26,28,.75)";
    g.fillRect(at(z), 0, 2, H);
    g.fillStyle = "rgba(50,44,36,.10)";
    g.fillRect(at(z) + 2, 0, 16, H);
    b.fillStyle = "#202020";
    b.fillRect(at(z) - 1, 0, 3, H);
    for (let i = 0; i < 16; i++) {
      const y = ((i + 0.5) / 16) * H;
      g.fillStyle = "rgba(40,42,44,.8)";
      b.fillStyle = "#383838";
      for (const c of [g, b]) {
        c.beginPath();
        c.arc(at(z) - 9, y, 2.6, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  // Scuffs along the crew's grip and small chips at the joints.
  for (let i = 0; i < 260; i++) {
    const near = seams[Math.floor(random() * seams.length)];
    const x = random() < 0.6 ? at(near) + (random() - 0.5) * 34 : random() * W, y = random() * H;
    g.fillStyle = random() < 0.5 ? `rgba(70,72,72,${0.15 + random() * 0.35})` : `rgba(232,232,226,${0.15 + random() * 0.3})`;
    g.fillRect(x, y, 1 + random() * 9, 1 + random() * 1.4);
  }
  const texture = (canvas: HTMLCanvasElement) => {
    const map = new T.CanvasTexture(canvas);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 8;
    return map;
  };
  const map = texture(color.canvas);
  map.colorSpace = T.SRGBColorSpace;
  return { map, bump: texture(relief.canvas) };
}

let shared: { paint: T.MeshPhysicalMaterial; metal: T.MeshStandardMaterial } | undefined;
const built = new Map<MissileId, T.Mesh[]>();

/** Missile art. Geometry, textures and materials are shared by every copy. */
export function missileModel(id: MissileId) {
  let meshes = built.get(id);
  if (!meshes) {
    const satin = { roughness: 0.46, metalness: 0.12, clearcoat: 0.22, clearcoatRoughness: 0.4 };
    shared ??= {
      paint: new T.MeshPhysicalMaterial({ name: "Missile • fins and fairings", vertexColors: true, ...satin }),
      metal: new T.MeshStandardMaterial({ name: "Missile • metal and seeker", vertexColors: true, roughness: 0.26, metalness: 0.78 }),
    };
    const { length } = missileSize[id], parts = builders[id](), printed = print(id);
    const skin = new T.MeshPhysicalMaterial({ name: `Missile • ${id} body`, color: printed ? "#ffffff" : PAINT, ...satin });
    if (id === "jolt") Object.assign(skin, { metalness: 0.38, roughness: 0.53, clearcoat: 0.08 });
    if (printed) Object.assign(skin, { map: printed.map, bumpMap: printed.bump, bumpScale: 0.6 });
    // Lathe UVs count profile points; the print is laid out in metres.
    const position = parts.skin.getAttribute("position"), uv = parts.skin.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getZ(i) / length, 1 - uv.getX(i));
    meshes = ([["Skin", parts.skin, skin], ["Fins", mergeGeometries(parts.paint), shared.paint], ["Metal", mergeGeometries(parts.metal), shared.metal]] as const)
      .map(([name, geometry, material]) => {
        const mesh = new T.Mesh(geometry.translate(0, 0, -length / 2), material);
        mesh.name = `Missile_${name}`;
        mesh.castShadow = mesh.receiveShadow = true;
        material.envMap = aircraftSky();
        return mesh;
      });
    for (const part of [...parts.paint, ...parts.metal]) part.dispose();
    built.set(id, meshes);
  }
  const group = new T.Group();
  group.name = `Missile_${id}`;
  group.add(...meshes.map((mesh) => mesh.clone()));
  return group;
}
