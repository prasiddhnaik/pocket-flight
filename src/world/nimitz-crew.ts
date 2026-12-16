import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Point = [number, number, number];
type Pose = "signal" | "stand" | "kneel";
const jerseys = { yellow: 0xffc41d, green: 0x2eb96a, blue: 0x3087eb, purple: 0xa467db };
const rubber = 0x20242a,
  webbing = 0x364044,
  silver = 0xc5cecb;
const up = new T.Vector3(0, 1, 0);

// Bake each static prop into one indexed mesh. Dimensions and joint positions are in metres.
function model() {
  const parts: T.BufferGeometry[] = [];

  function add(geometry: T.BufferGeometry, color: number, at: Point, pitch = 0, roll = 0) {
    const tint = new T.Color(color);
    const rgb = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, tint.r, tint.g, tint.b);
    geometry.setAttribute("color", rgb);
    geometry
      .rotateZ(roll)
      .rotateX(pitch)
      .translate(...at);
    parts.push(geometry);
  }

  function box(color: number, at: Point, size: Point, pitch = 0, roll = 0) {
    add(new T.BoxGeometry(...size), color, at, pitch, roll);
  }

  function oval(color: number, at: Point, radii: Point, pitch = 0) {
    const small = Math.max(...radii) < 0.09;
    add(new T.SphereGeometry(1, small ? 8 : 12, small ? 4 : 6).scale(...radii), color, at, pitch);
  }

  function tube(color: number, from: Point, to: Point, start: number, end = start, sides = 8) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to);
    const axis = b.clone().sub(a);
    const shape = new T.CylinderGeometry(end, start, axis.length(), sides);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, axis.normalize()));
    add(shape, color, a.lerp(b, 0.5).toArray());
  }

  const arms: { side: number; start: number; end: number; shoulder: T.Vector3 }[] = [];
  function finish(name: string) {
    const geometry = mergeGeometries(parts);
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const center = bounds.getCenter(new T.Vector3());
    geometry.translate(-center.x, -bounds.min.y, -center.z);
    const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    const pivots: T.Mesh[] = [];
    for (const arm of arms.reverse()) {
      const pieces = parts.splice(arm.start, arm.end - arm.start);
      const pivot = arm.shoulder;
      const limb = new T.Mesh(mergeGeometries(pieces).translate(-pivot.x, -pivot.y, -pivot.z), material);
      limb.position.set(pivot.x - center.x, pivot.y - bounds.min.y, pivot.z - center.z);
      limb.castShadow = limb.receiveShadow = true;
      limb.name = "Arm " + arm.side;
      pivots.push(limb);
    }
    const body = arms.length
      ? mergeGeometries(parts).translate(-center.x, -bounds.min.y, -center.z)
      : geometry;
    const mesh = new T.Mesh(body, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const group = new T.Group();
    group.name = name;
    group.add(mesh, ...pivots);
    return group;
  }

  return { add, box, oval, tube, parts, arms, finish };
}

