/** Sew the costume pieces into the same skinned primitive as the flight suit.
 * Dimensions below are millimetres on the fitted woman's A pose, facing -Z. */
import { Accessor, type Document, type Primitive } from "@gltf-transform/core";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import rig from "../src/aircraft/pilot-rig.json";
import { builds, defaultWoman } from "../src/aircraft/pilot-outfit";
import { poseMorphs } from "../src/aircraft/pilot-skeleton";
import { dippedBelt, redlineCut, sculptedTops, suits, trim, underCollar, underHarness, underVest } from "../src/aircraft/pilot-suits";
import { helmetLiner } from "./pilot-helmet";

type Point = [number, number, number];
type Section = [x: number, y: number, z: number, width: number, depth: number];
const { valkyrie, widow, redline, rose, afterburner, offDuty, altitude, lifeline, kestrel, corsair, spectre } = suits;
const { fabric, leather, brass, steel, rubber, scarf, ivory, light, ribbing, webbing, inlay } = trim;
const box = (size: Point, at: Point, radius = 2) => new RoundedBoxGeometry(...size, 1, radius).translate(...at);
const cord = (points: Point[], radius: number) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), points.length * 3, radius, 6);

// Rings are ordered from the bottom up. A partial revolution leaves the front of a collar open.
function wrap(rows: Section[], pleat = 0, opening = 0, steps = 32) {
  const geometry = new T.BufferGeometry(),
    positions: number[] = [],
    indices: number[] = [];
  const stride = steps + (opening ? 1 : 0);
  rows.forEach(([x, y, z, w, d], row) => {
    for (let i = 0; i < stride; i++) {
      const a = Math.PI + opening + ((2 * Math.PI - 2 * opening) * i) / steps;
      const ripple = pleat * (Math.sin(5 * a + row * 0.6) + 0.4 * Math.cos(8 * a - row * 0.35));
      positions.push(x + (w + ripple) * Math.sin(a), y + pleat * Math.sin(a * 3 + row * 0.3), z + (d + ripple) * Math.cos(a));
      if (row && i < steps) {
        const l = row * stride + i,
          r = row * stride + ((i + 1) % stride);
        indices.push(l - stride, r - stride, l, l, r - stride, r);
      }
    }
  });
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Fill the open placket in the two low collars. At the clavicles the front
 * flattens and spreads out to meet the shoulders. The two shallow ridges
 * climb from either side of the notch toward the jaw. */
function neckline() {
  const rows = Array.from({ length: 29 }, (_, row): Section => {
    const y = 1446 + row * 4;
    const w = 74 - 30 * T.MathUtils.smoothstep(y, 1462, 1558);
    const depth = 78 - 0.291 * (y - 1446) - 5 * (1 - T.MathUtils.smoothstep(y, 1446, 1466));
    return [0, y, 20, w, depth];
  });
  const neck = wrap(rows, 0, 0, 64);
  const p = neck.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    const fade = T.MathUtils.smoothstep(-z, 0, 27) * T.MathUtils.smoothstep(y, 1448, 1470);
    // End the flare inside the Off Duty straps and necklace.
    const flare = (1 - T.MathUtils.smoothstep(y, 1486, 1532)) *
      (1 - T.MathUtils.smoothstep(x, 34, 49)) * 0.006 * x * x;
    const ridge = Math.exp(-(((x - 12 - 0.38 * (y - 1472)) / 8) ** 2));
    p.setZ(i, z - fade * (flare + 1.8 * ridge));
  }
  neck.computeVertexNormals();
  return neck;
}

/** A stand-up collar sewn to the neck of the suit. It rises from the cloth all
 * the way round, leans in towards the throat and opens over the zip with two
 * rounded corners. Angles run from the open front, in radians, on either side. */
