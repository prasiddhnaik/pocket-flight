import * as T from "three";
import { V } from "../../../scripts/tern-debut/coast";
import { cuts, follows } from "../../../scripts/tern-debut/cuts";
import type { Routine } from "./routine";
const { smoothstep: ss, degToRad: rad, lerp } = T.MathUtils;

// The cut cameras share the film's coordinate system and timebase.
function passCamera(t: number, eye: T.Vector3, focus: T.Vector3) {
  // Cuts vary in length. Always use the closest preceding mark.
  let i = cuts.length - 1;
  while (i > 0 && cuts[i].start > t) i--;
  const shot = cuts[i],
    local = t - shot.start;
  const u = local / (cuts[i + 1].start - shot.start);
  const f = 0.66 * u + 0.34 * ss(u, 0, 1);
  const v = Array.from({ length: 8 }, (_, j) =>
    lerp(shot.from[j] ?? 0, shot.to[j] ?? 0, f),
  );
  eye.fromArray(v);
  focus.fromArray(v, 3);
  if (shot.start === follows[2]) {
    for (const p of [eye, focus])
      p.sub(V(0, 0, 47))
        .applyAxisAngle(V(1), 0.79)
        .add(V(0, 0, 47));
  }
  return {
    start: shot.start,
    local,
    hide: follows.includes(shot.start),
    fov: v[6],
    tilt: v[7],
    cockpit: false,
  };
}
export function frame(
  r: Routine,
  c: T.PerspectiveCamera,
  focus: T.Vector3,
  plane: T.Group,
) {
  const eye = c.position,
    b = r.formation,
    l = r.local;
  c.up.set(0, 1, 0);
  focus.set(0, 0, 0);
  if (r.passTime !== null) return passCamera(r.passTime, eye, focus);
  let fov = 36,
    tilt = 0;
  const cockpit = r.view === "Cockpit";
  if (cockpit) {
    eye.set(0, 1.067, 3.45).applyQuaternion(plane.quaternion);
    focus
      .copy(eye)
      .add(
        V(0, r.instruments ? -0.74 : -0.104, 1).applyQuaternion(
          plane.quaternion,
        ),
      );
    c.up.applyQuaternion(plane.quaternion);
    fov = r.instruments ? 76 : 67;
  } else if (r.view === "Wing") {
    eye
      .set(10.7, r.act === 0 ? 1.45 : -2.72, -3.5)
      .applyQuaternion(plane.quaternion);
    focus.set(1.9, -0.23, 1.61).applyQuaternion(plane.quaternion);
    fov = 43;
  } else if (r.view === "Chase") {
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(-rad(r.pitch), rad(r.heading), 0, "YXZ"),
    );
    eye.set(0, 4.6, -25.8).applyQuaternion(q);
    focus.set(0, 0.92, 5.8).applyQuaternion(q);
    if (r.act === 2) tilt = -r.bank * 0.18;
    if (r.act === 5) {
      eye.multiplyScalar(1.9);
      focus.y = b < 5 ? 4 : 0;
    }
  } else if (r.act === 0) {
    if (!r.phase && l % 12 > 8.8) {
      const u = ss(l % 12, 8.8, 12);
      eye.set(5.8, 1.44, -10.8 + 4.15 * u);
      focus.set(1.38, 2.29, -6.18);
      fov = 21;
    } else if (!r.phase) {
      eye.set(19.5 + 2 * Math.sin(r.time * 0.33), 1.1, 19);
      focus.set(0, 0.6, 1.9);
      fov = 25;
    } else if (r.phase === 1) {
      eye.set(3.9, 1.3, 5 - 2.51 * r.canopy);
      focus.set(0, 1, 3.58);
      fov = 25;
    } else if (r.phase === 2 && l < 1.05) {
      eye.set(2.2, 0.46, -11.8);
      focus.set(0, 0.04, -7.6);
      fov = 29;
    } else {
      eye.set(-19.1, 1.23, 6 - 15 * ss(l, 1, 3.8));
      focus.set(0, 0.2, 1);
      fov = 27;
    }
  } else if (r.act === 5) {
    if (!r.phase) {
      eye.set(18, 4, 21);
      fov = 28;
    } else if (b < 5) {
      const u = b / 5;
      eye.set(
        30 + 4 * Math.sin(Math.PI * u),
        4 + 3 * Math.sin(Math.PI * u),
        18 - 34 * u,
      );
      focus.y = 4 + 1.73 * u;
      fov = 31 + 12 * ss(u, 0.58, 1);
    } else if (b < 8.35) {
      const u = (b - 5) / 3.35;
      eye.set(-12 + 29 * u, 11 - 14 * u, 38);
      focus.set(0, 2.42 - 2.5 * u, -3);
      tilt = 9 - 17 * u;
      fov = 39;
    } else if (b < 14) {
      const f = ss(b, 8.35, 14);
      eye.set(14 - 20 * f, -5.8, -46);
      focus.set(0, -0.88, -0.22);
      fov = 34;
      tilt = 4 - 7 * f;
    } else {
      const u = (b - 14) / 6;
      eye.set(3 + 8 * Math.sin(Math.PI * u), 6 + 16 * u, 40 + 64 * u * u);
      focus.set(0, -7 * u, -3.2);
      fov = 34 + 9 * u;
      tilt = -2.5 + 5 * u;
    }
  } else if (r.act === 3) {
    eye.set(26 * Math.cos(l * 0.48), 17, -22 + 12 * ss(l, 0, 5));
    fov = 52;
    tilt = -19 * ss(l, 0, 5);
  } else if (r.act === 2 && r.z > 846) {
    const u = ss(r.z, 846, 1050);
    eye.set(26 + 5 * Math.sin(u * Math.PI), 8, 25 - 50 * u);
    focus.set(-2.1, -1.6, 1);
    fov = 32;
  } else if (r.act === 2) {
    // Keep the camera inside the opening as the pilot crosses the arch.
    const near = 1 - ss(Math.abs(r.z - 674), 32, 108);
    eye.set(
      -19 * (1 - near),
      2 + 2 * near,
      lerp(18 * Math.cos(l * 0.46), -26, near),
    );
    fov = 34;
  } else {
    eye.set(12 * Math.cos(l * 0.78), 3.5 * Math.sin(l * 0.84), 23);
    fov = 34;
  }
  eye.y = Math.max(eye.y, 0.54 - r.y);
  return { start: -1, local: l, hide: false, fov, tilt, cockpit };
}
