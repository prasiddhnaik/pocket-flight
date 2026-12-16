import { Vector3 } from "three";
import type { ContactProbe } from "../../flight/airframe-contact";

// The source rig faces +Z. These contacts are in Pocket Flight's -Z-forward frame.
export const ternWheels = [
  ...[-0.15, 0.15].map((x) => ({
    center: new Vector3(x, -2.149, -3.938),
    major: 0.215,
    minor: 0.08,
  })),
  ...[-1.375, 1.375].map((x) => ({
    center: new Vector3(x, -2.021, 1.412),
    major: 0.303,
    minor: 0.12,
  })),
];

export function ternProbes(): ContactProbe[] {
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
  add("body", 0, 0, -7.8, 0.24);
  add("body", 0, 0.18, -6.3, 0.52);
  add("body", 0, 0.48, -4, 0.87);
  for (let z = -3; z <= 4; z++) add("body", 0, 0, z, 0.94);
  add("engine", 0, 0, 5.35, 0.84);
  add("engine", 0, 0, 7.35, 0.66);
  for (const s of [-1, 1]) {
    const side = s < 0 ? "leftWing" : "rightWing";
    for (let i = 0; i < 7; i++) {
      const x = 1.6 + i * 0.71;
      add(side, s * x, 0.08, 0.37 * i, 0.34 - i * 0.021);
      add(side, s * x, 0.04, 2.95, 0.25 - i * 0.016);
    }
    add("tail", s * 1.92, 2.84, 6.8, 0.24);
    add("tail", s * 3.1, -0.1, 6.8, 0.22);
  }
  return probes;
}
