import * as T from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

// Front and side photo references for the game silhouette.
// https://commons.wikimedia.org/wiki/File:F-14A_Tomcat_of_VF-84_in_flight_in_1986.jpg
// https://www.flickr.com/photos/lebillybob/48989563917/
// https://media.abpic.co.uk/pictures/full_size_0489/1741938-large.jpg
// https://media.abpic.co.uk/pictures/full_size_0635/1969290-large.jpg
// The paint is largely plain. Keep the shadow at the folds in vertex colors.
type Band = [
  height: number,
  center: number,
  width: number,
  front: number,
  back: number,
];
export function tomcatFairings() {
  const positions: number[] = [],
    colors: number[] = [];
  const paint = 0xd8d9d4,
    grey = 0xbabbb8,
    dark = 0x323439;
  function loft(
    color: number,
    rows: Band[],
    across = false,
    bevelRatio = 0.24,
  ) {
    const tint = new T.Color(color);
    const rings = rows.map(([height, center, width, front, back]) => {
      const r = width / 2,
        bevel = Math.min(width * bevelRatio, (back - front) * 0.19);
      return [
        [-0.84 * r, front],
        [0.84 * r, front],
        [r, front + bevel],
        [r, back - bevel],
        [0.69 * r, back],
        [-0.69 * r, back],
        [-r, back - bevel],
        [-r, front + bevel],
      ].map(([offset, z]) =>
        across
          ? new T.Vector3(height, center + offset, z)
          : new T.Vector3(center + offset, height, z),
      );
    });
    const top = rows[0],
      base = rows.at(-1)!;
    function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
      for (const side of [1, -1]) {
        for (const p of side < 0 !== across ? [a, c, b] : [a, b, c]) {
          positions.push(side * p.x, p.y, p.z);
          const t = (top[0] - (across ? p.x : p.y)) / (top[0] - base[0]);
          const ao =
            0.94 +
            0.06 * Math.sin(Math.PI * t) -
            (across ? 0 : 0.33 * Math.exp(-16 * t));
          colors.push(tint.r * ao, tint.g * ao, tint.b * ao);
        }
      }
    }
    for (let i = 1; i < rings.length; i++) {
      const upper = rings[i - 1],
        lower = rings[i];
      for (let j = 0; j < upper.length; j++) {
        const k = (j + 1) % upper.length;
        triangle(upper[j], upper[k], lower[k]);
        triangle(upper[j], lower[k], lower[j]);
      }
    }
    const first = rings[0],
      last = rings.at(-1)!;
    for (let i = 1; i < first.length - 1; i++) {
      triangle(first[0], first[i + 1], first[i]);
      triangle(last[0], last[i], last[i + 1]);
    }
  }
  // The shoulder is a continuous angled panel with a single fold.
  // Keep the short top edge on the fixed glove, ahead of the moving wing.
  loft(paint, [
    [0.128, 3.17, 0.132, -0.326, 0.113],
    [0.07, 3.255, 0.128, -0.459, 0.121],
    [-0.028, 3.375, 0.127, -0.615, 0.187],
    [-0.198, 3.527, 0.156, -0.763, 0.702],
    [-0.281, 3.591, 0.194, -0.838, 0.947],
    [-0.315, 3.604, 0.207, -0.844, 0.962],
    [-0.354, 3.606, 0.204, -0.841, 0.942],
    [-0.514, 3.603, 0.198, -0.805, 0.838],
    [-0.574, 3.6, 0.169, -0.796, 0.797],
    [-0.59, 3.6, 0.146, -0.795, 0.785],
  ]);
  loft(grey, [
    [-0.587, 3.6, 0.14, -0.79, 0.78],
    [-0.602, 3.6, 0.126, -0.784, 0.776],
    [-0.61, 3.6, 0.101, -0.771, 0.76],
  ]);
  // The outer edge is level with the fold in the front photograph.
  // Run its thin lip along the side, with the dark reveal facing out.
  loft(
    paint,
    [
      [3.922, -0.312, 0.055, -0.908, 0.955],
      [3.846, -0.311, 0.063, -0.896, 0.952],
      [3.703, -0.307, 0.085, -0.874, 0.94],
      [3.652, -0.303, 0.115, -0.829, 0.862],
      [3.554, -0.285, 0.16, -0.804, 0.764],
    ],
    true,
    0.37,
  );
  loft(
    grey,
    [
      [3.964, -0.316, 0.075, -0.904, 0.956],
      [3.949, -0.316, 0.082, -0.932, 1.032],
      [3.92, -0.317, 0.078, -0.919, 1.062],
      [3.89, -0.317, 0.055, -0.784, 0.8],
    ],
    true,
  );
  // Narrow shadows along the pale edge. Breaks visible on AD-101.
  for (const y of [-0.345, -0.287]) {
    loft(
      paint,
      [
        [3.985, y, 0.011, -0.913, 0.93],
        [3.958, y, 0.017, -0.92, 0.982],
      ],
      true,
    );
  }
  for (const [front, back] of [
    [-0.903, -0.695],
    [-0.673, -0.188],
    [-0.166, 0.398],
    [0.42, 0.851],
  ]) {
    loft(
      dark,
      [
        [3.966, -0.316, 0.042, front + 0.005, back - 0.005],
        [3.961, -0.316, 0.049, front, back],
      ],
      true,
    );
  }
  loft(paint, [
    [-0.517, 0.3, 0.329, -3.198, 0.244],
    [-0.709, 0.3, 0.389, -3.053, 0.149],
    [-0.863, 0.3, 0.31, -2.836, 0.037],
    [-0.974, 0.3, 0.186, -2.549, -0.111],
    [-0.996, 0.3, 0.143, -2.486, -0.148],
  ]);
  loft(grey, [
    [-0.991, 0.3, 0.135, -2.486, -0.148],
    [-1.039, 0.3, 0.149, -2.46, -0.179],
    [-1.07, 0.3, 0.1, -2.406, -0.207],
  ]);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  toCreasedNormals(geometry, 0.46);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.16,
    }),
  );
  mesh.name = "Tomcat fairings";
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
