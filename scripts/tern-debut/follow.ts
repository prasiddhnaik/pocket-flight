import * as T from "three";
import shots from "../../src/aircraft/tern/shots.json";
import passes from "./passes.json";
import { hash, V } from "./coast";
import { fps } from "./cuts";

const { sin, cos } = Math;
const { clamp, smoothstep, smootherstep } = T.MathUtils;
const forward = V(0, 0, 1);
const axis = V(1, 0, 0);
const pivot = V(0, 0, 47);
function centerOf(wave: number, i: number) {
  const k = wave * 8 + i,
    seed = k * 735 + 341;
  let x = ((i % 4) - 1.5) * 10.22 + hash(seed) * 3 - 1.5,
    y = (i < 4 ? -3.7 : 3.94) + hash(seed + 4) * 2 - 1;
  if (wave === 0) {
    x += i < 4 ? 1.9 : -1.9;
    y += 1.33 * sin(k * 2.1);
  }
  if (wave === 1) {
    x = (i - 3.5) * 4.87;
    y = 3 * sin(i * 1.5) + 1;
  }
  if (wave === 2) {
    x += i < 4 ? -2 : 1;
    y += sin(i + 1) * 2.2;
  }
  if (wave === 3) {
    x = (i - 3.5) * 4.8;
    y = cos(i * 2.45) * 4.4;
  }
  const point = V(x, y, 44 + hash(seed + 1) * 9);
  if (wave === 1) point.z += sin(i * 4.31) * 5.1;
  if (wave === 2) point.sub(pivot).applyAxisAngle(axis, 0.79).add(pivot);
  return point;
}
export const formations = passes.map(({ lead, contact }, wave) => {
  const centers = Array.from({ length: 8 }, (_, i) => centerOf(wave, i));
  const origin = centers[lead];
  // One editorial beat at the point of contact, followed by the outward collapse.
  return centers.map((center, i) => ({
    center,
    primary: i === lead,
    beat: (contact + Math.round(center.distanceTo(origin) * 0.77)) / fps,
  }));
});

