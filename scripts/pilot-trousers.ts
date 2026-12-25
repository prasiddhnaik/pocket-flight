/** A second, fitted pair of trousers for the suits that carry no cargo pockets.
 * The copy keeps the cloth's own triangles, UVs and seams. Pockets, pads and flaps sink to a smooth contour round each leg,
 * so no edge opens. The waist and the hem stay where they were, inside the belt and the boots. All lengths are in metres. */
import type { Accessor, Primitive } from "@gltf-transform/core";
import { Ray, Triangle as Face, Vector2, Vector3 } from "three";
import { smoothstep } from "three/src/math/MathUtils.js";
import rig from "../src/aircraft/pilot-rig.json";
import { defaultWoman } from "../src/aircraft/pilot-outfit";
import { fittedLegs } from "../src/aircraft/pilot-suits";
import { fitHolster } from "./pilot-holster";

type Triangle = [Vector3, Vector3, Vector3];
const ANGLES = 72,
  STEP = 0.01,
  TURN = Math.PI * 2;
/** Folds and pocket faces keep this share of their depth: enough to hold the layers in order. */
const RELIEF = 0.05;
/** Heights over which the cloth leaves the hem, passes from the legs to the hips, and returns to the waist. */
const HEM = [0.235, 0.285] as const,
  HIP = [0.76, 0.9] as const,
  WAIST = [1.0, 1.075] as const;
/** Reach of the averaging that gives stacked layers the same bones and size changes. */
const BLEND = 0.012;

