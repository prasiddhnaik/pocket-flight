import * as T from "three";
import { V, hash } from "../../../scripts/tern-debut/coast";
import {
  formation,
  ice,
  salt,
  shades,
  strand,
  wingman,
} from "../../../scripts/tern-debut/airshow";
import type { Routine } from "./routine";

const { smoothstep: ss } = T.MathUtils;
type Sample = { pos: T.Vector3; time: number };
// Retain actual paths so changes of heading, pitch and roll leave curved trails.
export function flightTeam(scene: T.Scene, lead: T.Group, original: T.Group) {
  const partners: T.Group[] = [];
  const smoke = strand();
  scene.add(smoke.m);
  const paths: Sample[][] = Array.from({ length: 5 }, () => []);
  let revision = -1;
  function trace(
    id: number,
    at: T.Vector3 | null,
    here: T.Vector3,
    time: number,
  ) {
    const path = paths[id],
      vapor = id > 2,
      lifetime = vapor ? 0.73 : 2.9;
    while (path.length && path[0].time < time - lifetime) path.shift();
    if (at) {
      const last = path[path.length - 1];
      if (!last || time - last.time > 0.005)
        path.push({ pos: at.add(here), time });
    }
    for (let i = path.length - 1; i >= 1; i--) {
      const a = path[i],
        b = path[i - 1];
      if (a.time - b.time > 0.14) continue;
      const count = Math.min(
        32,
        Math.ceil(a.pos.distanceTo(b.pos) / (vapor ? 0.24 : 0.55)),
      );
      for (
        let j = 0;
        j < count && smoke.m.count < smoke.m.instanceMatrix.count;
        j++
      ) {
        const f = j / count,
          age = time - T.MathUtils.lerp(a.time, b.time, f);
        const pos = a.pos.clone().lerp(b.pos, f).sub(here);
        pos.y += 0.14 * age * Math.sin(pos.z * 0.15 + id + age);
        smoke.puff(
          pos,
          vapor ? 0.2 + age * 1.5 : 0.46 + age * 0.91,
          vapor ? ice : shades[id],
          0.43 * (1 - ss(age, lifetime * 0.46, lifetime)),
          age * 4 - time,
        );
      }
    }
  }
  return (r: Routine, spray: number) => {
    if (revision !== r.revision) {
      revision = r.revision;
      for (const p of paths) p.length = 0;
    }
    smoke.m.count = 0;
    for (const p of partners) p.visible = false;
    const b = r.formation,
      here = V(r.x, r.y, r.z);
    if (r.act === 5 && r.phase) {
      const base = formation(b, 0);
      const course = new T.Quaternion().setFromEuler(
        new T.Euler(
          b < 14 ? -T.MathUtils.degToRad(r.pitch) : 0,
          T.MathUtils.degToRad(r.heading),
          0,
          "YXZ",
        ),
      );
      for (let n = 1; n <= (b < 5 ? 1 : 2); n++) {
        if (!partners[n - 1]) {
          const jet = wingman(original);
          jet.traverse((o) => {
            if (o.name === "Crew_mesh") o.visible = true;
          });
          partners.push(jet);
          scene.add(jet);
        }
        const jet = partners[n - 1],
          pose = formation(b, n);
        jet.visible = true;
        jet.position.copy(pose.p).sub(base.p).applyQuaternion(course);
        if (b < 1.3) jet.position.y += 13 * (1 - ss(b, 0, 1.3));
        jet.quaternion.copy(course).multiply(pose.q);
      }
    }
    for (let i = 0; i < 3; i++) {
      const jet = i === 0 ? lead : partners[i - 1];
      const nozzle =
        r.smoke && jet?.visible && r.passTime === null
          ? V(0, -0.04, -8.38).applyQuaternion(jet.quaternion).add(jet.position)
          : null;
      trace(i, nozzle, here, r.time);
    }
    for (const side of [-1, 1]) {
      const tip =
        r.act === 3 || r.act === 1
          ? V(side * 5.8, 0.03, -3.6).applyQuaternion(lead.quaternion)
          : null;
      trace(side === 1 ? 3 : 4, tip, here, r.time);
      if (spray > 0)
        for (let k = 0; k < 120; k++) {
          const a = (k + ((r.time * 90) % 1)) / 120,
            d = 4 + a * 50;
          smoke.puff(
            V(
              side * d * 0.255 + (hash(k + 6) - 0.5) * a * 5,
              -r.y + (1 + hash(k + 17)) * Math.sin(Math.PI * a) * 1.14,
              -d,
            ),
            0.82 + 2.68 * a,
            salt,
            spray * 0.16 * Math.sin(Math.PI * a),
            k * 0.74 - r.time,
          );
        }
    }
    smoke.end();
    smoke.m.visible = smoke.m.visible && r.passTime === null;
  };
}
