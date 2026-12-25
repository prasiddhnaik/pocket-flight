import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { islands } from "./rocks";
import { water } from "./water";
import { V, hash } from "./coast";
import type { ShowShot } from "./timeline";
const { sin, cos, PI, exp } = Math;
const { lerp, smoothstep: ss, smootherstep: ease, degToRad: r } = T.MathUtils;
const zAxis = V(0, 0, 1),
  yAxis = V(0, 1, 0);
export const strand = () => {
  const geometry = new T.PlaneGeometry(2, 2),
    m = new T.InstancedMesh(
      geometry,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        vertexShader: `
   varying vec2 q;varying vec4 ink;varying float seed;
   void main(){q=position.xy;seed=instanceMatrix[1].x;ink=vec4(instanceColor,instanceMatrix[1].y);
    vec4 p=viewMatrix*vec4(instanceMatrix[3].xyz,1.);
    p.xy+=q*instanceMatrix[0].x;gl_Position=projectionMatrix*p;}`,
        fragmentShader: `
   varying vec2 q;varying vec4 ink;varying float seed;
   float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
   float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
   void main(){
    vec2 st=q*2.4+seed;
    float f=.48*n(st)+.28*n(st*2.23)+.16*n(st*4.51)+.08*n(st*9.9);
    float a=1.-smoothstep(.12,1.,length(q)+(f-.5)*.76);
    gl_FragColor=vec4(ink.rgb*(.67+.63*f+.16*q.y),ink.a*a);
   }`,
      }),
      3800,
    );
  m.count = 0;
  m.frustumCulled = false;
  m.renderOrder = 4;
  const mat = new T.Matrix4();
  function puff(
    p: T.Vector3,
    size: number,
    col: T.Color,
    a: number,
    seed: number,
  ) {
    mat.makeScale(size, a, 1).setPosition(p);
    mat.elements[4] = seed;
    m.setColorAt(m.count, col);
    m.setMatrixAt(m.count++, mat);
  }
  return {
    m,
    puff,
    end: () => {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    },
  };
};
export const ice = new T.Color(1.08, 1.26, 1.4),
  salt = new T.Color(1.41, 1.54, 1.6);
export const shades = [
  new T.Color(1.54, 1.32, 1.03),
  new T.Color(0.058, 0.33, 0.95),
  new T.Color(1.05, 0.095, 0.034),
];
const climbRoll = (u: number) => r(25 + 489 * ease(u, -0.04, 1.06));
const climbPitch = (u: number) => r(-20 - 61 * ss(u, 0, 0.81));
const climbQ = (u: number) =>
  new T.Quaternion().setFromEuler(
    new T.Euler(climbPitch(u), 0, climbRoll(u), "YXZ"),
  );
const waveX = (z: number) =>
  13.6 * sin((z - 674) / 69) * (0.47 + 0.53 * ss(Math.abs(z - 674), 10, 160));
const toZ = (dt: number) => 674 + (dt - 13.65) * 85;