/** A closed contour at each height, measured from the outermost cloth and drawn in to the cloth beneath the pockets. */
function tube(triangles: Triangle[], from: number, to: number, side: number, soft: number) {
  const rows = Math.round((to - from) / STEP) + 1;
  const slices = Array.from({ length: rows }, (_, row) => {
    const y = from + row * STEP + 1e-6,
      cuts: [Vector2, Vector2][] = [];
    for (const corners of triangles) {
      const cut: Vector2[] = [];
      for (let k = 0; k < 3; k++) {
        const a = corners[k],
          b = corners[(k + 1) % 3];
        if (a.y > y !== b.y > y) {
          const t = (y - a.y) / (b.y - a.y);
          cut.push(new Vector2(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t));
        }
      }
      if (cut.length === 2 && (!side || (cut[0].x + cut[1].x) * side > 0)) cuts.push([cut[0], cut[1]]);
    }
    return cuts;
  });
  const blurRows = <T>(values: T[], reach: number, mix: (near: T[], shares: number[]) => T) =>
    values.map((_, row) => {
      const span = Math.ceil(reach * 3),
        near: T[] = [],
        shares: number[] = [];
      for (let d = -span; d <= span; d++) {
        near.push(values[Math.min(rows - 1, Math.max(0, row + d))]);
        shares.push(Math.exp(-0.5 * (d / reach) ** 2));
      }
      const whole = shares.reduce((sum, v) => sum + v, 0);
      return mix(
        near,
        shares.map((v) => v / whole),
      );
    });
  const middles = blurRows(
    slices.map((cuts) => {
      const all = cuts.flat(),
        mid = (key: "x" | "y") => (Math.min(...all.map((p) => p[key])) + Math.max(...all.map((p) => p[key]))) / 2;
      if (!all.length) throw new Error("No trouser cloth at this height");
      return new Vector2(side ? mid("x") : 0, mid("y"));
    }),
    4,
    (near, shares) => near.reduce((sum, p, i) => sum.addScaledVector(p, shares[i]), new Vector2()),
  );
  const outer = slices.map((cuts, row) => {
    const found = Array.from({ length: ANGLES }, (_, i) => {
      const angle = (i / ANGLES) * TURN,
        dx = Math.cos(angle),
        dz = Math.sin(angle);
      let far = NaN;
      for (const [a, b] of cuts) {
        const ax = a.x - middles[row].x,
          az = a.y - middles[row].y,
          ex = b.x - a.x,
          ez = b.y - a.y,
          area = dx * ez - dz * ex;
        if (Math.abs(area) < 1e-12) continue;
        const r = (ax * ez - az * ex) / area,
          t = (ax * dz - az * dx) / area;
        if (r > 0 && t >= 0 && t <= 1 && !(r < far)) far = r;
      }
      return far;
    });
    // Between the thighs, or at a gap, carry on from the nearest cloth round the leg.
    return found.map((r, i) => {
      if (Number.isFinite(r)) return r;
      for (let d = 1; d <= ANGLES / 2; d++) {
        const closest = Math.min(found[(i + d) % ANGLES] || Infinity, found[(i - d + ANGLES) % ANGLES] || Infinity);
        if (Number.isFinite(closest)) return closest;
      }
      throw new Error(`No trouser contour at height ${from + row * STEP}`);
    });
  });
  const blur = (grid: number[][]) => {
    const round = grid.map((line) =>
      line.map((_, i) => {
        let sum = 0,
          whole = 0;
        for (let d = -Math.ceil(soft * 3); d <= soft * 3; d++) {
          const share = Math.exp(-0.5 * (d / soft) ** 2);
          sum += share * line[(i + d + ANGLES) % ANGLES];
          whole += share;
        }
        return sum / whole;
      }),
    );
    return blurRows(round, 3, (near, shares) => near[0].map((_, i) => near.reduce((sum, line, k) => sum + line[i] * shares[k], 0)));
  };
  // Settle under the raised pieces: whatever stands proud of the average counts for less each time.
  let fitted = blur(outer);
  for (let pass = 0; pass < 12; pass++) fitted = blur(outer.map((line, row) => line.map((r, i) => Math.min(r, fitted[row][i] + 0.001))));
  const read = (grid: number[][], row: number, turn: number) => {
    const j = Math.min(rows - 2, Math.floor(row)),
      i = Math.floor(turn),
      t = row - j,
      u = turn - i,
      at = (line: number[], k: number) => line[((k % ANGLES) + ANGLES) % ANGLES];
    return (at(grid[j], i) * (1 - u) + at(grid[j], i + 1) * u) * (1 - t) + (at(grid[j + 1], i) * (1 - u) + at(grid[j + 1], i + 1) * u) * t;
  };
  return (p: Vector3) => {
    const row = Math.min(rows - 1, Math.max(0, (p.y - from) / STEP)),
      j = Math.min(rows - 2, Math.floor(row)),
      middle = middles[j].clone().lerp(middles[j + 1], row - j);
    const x = p.x - middle.x,
      z = p.z - middle.y,
      far = Math.hypot(x, z) || 1e-6,
      turn = (Math.atan2(z, x) / TURN) * ANGLES,
      cloth = read(outer, row, turn);
    const slim = 1 - 0.05 * smoothstep(p.y, 0.33, 0.4) * (1 - smoothstep(p.y, 0.6, 0.72));
    const spot = (r: number, t: number) => {
      const k = Math.min(rows - 1, Math.max(0, r)),
        n = Math.min(rows - 2, Math.floor(k)),
        c = middles[n].clone().lerp(middles[n + 1], k - n),
        size = read(fitted, k, t),
        a = (t / ANGLES) * TURN;
      return new Vector3(c.x + size * Math.cos(a), from + k * STEP, c.y + size * Math.sin(a));
    };
    const across = spot(row, turn + 0.5).sub(spot(row, turn - 0.5)),
      up = spot(row + 0.5, turn).sub(spot(row - 0.5, turn)),
      normal = up.cross(across).normalize();
    const size = read(fitted, row, turn) * slim + RELIEF * (far - cloth);
    return { at: new Vector3(middle.x + (x / far) * size, p.y, middle.y + (z / far) * size), normal, depth: cloth - far };
  };
}

/** Groups triangles that share an edge or a seam, however their UVs are cut. */
function pieces(triangles: number[][], at: (i: number) => number[]) {
  const parent = new Map<string, string>(), names = new Map<number, string>();
  const name = (i: number) => {
    if (!names.has(i)) names.set(i, at(i).map((v) => Math.round(v * 2e4)).join());
    return names.get(i)!;
  };
  const root = (key: string) => {
    let k = key;
    while (parent.has(k)) k = parent.get(k)!;
    if (k !== key) parent.set(key, k);
    return k;
  };
  const pieceOf = (i: number) => root(name(i)), size = new Map<string, number>();
  for (const [a, ...others] of triangles) for (const b of others) if (pieceOf(a) !== pieceOf(b)) parent.set(pieceOf(b), pieceOf(a));
  for (const [a] of triangles) size.set(pieceOf(a), (size.get(pieceOf(a)) ?? 0) + 1);
  return { pieceOf, size };
}