// A second camera follows the same painted prop seen in the underwing take.
// The close-up and the wide framing share one path all the way into the flash.
export function followShot(
  scene: T.Scene,
  nodes: Map<string, T.Object3D>,
  noise: T.Data3DTexture,
) {
  const props = shots.cues.map(({ id }, wave) => {
    const original = [...nodes.values()].find(
      (n) => n.userData.asset_id === id,
    )!;
    const prop = original.clone();
    for (const child of [...prop.children])
      if (child.userData.control) prop.remove(child);
    prop.name = "Follow • " + id;
    prop.position.set(0, 0, 0);
    prop.quaternion.identity();
    prop.scale.setScalar(1);
    const bounds = new T.Box3().setFromObject(prop, true);
    const side = wave % 2 ? -1 : 1;
    const roll = wave === 2 ? 0.79 : 0;
    const base = V(-side * 16, [-4, 5, 3, -3][wave], -9)
      .sub(pivot)
      .applyAxisAngle(axis, roll)
      .add(pivot);
    const finish = formations[wave][passes[wave].lead].center;
    const bend = V(side * 2.7, [2, -3, -2, 4][wave], 0).applyAxisAngle(
      axis,
      roll,
    );
    const path = new T.QuadraticBezierCurve3(
      base,
      base.clone().lerp(finish, 0.43).add(bend),
      finish,
    );
    const length = path.getLength();
    const aim = (u: number) => path.getTangent(clamp(u, 0, 1));
    const at = (u: number) => {
      if (u < 0) return base.clone().addScaledVector(aim(0), u * length * 0.84);
      return path.getPoint(Math.min(u, 1));
    };
    const root = new T.Group();
    scene.add(root);
    root.add(prop);
    return {
      root,
      prop,
      id,
      side,
      roll,
      at,
      aim,
      front: bounds.max.z,
      back: bounds.min.z,
      length,
    };
  });
  const motor = new T.Group();
  scene.add(motor);
  const flame = new T.Mesh(
    new T.CylinderGeometry(0.089, 0.124, 1, 32, 1, true),
    new T.ShaderMaterial({
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: `
   varying vec3 normalEye,ray; varying float v;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    ray=-p.xyz; normalEye=normalMatrix*normal;v=uv.y;gl_Position=projectionMatrix*p;
   }`,
      fragmentShader: `
   varying vec3 normalEye,ray; varying float v;uniform float time;
   void main(){
     float a=max(0.,dot(normalize(ray),normalize(normalEye)));
     float glow=pow(a,2.)*pow(max(v,0.),1.8)*(.89+.11*sin(v*33.+time*55.));
     gl_FragColor=vec4(mix(vec3(4.2,.6,.07),vec3(14.,7.4,2.1),v)*glow,1.);
   }`,
    }),
  );
  flame.renderOrder = 3;
  flame.rotation.x = Math.PI * 0.5;
  motor.add(flame);
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = glowCanvas.height = 128;
  const ctx = glowCanvas.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#ffffffff");
  g.addColorStop(0.16, "#ffb454cc");
  g.addColorStop(0.44, "#ff654424");
  g.addColorStop(1, "#ff3d1200");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glow.material.map = new T.CanvasTexture(glowCanvas);
  glow.material.color.setRGB(3.2, 1.4, 0.67);
  glow.position.z = -0.26;
  glow.renderOrder = 4;
  motor.add(glow);
  // Soft overlapping billows stay in the space already crossed by the prop.
  const wake = new T.InstancedMesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms: {
        noise: { value: noise },
        time: { value: 0 },
        fade: { value: 1 },
      },
      vertexShader: `
     varying vec2 p;varying vec3 seed;
     void main(){
       p=position.xy;seed=instanceMatrix[3].xyz;
       vec4 center=viewMatrix*vec4(seed,1.);
       center.xy+=p*instanceMatrix[0].x;
       gl_Position=projectionMatrix*center;
     }`,
      fragmentShader: `
     varying vec2 p;varying vec3 seed;
     uniform highp sampler3D noise;uniform float time,fade;
     void main(){
       vec3 uvw=seed*.076+vec3(p*.034,time*.016);
       float f=texture(noise,uvw).r*.54+texture(noise,uvw*2.3).r*.32+texture(noise,uvw*5.7).r*.14;
       float density=1.-smoothstep(.0,.85,length(p)-.76*(f-.45));
       vec3 col=mix(vec3(.36,.43,.56),vec3(1.38,1.32,1.24),f+.14*p.y);
       gl_FragColor=vec4(col,density*.38*fade);
     }`,
    }),
    630,
  );
  wake.frustumCulled = false;
  scene.add(wake);
  const matrix = new T.Matrix4();
  function update(wave: number, t: number, eye: T.Vector3, look: T.Vector3) {
    for (const p of props) p.root.visible = false;
    wake.visible = motor.visible = false;
    if (wave < 0) return;
    const { root, prop, side, roll, at, aim, front, back, length } =
      props[wave];
    const { contact, follow } = passes[wave];
    const age = t - contact / fps;
    const u = clamp((t * fps - follow) / (contact - follow), 0, 1);
    const v = 0.41 * u + 0.59 * u * u;
    const direction = aim(v);
    root.visible = motor.visible = age < 0;
    root.position.copy(at(v)).addScaledVector(direction, -front);
    root.quaternion.setFromUnitVectors(forward, direction);
    root.rotateZ(side * (0.19 + u * 0.65));
    prop.scale.setScalar(1);
    motor.position.copy(root.position).addScaledVector(direction, back);
    motor.quaternion.copy(root.quaternion);
    flame.material.uniforms.time.value = t;
    flame.scale.y = 1.16 + 0.08 * sin(t * 154);
    flame.position.z = -0.5 * flame.scale.y;
    glow.scale.setScalar(1.13 + 0.08 * sin(t * 135));
    const pull = smootherstep(u, 0.19, 0.92);
    const boom = V(
      side * 2.92,
      [-0.81, 1.23, 1.65, -0.92][wave],
      -3.75,
    ).applyAxisAngle(axis, roll);
    const close = root.position.clone().addScaledVector(boom, 1.07 + u * 1.41);
    eye.lerp(close, 1 - pull);
    const track = root.position
      .clone()
      .addScaledVector(direction, 0.61 * (1 - u));
    // Blend viewing directions so different focal distances cannot push the prop off frame.
    const wide = look.clone().sub(eye).setLength(track.distanceTo(eye));
    look.copy(track).lerp(wide.add(eye), smootherstep(u, 0.53, 0.99));
    if (age > 0.98) return;
    wake.visible = true;
    wake.count = 0;
    wake.material.uniforms.time.value = t;
    wake.material.uniforms.fade.value = 1 - smoothstep(age, 0.035, 0.98);
    for (let j = 0; j < 630; j++) {
      const station = (j - 108) / 518;
      const gap = (v - station) * length - front + back;
      if (gap < 0.53) break;
      const pos = at(station),
        drift = smoothstep(gap, 0, 28);
      const r =
        (0.169 + drift * 0.54 + Math.max(age, 0) * 0.58) *
        (0.93 + 0.33 * hash(j + 40));
      pos.x += drift * 0.14 * sin(j * 0.33 + t);
      pos.y +=
        drift * (0.25 * sin(j * 0.22 + t * 0.67) + 0.35) +
        Math.max(age, 0) * 0.48;
      wake.setMatrixAt(
        wake.count++,
        matrix.makeScale(r, r, r).setPosition(pos),
      );
    }
    wake.instanceMatrix.needsUpdate = true;
  }
  return {
    update,
    pose: () =>
      props.map(({ root }) =>
        root.visible
          ? [...root.position.toArray(), ...root.quaternion.toArray()]
          : null,
      ),
  };
}