function standCollar(suit: T.Triangle[]) {
  const axis = 25, columns = 60, rows = 6, rise = [0, 0.05, 0.22, 0.45, 0.68, 0.88, 1], thick = 4.2, open = 0.1;
  const near = suit.filter(({ a }) => a.y > 1440), hit = new T.Vector3();
  const cloth = (angle: number, y: number) => {
    const ray = new T.Ray(new T.Vector3(0, y, axis), new T.Vector3(Math.sin(angle), 0, -Math.cos(angle)));
    let far = 0;
    for (const { a, b, c } of near) if (ray.intersectTriangle(a, b, c, false, hit)) far = Math.max(far, hit.distanceTo(ray.origin));
    return far;
  };
  const ease = T.MathUtils.smoothstep, mix = T.MathUtils.lerp;
  const at = (angle: number, y: number, r: number) => new T.Vector3(r * Math.sin(angle), y, axis - r * Math.cos(angle));
  // The seam climbs over each shoulder and dips at the nape, where the cloth is as wide as the collar.
  const line = Array.from({ length: columns + 1 }, (_, i) => {
    const angle = open + ((2 * Math.PI - 2 * open) * i) / columns, a = Math.abs(angle > Math.PI ? 2 * Math.PI - angle : angle);
    const target = mix(62, 84, ease(a, 0.2, 2));
    let foot = 1488;
    while (foot < 1552 && cloth(angle, foot) > target) foot += 1;
    return { angle, a, foot };
  });
  // Even out the seam, so a fold in the cloth does not notch it.
  for (let pass = 0; pass < 12; pass++) {
    const foot = line.map((p, i) => (line[Math.max(0, i - 1)].foot + 2 * p.foot + line[Math.min(columns, i + 1)].foot) / 4);
    line.forEach((p, i) => (p.foot = foot[i]));
  }
  const outer = line.map(({ angle, a, foot }) => {
    const corner = T.MathUtils.clamp(1 - (a - open) / 0.24, 0, 1);
    const top = mix(1543, 1571, ease(a, 0.35, 2.2)) - 11 * (1 - Math.sqrt(1 - corner * corner));
    const column: T.Vector3[] = [];
    let wide = cloth(angle, foot);
    for (let j = 0; j <= rows; j++) {
      const t = rise[j], y = mix(foot, top, t);
      // The front edges lean apart as they rise.
      const turn = angle + (angle > Math.PI ? -1 : 1) * 0.2 * t * Math.exp(-(((a - open) / 0.5) ** 2));
      // Lie flush at the seam, then stand clear of the cloth by the band's own thickness.
      wide = Math.max(cloth(angle, y) + mix(1.4, thick + 2.6, ease(t, 0, 0.3)), wide - 1.9);
      column.push(at(turn, y, wide));
    }
    return column;
  });
  for (let pass = 0; pass < 3; pass++) for (let j = 2; j <= rows; j++) {
    const row = outer.map((c, i) => c[j].clone().multiplyScalar(2).add(outer[Math.max(0, i - 1)][j]).add(outer[Math.min(columns, i + 1)][j]).divideScalar(4));
    row.forEach((p, i) => { if (i && i < columns) outer[i][j].copy(p); });
  }
  const points: number[] = [], indices: number[] = [], stride = 2 * (rows + 1);
  // Turn the hem under, square to the slope of the shoulder, so no edge lifts off the cloth.
  for (const column of outer) {
    const [foot] = column, middle = new T.Vector3(0, foot.y, axis);
    foot.add(middle.sub(foot).setLength(3.5));
    foot.y -= 2.5;
  }
  outer.forEach((column, i) => {
    const inner = column.map((p) => {
      const inward = new T.Vector3(-p.x, 0, axis - p.z).normalize();
      return p.clone().addScaledVector(inward, thick);
    });
    for (const p of [...column, ...inner.reverse()]) points.push(...p.toArray());
    if (i === columns) return;
    for (let j = 0; j < stride - 1; j++) {
      const a = i * stride + j, b = a + stride;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  });
  const band = new T.BufferGeometry();
  band.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  band.setIndex(indices);
  band.computeVertexNormals();
  // One bound edge runs up the first front corner, round the top and down the other. It closes the cut ends.
  const rim = [...outer[0].slice(0, rows), ...outer.map((c) => c[rows]), ...outer[columns].slice(0, rows).reverse()].map((p) => {
    const inward = new T.Vector3(-p.x, 0, axis - p.z).normalize();
    return p.clone().addScaledVector(inward, thick / 2);
  });
  const piping = new T.TubeGeometry(new T.CatmullRomCurve3(rim), 104, 2.9, 6);
  return { band, piping };
}

const { smoothstep, lerp, clamp } = T.MathUtils;
const bell = (d: number, width: number) => Math.exp(-((d / width) ** 2));

/** A sheet of cloth with a front, a back and closed edges. Rows run from the sewn side to the free edge,
 * and the front faces away from the wearer when columns run to her left. */
function sheet(rows: T.Vector3[][], thick: number, flip = false) {
  const across = rows[0].length, down = rows.length, points: number[] = [], indices: number[] = [];
  const front = new T.BufferGeometry(), quads = (offset: number, back: boolean) => {
    for (let j = 1; j < down; j++) for (let i = 1; i < across; i++) {
      const d = offset + j * across + i, c = d - 1, b = d - across, a = b - 1;
      indices.push(...(back !== flip ? [a, b, c, c, b, d] : [a, c, b, b, c, d]));
    }
  };
  front.setAttribute("position", new T.Float32BufferAttribute(rows.flat().flatMap((p) => p.toArray()), 3));
  quads(0, false);
  front.setIndex([...indices]);
  front.computeVertexNormals();
  const normal = front.getAttribute("normal"), total = across * down;
  points.push(...rows.flat().flatMap((p) => p.toArray()));
  rows.flat().forEach((p, i) => points.push(...p.clone().addScaledVector(new T.Vector3().fromBufferAttribute(normal, i), -thick).toArray()));
  quads(total, true);
  const rim = [
    ...Array.from({ length: across }, (_, i) => i),
    ...Array.from({ length: down - 1 }, (_, j) => (j + 2) * across - 1),
    ...Array.from({ length: across - 1 }, (_, i) => total - 2 - i),
    ...Array.from({ length: down - 2 }, (_, j) => (down - 2 - j) * across),
  ];
  rim.forEach((a, i) => {
    const b = rim[(i + 1) % rim.length];
    indices.push(...(flip ? [a, a + total, b, b, a + total, b + total] : [a, b, a + total, b, b + total, a + total]));
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
/** Bound edge along a run of points, closed at both ends by the cloth it is sewn to. */
const binding = (points: T.Vector3[], radius: number, sides = 6) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points), points.length * 2, radius, sides);

/** A belt cut on a curve. It is measured from the cloth all the way round, dips over the front and rolls at both edges. */
function contourBelt(suit: T.Triangle[], dip: number, height = 42) {
  const axis = 20, columns = 88, near = suit.filter(({ a }) => Math.abs(a.y - 1105) < 90 && Math.abs(a.x) < 210), hit = new T.Vector3();
  const middle = (a: number) => 1111 - dip * ((1 + Math.cos(a)) / 2) ** 2.4 + 0.25 * dip * ((1 - Math.cos(a)) / 2) ** 2;
  const cloth = (a: number, y: number) => {
    const ray = new T.Ray(new T.Vector3(0, y, axis), new T.Vector3(Math.sin(a), 0, -Math.cos(a)));
    let far = 0;
    for (const { a: p, b, c } of near) if (ray.intersectTriangle(p, b, c, false, hit)) far = Math.max(far, hit.distanceTo(ray.origin));
    return far;
  };
  const turn = (i: number) => (i / columns) * 2 * Math.PI;
  // Leather spans hollows in the cloth, so take the outermost cloth near each point, then round it off.
  const edge = [-0.5, 0, 0.5].map((v) => {
    let line = Array.from({ length: columns }, (_, i) => cloth(turn(i), middle(turn(i)) + v * height));
    line = line.map((_, i) => Math.max(...[-2, -1, 0, 1, 2].map((d) => line[(i + d + columns) % columns])));
    for (let pass = 0; pass < 14; pass++) line = line.map((r, i) => (line[(i + columns - 1) % columns] + 2 * r + line[(i + 1) % columns]) / 4);
    return line;
  });
  const read = (line: number[], a: number) => {
    const t = ((((a / (2 * Math.PI)) * columns) % columns) + columns) % columns, i = Math.floor(t);
    return lerp(line[i], line[(i + 1) % columns], t - i);
  };
  /** A point `out` from the cloth at `v` of the height, -0.5 at the lower edge to 0.5 at the upper one. */
  const at = (a: number, v: number, out: number) => {
    const low = read(edge[0], a), mid = read(edge[1], a), high = read(edge[2], a), ease = Math.max(0, mid - (low + high) / 2);
    const r = lerp(low, high, v + 0.5) + ease + 1.4 + out;
    return new T.Vector3(r * Math.sin(a), middle(a) + v * height, axis - r * Math.cos(a));
  };
  // Inner face, rolled lower edge, a stitched channel, the crowned middle, and the same again above.
  const profile = [[-0.42, -1.5], [-0.485, 0.6], [-0.5, 2.6], [-0.475, 4.6], [-0.43, 5.4], [-0.385, 5.2], [-0.36, 4.2], [-0.33, 5.3], [-0.16, 6.2], [0, 6.5]];
  const section = [...profile, ...profile.slice(0, -1).reverse().map(([v, out]) => [-v, out])];
  const points: number[] = [], indices: number[] = [], stride = section.length;
  for (let i = 0; i < columns; i++) {
    for (const [v, out] of section) points.push(...at(turn(i), v, out).toArray());
    for (let j = 0; j < stride; j++) {
      const a = i * stride + j, b = i * stride + ((j + 1) % stride), c = ((i + 1) % columns) * stride + j, d = ((i + 1) % columns) * stride + ((j + 1) % stride);
      indices.push(a, b, c, c, b, d);
    }
  }
  const band = new T.BufferGeometry();
  band.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  band.setIndex(indices);
  band.computeVertexNormals();

  /** Lay a flat piece, drawn in millimetres round the belt and up it, on the curve of the belt. */
  const radius = read(edge[1], 0) + 6;
  const lay = (g: T.BufferGeometry) => {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i) / radius, p.getY(i) / height, 6.5 - p.getZ(i)).toArray());
    g.computeVertexNormals();
    return g;
  };
  const rounded = (w: number, h: number, corner: number) => Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * 2 * Math.PI, sx = Math.sign(Math.cos(a)), sy = Math.sign(Math.sin(a)), n = 2 / corner;
    return new T.Vector3((w / 2) * sx * Math.abs(Math.cos(a)) ** n, (h / 2) * sy * Math.abs(Math.sin(a)) ** n, 0);
  });
  const frame = new T.TubeGeometry(new T.CatmullRomCurve3(rounded(58, height + 12, 6), true), 80, 3.4, 8, true).translate(0, 0, -3);
  // The capsule's UV seam repeats each pole around the whole end cap.
  // These solid brass parts need one pole and a triangle fan at each end.
  const pin = (radius: number, length: number) => {
    const g = mergeVertices(new T.CapsuleGeometry(radius, length, 3, 8).deleteAttribute("uv"));
    const faces = g.index!.array, kept: number[] = [];
    for (let j = 0; j < faces.length; j += 3) {
      const a = faces[j], b = faces[j + 1], c = faces[j + 2];
      if (a !== b && b !== c && c !== a) kept.push(a, b, c);
    }
    return g.setIndex(kept);
  };
  const bar = pin(2.3, height + 6).translate(-7, 0, -3.5);
  const prong = pin(2.1, 32).rotateZ(Math.PI / 2).translate(10, 0, -5.4);
  // The free end passes through the frame and lies along the belt to a rounded point.
  const tongue = sheet(Array.from({ length: 7 }, (_, j) => Array.from({ length: 21 }, (_, i) => {
    const x = -20 + 6.4 * i, half = (height / 2 - 2.5) * Math.sqrt(1 - clamp((x - 88) / 20.5, 0, 1) ** 2), v = 1 - j / 3;
    return new T.Vector3(x, half * v, -2.2 - 1.1 * (1 - v ** 4) - 2 * (1 - smoothstep(x, 10, 34)));
  })), 2.6);
  const eyelets = [0, 1, 2, 3].map((i) => new T.TorusGeometry(2.7, 1, 6, 16).translate(26 + 15 * i, 0, -4.4));
  const keeper = new RoundedBoxGeometry(11, height + 5, 5, 3, 2).translate(52, 0, -4.6);
  return { band, metal: [frame, bar, prong, ...eyelets].map(lay), tongue: lay(tongue), keeper: lay(keeper) };
}

