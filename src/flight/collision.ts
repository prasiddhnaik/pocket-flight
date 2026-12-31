import { Quaternion, Vector3 } from "three";
import type { ContactProbe } from "./airframe-contact";
import type { Obstacle } from "../world/world";
import { groundHeight, maximumGroundHeight } from "../world/terrain";
import { terrainNormal } from "./wheel-contact";
import { ObstacleIndex, type CollisionObstacles } from "./obstacle-index";

export type SweptImpact = {
  fraction: number;
  point: Vector3;
  normal: Vector3;
  probe: ContactProbe;
  obstacle?: string;
  penetration?: number;
};

const travel = new Vector3();

// Exact segment vs expanded vertical cylinder (the world's scenery proxy).
function cylinderEntry(
  a: Vector3,
  b: Vector3,
  obstacle: Obstacle,
  radius: number,
) {
  const delta = travel.subVectors(b, a),
    x = a.x - obstacle.x,
    z = a.z - obstacle.z;
  const r = obstacle.radius + radius,
    A = delta.x ** 2 + delta.z ** 2,
    B = 2 * (x * delta.x + z * delta.z),
    C = x * x + z * z - r * r;
  let lo = 0,
    hi = 1;
  if (A < 1e-12) {
    if (C > 0) return null;
  } else {
    const discriminant = B * B - 4 * A * C;
    if (discriminant < 0) return null;
    lo = Math.max(lo, (-B - Math.sqrt(discriminant)) / (2 * A));
    hi = Math.min(hi, (-B + Math.sqrt(discriminant)) / (2 * A));
  }
  const bottom = groundHeight(obstacle.x, obstacle.z) - radius,
    top = obstacle.y + radius;
  if (Math.abs(delta.y) < 1e-12) {
    if (a.y < bottom || a.y > top) return null;
  } else {
    const near = (bottom - a.y) / delta.y,
      far = (top - a.y) / delta.y;
    lo = Math.max(lo, Math.min(near, far));
    hi = Math.min(hi, Math.max(near, far));
  }
  if (lo > hi || lo > 1 || hi < 0) return null;
  const point = a.clone().addScaledVector(delta, lo);
  const normal =
    Math.abs(point.y - top) < 1e-5
      ? new Vector3(0, 1, 0)
      : Math.abs(point.y - bottom) < 1e-5
        ? new Vector3(0, -1, 0)
        : new Vector3(
            point.x - obstacle.x,
            0,
            point.z - obstacle.z,
          ).normalize();
  if (normal.lengthSq() < 0.5) normal.copy(delta).negate().normalize();
  const penetration =
    lo === 0
      ? Math.max(0, r - Math.hypot(point.x - obstacle.x, point.z - obstacle.z))
      : 0;
  return { fraction: lo, normal, penetration };
}

// Scratch for a synchronous sweep. Only the winning point and normal escape.
const maxSegments = 32;
const positions = Array.from({ length: maxSegments + 1 }, () => new Vector3());
const rotations = Array.from({ length: maxSegments + 1 }, () => new Quaternion());
const a = new Vector3(), b = new Vector3(), sample = new Vector3();

function clearance(start: Vector3, end: Vector3, radius: number, t: number) {
  sample.copy(start).lerp(end, t);
  return sample.y - radius - groundHeight(sample.x, sample.z);
}

// A midpoint sample limits tunnelling over slopes. Bisect the first contact.
function terrainEntry(start: Vector3, end: Vector3, radius: number) {
  if (clearance(start, end, radius, 0) <= 0) return 0;
  let lo = 0, hi = clearance(start, end, radius, 0.5) <= 0 ? 0.5 : 1;
  if (hi === 1 && clearance(start, end, radius, 1) > 0) return null;
  for (let j = 0; j < 10; j++) {
    const middle = (lo + hi) / 2;
    if (clearance(start, end, radius, middle) > 0) lo = middle;
    else hi = middle;
  }
  return hi;
}

export function sweepAirframe(
  start: Vector3,
  startQ: Quaternion,
  end: Vector3,
  endQ: Quaternion,
  probes: ContactProbe[],
  obstacles: CollisionObstacles,
): SweptImpact | null {
  const angle = startQ.angleTo(endQ);
  const segments = Math.max(
    1,
    Math.min(
      maxSegments,
      Math.max(Math.ceil(angle / 0.08), Math.ceil(start.distanceTo(end) / 1.5)),
    ),
  );
  let hit: SweptImpact | null = null;
  // Broad phase includes the entire rotating aircraft, not just its origin.
  let reach = 0;
  for (const probe of probes) reach = Math.max(reach, probe.center.length() + probe.radius);
  const candidates = obstacles instanceof ObstacleIndex
    ? obstacles.query(Math.min(start.x, end.x) - reach, Math.max(start.x, end.x) + reach,
        Math.min(start.z, end.z) - reach, Math.max(start.z, end.z) + reach)
    : obstacles;
  const nearby = candidates.filter(
    (o) =>
      o.x >= Math.min(start.x, end.x) - reach - o.radius &&
      o.x <= Math.max(start.x, end.x) + reach + o.radius &&
      o.z >= Math.min(start.z, end.z) - reach - o.radius &&
      o.z <= Math.max(start.z, end.z) + reach + o.radius &&
      Math.min(start.y, end.y) - reach < o.y,
  );
  const ceiling = maximumGroundHeight(
    Math.min(start.x, end.x) - reach, Math.max(start.x, end.x) + reach,
    Math.min(start.z, end.z) - reach, Math.max(start.z, end.z) + reach,
  );
  const terrainRelevant = Math.min(start.y, end.y) - reach <= ceiling;
  if (!nearby.length && !terrainRelevant) return null;

  // Interpolate the aircraft once per segment. Process probes in source order
  // so an exact tie still selects the same impact.
  for (let i = 1; i <= segments; i++) {
    rotations[i].copy(startQ).slerp(endQ, i / segments);
    positions[i].copy(start).lerp(end, i / segments);
  }
  const sagitta = 1 - Math.cos(angle / segments / 2);
  const record = (probe: ContactProbe, i: number, fraction: number, normal: Vector3, obstacle?: string, penetration = 0) => {
    const total = (i - 1 + fraction) / segments;
    if (hit && total >= hit.fraction) return;
    const point = a.clone().lerp(b, fraction).addScaledVector(normal, -probe.radius);
    hit = { fraction: total, point, normal, probe, obstacle, penetration };
  };
  for (const probe of probes) {
    const terrain = terrainRelevant && probe.terrain !== false;
    if (!terrain && !nearby.length) continue;
    a.copy(probe.center).applyQuaternion(startQ).add(start);
    const radius = probe.radius + probe.center.length() * sagitta;
    for (let i = 1; i <= segments; i++) {
      b.copy(probe.center).applyQuaternion(rotations[i]).add(positions[i]);
      for (const o of nearby) {
        const entry = cylinderEntry(a, b, o, radius);
        if (entry) record(probe, i, entry.fraction, entry.normal, o.label, entry.penetration);
      }
      if (terrain && Math.min(a.y, b.y) - radius <= ceiling) {
        const t = terrainEntry(a, b, radius);
        if (t !== null) {
          sample.copy(a).lerp(b, t);
          record(probe, i, t, terrainNormal(sample.x, sample.z));
        }
      }
      a.copy(b);
    }
  }
  return hit;
}