/** Add the fitted copy to the body. Call it after `addGarments`, which writes `_KIT`. */
export function tailorTrousers(body: Primitive) {
  const need = (name: string) => {
    const a = body.getAttribute(name);
    if (!a) throw new Error(`The pilot has no ${name}`);
    return a;
  };
  const position = need("POSITION"),
    part = need("_PART"),
    kit = need("_KIT"),
    jointsOf = need("JOINTS_0"),
    weightsOf = need("WEIGHTS_0"),
    index = body.getIndices()!;
  const legs = rig.parts.indexOf("legs"),
    start = position.getCount(),
    old = Array.from(index.getArray()!),
    copies = new Map<number, number>(),
    added: number[] = [];
  const cloth: number[][] = [];
  for (let i = 0; i < old.length; i += 3) {
    const corners = [old[i], old[i + 1], old[i + 2]];
    if (corners.every((c) => part.getScalar(c) === legs && !kit.getElement(c, [])[0])) cloth.push(corners);
  }
  const { pieceOf, size } = pieces(cloth, (i) => position.getElement(i, []));
  // The slanted front pocket is a second layer over whole cloth. Take it off, so the seams run straight across the hip.
  const hip = cloth
    .map((corners) => corners.map((c) => new Vector3(...position.getElement(c, []))))
    .filter((at) => at.some((p) => p.x < -0.01 && p.x > -0.15 && p.y > 0.97 && p.y < 1.09 && p.z < -0.05));
  const ray = new Ray(undefined, new Vector3(0, 0, 1)),
    hit = new Vector3();
  const pocket = (corners: number[]) => {
    const middle = corners.reduce((sum, c) => sum.add(new Vector3(...position.getElement(c, []))), new Vector3()).divideScalar(3);
    if (middle.x > -0.018 || middle.x < -0.14 || middle.y < 0.985 || middle.y > 1.078 || middle.z > -0.06) return false;
    ray.origin.copy(middle).z += 0.0004;
    return hip.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, hit) && hit.z - middle.z < 0.012);
  };
  /** The thigh lining, which ends just under the waistband's hem. */
  const lining = new Set<number>(), largest = Math.max(...size.values());
  for (const corners of cloth) {
    // Leave out the hip pouch, loose tabs and boot buckles, which belong to the cargo cut.
    const count = size.get(pieceOf(corners[0]))!;
    if (count < 700 || pocket(corners)) continue;
    if (count < largest) corners.forEach((c) => lining.add(c));
    for (const c of corners) {
      if (!copies.has(c)) copies.set(c, start + copies.size);
      added.push(copies.get(c)!);
    }
  }
  if (!added.length) throw new Error("No trousers to tailor");
  const from = [...copies.keys()],
    rest = from.map((i) => new Vector3(...position.getElement(i, [])));
  const triangles: Triangle[] = [];
  for (let i = 0; i < added.length; i += 3)
    triangles.push([rest[added[i] - start], rest[added[i + 1] - start], rest[added[i + 2] - start]]);
  const [left, right] = [-1, 1].map((side) => tube(triangles, HEM[0], HIP[1], side, 5)),
    hips = tube(triangles, HIP[0], WAIST[1], 0, 2.5);

  const normalOf = need("NORMAL");
  const placed = rest.map((p, i) => {
    const own = new Vector3(...normalOf.getElement(from[i], [])),
      hip = smoothstep(p.y, ...HIP),
      ends = smoothstep(p.y, ...HEM) * (1 - smoothstep(p.y, ...WAIST));
    // The inner thighs close on the centre seam, so they give nothing there.
    const inner = 1 - (1 - smoothstep(Math.abs(p.x), 0.008, 0.035)) * smoothstep(p.y, 0.74, 0.8);
    const leg = (p.x < 0 ? left : right)(p),
      hipped = hips(p),
      legShare = (1 - hip) * ends * inner,
      hipShare = hip * ends * (1 - smoothstep(hipped.depth, 0.025, 0.045));
    const at = p.clone().addScaledVector(leg.at.sub(p), legShare).addScaledVector(hipped.at.sub(p), hipShare),
      amount = legShare + hipShare;
    if (lining.has(from[i])) at.addScaledVector(hipped.normal, -0.003 * smoothstep(p.y, 0.9, 0.95));
    const normal = own
      .clone()
      .multiplyScalar(1 - amount)
      .addScaledVector(leg.normal, legShare)
      .addScaledVector(hipped.normal, hipShare);
    // The contour's facing depends on the place alone, so both sides of a UV seam choose the same neighbours.
    const facing = leg.normal
      .multiplyScalar(1 - hip)
      .addScaledVector(hipped.normal, hip)
      .normalize();
    return { at, facing, normal: normal.lengthSq() > 1e-6 ? normal.normalize() : own, amount };
  });
  /** The copies that share a spot on the new contour, and the say each has there. */
  const reach = BLEND * 2,
    cells = new Map<string, number[]>(),
    cell = (p: Vector3) => p.toArray().map((v) => Math.floor(v / reach));
  placed.forEach(({ at }, j) => {
    const key = cell(at).join();
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(j);
  });
  const near = placed.map(({ at, facing, amount }) => {
    if (amount < 1e-4) return [];
    const list: [number, number][] = [],
      [x, y, z] = cell(at);
    for (let n = 0; n < 27; n++)
      for (const j of cells.get([x + (n % 3) - 1, y + (Math.floor(n / 3) % 3) - 1, z + Math.floor(n / 9) - 1].join()) ?? []) {
        const other = placed[j],
          far = at.distanceToSquared(other.at);
        if (far > reach ** 2 || (at.y < 0.8 && at.x * other.at.x < 0)) continue;
        const same = facing.dot(other.facing);
        if (same > 0.3) list.push([j, Math.exp((-0.5 * far) / BLEND ** 2) * same]);
      }
    const whole = list.reduce((sum, [, share]) => sum + share, 0);
    return list.map(([j, share]): [number, number] => [j, share / whole]);
  });
  const extend = (accessor: Accessor, value: (i: number) => ArrayLike<number>) => {
    const array = accessor.getArray()!,
      size = accessor.getElementSize(),
      Kind = array.constructor as new (length: number) => typeof array,
      joined = new Kind(array.length + from.length * size);
    joined.set(array);
    from.forEach((_, i) => joined.set(value(i), array.length + i * size));
    accessor.setArray(joined);
  };
  const averaged = (accessor: Accessor) => {
    const array = accessor.getArray()!,
      moves = from.some((c) => array[c * 3] || array[c * 3 + 1] || array[c * 3 + 2]);
    return (i: number) => {
      const c = from[i] * 3,
        own = [array[c], array[c + 1], array[c + 2]],
        { amount } = placed[i];
      if (!moves || !near[i].length) return own;
      const sum = [0, 0, 0];
      for (const [j, share] of near[i]) for (let k = 0; k < 3; k++) sum[k] += array[from[j] * 3 + k] * share;
      return own.map((v, k) => v + (sum[k] - v) * amount);
    };
  };
  const skin = from.map((source, i) => {
    // The seat stretches most as the hips bend, so its cloth keeps exactly the bones it had.
    const { y, z } = rest[i],
      bones = new Map<number, number>(),
      amount = placed[i].amount * (1 - smoothstep(y, 0.82, 0.9) * smoothstep(z, 0.04, 0.09));
    const add = (vertex: number, share: number) => {
      const w = weightsOf.getElement(vertex, []);
      jointsOf.getElement(vertex, []).forEach((j, k) => bones.set(j, (bones.get(j) ?? 0) + w[k] * share));
    };
    if (!near[i].length) return { joints: jointsOf.getElement(source, []), weights: weightsOf.getElement(source, []) };
    add(source, 1 - amount);
    for (const [j, share] of near[i]) add(from[j], share * amount);
    const four = [...bones].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4),
      whole = four.reduce((sum, [, w]) => sum + w, 0);
    while (four.length < 4) four.push([0, 0]);
    return { joints: four.map(([j]) => j), weights: four.map(([, w]) => w / whole) };
  });

  const changes = body
    .listTargets()
    .flatMap((target) => target.listAttributes().map((accessor) => ({ accessor, value: averaged(accessor) })));
  // Work every value out before the first array grows.
  const ready = changes.map(({ accessor, value }) => ({ accessor, values: from.map((_, i) => value(i)) }));
  for (const { accessor, values } of ready) extend(accessor, (i) => values[i]);
  for (const name of body.listSemantics()) {
    const accessor = need(name);
    extend(
      accessor,
      name === "POSITION"
        ? (i) => placed[i].at.toArray()
        : name === "NORMAL"
          ? (i) => placed[i].normal.toArray()
          : name === "JOINTS_0"
            ? (i) => skin[i].joints
            : name === "WEIGHTS_0"
              ? (i) => skin[i].weights
              : name === "_KIT"
                ? () => [fittedLegs, 0]
                : (i) =>
                    Array.from(
                      accessor.getArray()!.subarray(from[i] * accessor.getElementSize(), (from[i] + 1) * accessor.getElementSize()),
                    ),
    );
  }
  // The folds of a flattened pocket turn back under its face. Leave those layers out: they lie inside
  // the cloth on either side of them and only flicker through it.
  const kept: number[] = [], face = new Vector3();
  for (let i = 0; i < added.length; i += 3) {
    const corners = [0, 1, 2].map((k) => placed[added[i + k] - start]);
    face.crossVectors(corners[1].at.clone().sub(corners[0].at), corners[2].at.clone().sub(corners[0].at));
    const outward = corners.reduce((sum, { facing }) => sum + facing.dot(face), 0);
    if (outward < 0 && corners.every(({ amount }) => amount > 0.9)) continue;
    kept.push(added[i], added[i + 1], added[i + 2]);
  }
  const joined = old.concat(kept);
  index.setArray(start + from.length > 65535 ? new Uint32Array(joined) : new Uint16Array(joined));
  // Pull each hanging strap in to the actual new thigh contour. Leave room
  // for the thickness of the webbing and let buckles still stand proud.
  const targets = new Map(body.listTargets().map((t) => [t.getName(), t.getAttribute("POSITION")!]));
  const worn = (i: number) => {
    const p = new Vector3(...position.getElement(i, []));
    for (const [name, factor] of Object.entries({ woman: 1, valkyrie: 1, ...defaultWoman.build })) {
      if (factor) p.addScaledVector(new Vector3(...targets.get(name)!.getElement(i, [])), factor);
    }
    return p;
  };
  const surface = from.map((_, i) => worn(start + i));
  const faces: Face[] = [];
  for (let i = 0; i < kept.length; i += 3) {
    const a = surface[kept[i] - start];
    if (a.y < 0.58 || a.y > 1.1) continue;
    faces.push(new Face(a, surface[kept[i + 1] - start], surface[kept[i + 2] - start]));
  }
  const strap = targets.get("fittedWebbing")!,
    closest = new Vector3(),
    probe = new Vector3();
  fitHolster(body, faces, worn, strap);
  for (let i = 0; i < start; i++) {
    if (rig.parts[part.getScalar(i)] !== "harness") continue;
    const p = worn(i);
    if (p.y > 1.052 || p.y < 0.66) continue;
    let best = Infinity;
    for (const face of faces) {
      const d = face.closestPointToPoint(p, probe).distanceToSquared(p);
      if (d < best) {
        closest.copy(probe);
        best = d;
      }
    }
    const gap = Math.sqrt(best);
    // The right hip clip mounts on the pocket that was flattened. Seat its
    // back against the fitted cloth even where the vertical risers taper off.
    const clip = p.x > 0.15 && p.y > 0.98 && Math.abs(p.z) < 0.025;
    if (gap <= (clip ? 0.004 : 0.008)) continue;
    const pull = clip ? 0.94 * (1 - 0.001 / gap) : 0.94 * (1 - smoothstep(p.y, 0.945, 1.052)) * (1 - 0.008 / gap);
    strap.setElement(i, closest.sub(p).multiplyScalar(pull).toArray());
  }
}