export function formation(b: number, n: number) {
  const side = n === 1 ? -1 : 1;
  if (b < 5) {
    const f = ease(b, 2.8, 5.75);
    const y = n ? 7.95 + f * 4.6 : -0.51 * f;
    const p = V(
      n ? side * (1.7 + f * 13) : 0,
      y + 0.31 * sin(b * 1.7 + n),
      n ? 1.2 * sin(b * 0.86) - f * 6 : 0,
    );
    const bank = n ? 180 + side * 135 * f : 4 * sin(b * 1.8);
    return {
      p,
      q: new T.Quaternion().setFromEuler(
        new T.Euler(n ? -0.05 * f : 0.021, 0, r(bank)),
      ),
    };
  }
  if (b < 14) {
    const f = ease(b, 5.1, 9.9),
      roll = ease(b, 5.15, 8.95);
    const p = n
      ? V(
          side * lerp(18, 12.6, f),
          lerp(7, -1.7, f) + 0.51 * sin(b * 1.6 + n),
          lerp(-17, -9, f),
        )
      : V(0, 0.8 * sin(b), 0);
    const bank = n
      ? side * (lerp(-44, 0, roll) + 360 * (1 - roll))
      : 11 * sin((b - 5) * 1.36) * (1 - f);
    const q = new T.Quaternion().setFromEuler(
      new T.Euler(-0.05 - 0.143 * ss(b, 9, 14), 0, r(bank), "YXZ"),
    );
    return { p, q };
  }
  const dt = Math.max(0, b - 14),
    v = Math.max(0, dt - 1.1);
  const theta = 0.227 * v,
    dive = 0.11 * v;
  const p = n
    ? V(
        side * (12.7 + 83 * (1 - cos(theta))),
        -1.9 - 48 * (1 - cos(dive * 1.5)),
        -9 + 83 * (sin(theta) - theta),
      )
    : V(0, (5.8 * v * v) / (2.8 + v), 0);
  const bank = n
    ? side * (79 * ss(dt, 0.57, 2.38) + 19 * sin(v * 1.7))
    : 360 * ease(dt, 1.7, 5.46);
  return {
    p,
    q: new T.Quaternion().setFromEuler(
      new T.Euler(
        n ? 0.21 * sin(v * 0.48) : -0.16 - 0.29 * ss(dt, 1.2, 4.2),
        n ? theta * side : 0,
        r(bank),
        "YXZ",
      ),
    ),
  };
}
export function wingman(original: T.Group) {
  // Separate skinned poses. Reuse the lead aircraft's geometry and textures.
  const jet = clone(original) as T.Group;
  jet.traverse((o) => {
    if (o.userData.asset_id || o.userData.control?.includes(" / "))
      o.visible = false;
    if (o instanceof T.Mesh) {
      o.castShadow = false;
      o.frustumCulled = false;
    }
  });
  const glow = new T.Mesh(
    new T.CircleGeometry(0.47, 32),
    new T.MeshBasicMaterial({
      color: new T.Color(2.6, 0.67, 0.18),
      side: T.DoubleSide,
    }),
  );
  glow.position.set(0, -0.028, -8.14);
  jet.add(glow);
  return jet;
}
export function airshow(s: T.Scene, plane: T.Group, original: T.Group) {
  const coast = islands(),
    sea = water(),
    smoke = strand();
  s.add(coast, sea.mesh, smoke.m);
  const partners: T.Group[] = [];
  const setPartner = (j: number) => {
    if (partners[j]) return partners[j];
    const jet = wingman(original);
    s.add(jet);
    partners.push(jet);
    return jet;
  };
  function hide() {
    for (const o of partners) o.visible = false;
    coast.visible = sea.mesh.visible = smoke.m.visible = false;
  }
  function stage(
    shot: ShowShot,
    camera: T.PerspectiveCamera,
    focus: T.Vector3,
  ) {
    const { local: l, block: b, u, name, evening } = shot;
    const f = ss(u, 0, 1),
      eye = camera.position;
    const marine = b >= 4 && b < 19 && !evening;
    let bank = 0,
      fov = 27,
      alt = 750,
      travel = b * 144,
      x = 0,
      mist = 0,
      exposure = 0.73,
      eclipse = 0,
      roll = 0,
      pitch = 0,
      yaw = 0,
      spray = 0;
    focus.set(0, 0.25, 0.12);
    eye.set(14, 2, 14);
    smoke.m.count = 0;
    if (name === "Cloud break") {
      eye.set(8 - 15 * u, 4.6 - 6 * u, 24.2 - 2 * u);
      fov = 34.4;
      roll = 27 + 360 * ease(u, 0.025, 0.845) - 36 * ss(u, 0.68, 1);
      pitch = 12 - 14 * f;
      bank = -12 + 18 * u;
      mist =
        0.89 * exp(-((l - 0.38) ** 2) / 0.18) +
        0.57 * exp(-((l - 3.63) ** 2) / 0.134);
      alt = 955 - 357 * u;
    } else if (marine) {
      travel = toZ(b);
      x = waveX(travel);
      alt = 19 + 3 * sin(b * 1.78);
      yaw = T.MathUtils.radToDeg(
        Math.atan2(waveX(travel + 1) - waveX(travel - 1), 2),
      );
      roll = 3.81 * x;
      pitch = -0.8;
      if (name === "Sea spray") {
        alt = 5.3 + 3.7 * (1 - f) + 4.5 * ss(u, 0.73, 1);
        spray = ss(l, 0, 0.72) * (1 - ss(u, 0.77, 1));
        x = roll = yaw = 0;
        pitch = -1.2 - 4.2 * ss(u, 0.74, 1);
        roll = 6 * sin(l * 1.61);
        eye.set(-18.7 - 2 * u, 3.9 - 3.7 * sin(PI * u), 17 - 29.4 * u);
        focus.y = -0.64;
        fov = 30.2;
        bank = 2 * cos(l);
      } else if (name === "The needles") {
        eye.set(2 * cos(1.28 * l), 4.3, -26.1);
        focus.set(0, 1.04, 4.9);
        bank = -roll * 0.27;
        fov = 32.7 - 1.8 * u;
        alt = 15.2 + 4 * sin(PI * u);
      } else if (name === "Through the arch") {
        alt = 15.2 + 1.8 * sin(l * 1.7);
        pitch = -2 * ss(l, 1.6, 2.5);
        roll *= 0.66;
        fov = 67;
      } else {
        x = 0;
        alt = 48.5 + 3.6 * l;
        roll = -23 + 32 * f;
        pitch = -6.8;
        yaw = 0;
        travel = 980 + (l - 2.08) * 54;
        eye.set(24 + 6 * sin(u * PI), 7 - 4 * u, 24 - 48 * u);
        focus.set(-1.74, -1.39, 1.03);
        fov = 26.3;
        bank = 3 - 8 * f;
      }
      coast.visible = true;
      coast.position.set(-x, -alt, -travel);
      sea.mesh.visible = true;
      sea.update(alt, travel, x, spray);
      if (spray > 0.005)
        for (const side of [-1, 1])
          for (let k = 0; k < 265; k++) {
            const a = (k + ((l * 140) % 1)) / 265,
              d = 4 + a * 50;
            const pos = V(
              side * d * 0.255 + (hash(k + 6) - 0.5) * a * 5,
              -alt + (1 + hash(k + 17)) * sin(PI * a) * 1.14,
              -d,
            );
            smoke.puff(
              pos,
              0.82 + 2.68 * a,
              salt,
              spray * 0.066 * sin(PI * a),
              k * 0.74 - l,
            );
          }
    } else if (name === "Vertical spiral") {
      alt = 560 + 490 * f;
      pitch = T.MathUtils.radToDeg(climbPitch(u));
      roll = T.MathUtils.radToDeg(climbRoll(u));
      eye.set(22 * cos(2.77 * u), 9 + 15 * u, -20.9 + 17 * u);
      focus.y = 0.15;
      bank = -21 * f;
      fov = 47.2;
      const center = V();
      for (let j = 0; j < 370; j++) {
        const q = climbQ(u - j / 940);
        for (const side of [-1, 1]) {
          const p = V(side * 5.8, 0.03, -3.6)
            .applyQuaternion(q)
            .add(center);
          smoke.puff(
            p,
            0.195 + 0.0027 * j,
            ice,
            0.36 * ss(j, 0, 15) * (1 - ss(j, 110, 365)),
            j * 0.015 - l,
          );
        }
        center.addScaledVector(zAxis.clone().applyQuaternion(q), -0.199);
      }
    } else if (name === "Inverted horizon") {
      roll = 180 + 3 * sin(l * 3) + 180 * ease(u, 0.18, 0.86);
      pitch = 4.6 * sin(u * PI);
      fov = 70 - 7 * f;
      alt = 940;
    } else if (evening) {
      for (let j = 0; j < 3; j++) {
        if (b < 5 && j === 2) continue;
        const m = j ? setPartner(j - 1) : plane;
        const state = formation(b, j);
        m.visible = true;
        m.position.copy(state.p);
        m.quaternion.copy(state.q);
        if (b > 8.35)
          for (let k = 0; k < 614; k++) {
            const ago = k * 0.0068,
              then = b - ago;
            if (then < 8.35) break;
            const old = formation(then, j);
            const p = V(0, -0.04, -8.38).applyQuaternion(old.q).add(old.p);
            p.z -= ago * (b < 14 ? 27 : 21);
            p.y += 0.142 * ago * sin(p.z * 0.15 + j + ago);
            smoke.puff(
              p,
              0.38 + 0.54 * ago,
              shades[j],
              0.28 * ss(then, 8.35, 9.27) * (1 - ss(ago, 2.1, 4.1)),
              k * 0.027 - b * 0.9,
            );
          }
      }
      if (name === "The mirror") {
        eye.set(28.5 + 5 * sin(PI * u), 3.88 + 3.61 * sin(PI * u), 18 - 34 * u);
        focus.set(0, 4.01 + 1.73 * f, 0);
        fov = 27.2 + 12 * ss(u, 0.58, 1);
        bank = -2 + 5 * u;
      } else if (name === "Joining flight") {
        eye.set(-12 + 29 * u, 11 - 14 * u, 36);
        focus.set(0, 2.42 - 2.5 * f, -3);
        fov = 35.5;
        bank = 9 - 17 * u;
      } else if (name === "Totality") {
        eye.set(14 - 20 * f, -5.8, -46);
        focus.set(0, -0.88, -0.22);
        fov = 34;
        bank = 4 - 7 * f;
        eclipse = 0.54 + 0.46 * ss(u, 0, 0.44);
      } else {
        eye.set(3 + 8 * sin(PI * u), 6 + 16 * u, 38 + 47 * f);
        focus.set(0, 1.1 + 4 * f, -3.2);
        fov = 31 + 8 * f;
        bank = -2.5 + 5 * u;
        eclipse = 0.8 * (1 - ss(u, 0, 0.4));
      }
    }
    if (!evening) plane.rotation.set(r(pitch), r(yaw), r(roll), "YXZ");
    const cockpit = name === "Through the arch" || name === "Inverted horizon";
    if (cockpit) {
      eye.set(0, 1.067, 3.45).applyQuaternion(plane.quaternion);
      focus
        .copy(eye)
        .add(
          V(0.06 * sin(l * 1.8), -0.104, 1).applyQuaternion(plane.quaternion),
        );
      camera.up.copy(yAxis).applyQuaternion(plane.quaternion);
      exposure = 0.86;
    }
    smoke.end();
    return { alt, travel, mist, marine, eclipse, bank, fov, cockpit, exposure };
  }
  // Reuse the actual rock meshes and sampled plume centres in the Blender timeline.
  function landscape() {
    const geometry: T.BufferGeometry[] = [];
    const pieces: { mesh: number; world: number[]; color: number[] }[] = [];
    coast.updateMatrixWorld();
    coast.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (!geometry.includes(o.geometry)) geometry.push(o.geometry);
      pieces.push({
        mesh: geometry.indexOf(o.geometry),
        world: o.matrixWorld.toArray(),
        color: o.material.color?.toArray() ?? [0.16, 0.22, 0.175],
      });
    });
    return {
      pieces,
      geometry: geometry.map((g) => ({
        points: Array.from(g.attributes.position.array).map(
          (x) => +x.toFixed(6),
        ),
        faces: Array.from(g.index!.array),
      })),
    };
  }
  function trails() {
    if (!smoke.m.visible || coast.visible) return null;
    const formation = partners[0]?.visible;
    const paths = formation ? 3 : 2;
    const count = smoke.m.count / paths;
    return Array.from({ length: paths }, (_, i) =>
      Array.from({ length: 30 }, (_, j) => {
        const sample = Math.round(((count - 1) * j) / 29);
        const idx = formation ? count * i + sample : sample * paths + i;
        const buffer = smoke.m.instanceMatrix.array;
        return [12, 13, 14].map((k) => +buffer[idx * 16 + k].toFixed(4));
      }),
    );
  }
  return { hide, stage, partners, coast, landscape, trails };
}
