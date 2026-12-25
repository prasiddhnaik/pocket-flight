import * as T from "three";
import { hash, V } from "./coast";
import { followShot, formations } from "./follow";
import { follows, releases } from "./cuts";
const { sin, cos, exp, pow, PI } = Math,
  { clamp, smoothstep } = T.MathUtils;
const ember = new T.MeshBasicMaterial({ color: new T.Color(6, 1.67, 0.28) });
const alloy = new T.MeshStandardMaterial({
  color: 0x29333c,
  metalness: 0.55,
  roughness: 0.38,
});
const orange = new T.MeshStandardMaterial({ color: 0xff5620, roughness: 0.32 });
const silver = new T.MeshStandardMaterial({
  color: 0xc6cbd4,
  roughness: 0.5,
  metalness: 0.18,
});
const nav = new T.MeshBasicMaterial({ color: new T.Color(3, 0.07, 0.018) });
const grain = (() => {
  const data = new Uint8Array(64 ** 3);
  for (let j = 0; j < data.length; j++) data[j] = hash(j + 141) * 256;
  const map = new T.Data3DTexture(data, 64, 64, 64);
  map.format = T.RedFormat;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.wrapS = map.wrapT = map.wrapR = T.RepeatWrapping;
  map.needsUpdate = true;
  return map;
})();
const fireball = `
uniform highp sampler3D grain;
uniform float age,seed; varying vec2 pos;
float fb(vec3 p){
 p*=.038;
 return texture(grain,p).r*.51+texture(grain,p*2.07).r*.263+texture(grain,p*4.51).r*.14+texture(grain,p*8.9).r*.074+texture(grain,p*18.4).r*.041;
}
void main(){
 float f=length(pos);
 if(f>1.)discard;
 vec4 c=vec4(0.);
 float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 float flame=exp(-age*2.25);
 for(int i=0;i<28;i++){
  vec3 p=vec3(pos,1.-(float(i)+jitter)*.072);
  float d=length(p);
  if(d>.99)continue;
  vec3 scroll=vec3(seed,.32*age,.28*age);
  vec3 q=p*1.4-scroll;
  q+=.34*vec3(fb(q+2.),fb(q+6.),fb(q+8.));
  float k=fb(q),rho=.57-d+(k-.51)*1.26;
  if(rho<0.)continue;
  float cover=1.-exp(-rho*3.95);
  float heat=clamp((k-.38)*2.6+flame*1.3-d*.54-age*.42,0.,1.);
  float shade=clamp(.32+.52*(k-fb(q+vec3(-.13,.2,.11)))*5.+.34*p.y,.06,.94);
  vec3 soot=(vec3(.034,.038,.046)+shade*shade*vec3(.245,.215,.20))*(.85+.84*age);
  vec3 radiance=vec3(5.6,.84,.054)*pow(heat,3.)+vec3(2.2,4.5,2.4)*pow(heat,12.);
  vec3 col=soot+radiance+vec3(.55,.15,.03)*flame*flame;
  c.rgb+=(1.-c.a)*col*cover;
  c.a+=(1.-c.a)*cover;
  if(c.a>.99)break;
 }
 float flash=pow(max(0.,1.-f),3.)*exp(-age*11.);
 gl_FragColor=vec4(c.rgb/max(.001,c.a)+flash*vec3(18.,10.,3.),c.a*(1.-smoothstep(1.64,3.15,age)));
}`;
const facing = `varying vec2 pos;void main(){pos=uv*2.-1.;vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);mv.xy+=position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));gl_Position=projectionMatrix*mv;}`;
const square = new T.PlaneGeometry(2, 2);
function burst(seed: number) {
  return new T.Mesh(
    square,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        age: { value: 0 },
        grain: { value: grain },
        seed: { value: seed * 2.118 },
      },
      vertexShader: facing,
      fragmentShader: fireball,
    }),
  );
}
function glare(tint: T.Color) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { tint: { value: tint }, strength: { value: 1 } },
    vertexShader: facing,
    fragmentShader: `
 varying vec2 pos;uniform vec3 tint;uniform float strength;
 void main(){
 float r=length(pos);float y=abs(pos.y);float b=pow(max(1.-r,0.),5.)+ .144*exp(-y*45.)*pow(max(0.,1.-abs(pos.x)),2.);
 gl_FragColor=vec4(tint*strength*b,1.);
 }`,
  });
  const obj = new T.Mesh(square, mat);
  obj.renderOrder = 10;
  return obj;
}
// A reusable, original swept-wing exhibition drone. Each instance is a single hierarchy.
function dart() {
  const root = new T.Group();
  function mesh(
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const obj = new T.Mesh(g, m);
    obj.position.set(x, y, z);
    root.add(obj);
    return obj;
  }
  const body = mesh(new T.SphereGeometry(1, 20, 14), silver, 0, 0, 0.22);
  body.scale.set(0.49, 0.34, 2.32);
  mesh(new T.SphereGeometry(1, 16, 10), alloy, 0, 0.24, 0.65).scale.set(
    0.33,
    0.16,
    0.82,
  );
  mesh(
    new T.CylinderGeometry(0.23, 0.425, 1.32, 20),
    alloy,
    0,
    0,
    -1.42,
  ).rotation.x = -PI * 0.5;
  mesh(
    new T.CylinderGeometry(0.155, 0.18, 0.15, 16),
    ember,
    0,
    0,
    -2.06,
  ).rotation.x = -PI * 0.5;
  function panel(a: number, b: number, mat: T.Material, side: number) {
    const vs = [],
      indices = [];
    for (const j of [a, b]) {
      const x = j * 3.31 * side,
        z1 = 1.77 - 3.29 * j,
        z2 = -1.2 - 0.89 * j;
      const w = 0.133 - j * 0.101;
      vs.push(
        x,
        0,
        z1,
        x,
        w,
        (z1 + z2) * 0.5,
        x,
        0,
        z2,
        x,
        -w,
        (z1 + z2) * 0.5,
      );
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      indices.push(i, j, i + 4, i + 4, j, j + 4);
    }
    indices.push(0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7);
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vs, 3));
    geo.setIndex(side === 1 ? indices.reverse() : indices);
    geo.computeVertexNormals();
    mesh(geo, mat, 0, 0, 0);
  }
  for (const side of [-1, 1]) {
    panel(0.035, 0.64, silver, side);
    panel(0.64, 0.7, alloy, side);
    panel(0.7, 0.76, silver, side);
    panel(0.76, 1, orange, side);
    const fin = mesh(
      new T.BoxGeometry(0.086, 0.91, 0.89),
      alloy,
      1.56 * side,
      0.35,
      -1.5,
    );
    fin.rotation.set(-0.5, 0, -side * 0.49);
    const cap = mesh(
      new T.BoxGeometry(0.095, 0.18, 0.91),
      orange,
      1.77 * side,
      0.785,
      -1.75,
    );
    cap.rotation.copy(fin.rotation);
    mesh(new T.SphereGeometry(0.065, 8, 5), nav, 3.27 * side, 0, -1.66);
  }
  return root;
}
const dummy = new T.Object3D();
function insert(
  list: T.InstancedMesh,
  p: T.Vector3,
  dir: T.Vector3,
  w: number,
  len: number,
) {
  dummy.position.copy(p);
  dummy.quaternion.setFromUnitVectors(V(0, 0, 1), dir.clone().normalize());
  dummy.scale.set(w, w, len);
  dummy.updateMatrix();
  list.setMatrixAt(list.count++, dummy.matrix);
}
export function sequenceEffects(
  s: T.Scene,
  plane: T.Group,
  nodes: Map<string, T.Object3D>,
) {
  const exhaust = new T.Group();
  plane.add(exhaust);
  exhaust.position.set(0, -0.028, -8.08);
  const engineGlow = glare(new T.Color(4.4, 1.37, 0.35));
  exhaust.add(engineGlow);
  const disc = new T.Mesh(
    new T.CircleGeometry(0.568, 64),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { power: { value: 0 }, t: { value: 0 } },
      vertexShader: `varying vec2 a;void main(){a=position.xy/.568;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 a;uniform float power,t;void main(){float r=length(a);float v=atan(a.y,a.x);
  float flame=pow(1.-r*.8,2.)+.19*pow(.5+.5*sin(v*21.+sin(r*31.+t*61.)),4.)+.42*exp(-abs(r-.69)*16.);
  gl_FragColor=vec4(vec3(5.4,1.14,.22)*flame*power+vec3(2.3,2.,1.)*flame*pow(power,4.),power*smoothstep(.0,.24,1.-r));}`,
    }),
  );
  disc.position.z = 0.29;
  exhaust.add(disc);
  const plume = new T.Mesh(
    new T.CylinderGeometry(0.58, 0.16, 1, 48, 20, true),
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: disc.material.uniforms,
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float t,power;varying vec2 q;void main(){float v=q.y;
 float ripple=sin(v*39.+sin(q.x*6.283*8.+t*32.)*.5);
 gl_FragColor=vec4(mix(vec3(.255,.258,1.),vec3(1.12,.4,.08),v)*pow(v,2.)*(.36+.24*ripple)*power,1.);}`,
    }),
  );
  plume.rotation.x = PI * 0.5;
  exhaust.add(plume);
  const hot = new T.PointLight(0xff6e25, 1, 5);
  hot.position.z = -0.49;
  exhaust.add(hot);
  const template = dart();
  const drones = Array.from({ length: 32 }, (_, j) => {
    const m = template.clone();
    m.name = "Kite " + (j + 1);
    s.add(m);
    return m;
  });
  const explosions = Array.from({ length: 8 }, (_, i) => {
    const bubble = burst(3 + i);
    const glow = glare(new T.Color(10, 4.7, 1.4));
    const puff = burst(33 + i);
    s.add(bubble, glow, puff);
    return { bubble, glow, puff };
  });
  const sparkList = new T.InstancedMesh(new T.BoxGeometry(), ember, 1300);
  const pieces = new T.InstancedMesh(
    new T.TetrahedronGeometry(0.72),
    alloy,
    560,
  );
  const flight = followShot(s, nodes, grain);
  const all = [sparkList, pieces];
  for (const o of all) {
    o.frustumCulled = false;
    s.add(o);
  }
  const trailLight = new T.PointLight(0xff8836, 0, 6.5);
  plane.add(trailLight);
  function update(
    t: number,
    start: number,
    l: number,
    power: number,
    eye: T.Vector3,
    focus: T.Vector3,
  ) {
    const jolt = releases.reduce(
      (sum, at) =>
        sum + (t > at + 0.52 ? 0.031 * exp(-(t - at - 0.52) * 5) : 0),
      0,
    );
    const kick = power * (1 + 0.04 * sin(113 * t) + 0.025 * sin(81 * t));
    const aft = smoothstep(-eye.z, 5, 10);
    engineGlow.scale.setScalar(2.76 + kick * 0.51);
    engineGlow.material.uniforms.strength.value = kick * 0.49 * aft;
    engineGlow.position.z = -0.05;
    disc.material.uniforms.power.value = kick;
    disc.material.uniforms.t.value = t;
    plume.scale.y = kick * 3.1;
    plume.position.z = 0.17 - plume.scale.y * 0.5;
    hot.intensity = kick * 3.25;
    trailLight.intensity = 0;
    const keys = ["SBL-01", "RME-02", "RME-01", "SBL-02"];
    for (const [i, a] of releases.entries()) {
      const u = t - a - 0.48;
      if (u < 0 || u > 0.93) continue;
      const obj = nodes.get(keys[i] + " / Glint")!;
      obj.updateWorldMatrix(true, false);
      trailLight.position.copy(plane.worldToLocal(obj.getWorldPosition(V())));
      trailLight.intensity = 56 * Math.min(1, u * 14) * exp(-3.1 * u);
    }
    for (const m of all) m.count = 0;
    const wave = follows.indexOf(start);
    flight.update(wave, t, eye, focus);
    for (const e of explosions)
      e.bubble.visible = e.puff.visible = e.glow.visible = false;
    let shake = 0;
    for (const [k, d] of drones.entries()) {
      const i = k % 8,
        flight = Math.floor(k / 8);
      d.visible = false;
      if (start === 24) {
        const row = k >> 2;
        d.visible = true;
        d.scale.setScalar(1);
        d.position.set(
          ((k % 4) - 1.5) * 8.1 + ((row % 2) - 0.5) * 4.25,
          1.3 * (row - 3.5) + 1.6 * cos(k * 3.2 + t),
          row * 8.6 - 1 - l * 3.5,
        );
        d.rotation.set(
          -0.13 + 0.041 * sin(t + k),
          0.15 + 0.11 * cos(0.87 * t + k * 0.22),
          0.27 * sin(t + row),
        );
        continue;
      }
      if (wave !== flight) continue;
      const seed = k * 735 + 341;
      const { center, beat, primary } = formations[wave][i];
      const age = t - beat;
      const drift = V((wave % 2 === 0 ? -1 : 1) * 1.25, 0.49 * sin(k), 1.58);
      d.position.copy(center).addScaledVector(drift, age);
      d.rotation.set(
        0.18 * sin(k * 0.22 + t),
        0.74 * cos(wave + 1) + 0.19 * sin(t + i),
        0.52 * cos(0.8 * i + t),
      );
      d.visible = age < 0;
      if (age < 0) continue;
      shake += (primary ? 0.32 : 0.028) * exp(-age * 6.45);
      const e = explosions[i];
      const burstCenter = center.clone().addScaledVector(drift, age * 0.46);
      burstCenter.y += age * age * 0.96;
      e.bubble.visible = e.glow.visible = e.puff.visible = true;
      const r =
        (1.35 + 3.08 * (1 - exp(-age * 6.6)) + age * 1.56) *
        (primary ? 1.88 : 0.69 + hash(seed + 8) * 0.28);
      e.bubble.scale.setScalar(r);
      e.bubble.position.copy(burstCenter);
      e.bubble.material.uniforms.age.value = age;
      e.puff.position
        .copy(burstCenter)
        .add(V(sin(seed) * 1.3, age * 1.48, -1.6));
      e.puff.scale.setScalar(r * 0.68);
      e.puff.material.uniforms.age.value = age + 0.18;
      e.glow.material.uniforms.strength.value =
        (primary ? 1.38 : 0.4) * exp(-age * 6.4);
      e.glow.scale.setScalar((primary ? 18 : 7) + age * 9);
      e.glow.position.copy(center);
      e.glow.position.z -= 3.45;
      for (let j = 0; j < 106; j++) {
        const id = seed + 8 * j,
          theta = hash(id + 1) * 2 * PI;
        const v = V(cos(theta), sin(theta), hash(id + 3) * 1.8 - 1).normalize();
        const speed = 6 + hash(id + 2) * 19;
        const q = center
          .clone()
          .addScaledVector(v, (1 - exp(-age * 2.75)) * speed * 0.44);
        q.y -= age * age * 5.11;
        const life = hash(id + 5) * 0.92 + 0.17;
        if (j < 81 && age < life) {
          v.y -= age * 1.4;
          insert(
            sparkList,
            q,
            v,
            0.02 + hash(id) * 0.042,
            (0.23 + hash(id + 4) * 1.45) * pow(1 - age / life, 1.41),
          );
        } else if (j >= 81) {
          v.z += 1.69 * sin(20 * age + id);
          insert(
            pieces,
            q,
            v,
            0.07 + hash(id + 6) * 0.23,
            0.19 + hash(id + 4) * 0.8,
          );
        }
      }
    }
    for (const o of all) {
      o.visible = o.count > 0;
      o.instanceMatrix.needsUpdate = true;
    }
    return shake + jolt;
  }
  return {
    update,
    drones,
    followPose: flight.pose,
    poses: () =>
      drones.map((d) =>
        d.visible ? [...d.position.toArray(), ...d.quaternion.toArray()] : null,
      ),
    template,
  };
}