/** Sizes and pose lifts that a garment copies from the suit beneath it. */
const followed = [...builds.map(({ id }) => id), ...poseMorphs];
type Corner = { at: T.Vector3; index: number };
type Face = [Corner, Corner, Corner];
type Front = (x: number, y: number) => number;

/** The suit as the woman wears it, in millimetres, with the bust slider at one value. */
function fittedSuit(body: Primitive, tunic: number) {
  const position = body.getAttribute("POSITION")!,
    part = body.getAttribute("_PART")!,
    index = body.getIndices()!;
  const targets = new Map(body.listTargets().map((t) => [t.getName(), t.getAttribute("POSITION")!]));
  const v: Point = [0, 0, 0];
  const at = (i: number, bust: number) => {
    const p = new T.Vector3(...position.getElement(i, v));
    const add = (name: string, amount: number) => p.addScaledVector(new T.Vector3(...targets.get(name)!.getElement(i, v)), amount);
    add("woman", 1);
    add("valkyrie", 1);
    for (const { id } of builds) add(id, id === "bust" ? bust : defaultWoman.build[id]);
    if (rig.parts[part.getScalar(i)] === "harness") add("harnessWithoutVest", 1);
    return p.multiplyScalar(1000);
  };
  const faces = (parts: string[], bust: number, replacement = false) => {
    const list: Face[] = [];
    for (let i = 0; i < index.getCount(); i += 3) {
      const c = [0, 1, 2].map((k) => index.getScalar(i + k));
      if (!c.every((j) => (j >= tunic) === replacement && parts.includes(rig.parts[part.getScalar(j)]) && Math.abs(position.getElement(j, v)[1] - 1.18) < 0.42)) continue;
      list.push(c.map((j) => ({ at: at(j, bust), index: j })) as Face);
    }
    return list;
  };
  return { faces, targets };
}

/** The most forward point of the cloth at each x and y. */
function frontOf(faces: Face[]): Front {
  // Look only at faces that cross the same 20 mm square.
  const cells = new Map<string, Face[]>(), cell = (v: number) => Math.floor(v / 20);
  for (const face of faces) {
    const [xs, ys] = [face.map(({ at }) => cell(at.x)), face.map(({ at }) => cell(at.y))];
    for (let i = Math.min(...xs); i <= Math.max(...xs); i++) for (let j = Math.min(...ys); j <= Math.max(...ys); j++) {
      const key = i + ":" + j, list = cells.get(key);
      if (list) list.push(face);
      else cells.set(key, [face]);
    }
  }
  return (x, y) => {
    let z = Infinity;
    for (const [{ at: a }, { at: b }, { at: c }] of cells.get(cell(x) + ":" + cell(y)) ?? []) {
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      const v = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area,
        w = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area;
      if (v >= 0 && w >= 0 && v + w <= 1) z = Math.min(z, a.z + v * (b.z - a.z) + w * (c.z - a.z));
    }
    if (!Number.isFinite(z)) throw new Error(`No suit under the garment at ${x}, ${y}`);
    return z;
  };
}
/** Pull a hanging line taut, so it spans hollows and touches only the high points. */
const taut = (points: Point[]) =>
  points.map(([x, y, z], i): Point => {
    for (const a of points.slice(0, i)) for (const b of points.slice(i + 1)) z = Math.min(z, a[2] + ((b[2] - a[2]) * (y - a[1])) / (b[1] - a[1]));
    return [x, y, z];
  });
/** Rest a flat piece, modelled facing -Z with its back at z = 0, against the cloth and tilt it to match. */
function rest(g: T.BufferGeometry, front: Front, x: number, y: number, width: number, height: number, lift = 0) {
  const row = (dy: number) => Math.min(...[-1, -0.5, 0, 0.5, 1].map((k) => front(x + (k * width) / 2, y + dy)));
  const heights = [-0.5, -0.25, 0, 0.25, 0.5].map((k) => k * height),
    z = heights.map(row);
  const slope = T.MathUtils.clamp((z[4] - z[0]) / height, -0.6, 0.6);
  const depth = Math.min(...z.map((v, i) => v - slope * heights[i]));
  return g.rotateX(Math.atan(slope)).translate(x, y, depth - lift);
}

