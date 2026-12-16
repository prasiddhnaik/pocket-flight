import * as T from "three";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Alternate sandbox artwork. Geometry is shared across both sides, the
// hangar and the two independently posed copies used during playback.
export function tomcatPod() {
  const parts: T.BufferGeometry[] = [];
  const enamel = 0xc7ccca,
    steel = 0x858d90,
    rim = 0xb5b9b8;
  const dark = 0x30373b,
    blue = 0x40647c,
    shadow = 0x12171c;
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.24,
  });
  function add(shape: T.BufferGeometry, color: number, x = 0, y = 0, z = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.translate(x, y, z);
    g.deleteAttribute("uv");
    const tint = new T.Color(color);
    const n = g.attributes.position.count;
    const colors = new T.Float32BufferAttribute(new Float32Array(3 * n), 3);
    for (let i = 0; i < n; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    g.setAttribute("color", colors);
    parts.push(g);
  }
  function mesh(name: string) {
    const model = new T.Mesh(mergeVertices(mergeGeometries(parts)), paint);
    model.name = name;
    model.castShadow = model.receiveShadow = true;
    parts.length = 0;
    return model;
  }
  const profile = (color: number, points: [number, number][], segments = 40) =>
    add(
      new T.LatheGeometry(
        points.map(([r, z]) => new T.Vector2(r, z)),
        segments,
      ).rotateX(Math.PI / 2),
      color,
    );
  const ring = (r: number, t: number, z: number, color: number, x = 0, y = 0) =>
    add(new T.TorusGeometry(r, t, 6, r > 0.1 ? 40 : 20), color, x, y, z);
  const disc = (r: number, z: number, color: number, x = 0, y = 0) =>
    add(
      new T.CircleGeometry(r, r > 0.1 ? 40 : 20).rotateY(z < 0 ? Math.PI : 0),
      color,
      x,
      y,
      z,
    );

  // Rolled lips, pale tapered body and painted bands. Each band replaces
  // its strip of skin, avoiding coplanar decals in distant chase shots.
  profile(steel, [
    [0.137, -1.044],
    [0.139, -1.072],
    [0.15, -1.073],
    [0.158, -1.063],
    [0.163, -1.025],
  ]);
  profile(enamel, [
    [0.163, -1.025],
    [0.17, -0.88],
    [0.17, -0.81],
  ]);
  profile(blue, [
    [0.17, -0.81],
    [0.17, -0.741],
  ]);
  profile(enamel, [
    [0.17, -0.741],
    [0.17, 0.79],
  ]);
  profile(steel, [
    [0.17, 0.79],
    [0.169, 0.88],
    [0.153, 0.981],
    [0.15, 0.99],
    [0.131, 0.99],
    [0.13, 0.957],
  ]);
  for (const z of [-1.028, -0.884, 0.79, 0.864])
    ring(z < -1 ? 0.162 : 0.168, 0.003, z, dark);
  for (const z of [-0.39, 0.49]) {
    profile(rim, [
      [0.169, z - 0.045],
      [0.175, z - 0.04],
      [0.175, z + 0.04],
      [0.169, z + 0.045],
    ]);
    for (const offset of [-0.038, 0.038])
      ring(0.174, 0.0025, z + offset, steel);
    // Two small saddles meet the existing side fairing.
    add(
      new RoundedBoxGeometry(0.058, 0.065, 0.125, 1, 0.009),
      steel,
      -0.172,
      0,
      z,
    );
    add(
      new RoundedBoxGeometry(0.011, 0.061, 0.154, 1, 0.004),
      dark,
      -0.19,
      0,
      z,
    );
  }
  disc(0.14, -1.045, dark);
  disc(0.131, 0.959, shadow);
  ring(0.148, 0.003, -1.073, rim);
  ring(0.143, 0.003, 0.99, rim);
  const offsets = [
    [-0.061, 0.061],
    [0.061, -0.061],
    [0.061, 0.061],
    [-0.061, -0.061],
  ];
  for (const [x, y] of offsets) {
    for (const side of [-1, 1]) {
      const z = side < 0 ? -1.046 : 0.96;
      disc(0.05, z, shadow, x, y);
      ring(0.05, 0.0055, z, steel, x, y);
      ring(0.044, 0.002, z + side * 0.001, dark, x, y);
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    disc(0.0033, -1.074, steel, 0.143 * Math.cos(a), 0.143 * Math.sin(a));
  }
  // A longitudinal panel joint and two recessed latches on the outside.
  add(new T.BoxGeometry(0.002, 0.004, 1.67), steel, 0.17, 0, -0.045);
  for (const z of [-0.15, 0.29]) {
    add(
      new RoundedBoxGeometry(0.004, 0.039, 0.076, 1, 0.002),
      steel,
      0.17,
      0,
      z,
    );
    add(new T.BoxGeometry(0.002, 0.015, 0.045), dark, 0.173, 0, z);
    add(new T.BoxGeometry(0.003, 0.008, 0.035), rim, 0.174, 0, z);
  }
  const pod = new T.Group();
  pod.add(mesh("Tomcat rocket pod"));
  // Four visible fills mirror the four slots in Pocket Flight's artwork.
  profile(
    steel,
    [
      [0.026, -1.075],
      [0.034, -1.068],
      [0.036, -1.046],
    ],
    20,
  );
  profile(
    0x737e77,
    [
      [0, -1.09],
      [0.015, -1.088],
      [0.026, -1.075],
    ],
    20,
  );
  const cap = mesh("Pod fill");
  for (const [x, y] of offsets) {
    const fill = cap.clone();
    fill.position.set(x, y, 0);
    pod.add(fill);
  }
  return pod;
}