export function createDeckCrew(jersey: keyof typeof jerseys, pose: Pose): T.Group {
  const { add, box, oval, tube, parts, arms, finish } = model();
  const shirt = jerseys[jersey],
    olive = 0x64674a,
    seam = 0x4c513b,
    glove = 0x393737;
  const tape = 0xf2f2d8,
    skin = 0xa66c4c;
  const kneeling = pose === "kneel";
  const hip = kneeling ? 0.525 : 0.935;

  for (const side of [-1, 1]) {
    const down = kneeling && side < 0;
    const x = side * (kneeling ? 0.15 : pose === "signal" ? 0.245 : 0.175);
    const step = side * (pose === "signal" ? 0.09 : -0.065);
    const knee: Point = [
      x * 0.86,
      down ? 0.089 : 0.53,
      kneeling ? (down ? 0.015 : -0.415) : step * 0.6 - 0.045,
    ];
    const ankle: Point = [x, down ? 0.194 : 0.115, kneeling ? (down ? 0.44 : -0.35) : step];
    const thigh: Point = [side * 0.095, hip, 0];
    tube(olive, thigh, knee, 0.108, 0.084);
    tube(olive, knee, ankle, 0.084, 0.062);
    oval(olive, knee, [0.084, 0.089, 0.088]);
    const pocket = new T.Vector3(...thigh).lerp(new T.Vector3(...knee), 0.42);
    pocket.x += side * 0.088;
    const raised = kneeling && !down;
    const slope = raised ? 0 : Math.atan2(knee[0] - thigh[0], hip - knee[1]);
    box(seam, pocket.toArray(), [0.034, 0.14, 0.117], raised ? Math.PI / 2 : 0, slope);
    tube(rubber, ankle, new T.Vector3(...ankle).lerp(new T.Vector3(...knee), 0.22).toArray(), 0.069, 0.075);
    const pitch = down ? -1.22 : 0;
    const z = ankle[2];
    box(rubber, [x, down ? 0.169 : 0.081, z - (down ? 0.056 : 0.006)], [0.131, 0.114, 0.178], pitch);
    oval(rubber, [x, down ? 0.091 : 0.066, z - (down ? 0.051 : 0.096)], [0.07, 0.055, 0.083], pitch);
    const soleY = 0.019 * Math.cos(pitch) - 0.137 * Math.sin(pitch);
    box(0x12171b, [x, soleY, z + (down ? 0.009 : -0.044)], [0.145, 0.038, 0.274], pitch);
  }

  // Build the upper body about the pelvis so the head, harness and arms lean together.
  const torso = parts.length;
  oval(olive, [0, 0, 0], [0.198, 0.135, 0.135]);
  add(new T.CylinderGeometry(0.221, 0.17, 0.46, 12).scale(1, 1, 0.65), shirt, [0, 0.292, 0]);
  oval(shirt, [0, 0.503, 0], [0.23, 0.077, 0.135]);
  add(new T.CylinderGeometry(0.184, 0.19, 0.057, 12).scale(1, 1, 0.72), webbing, [0, 0.074, 0]);
  box(silver, [0, 0.073, -0.138], [0.063, 0.043, 0.012]);
  box(webbing, [0, 0.34, -0.125], [0.026, 0.397, 0.025]);
  box(shirt, [0, 0.35, 0.113], [0.304, 0.36, 0.077]);
  box(tape, [0, 0.414, 0.155], [0.303, 0.043, 0.009]);
  box(webbing, [0, 0.203, 0.154], [0.303, 0.042, 0.012]);

  for (const s of [-1, 1]) {
    // Flotation panels, reflective shoulder tabs and waist strap.
    box(shirt, [s * 0.089, 0.346, -0.113], [0.148, 0.39, 0.096], -0.062);
    box(tape, [s * 0.095, 0.467, -0.173], [0.046, 0.119, 0.01], -0.062);
    box(webbing, [s * 0.084, 0.203, -0.156], [0.17, 0.04, 0.014]);
    box(shirt, [s * 0.106, 0.538, 0], [0.082, 0.066, 0.24]);
    const shoulder: Point = [s * 0.215, 0.493, 0];
    let elbow: Point, wrist: Point;
    if (pose === "signal") {
      elbow = [s * 0.447, 0.69 + 0.035 * s, -0.044];
      wrist = [s * 0.515, 0.951 + 0.036 * s, -0.087];
    } else if (kneeling) {
      elbow = [s * 0.255, 0.211, -0.077];
      wrist = s > 0 ? [0.175, 0.176, -0.323] : [-0.233, -0.038, -0.183];
    } else {
      elbow = s > 0 ? [0.368, 0.248, 0.053] : [-0.279, 0.202, 0.021];
      wrist = s > 0 ? [0.201, 0.106, -0.1] : [-0.271, -0.048, -0.083];
    }
    const start = parts.length;
    oval(shirt, shoulder, [0.079, 0.08, 0.089]);
    tube(shirt, shoulder, elbow, 0.079, 0.058);
    oval(shirt, elbow, [0.059, 0.061, 0.059]);
    tube(shirt, elbow, wrist, 0.06, 0.042);
    const hand = new T.Vector3(...wrist).sub(new T.Vector3(...elbow)).normalize();
    const along = (distance: number) => new T.Vector3(...wrist).addScaledVector(hand, distance).toArray();
    tube(tape, along(-0.089), along(-0.053), 0.05, 0.048);
    tube(glove, along(-0.018), along(0.093), 0.042, 0.047);
    oval(glove, along(0.1), [0.044, 0.054, 0.044]);
    const thumb = along(0.061);
    thumb[0] -= s * 0.044;
    oval(glove, thumb, [0.022, 0.034, 0.024]);
    if (pose === "signal") {
      const pivot = new T.Vector3(...shoulder).applyAxisAngle(new T.Vector3(1, 0, 0), -0.035);
      pivot.y += hip;
      arms.push({ side: s, start, end: parts.length, shoulder: pivot });
    }
  }

  // Helmet shell, padded ear cups, wraparound visor and headset microphone.
  tube(skin, [0, 0.534, 0], [0, 0.668, -0.025], 0.072);
  oval(skin, [0, 0.703, -0.036], [0.094, 0.125, 0.103]);
  oval(webbing, [0, 0.733, 0.004], [0.116, 0.118, 0.108]);
  add(
    new T.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, 1.69).scale(0.128, 0.117, 0.149),
    shirt,
    [0, 0.764, -0.021],
  );
  oval(rubber, [0, 0.725, -0.092], [0.112, 0.059, 0.076]);
  oval(0x294457, [0, 0.728, -0.103], [0.106, 0.046, 0.073]);
  box(tape, [0, 0.803, -0.158], [0.068, 0.025, 0.012], -0.33);
  for (const s of [-1, 1]) {
    oval(rubber, [s * 0.108, 0.708, -0.01], [0.034, 0.074, 0.06]);
    oval(shirt, [s * 0.128, 0.71, -0.01], [0.024, 0.059, 0.047]);
  }
  tube(rubber, [0.127, 0.685, -0.039], [0.038, 0.638, -0.145], 0.009);
  box(rubber, [0.026, 0.638, -0.145], [0.047, 0.027, 0.024]);
  for (const part of parts.slice(torso)) part.rotateX(kneeling ? -0.21 : -0.035).translate(0, hip, 0);
  return finish(`Deck crew · ${jersey} · ${pose}`);
}

