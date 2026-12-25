import { MathUtils, Vector3 } from "three";
import type { ContactProbe } from "../../flight/airframe-contact";

export const targetSweep = (speed: number, gear: number) =>
  (1 - gear) * MathUtils.smoothstep(speed, 74, 175);
export const sweepTravel = MathUtils.degToRad(48);

// Rotate a game-space station about the same hinge as the exported outer wing.
export function sweepStation(point: Vector3, sweep: number) {
  const sign = Math.sign(point.x);
  const x = Math.abs(point.x) - 2.72,
    z = point.z - 0.59;
  const c = Math.cos(sweep * sweepTravel),
    s = Math.sin(sweep * sweepTravel);
  return point.set(
    sign * (2.72 + x * c - z * s),
    point.y,
    0.59 + x * s + z * c,
  );
}

// Approximate the exported skin with fixed fuselage, engine and tail probes,
// plus wing stations that follow the sweep through their full travel.
const wingStations = [
  [3.6, 0.08, 1.75],
  [5.6, 0.03, 2.3],
  [7.2, 0, 2.68],
  [8.82, -0.04, 3.05],
  [9.7, -0.065, 3.84],
];
export function poseWingProbes(probes: ContactProbe[], sweep: number) {
  for (const [i, [x, y, z]] of wingStations.entries()) {
    sweepStation(probes[2 * i].center.set(-x, y, z), sweep);
    sweepStation(probes[2 * i + 1].center.set(x, y, z), sweep);
  }
}
export function tomcatProbes(): ContactProbe[] {
  const probes: ContactProbe[] = [];
  function add(
    part: ContactProbe["part"],
    x: number,
    y: number,
    z: number,
    radius: number,
  ) {
    probes.push({ part, center: new Vector3(x, y, z), radius });
  }
  for (const [x, y, z] of wingStations) {
    add("leftWing", -x, y, z, 0.14);
    add("rightWing", x, y, z, 0.14);
  }
  add("body", 0, 0, -10.28, 0.3);
  for (let z = -9; z <= 6; z++) add("body", 0, 0, z, 0.6);
  for (const side of [-1, 1]) {
    for (let z = -4; z <= 7; z++) add("engine", side * 1.44, -0.43, z, 0.71);
    add("tail", side * 1.86, -1.58, 3.6, 0.13);
    add("tail", side * 1.6, 2.48, 7.9, 0.18);
    add("tail", side * 4.86, -0.4, 8, 0.15);
  }
  return probes;
}