export function addGarments(doc: Document, body: Primitive, joints: string[], tunic: number) {
  const start = body.getAttribute("POSITION")!.getCount(),
    index = body.getIndices()!;
  const triangles = Array.from(index.getArray()!),
    kit: number[] = [];
  const tuck: number[] = [];
  const follow = new Map<string, number[]>(followed.map((name) => [name, []]));
  const { faces, targets } = fittedSuit(body, tunic);
  const suit = ["torso", "legs"],
    worn = faces(suit, defaultWoman.build.bust);
  const surfaces = worn.map((face) => new T.Triangle(face[0].at, face[1].at, face[2].at));
  // Faces by height, 20 mm to a shelf, so a search can start beside the point and stop once nothing nearer is left.
  const shelves = new Map<number, number[]>();
  surfaces.forEach(({ a, b, c }, i) => {
    const heights = [a.y, b.y, c.y].map((y) => Math.floor(y / 20));
    for (let k = Math.min(...heights); k <= Math.max(...heights); k++) {
      if (!shelves.has(k)) shelves.set(k, []);
      shelves.get(k)!.push(i);
    }
  });
  const skinJoints = body.getAttribute("JOINTS_0")!,
    skinWeights = body.getAttribute("WEIGHTS_0")!;
  /** What the nearest cloth does: its change for each size, and the bones that carry it. */
  function clothAt(p: T.Vector3) {
    const spot = new T.Vector3(),
      shares = new T.Vector3();
    let best = Infinity,
      nearest = -1;
    const shelf = Math.floor(p.y / 20);
    // The nearest point of any shelf `ring` away is at least (ring - 1) * 20 mm off.
    for (let ring = 0; ring <= 8 && Math.max(0, ring - 1) * 20 <= Math.sqrt(best); ring++) {
      for (const k of ring ? [shelf - ring, shelf + ring] : [shelf]) for (const i of shelves.get(k) ?? []) {
        const { a, b, c } = surfaces[i];
        const aside = Math.max(Math.min(a.x, b.x, c.x) - p.x, p.x - Math.max(a.x, b.x, c.x), Math.min(a.z, b.z, c.z) - p.z, p.z - Math.max(a.z, b.z, c.z));
        if (aside > 0 && aside * aside >= best) continue;
        const far = surfaces[i].closestPointToPoint(p, spot).distanceToSquared(p);
        if (far < best) [best, nearest] = [far, i];
      }
    }
    if (nearest < 0) throw new Error("No suit near a garment");
    surfaces[nearest].getBarycoord(surfaces[nearest].closestPointToPoint(p, spot), shares);
    const part = shares.toArray(),
      bones = new Map<number, number>(),
      change = new Map<string, T.Vector3>();
    for (const name of followed) change.set(name, new T.Vector3());
    worn[nearest].forEach(({ index: i }, k) => {
      for (const name of followed) change.get(name)!.addScaledVector(new T.Vector3(...targets.get(name)!.getElement<Point>(i, [0, 0, 0])), part[k]);
      const weights = skinWeights.getElement(i, []);
      skinJoints.getElement(i, []).forEach((j, n) => bones.set(j, (bones.get(j) ?? 0) + weights[n] * part[k]));
    });
    const four = [...bones].sort((a, b) => b[1] - a[1]).slice(0, 4),
      total = four.reduce((sum, [, w]) => sum + w, 0);
    while (four.length < 4) four.push([0, 0]);
    return { change, joints: four.map(([j]) => j), weights: four.map(([, w]) => w / total) };
  }
  const extra = {
    POSITION: [] as number[],
    NORMAL: [] as number[],
    TEXCOORD_0: [] as number[],
    JOINTS_0: [] as number[],
    WEIGHTS_0: [] as number[],
    COLOR_0: [] as number[],
    _PART: [] as number[],
  };
  const part = rig.parts.indexOf("tailoring");
  /** `cloth` moves each point with the suit under it. A point moves the whole piece with the suit there.
   * `flat` is the same piece laid on the smallest bust, when `g` lies on the largest. */
  function sew(mask: number, finish: number, bone: string, g: T.BufferGeometry, on?: "cloth" | Point | ((i: number) => Point), flat?: T.BufferGeometry) {
    const joint = joints.indexOf(bone),
      first = start + kit.length / 2;
    if (joint < 0 || part < 0) throw new Error("Unknown pilot attachment " + bone);
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      small = flat?.getAttribute("position");
    const whole = Array.isArray(on) ? clothAt(new T.Vector3(...on)) : null;
    // Only the chest pieces copy the weights too. Below the waist that tears loose cloth in a crouch,
    // so the tied jacket stays on the hips and each hanging sleeve on its own thigh, hinged under the knot.
    const copied = bone === "chest";
    for (let i = 0; i < p.count; i++) {
      const at = new T.Vector3().fromBufferAttribute(p, i),
        base = at.clone().divideScalar(1000);
      // Tuck the rear hem against the cushion. Each thigh turns about 90°
      // when seated, so sliding a cuff down its bone lays it forward on the lap.
      if (mask === (offDuty | underHarness) && bone.startsWith("thigh")) {
        tuck.push(0, -0.18 + 0.34 * (1.044 - base.y), 0.008);
      } else if (mask === (offDuty | underHarness) && bone === "hips") {
        const gather = (1 - T.MathUtils.smoothstep(base.y, 0.966, 1.09)) * T.MathUtils.smoothstep(base.z, 0.04, 0.18);
        tuck.push(-base.x * 0.045 * gather, 0.034 * gather, -0.063 * gather);
      } else tuck.push(0, 0, 0);
      const cloth = on === "cloth" ? clothAt(at) : typeof on === "function" ? clothAt(new T.Vector3(...on(i))) : whole;
      const taper = bone === "hips" ? 0.09 * T.MathUtils.smoothstep(base.y, 0.98, 1.125) : 0;
      const drawn = new T.Vector3(taper * base.x, 0, taper * (base.z - 0.022));
      const bust = small && at.clone().sub(new T.Vector3().fromBufferAttribute(small, i)).divideScalar(2000);
      if (bust) base.addScaledVector(bust, defaultWoman.build.bust - 1);
      for (const name of followed) {
        const change = name === "bust" && bust ? bust : cloth ? cloth.change.get(name)! : name === "waist" ? drawn : new T.Vector3();
        follow.get(name)!.push(...change.toArray());
        if (name in defaultWoman.build) base.addScaledVector(change, -defaultWoman.build[name as keyof typeof defaultWoman.build]);
      }
      extra.POSITION.push(...base.toArray());
      extra.NORMAL.push(n.getX(i), n.getY(i), n.getZ(i));
      extra.TEXCOORD_0.push(0, 0);
      extra.JOINTS_0.push(...(copied && cloth ? cloth.joints : [joint, 0, 0, 0]));
      extra.WEIGHTS_0.push(...(copied && cloth ? cloth.weights : [1, 0, 0, 0]));
      extra.COLOR_0.push(1, 1, 1);
      extra._PART.push(part);
      kit.push(mask, finish);
    }
    for (let i = 0; i < (g.index?.count ?? p.count); i++) triangles.push(first + (g.index?.getX(i) ?? i));
  }

  // Turned upright, the same query finds the shoulder height. The two shoulders of the suit are not alike.
  const shoulder = frontOf(worn.map((face) => face.map(({ at, index }) => ({ at: new T.Vector3(at.x, at.z, -at.y), index })) as Face));
  /** Where the jacket opens on one side, from the zip up to the collarbone, on the finished figure. */
  function openingEdge(side: number) {
    const rest = body.getAttribute("POSITION")!, points: T.Vector3[] = [];
    const cross = (i: number) => {
      const [x, y, z] = rest.getElement<Point>(i, [0, 0, 0]);
      if (x * side < 0 || z > -0.02 || y < redlineCut.base || y > 1.49) return NaN;
      return x * side - redlineCut.width * smoothstep(y, redlineCut.base, redlineCut.widest) + redlineCut.fold * smoothstep(y, redlineCut.widest, redlineCut.collar);
    };
    for (const face of faces(["torso"], defaultWoman.build.bust, true)) for (let k = 0; k < 3; k++) {
      const p = face[k], q = face[(k + 1) % 3], a = cross(p.index), b = cross(q.index);
      if (a < 0 !== b < 0 && Number.isFinite(a + b)) points.push(p.at.clone().lerp(q.at, a / (a - b)));
    }
    points.sort((a, b) => a.y - b.y);
    return (y: number) => {
      let sum = 0, whole = 0;
      for (const p of points) { const w = Math.exp(-(((p.y - y) / 5) ** 2)); sum += w * p.x * side; whole += w; }
      if (!whole) throw new Error("The jacket has no edge at " + y);
      return sum / whole;
    };
  }
  /** Redline's collar and lapels are cut in one line: the front edge of the jacket rolls over from the zip,
   * lies back across the chest, meets the collar at a notch, and the collar folds down round the neck. */
  function redlineCollar() {
    const jacket = frontOf(faces(["torso"], defaultWoman.build.bust, true)), mask = redline | lifeline | underCollar;
    for (const side of [-1, 1]) {
      const edge = openingEdge(side), foot = 1318, top = 1457, long = 24, wide = 10;
      const rows = Array.from({ length: long + 1 }, (_, i) => {
        const t = i / long, y = lerp(foot, top, t);
        // Narrow at the foot, full at the chest, then cut back to the notch.
        const width = 3 + 47 * Math.sin((Math.PI / 2) * Math.min(1, t / 0.8)) ** 1.35 - 7 * smoothstep(t, 0.86, 1);
        return Array.from({ length: wide + 1 }, (_, j) => {
          const v = j / wide, x = edge(y) - 2.5 + width * v, tilt = y + 14 * v * smoothstep(t, 0.15, 0.9);
          // The roll stands clear of the cloth, then the lapel settles on it.
          const lift = 2.5 + 7.5 * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.8)) * smoothstep(t, 0, 0.3) + 1.8 * bell(v - 1, 0.18);
          return new T.Vector3(side * x, tilt, jacket(side * x, tilt) - lift);
        });
      });
      // Even out the small folds underneath, as an interlined lapel would.
      for (let pass = 0; pass < 5; pass++) {
        const z = rows.map((row, i) => row.map((p, j) => {
          const near = [rows[Math.max(0, i - 1)][j], rows[Math.min(long, i + 1)][j], row[Math.max(0, j - 1)], row[Math.min(wide, j + 1)]];
          return Math.min(p.z, (p.z * 2 + near.reduce((sum, q) => sum + q.z, 0)) / 6);
        }));
        rows.forEach((row, i) => row.forEach((p, j) => (p.z = z[i][j])));
      }
      sew(mask | underVest, fabric, "chest", sheet(rows, 2.4, side > 0), "cloth");
      sew(mask | underVest, brass, "chest", binding(rows.map((row) => row[wide]), 1.5), "cloth");
      const stud = rows[17][8];
      sew(mask | underVest, brass, "chest", new T.SphereGeometry(1, 12, 8).scale(4.2, 4.2, 2.4).translate(stud.x, stud.y, stud.z - 1.8), stud.toArray() as Point);
    }
    const start = 0.70, columns = 64, axis = 30;
    const collar = Array.from({ length: columns + 1 }, (_, i) => {
      const angle = start + ((2 * Math.PI - 2 * start) * i) / columns, a = Math.min(angle, 2 * Math.PI - angle), back = smoothstep(a, 0.9, 2.4), tip = 1 - smoothstep(a, start, start + 0.55);
      const spot = (r: number, y: number) => new T.Vector3(r * Math.sin(angle), y, axis - r * Math.cos(angle));
      const cloth = (r: number) => -shoulder(r * Math.sin(angle), axis - r * Math.cos(angle));
      const neck = lerp(84, 81, back), base = cloth(neck), height = lerp(27, 35, back) - 17 * tip, fall = lerp(40, 27, back) + 18 * tip, clear = 5 + 6 * tip;
      const crest = base + height, column = [spot(neck - 1, base - 5 + 6 * tip), spot(neck - 5, base + height * 0.45), spot(neck - 4, crest - 5), spot(neck - 0.5, crest), spot(neck + 5, crest - 1.5)];
      // Behind the neck, and past the collarbone, the collar hangs free of the slope below it.
      const lie = (r: number) => Math.max(cloth(r) + clear, base - lerp(4, 10, back) - 26 * tip);
      for (let j = 1; j <= 7; j++) {
        const t = j / 7, r = neck + 5 + (fall - 5) * t, free = lie(neck + fall);
        column.push(spot(r, Math.max(lie(r), lerp(crest - 1.5, free, t) + 5 * Math.sin(Math.PI * t))));
      }
      return column;
    });
    for (let pass = 0; pass < 6; pass++) for (let j = 0; j < collar[0].length; j++) {
      const y = collar.map((c, i) => (collar[Math.max(0, i - 1)][j].y + 2 * c[j].y + collar[Math.min(columns, i + 1)][j].y) / 4);
      collar.forEach((c, i) => (c[j].y = j < 5 ? y[i] : Math.max(y[i], c[j].y - 0.6)));
    }
    sew(mask, fabric, "chest", sheet(collar, 2.6), "cloth");
    const last = collar[0].length - 1;
    sew(mask, brass, "chest", binding([...collar[0].slice(4, last), ...collar.map((c) => c[last]), ...collar[columns].slice(4, last).reverse()], 1.6), "cloth");
  }
  /** Desert Rose's scarf: one square of cloth folded on the bias, rolled round the outside of the collar,
   * knotted over her left collarbone, with its corner down the back. */
  function neckerchief(mask: number) {
    const columns = 72, around = 22, axis = 26, knot = -0.86;
    const near = surfaces.filter(({ a }) => a.y > 1420 && Math.abs(a.x) < 190), hit = new T.Vector3();
    const outside = (a: number, y: number) => {
      const ray = new T.Ray(new T.Vector3(0, y, axis), new T.Vector3(Math.sin(a), 0, -Math.cos(a)));
      let far = 0;
      for (const { a: p, b, c } of near) if (ray.intersectTriangle(p, b, c, false, hit)) far = Math.max(far, hit.distanceTo(ray.origin));
      return far;
    };
    const line = Array.from({ length: columns }, (_, i) => {
      const a = (i / columns) * 2 * Math.PI, back = (1 - Math.cos(a)) / 2;
      // Sit where the neck of the suit is still narrower than the roll, all the way round.
      let y = lerp(1510, 1534, smoothstep(back, 0.1, 0.9));
      while (y < 1560 && outside(a, y) > 78) y += 1;
      return { a, y, r: Math.max(outside(a, y - 8), outside(a, y), outside(a, y + 10)) };
    });
    for (let pass = 0; pass < 10; pass++) {
      const next = line.map((p, i) => { const [b, c] = [line[(i + columns - 1) % columns], line[(i + 1) % columns]]; return { y: (b.y + 2 * p.y + c.y) / 4, r: Math.max(p.r - 1.5, (b.r + 2 * p.r + c.r) / 4) }; });
      line.forEach((p, i) => Object.assign(p, next[i]));
    }
    const points: number[] = [], indices: number[] = [];
    line.forEach(({ a, y, r }, i) => {
      const gather = 1 - 0.36 * bell(Math.atan2(Math.sin(a - knot), Math.cos(a - knot)), 0.34);
      for (let j = 0; j < around; j++) {
        const q = (j / around) * 2 * Math.PI, face = Math.max(0, Math.cos(q));
        // Four pleats spiral slowly along the roll, sharper where it is drawn into the knot.
        const pleat = Math.abs(Math.sin(2 * q + 1.5 * a + 0.35 * Math.sin(3 * a))) ** 0.7, size = gather * (0.80 + 0.27 * pleat * (0.4 + 0.6 * face));
        const out = 11 + 13 * size * Math.cos(q), up = 22 * size * Math.sin(q);
        const far = r + out - 0.16 * up;
        points.push(far * Math.sin(a), y + up, axis - far * Math.cos(a));
        const b = i * around + ((j + 1) % around), c = ((i + 1) % columns) * around + j, d = ((i + 1) % columns) * around + ((j + 1) % around);
        indices.push(i * around + j, b, c, c, b, d);
      }
    });
    const roll = new T.BufferGeometry();
    roll.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    roll.setIndex(indices);
    roll.computeVertexNormals();
    sew(mask, scarf, "chest", roll, "cloth");
    // The free corner of the square hangs flat between the shoulder blades.
    const back = frontOf(worn.map((face) => face.map(({ at, index }) => ({ at: new T.Vector3(-at.x, at.y, -at.z), index })) as Face));
    const nape = Array.from({ length: 11 }, (_, i) => Array.from({ length: 15 }, (_, j) => {
      const t = i / 10, v = j / 7 - 1, half = lerp(62, 3, t ** 0.85), x = half * v, y = line[columns / 2].y - 10 - 82 * t + 11 * v * v * (1 - t);
      return new T.Vector3(x, y, -back(-x, Math.min(y, 1512)) + 5 + 5 * (1 - t) + 2.4 * Math.sin(3.6 * v * (1 - 0.3 * t) + 0.5) * Math.sin(Math.PI * Math.min(1, t + 0.2)));
    }));
    sew(mask | underVest, scarf, "chest", sheet(nape, 2), "cloth");
    const at = line.reduce((best, p) => (Math.abs(p.a - knot - 2 * Math.PI) < Math.abs(best.a - knot - 2 * Math.PI) ? p : best));
    const [kx, ky, kz] = [(at.r + 17) * Math.sin(at.a), at.y - 4, axis - (at.r + 17) * Math.cos(at.a)];
    // Two tails fan out of the knot. Each lies on the chest, folded once along its length.
    // They pass over the harness when it is worn.
    const lie = frontOf(faces([...suit, "harness"], defaultWoman.build.bust));
    for (const [turn, length, spread] of [[0.10, 118, 25], [-0.62, 104, 23]]) {
      const tail = Array.from({ length: 15 }, (_, i) => Array.from({ length: 13 }, (_, j) => {
        const t = i / 14, v = j / 6 - 1, half = lerp(7, spread, smoothstep(t, 0, 0.75)), down = length * (t + 0.13 * t * v), slide = half * v + 7 * Math.sin(2.4 * t) * Math.sign(turn);
        const x = kx + Math.sin(turn) * down + Math.cos(turn) * slide, y = ky - Math.cos(turn) * down + Math.sin(turn) * slide;
        const cloth = lie(clamp(x, -165, 165), Math.min(y, 1478)), fold = 5 * Math.cos(5.4 * v + 1.6 * t) * smoothstep(t, 0, 0.2);
        return new T.Vector3(x, y, Math.min(lerp(kz + 3, cloth - 9, smoothstep(t, 0, 0.38)), cloth - 8) - fold - (turn < 0 ? 4 : 0));
      }));
      sew(mask | underVest, scarf, "chest", sheet(tail, 1.8, true), "cloth");
    }
    // The band that ties them wraps once over the roll.
    const tie = new T.SphereGeometry(1, 28, 20), p = tie.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], crease = 1 + 0.10 * Math.cos(7 * Math.atan2(y, z) + 2.2 * x) * (1 - x * x) - 0.13 * bell(x, 0.16);
      p.setXYZ(i, 16.5 * x * crease, 22 * y * crease, 17 * z * crease);
    }
    tie.computeVertexNormals();
    sew(mask, scarf, "chest", tie.rotateZ(-0.35).rotateY(-at.a).translate(kx, ky, kz), [kx, ky, kz]);
  }
  // No suit mask on the helmet fittings, which go with every cut.
  for (const [mask, finish, geometry] of helmetLiner()) sew(mask, finish, "head", geometry);

  // The 42 mm belts have identical leatherwork. Share the band, only swapping the metal fittings.
  const silver = widow | altitude | spectre;
  for (const [mask, finish, dip, height] of [
    [dippedBelt, webbing, 17, 38],
    [valkyrie | rose | kestrel | silver, webbing, 7, 42],
    [afterburner, ivory, 10, 40],
  ]) {
    const { band, metal: fittings, tongue, keeper } = contourBelt(surfaces, dip, height);
    sew(mask, finish, "hips", band, "cloth");
    sew(mask, finish, "hips", tongue, "cloth");
    sew(mask, finish, "hips", keeper, "cloth");
    for (const [wearers, metal] of [[mask & ~silver, brass], [mask & silver, steel]]) {
      if (wearers) for (const piece of fittings) sew(wearers, metal, "hips", piece, "cloth");
    }
  }

  const stand = standCollar(surfaces);
  sew(valkyrie | widow | afterburner | underCollar, fabric, "chest", stand.band, "cloth");
  sew(valkyrie | widow | underCollar, rubber, "chest", stand.piping, "cloth");
  sew(afterburner | underCollar, brass, "chest", stand.piping, "cloth");
  sew(redline | offDuty | suits.nightflare | sculptedTops | underCollar, trim.skin, "chest", neckline());
  redlineCollar();
  // A brass slider, raised bridge and open pull. Solve its contact plane at
  // both size stops so all three pieces move together as the jacket changes.
  const zipTop = 1000 * redlineCut.base + 19;
  const fronts = [1, -1].map((bust) => frontOf(faces(["torso"], bust, true)));
  function zipPiece(piece: T.BufferGeometry) {
    const [large, small] = fronts.map((front) => rest(piece.clone(), front, 0, zipTop, 13, 14));
    sew(redline | underVest | underHarness, brass, "chest", large, [0, zipTop, -66], small);
  }
  zipPiece(box([13, 14, 6], [0, 0, -2]));
  zipPiece(box([6, 10, 7], [0, -2, -7]));
  zipPiece(new T.TorusGeometry(5, 1.7, 8, 28).scale(1, 2.4, 1).rotateZ(-0.12).translate(-1.6, -17, -8));
  // Rolled cuffs follow the upper arms. The neckerchief flares over the left shoulder.
  for (const side of [-1, 1]) {
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(side * 0.606, -0.795, 0.041).normalize());
    const cuff = wrap(
      [
        [0, -36, 0, 54, 56],
        [0, -30, 0, 68, 70],
        [0, -23, 0, 70, 71],
        [0, -17, 0, 65, 66],
        [0, 1, 0, 67, 69],
        [0, 12, 0, 63, 65],
        [0, 21, 0, 66, 67],
        [0, 26, 0, 62, 64],
        [0, 22, 0, 47, 48],
      ],
      2,
    );
    sew(rose | lifeline, fabric, side > 0 ? "upperroll2_R" : "upperroll2_L", cuff.applyQuaternion(q).translate(side * 308, 1281, 54));
  }
  neckerchief(rose | kestrel | underCollar);

  // Project each piece against both extremes of the fitted tunic. Rigid
  // hardware follows its anchor and cloth follows the nearest skin weights.
  function fittedPiece(mask: number, finish: number, make: (front: Front) => T.BufferGeometry, anchor?: Point) {
    const [large, small] = fronts.map(make);
    sew(mask | underVest | underHarness, finish, "chest", large, anchor ?? "cloth", small);
  }
  // Lifeline's bolero ends in a thick elastic welt. An oversize ring on the
  // zip gives a gloved hand something to grab above the hem.
  const welt = wrap(
    [
      [0, 1194, 20, 90, 90],
      [0, 1194, 20, 106, 106],
      [0, 1199, 20, 110, 110],
      [0, 1222, 20, 111, 111],
      [0, 1227, 20, 107, 107],
      [0, 1227, 20, 90, 90],
    ],
    0,
    0,
    56,
  );
  const edge = welt.getAttribute("position"),
    hit = new T.Vector3();
  for (let i = 0; i < edge.count; i++) {
    const across = new T.Vector3(edge.getX(i), 0, edge.getZ(i) - 20);
    const lift = across.length() - 100;
    const ray = new T.Ray(new T.Vector3(0, edge.getY(i), 20), across.normalize());
    let radius = 0;
    // Stop at the ribcage. The same ray can pass through the forearm.
    for (const j of shelves.get(Math.floor(edge.getY(i) / 20)) ?? []) {
      const { a, b, c } = surfaces[j];
      if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
      const r = hit.distanceTo(ray.origin);
      if (r < 190) radius = Math.max(radius, r);
    }
    if (!radius) throw new Error("Missing jacket hem at " + i);
    edge.setXYZ(i, ...ray.at(radius + lift, hit).toArray());
  }
  welt.computeVertexNormals();
  sew(lifeline | underVest | underHarness, ribbing, "chest", welt, "cloth");
  fittedPiece(lifeline, steel, (front) => rest(new T.TorusGeometry(14, 2.8, 6, 24), front, 0, 1263, 30, 33, 6), [0, 1263, -110]);
  fittedPiece(lifeline, steel, (front) => rest(box([13, 23, 11], [0, 0, -5]), front, 0, 1283, 14, 24), [0, 1283, -110]);

  // Kestrel’s two canvas survival pockets ride low enough to clear the scarf.
  // Each bellows folds in at the corners, with a separate flap and centre snap.
  for (const side of [-1, 1]) {
    const centre = side * 60;
    for (const flap of [false, true]) {
      fittedPiece(kestrel, flap ? inlay : fabric, (front) => {
        const rows = Array.from({ length: 7 }, (_, i) => {
          const t = i / 6;
          return Array.from({ length: 7 }, (_, j) => {
            const u = j / 3 - 1;
            const x = centre + u * (flap ? 31 : 29);
            const y = (flap ? 1234 - t * (31 - 10 * Math.abs(u)) : 1226 - t * 86) + side * u * 4;
            const roll = 8 * Math.sin(Math.PI * t) * (1 - u ** 4);
            const lift = flap ? 12 + 6 * t : 6 + roll;
            return new T.Vector3(x, y, front(x, y) - lift);
          });
        });
        return sheet(rows, flap ? 4 : 9, true);
      });
    }
    fittedPiece(kestrel, brass, (front) => rest(new T.SphereGeometry(5, 10, 6).scale(1, 1, 0.6), front, centre, 1214, 9, 9, 19), [centre, 1214, -88]);
  }
  // A leather tab hangs from the slider between the pockets.
  fittedPiece(kestrel, brass, (front) => rest(box([13, 18, 8], [0, 0, -5]), front, 0, 1267, 14, 18), [0, 1267, -104]);
  fittedPiece(kestrel, leather, (front) => rest(box([11, 46, 5], [0, 0, -5]), front, 0, 1242, 12, 46, 7), [0, 1242, -96]);

  // Corsair has a pair of tension straps from the flight top
  // to the dropped belt. The adjuster sits across both fabric edges.
  for (const side of [-1, 1]) {
    const centre = (y: number) => side * (54 + (y - 1080) * 0.18);
    fittedPiece(corsair, inlay, (front) =>
      sheet(
        Array.from({ length: 18 }, (_, row) => {
          const y = 1235 - row * 10;
          return [-9, 0, 9].map((dx) => {
            const x = centre(y) + dx;
            return new T.Vector3(x, y, front(x, y) - 5);
          });
        }),
        3.5,
        true,
      ),
    );
    const x = centre(1160);
    fittedPiece(
      corsair,
      steel,
      (front) => {
        const tilt = Math.atan2(front(x - 12, 1160) - front(x + 12, 1160), 24);
        return box([26, 15, 7], [0, 0, -7])
          .rotateZ(-side * 0.18)
          .rotateY(tilt)
          .translate(x, 1160, front(x, 1160));
      },
      [x, 1160, -90],
    );
  }

  // Carry the bare-side suspender over the shoulder. Sample the fitted
  // torso in a vertical fan, including the section behind the shoulder.
  const suspender = (bust: number) => {
    const shoulderFaces = faces(["torso"], bust, true).filter((face) => face.some(({ at }) => at.y > 1290 && at.x < -50 && at.x > -148));
    const hit = new T.Vector3();
    const rows = Array.from({ length: 33 }, (_, i) => {
      const angle = lerp(-1.88, 1.96, i / 32);
      const direction = new T.Vector3(0, Math.cos(angle), Math.sin(angle));
      return [-15, -12, 0, 12, 15].map((dx) => {
        const x = -105 + dx + 12 * Math.sin(angle);
        const ray = new T.Ray(new T.Vector3(x, 1377, 22), direction);
        let r = 0;
        for (const [{ at: a }, { at: b }, { at: c }] of shoulderFaces) {
          if (ray.intersectTriangle(a, b, c, false, hit)) r = Math.max(r, hit.distanceTo(ray.origin));
        }
        if (!r) throw new Error("Missing Corsair shoulder");
        return ray.at(r + (Math.abs(dx) === 15 ? 4 : 6), new T.Vector3());
      });
    });
    const crossbar = rows.slice(4, 7).map((row) =>
      row.map((point, i) => {
        const shift = new T.Vector3(0, point.y - 1377, point.z - 22).setLength(4);
        const cap = point.clone().add(shift);
        cap.x += (i - 2) * 1.8;
        return cap;
      }),
    );
    return { strap: sheet(rows, 5), bar: sheet(crossbar, 6) };
  };
  const wide = suspender(1),
    narrow = suspender(-1);
  const strapMask = corsair | underHarness | underVest | underCollar;
  sew(strapMask, webbing, "chest", wide.strap, "cloth", narrow.strap);
  sew(strapMask, steel, "chest", wide.bar, "cloth", narrow.bar);

  // Rotate the arm band and short sleeves with the upper arm.
  for (const side of [-1, 1]) {
    const arm = side > 0 ? "upperroll1_R" : "upperroll1_L";
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(side * 0.606, -0.795, 0.041).normalize());
    const mount = (mask: number, finish: number, rows: Section[]) => {
      const sleeve = wrap(rows, 0, 0, 24)
        .applyQuaternion(turn)
        .translate(side * 168, 1461, 56);
      if (mask === corsair) {
        sleeve.translate(-3, 2, -6);
        sew(mask, finish, "upperroll2_L", sleeve, "cloth");
      } else {
        // Sweep the shells higher on the inner arm to give the joint room.
        const p = sleeve.getAttribute("position");
        for (let i = 0; i < p.count; i++) {
          const taper = smoothstep(side * p.getX(i), 120, 236);
          const tuck = (1 - taper) * smoothstep(1500 - p.getY(i), 0, 110);
          p.setXYZ(i, p.getX(i) + side * (13 * taper - 27 * tuck), p.getY(i) + 34 * tuck + 10 * taper, p.getZ(i) - 8);
        }
        sleeve.computeVertexNormals();
        sew(mask, finish, arm, sleeve, "cloth");
      }
    };
    if (side < 0) {
      mount(corsair, inlay, [
        [0, 138, 0, 40, 45],
        [0, 138, 0, 57, 64],
        [0, 170, 0, 56, 62],
        [0, 170, 0, 37, 43],
      ]);
      mount(corsair, fabric, [
        [0, 148, 0, 53, 58],
        [0, 149, 0, 59, 66],
        [0, 157, 0, 59, 66],
        [0, 158, 0, 53, 58],
      ]);
    }
    // Short segmented sleeves. The canvas cap overlaps a compression cuff,
    // leaving a border of the dark backing visible below the shoulder.
    mount(spectre, rubber, [
      [0, 22, 0, 48, 52],
      [0, 33, 0, 65, 68],
      [0, 142, 0, 59, 61],
      [0, 146, 0, 40, 44],
    ]);
    mount(spectre, fabric, [
      [0, -45, 0, 37, 40],
      [0, -30, 0, 58, 62],
      [0, 4, 0, 73, 75],
      [0, 64, 0, 74, 76],
      [0, 114, 0, 65, 68],
      [0, 119, 0, 54, 56],
    ]);
    mount(spectre, inlay, [
      [0, 84, 0, 67, 69],
      [0, 86, 0, 73, 75],
      [0, 110, 0, 69, 71],
      [0, 111, 0, 62, 63],
    ]);
  }
  sew(
    spectre | underCollar,
    rubber,
    "chest",
    wrap([
      [0, 1520, 26, 57, 59],
      [0, 1520, 26, 75, 78],
      [0, 1545, 26, 72, 75],
      [0, 1545, 26, 55, 59],
    ]),
    "cloth",
  );
  sew(spectre | underCollar, steel, "chest", box([27, 15, 8], [0, 1533, -51]));

  // The upper half of the olive coverall, gathered round the waist. The two
  // sleeve ends hang over their respective thighs and lift with them in the seat.
  const tied = offDuty | underHarness;
  const jacket = wrap(
    [
      [0, 964, 46, 184, 138],
      [0, 967, 46, 208, 162],
      [0, 985, 45, 206, 160],
      [0, 1005, 38, 198, 148],
      [0, 1026, 33, 193, 153],
      [0, 1041, 28, 180, 137],
      [0, 1057, 26, 165, 126],
      [0, 1084, 23, 148, 119],
      [0, 1110, 20, 120, 106],
      [0, 1118, 20, 106, 97],
      [0, 1114, 20, 92, 85],
    ],
    4,
  );
  const hem = jacket.getAttribute("position");
  for (let i = 0; i < hem.count; i++) {
    const y = hem.getY(i),
      x = hem.getX(i),
      z = hem.getZ(i);
    const pull = T.MathUtils.smoothstep(-z, 0, 104) * (1 - T.MathUtils.smoothstep(y, 960, 1100));
    hem.setXYZ(i, x * (1 - 0.15 * pull), y + 75 * pull - x * 0.08, z - 6 * Math.sin(0.049 * y + 0.029 * x));
  }
  jacket.computeVertexNormals();
  sew(tied, fabric, "hips", jacket, "cloth");
  const lap = frontOf(worn);
  for (const side of [-1, 1]) {
    const drop = side > 0 ? 0 : 32;
    // Each sleeve hangs from the knot and lies on the thigh. Listed from the cuff up.
    const sleeve: [x: number, y: number, width: number, depth: number][] = [
      [62, 898 - drop, 25, 9],
      [62, 896 - drop, 38, 16],
      [61, 905 - drop, 39, 17],
      [60, 926 - drop, 34, 14],
      [57, 950 - drop, 36, 18],
      [44, 984, 32, 19],
      [30, 1012, 29, 20],
      [12, 1044, 26, 20],
    ];
    const line = taut(sleeve.map(([x, y, , d], i): Point => [side * x, y, i === sleeve.length - 1 ? -130 : lap(side * x, y) - 0.8 * d]));
    sew(
      tied,
      fabric,
      side > 0 ? "thigh_R" : "thigh_L",
      wrap(
        sleeve.map(([, , w, d], i): Section => [...line[i], w, d]),
        3,
      ),
      "cloth",
    );
    sew(
      tied,
      fabric,
      "hips",
      cord(
        [
          [side * 8, 1047, -120],
          [side * 88, 1075, -86],
          [side * 127, 1095, -17],
          [side * 124, 1081, 52],
        ],
        17,
      ),
      "cloth",
    );
  }
  sew(
    tied,
    fabric,
    "hips",
    wrap(
      [
        [0, 1008, -118, 21, 19],
        [0, 1021, -125, 41, 31],
        [0, 1049, -126, 45, 34],
        [0, 1072, -118, 36, 30],
        [0, 1080, -114, 9, 8],
      ],
      4,
    )
      .translate(0, -1044, 120)
      .rotateZ(0.38)
      .translate(0, 1044, -120),
    [0, 1044, -120],
  );
  const tags = offDuty | underVest | underHarness;
  const full = frontOf(faces(suit, 1)),
    slight = frontOf(faces(suit, -1));
  // Run the dog-tag chain all the way around the nape. Follow the surface
  // down each shoulder, then let tension bridge the hollows in the fabric.
  function chain(front: Front) {
    const half = (side: number): Point[] => [
      ...taut([[27, 79], [46, 74], [56, 67], [61, 58], [63, 49], [63, 39], [62, 31], [62, 23], [62, 14]]
        .map(([x, z]): Point => [side * x, z, shoulder(side * x, z) - 2.8]))
        .map(([x, z, down]): Point => [x, -down, z]),
      ...taut([
        [61, 1536], [58, 1520], [56, 1511], [50, 1485],
        [43, 1459], [35, 1432], [26, 1404], [16, 1380], [5, 1362],
      ].map(([x, y]): Point => [side * x, y, front(side * x, y) - 3])),
    ];
    const route: Point[] = [...half(-1).reverse(), [0, 2.8 - shoulder(0, 81), 81], ...half(1)];
    return new T.CatmullRomCurve3(route.map((p) => new T.Vector3(...p)));
  }
  const long = chain(full), short = chain(slight);
  const count = Math.round(long.getLength() / 4.7);
  const centres = long.getSpacedPoints(count).map((p) => p.toArray());
  const sides = 6, wire = (path: T.CatmullRomCurve3) => new T.TubeGeometry(path, count, 0.72, sides);
  // TubeGeometry repeats the seam vertex. Skin each ring to its bead so the
  // wire stays centred even when a shoulder rolls up into a salute.
  sew(tags, steel, "chest", wire(long), (i) => centres[Math.floor(i / (sides + 1))], wire(short));
  const bead = mergeVertices(new T.IcosahedronGeometry(1.8).deleteAttribute("uv").deleteAttribute("normal"));
  bead.computeVertexNormals();
  // Each bead shares one set of weights, so it cannot stretch into an oval.
  for (const [i, a] of centres.entries()) {
    const b = short.getPointAt(i / count).toArray();
    sew(tags, steel, "chest", bead.clone().translate(...a), a, bead.clone().translate(...b));
  }
  for (const side of [-1, 1]) {
    // The right tag lies over the left one, each flat on the cloth.
    const x = side * 8,
      y = 1337 + side * 10,
      over = side > 0 ? 8 : 3;
    const plate = (front: Front, size: Point, z: number) => rest(box(size, [0, 0, z], 1.5).rotateZ(side * 0.3), front, x, y, 34, 56, over);
    for (const [finish, size, z] of [
      [rubber, [35, 58, 4], -2],
      [steel, [30, 53, 4], -3.5],
    ] as [number, Point, number][])
      sew(tags, finish, "chest", plate(full, size, z), [0, 1337, -120], plate(slight, size, z));
  }

  // Pressure seals, a chest regulator and recessed communication discs.
  for (const [height, radius, material] of [
    [1506, 103, ribbing],
    [1526, 108, ivory],
    [1546, 104, steel],
    [1554, 99, rubber],
  ] as const) {
    sew(
      altitude | underCollar,
      material,
      "chest",
      wrap([
        [0, height - 5, 30, radius - 7, radius - 11],
        [0, height, 30, radius, radius - 4],
        [0, height + 10, 30, radius, radius - 4],
        [0, height + 13, 30, radius - 4, radius - 8],
        [0, height + 13, 30, 72, 67],
      ]),
    );
  }
  sew(altitude | underCollar, steel, "chest", box([42, 36, 16], [0, 1533, -72]));
  sew(altitude | underCollar, light, "chest", box([25, 6, 4], [0, 1534, -81], 1.7));
  /** Discs stacked outwards along +Y, from the housing to the lit dial. */
  const dial = (rim: number, housing: number) =>
    (
      [
        [44, housing, 18 - housing / 2, rubber],
        [40, 13, 19, steel],
        [35, 9, 26, rim],
        [24, 6, 32, steel],
        [20, 5, 35, light],
        [16, 6, 37, rubber],
      ] as const
    ).map(([radius, length, distance, material]) => ({ material, disc: () => new T.CylinderGeometry(radius - 1, radius, length, 24).translate(0, distance, 0) }));
  // The chest unit beds into the suit and harness. Its housing hides the webbing's edge.
  const padded = [1, -1].map((bust) => frontOf(faces([...suit, "harness"], bust)));
  for (const { material, disc } of dial(ribbing, 24)) {
    const [large, small] = padded.map((front) => rest(disc().rotateX(-Math.PI / 2).translate(0, 0, 14), front, 0, 1327, 70, 70));
    sew(altitude | underVest, material, "chest", large, [0, 1327, -120], small);
  }
  for (const side of [-1, 1])
    for (const { material, disc } of dial(ivory, 36))
      sew(altitude, material, "head", disc().rotateZ((-side * Math.PI) / 2).translate(side * 91, 1652, 18));

  for (const side of [-1, 1]) {
    const knee = side > 0 ? "knee_R" : "knee_L";
    sew(altitude | spectre, rubber, knee, box([113, 142, 48], [side * 92, 548, -16], 23));
    sew(altitude | spectre, ivory, knee, box([105, 135, 56], [side * 92, 548, -22], 25));
    sew(altitude | spectre, steel, knee, box([89, 94, 25], [side * 92, 543, -42], 12));
    sew(altitude | spectre, ivory, knee, box([85, 90, 25], [side * 92, 543, -45], 12));
  }

  // Keep vertex order, existing skin weights and sparse targets intact.
  for (const [name, values] of Object.entries(extra)) {
    const attr = body.getAttribute(name)!,
      old = attr.getArray()!;
    if (start * attr.getElementSize() + values.length !== (start + kit.length / 2) * attr.getElementSize())
      throw new Error("Bad garment attribute " + name);
    const joined = name === "JOINTS_0" ? new Uint8Array(old.length + values.length) : new Float32Array(old.length + values.length);
    joined.set(old);
    joined.set(values, old.length);
    attr.setArray(joined);
  }
  const flags = new Float32Array(start * 2 + kit.length);
  for (let i = tunic; i < start; i++) flags[i * 2] = redline | sculptedTops;
  flags.set(kit, start * 2);
  body.setAttribute(
    "_KIT",
    doc.createAccessor().setType(Accessor.Type.VEC2).setArray(flags).setBuffer(doc.getRoot().listBuffers()[0]),
  );
  index.setArray(start + kit.length / 2 > 65535 ? new Uint32Array(triangles) : new Uint16Array(triangles));
  for (const target of body.listTargets())
    for (const name of ["POSITION", "NORMAL"]) {
      const attr = target.getAttribute(name)!,
        joined = new Float32Array((start + kit.length / 2) * 3);
      joined.set(attr.getArray()!);
      const change = target.getName() === "jacketLap" ? tuck : follow.get(target.getName());
      if (change && name === "POSITION") joined.set(change, start * 3);
      attr.setArray(joined);
    }
}