export function createTowTractor(): T.Group {
  const { add, box, tube, finish } = model();
  const paint = 0xe8eae3,
    trim = 0xa1adaf,
    amber = 0xffa017,
    yellow = 0xffc921;

  // Narrow chassis between the wheels, with an open footwell on the driver's side.
  box(webbing, [0, 0.258, 0], [1.24, 0.232, 3.19]);
  box(paint, [0, 0.565, -1.107], [1.24, 0.49, 1.05]);
  box(paint, [0, 0.565, 1.107], [1.24, 0.49, 1.05]);
  box(paint, [0.424, 0.555, 0], [0.908, 0.536, 1.212]);
  box(paint, [-0.455, 0.335, 0], [0.85, 0.119, 1.212]);
  box(webbing, [-0.484, 0.404, 0], [0.78, 0.02, 1.16]);
  for (let i = 0; i < 9; i++) box(trim, [-0.788, 0.42, i * 0.12 - 0.48], [0.155, 0.018, 0.031]);
  box(paint, [0, 0.86, -1.109], [1.43, 0.089, 0.932]);
  box(paint, [0.418, 0.869, 0.504], [0.761, 0.099, 2.217]);
  box(trim, [0.36, 0.584, 1.642], [0.447, 0.18, 0.026]);

  for (const end of [-1, 1]) {
    box(paint, [0, 0.763, end * 1.114], [1.793, 0.121, 1.042]);
    box(paint, [0, 0.538, end * 1.567], [1.767, 0.403, 0.144]);
    box(webbing, [0, 0.312, end * 1.634], [1.824, 0.205, 0.177]);
    // Slanted hazard bands terminate flush with the top and bottom of the bumper.
    for (let i = -4; i <= 4; i++) {
      const band = new T.BoxGeometry(0.103, 0.189, 0.012);
      band.applyMatrix4(new T.Matrix4().makeShear(0, 0, 0.59 * end, 0, 0, 0));
      add(band, yellow, [i * 0.198, 0.312, end * 1.724]);
    }
    for (const s of [-1, 1]) {
      const z = 1.061 * end;
      tube(rubber, [0.614 * s, 0.339, z], [0.897 * s, 0.339, z], 0.339, 0.339, 20);
      tube(webbing, [0.895 * s, 0.339, z], [0.909 * s, 0.339, z], 0.227, 0.216, 16);
      tube(paint, [0.906 * s, 0.339, z], [0.914 * s, 0.339, z], 0.181, 0.177, 16);
      tube(trim, [0.91 * s, 0.339, z], [0.956 * s, 0.339, z], 0.088, 0.069);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        box(rubber, [0.921 * s, 0.339 + Math.cos(a) * 0.121, z + Math.sin(a) * 0.121], [0.018, 0.026, 0.026]);
      }
      box(webbing, [0.653 * s, 0.602, end * 1.644], [0.335, 0.161, 0.036]);
      box(end < 0 ? 0xffffd8 : 0xd52c1f, [0.613 * s, 0.602, end * 1.666], [0.194, 0.107, 0.019]);
      box(amber, [0.764 * s, 0.602, end * 1.666], [0.063, 0.107, 0.019]);
      box(yellow, [0.9 * s, 0.766, end * 1.11], [0.013, 0.059, 0.946]);
    }
  }
  box(rubber, [0, 0.593, -1.642], [0.837, 0.254, 0.021]);
  for (let i = 0; i < 5; i++) box(trim, [0, 0.497 + i * 0.048, -1.656], [0.79, 0.014, 0.014]);
  for (let i = 0; i < 10; i++) box(webbing, [0.88, 0.596, i * 0.087 - 0.404], [0.012, 0.242, 0.039], 0.18);
  for (const y of [0.225, 0.395]) box(webbing, [0, y, 1.799], [0.24, 0.044, 0.227]);
  tube(silver, [0, 0.167, 1.836], [0, 0.463, 1.836], 0.038);

  // Exposed seat, pedals and a steering wheel perpendicular to its inclined column.
  const driver = -0.416;
  box(trim, [driver, 0.577, 0.277], [0.366, 0.34, 0.33]);
  box(rubber, [driver, 0.772, 0.273], [0.49, 0.124, 0.468], -0.06);
  box(rubber, [driver, 1.005, 0.506], [0.478, 0.46, 0.113], 0.14);
  box(webbing, [driver, 0.72, -0.545], [0.572, 0.274, 0.198], -0.18);
  for (const s of [-1, 1]) box(rubber, [driver + s * 0.103, 0.452, -0.369], [0.103, 0.061, 0.172], 0.41);
  const hub: Point = [driver, 1.038, -0.263];
  const tilt = -Math.PI / 4;
  tube(webbing, [driver, 0.758, -0.543], hub, 0.043, 0.033);
  add(new T.TorusGeometry(0.186, 0.019, 6, 20), rubber, hub, tilt);
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const offset = 0.185 * Math.sin(a);
    tube(
      rubber,
      hub,
      [driver + 0.185 * Math.cos(a), hub[1] + offset * Math.cos(tilt), hub[2] + offset * Math.sin(tilt)],
      0.019,
    );
  }
  tube(webbing, [-0.109, 0.422, 0.071], [-0.109, 0.908, -0.025], 0.015);
  tube(rubber, [-0.109, 0.894, -0.022], [-0.109, 0.961, -0.035], 0.034);
  for (const z of [0.816, 1.398]) tube(trim, [0.684, 0.9, z], [0.684, 1.046, z], 0.022);
  tube(trim, [0.684, 1.046, 0.816], [0.684, 1.046, 1.398], 0.022);
  tube(webbing, [0.597, 0.909, 0.49], [0.597, 0.993, 0.49], 0.085);
  tube(amber, [0.597, 0.993, 0.49], [0.597, 1.121, 0.49], 0.074, 0.054, 12);
  return finish("Deck tow tractor");
}
