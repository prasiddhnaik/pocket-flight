import * as T from "three";
import { hash, V } from "./coast";
const { sin, cos, PI } = Math;
const noise = (x: number, y: number, z: number) =>
  sin(x * 1.7 + sin(y + 0.13)) * cos(y * 1.48 + sin(z * 1.72)) +
  0.46 * sin(3.58 * x - 2.85 * y + z) * sin(z * 2.2 + 0.3) +
  0.2 * cos(7.3 * z + 3.7 * y + 2.3 * x);
function rockSurface(arch: boolean, seed: number, live: boolean) {
  const rows = arch ? 112 : live ? 32 : 56,
    sides = live && !arch ? 40 : 76;
  const geo = new T.BufferGeometry(),
    points: number[] = [],
    faces: number[] = [],
    colors: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows,
      a = -0.16 + t * (PI + 0.32);
    for (let k = 0; k < sides; k++) {
      const b = (k * 2 * PI) / sides;
      const drift = sin(4.1 * t + 1.6 * seed) * 0.098;
      const r = arch
        ? 1
        : Math.pow(Math.max(0.0001, 1 - t), 0.33) * (1 - 0.38 * t);
      const band = arch ? 1 + 0.48 * cos(a) ** 4 : 1;
      const bump = noise(
        cos(b) * 1.8 + seed,
        t * (arch ? 13 : 4),
        sin(b) * 2.4 + seed,
      );
      const spike =
        sin(17 * b + t * 2 + seed) * 0.026 + sin(b * 9 + seed) * 0.063;
      const size =
        band *
        (1 +
          0.158 * bump +
          spike +
          0.024 * sin(53 * b + 2 * seed + 8 * t) +
          0.027 * noise(4 * cos(b), t * 15, 7 * sin(b)));
      let x, y, z;
      if (arch) {
        x = (45 + size * 14 * cos(b)) * cos(a);
        y = (53 + size * 14 * cos(b)) * sin(a);
        z = sin(b) * size * 15 + sin(3 * a) * 3;
      } else {
        x = r * size * cos(b) + t * drift;
        y = t - 0.05 + 0.019 * noise(cos(b), seed + 7 * t, sin(b)) * r;
        z = r * size * sin(b) + t * 0.11;
      }
      points.push(x, y, z);
      const q =
        0.89 +
        0.09 * bump +
        0.06 * noise(x * 3, y * 2, z * 3) +
        0.08 * hash(k + j * 81);
      colors.push(q, q, q);
      if (j < rows) {
        const p = j * sides + k,
          n = j * sides + ((k + 1) % sides);
        faces.push(p, p + sides, n, n, p + sides, n + sides);
      }
    }
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}
export function islands(live = false) {
  const group = new T.Group();
  const stone = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    // The film only visits by day; the main menu also shows the cliffs at dusk.
    uniforms: { dusk: { value: 0 } },
    vertexShader: `varying vec3 p,n,local;varying float c;
 void main(){local=position*vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));p=(modelMatrix*vec4(position,1.)).xyz;n=normalize(mat3(transpose(inverse(modelMatrix)))*normal);c=color.r;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float dusk;varying vec3 p,n,local;varying float c;
 float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 float fbm(vec2 p){float a=.54,h=0.;for(int i=0;i<6;i++){h+=a*noise(p);p=mat2(1.74,1.08,-1.08,1.74)*p;a*=.49;}return h;}
 void main(){
  vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
  vec3 sn=normalize(mix(facet,n*sign(dot(facet,n)),.51));
  vec2 q=vec2(local.x+local.z*.68,local.y)*.85;
  float w=fbm(q*.31),ridge=fbm(q*vec2(1.2,.18)+w*1.44),bands=noise(vec2(q.x*.21,q.y*5.+w*3.8));
  float grain=fbm(q*6.+ridge*2.);
  float light=.175+.98*max(0.,dot(normalize(mix(vec3(-.89,.76,.24),vec3(-.35,.3,.9),dusk)),sn));
  float cracks=smoothstep(.26,.63,ridge+.17*grain);
  vec3 cliff=mix(vec3(.065,.081,.105),vec3(.42,.37,.286),clamp(w*.57+bands*.18+.26*grain,0.,1.))*(.19+.9*cracks)*(.54+.76*grain);
  vec3 moss=mix(vec3(.024,.082,.043),vec3(.28,.32,.095),grain*w*1.67);
  float grass=smoothstep(.36,.73,sn.y+(w-.47)*1.4+grain*.27);
  vec3 rock=mix(cliff,moss,grass)*light*c;
  rock*=.68+.42*smoothstep(.15,.68,fbm(q*vec2(3.,.67)*.4+w));
  rock*=.56+.44*smoothstep(0.,3.,local.y+grain*1.2);
  rock+=vec3(.64,.71,.76)*(1.-smoothstep(.0,.99,local.y-fbm(q)*.52))*(.27+grain);
  rock*=mix(vec3(1.),vec3(.62,.4,.34),dusk);
  float distanceToEye=length(cameraPosition-p);
  gl_FragColor=vec4(mix(rock,mix(vec3(.61,.765,.89),vec3(.6,.4,.33),dusk),1.-exp(-distanceToEye*.00106)),1.);
 }`,
  });
  const walls = Array.from({ length: 6 }, (_, i) => rockSurface(false, i + 4, live));
  function spire(
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    id: number,
  ) {
    const m = new T.Mesh(walls[id % walls.length], stone);
    m.position.set(x, 0, z);
    m.scale.set(w, h, d);
    m.rotation.y = hash(id) * 6.28;
    group.add(m);
    return m;
  }
  for (const side of [-1, 1])
    for (let k = 0; k < 28; k++) {
      const n = k * 31 + side * 51;
      spire(
        side * (142 + hash(n) * 255),
        -870 + 94 * k + hash(n + 5) * 21,
        45 + hash(n + 2) * 52,
        55 + hash(n + 6) * 32,
        29 + hash(n + 3) * 126,
        k,
      );
    }
  const stacks = [
    [-63, -170, 32, 83],
    [55, 78, 32, 66],
    [-61, 211, 22, 94],
    [62, 362, 20, 73],
    [-63, 453, 36, 105],
    [65, 555, 28, 96],
    [-74, 724, 33, 119],
    [62, 841, 30, 67],
    [-90, 973, 26, 65],
  ];
  for (const [i, [x, z, r, h]] of stacks.entries()) {
    spire(x, z, r, r * 0.88, h, i + 1);
    spire(x + Math.sign(x) * 19, z + 26, r * 0.83, r * 0.94, h * 0.65, i + 2);
    for (let j = 1; j <= 4; j++)
      spire(
        x + hash(j * 97 + i) * 33 - 15,
        z - 20 - j * 6,
        4 + j * 1.5,
        7,
        h * hash(i + j) * 0.29,
        j,
      );
  }
  const arch = new T.Mesh(rockSurface(true, 6, live), stone);
  arch.name = "Arch";
  arch.position.set(0, -0.4, 674);
  group.add(arch);
  const cape = new T.Group();
  cape.name = "Cape";
  cape.position.set(-48, 0, 980);
  group.add(cape);
  const island = spire(-48, 980, 33, 30, 28, 4);
  island.name = "Cape rock";
  island.rotation.y = 0;
  const white = new T.MeshStandardMaterial({ color: 0xf4ece0 }),
    red = new T.MeshStandardMaterial({ color: 0xb23320 }),
    iron = new T.MeshStandardMaterial({ color: 0x1c2a3a });
  function band(y: number, r: number, r2: number, h: number, mat: T.Material) {
    const m = new T.Mesh(new T.CylinderGeometry(r2, r, h, 28), mat);
    m.position.y = y + h * 0.5;
    cape.add(m);
    return m;
  }
  band(21, 7, 6, 6, iron);
  for (let i = 0; i < 4; i++)
    band(27 + i * 5, 5 - 0.6 * i, 4.4 - 0.6 * i, 5, i % 2 ? red : white);
  band(47, 4.23, 4.23, 0.66, iron);
  band(47.6, 2.5, 2.5, 1.1, white);
  band(
    48.7,
    2.24,
    2.24,
    3.1,
    new T.MeshBasicMaterial({ color: new T.Color(4, 2.5, 0.64) }),
  );
  band(51.8, 3, 0, 2, red);
  band(53.8, 0.13, 0.08, 2.6, iron);
  for (let i = 0; i < 20; i++) {
    const a = (2 * PI * i) / 20;
    band(47.5, 0.081, 0.081, 1.2, iron).position.set(
      4 * cos(a),
      48.1,
      4 * sin(a),
    );
    if (i % 2 === 0)
      band(48.6, 0.16, 0.16, 3.3, iron).position.set(
        2.25 * cos(a),
        50.2,
        2.25 * sin(a),
      );
  }
  const rail = new T.Mesh(new T.TorusGeometry(4, 0.072, 6, 48), iron);
  rail.rotation.x = PI * 0.5;
  rail.position.y = 48.7;
  cape.add(rail);
  return group;
}
