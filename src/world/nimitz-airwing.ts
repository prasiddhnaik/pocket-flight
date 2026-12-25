import * as THREE from "three";

type Point = [number, number, number];
type Paint = number | ((section: number, panel: number) => number);

const gray = 0xb9b9b0,
  light = 0xe5e4db,
  slate = 0x75848f,
  seam = 0x52616d;
const navy = 0x181a1e,
  gold = 0xffbc2c,
  white = 0xebeee6,
  rubber = 0x24272c,
  black = 0x11161d;

/** Static F-14A with overswept wings. One vertex-painted mesh shared by the entire deck. Metres, facing -Z, with the tyres on Y = 0. */
export function createParkedTomcat(): THREE.Group {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tint = new THREE.Color();
  let side = 1;

  // Share vertices within each panel, keeping hard edges and paint breaks between panels.
  function face(color: number, points: Point[]) {
    const start = positions.length / 3;
    tint.setHex(color);
    for (const [x, y, z] of points) {
      positions.push(side * x, y, z);
      colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 2; i < points.length; i++) {
      if (side > 0) indices.push(start, start + i - 1, start + i);
      else indices.push(start, start + i, start + i - 1);
    }
  }

  // Cross sections wind counterclockwise as seen from the last station.
  function loft(rings: Point[][], paint: Paint, caps = true) {
    const color = (i: number, j: number) => (typeof paint === "number" ? paint : paint(i, j));
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i],
        b = rings[i + 1];
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length;
        face(color(i, j), [a[j], a[k], b[k], b[j]]);
      }
    }
    if (caps) {
      face(color(0, 0), rings[0].slice().reverse());
      face(color(rings.length - 2, 0), rings[rings.length - 1]);
    }
  }

  function circle(count: number, point: (cos: number, sin: number) => Point) {
    return Array.from({ length: count }, (_, i) => {
      const a = (i * Math.PI * 2) / count;
      return point(Math.cos(a), Math.sin(a));
    });
  }

  // From circular radome through the broad, flattened centre deck to the beaver tail.
  const hull: [z: number, y: number, width: number, height: number][] = [
    [-9.55, 2.02, 0.025, 0.025],
    [-9.09, 2.06, 0.19, 0.17],
    [-8.36, 2.13, 0.41, 0.36],
    [-7.5, 2.18, 0.56, 0.52],
    [-7.45, 2.18, 0.57, 0.53],
    [-6.55, 2.2, 0.67, 0.65],
    [-5.35, 2.2, 0.76, 0.74],
    [-3.46, 2.21, 0.82, 0.79],
    [-2.3, 2.23, 0.91, 0.78],
    [-0.8, 2.27, 1.34, 0.67],
    [1.65, 2.25, 1.77, 0.54],
    [4.65, 2.25, 1.75, 0.43],
    [6.9, 2.24, 1.46, 0.31],
    [8.36, 2.2, 0.96, 0.18],
    [9.06, 2.2, 0.46, 0.06],
  ];
  loft(
    hull.map(([z, y, w, h]) => circle(16, (c, s) => [w * c, y + h * s, z])),
    (i, j) => {
      if (i < 3) return 0xe8dfc5;
      if (i === 3) return seam;
      if (i < 7 && j >= 2 && j <= 5) return navy;
      return j >= 9 && j <= 14 ? light : gray;
    },
  );

  // A closed tandem canopy with a rising windscreen, two bows and a dark sill.
  const canopy: [z: number, width: number, top: number][] = [
    [-7.01, 0.23, 2.79],
    [-6.14, 0.51, 3.32],
    [-6.05, 0.53, 3.36],
    [-5.49, 0.59, 3.49],
    [-4.86, 0.61, 3.51],
    [-4.77, 0.61, 3.51],
    [-4.01, 0.61, 3.5],
    [-3.34, 0.58, 3.39],
    [-3.23, 0.56, 3.35],
    [-2.21, 0.38, 2.99],
  ];
  loft(
    canopy.map(([z, w, top]) => {
      const ring: Point[] = [];
      for (let j = 0; j <= 10; j++) {
        const a = (j * Math.PI) / 10;
        ring.push([w * Math.cos(a), 2.59 + (top - 2.59) * Math.sin(a), z]);
      }
      return ring;
    }),
    (i, j) => {
      if (i === 8) return slate;
      if (i === 1 || i === 4 || i === 7 || j === 10) return navy;
      return [0x182b3c, 0x244456, 0x396379, 0x56859b, 0x88afbb][Math.min(j, 9 - j)];
    },
  );

  // Dorsal fairing runs out into the flat deck between the two fins.
  const spine = [
    [-3.26, 2.84, 0.47, 0.45],
    [-1.8, 2.78, 0.52, 0.38],
    [0.52, 2.67, 0.48, 0.32],
    [3.46, 2.55, 0.34, 0.23],
    [5.39, 2.48, 0.21, 0.13],
  ];
  loft(
    spine.map(([z, y, w, h]) => circle(12, (c, s) => [c * w, y + s * h, z])),
    (_, j) => (j === 0 || j === 5 ? slate : gray),
  );

  function rod(from: Point, to: Point, radius: number, color: number) {
    const axis = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
    loft(
      [from, to].map(([x, y, z]) =>
        circle(6, (c, s) => {
          const v = new THREE.Vector3(radius * c, radius * s, 0).applyQuaternion(turn);
          return [x + v.x, y + v.y, z + v.z];
        }),
      ),
      color,
    );
  }

  function wheel(x: number, z: number, r: number, width: number) {
    const profile = [
      [-0.5, 0.55],
      [-0.42, 1],
      [0.42, 1],
      [0.5, 0.55],
      [0.51, 0.24],
    ];
    const paint = [rubber, 0x171b21, rubber, white];
    loft(
      profile.map(([u, v]) => circle(10, (c, s) => [x + u * width, r + c * r * v, z + s * r * v])),
      (i) => paint[i],
    );
  }

  rod([0, 0.29, -5.48], [0, 0.87, -5.58], 0.068, slate);
  rod([0, 0.82, -5.57], [0, 1.72, -5.48], 0.105, white);
  rod([0, 0.89, -5.55], [0, 1.64, -4.56], 0.058, light);
  rod([-0.2, 0.29, -5.48], [0.2, 0.29, -5.48], 0.085, light);

  for (side of [-1, 1]) {
    // Paired bars follow the slope of the cheek panel under the canopy.
    for (const z of [-6.31, -6.11]) {
      const cheek = (y: number, z: number): Point => [0.677 + (z + 6.55) * 0.075 - (y - 2.2) * 0.2, y, z];
      face(navy, [cheek(2.22, z), cheek(2.43, z), cheek(2.43, z + 0.08), cheek(2.22, z + 0.08)]);
    }

    // Square, raked inlet lips transition to oval engine fairings, then fluted metal cans.
    const nacelle: [z: number, x: number, y: number, w: number, h: number, power: number, rake: number][] = [
      [-1.62, 1.38, 1.82, 0.59, 0.5, 0.46, 0.4],
      [-2.08, 1.38, 1.82, 0.62, 0.54, 0.46, 0.4],
      [-2.08, 1.38, 1.82, 0.69, 0.61, 0.46, 0.4],
      [-1.94, 1.38, 1.82, 0.7, 0.62, 0.46, 0.4],
      [-0.9, 1.47, 1.85, 0.77, 0.72, 0.52, 0.15],
      [1.5, 1.56, 1.92, 0.84, 0.8, 0.63, 0],
      [3.8, 1.59, 2, 0.83, 0.8, 0.8, 0],
      [5.9, 1.55, 2.03, 0.78, 0.78, 0.96, 0],
      [7.61, 1.49, 2.04, 0.72, 0.72, 1, 0],
      [7.73, 1.49, 2.04, 0.71, 0.71, 1, 0],
      [8.18, 1.49, 2.04, 0.69, 0.69, 1, 0],
      [8.91, 1.49, 2.04, 0.56, 0.56, 1, 0],
      [8.91, 1.49, 2.04, 0.49, 0.49, 1, 0],
      [8.42, 1.49, 2.04, 0.46, 0.46, 1, 0],
    ];
    loft(
      nacelle.map(([z, x, y, w, h, power, rake]) => {
        const shape = (v: number) => Math.sign(v) * Math.abs(v) ** power;
        return circle(12, (c, s) => [x + w * shape(c), y + h * shape(s), z - rake * shape(s)]);
      }),
      (i, j) => {
        if (i === 0 || i === 12) return black;
        if (i === 1 || i === 11) return light;
        if (i === 2 || i === 8) return seam;
        if (i === 9) return 0x535559;
        if (i === 10) return j % 2 ? 0x393d43 : 0x4b4d50;
        return j >= 7 && j <= 10 ? light : gray;
      },
    );

    // Shoulder glove, swept outer panel and lower stabilator share a cambered section.
    function foil(
      stations: [x: number, y: number, leading: number, trailing: number, thickness: number][],
      paint: Paint,
    ) {
      loft(
        stations.map(([x, y, a, b, t]) => {
          const chord = b - a;
          return [
            [x, y, a],
            [x, y + t * 0.56, a + chord * 0.065],
            [x, y + t, a + chord * 0.32],
            [x, y + t * 0.32, a + chord * 0.82],
            [x, y + 0.015, b],
            [x, y - 0.015, b],
            [x, y - t * 0.6, a + chord * 0.32],
            [x, y - t * 0.42, a + chord * 0.065],
          ];
        }),
        paint,
      );
    }
    foil(
      [
        [0.47, 2.39, -3.83, 5.83, 0.43],
        [1.54, 2.39, -2.46, 5.59, 0.38],
        [2.44, 2.38, -1.35, 4.13, 0.28],
        [3.45, 2.37, 0.18, 1.52, 0.14],
      ],
      (_, j) => (j === 0 ? slate : j > 4 ? light : gray),
    );
    foil(
      [
        [2.55, 2.36, -0.51, 4.6, 0.18],
        [3.39, 2.34, 0.23, 6.54, 0.15],
        [5.21, 2.26, 6.35, 7.94, 0.09],
        [5.28, 2.26, 6.58, 7.98, 0.08],
        [5.55, 2.25, 7.48, 8.02, 0.05],
      ],
      (i, j) => {
        if (i === 3) return navy;
        if (i === 2) return gold;
        return j === 0 || j === 4 ? seam : j === 3 ? slate : j > 4 ? light : gray;
      },
    );
    foil(
      [
        [2.06, 2.02, 4.63, 8.1, 0.16],
        [2.48, 1.99, 5.42, 8.93, 0.13],
        [4.63, 1.91, 7.67, 9.55, 0.07],
        [4.88, 1.9, 8.04, 9.49, 0.05],
      ],
      (i, j) => (i === 2 || j === 0 || j === 3 ? slate : j > 4 ? light : gray),
    );

    // Grilles on the upper shoulders, just aft of the high point of the airfoil.
    for (let j = 0; j < 5; j++) {
      const z = 0.42 + j * 0.14;
      const vent = (x: number, z: number): Point => [x, 2.781 - (x - 1.54) * 0.108 - (z - 0.12) * 0.064, z];
      face(seam, [vent(1.79, z), vent(1.79, z + 0.07), vent(2.24, z + 0.17), vent(2.24, z + 0.1)]);
    }

    // The F-14 has a small ventral fin below each of the widely spaced engine fairings.
    loft(
      [
        [0.56, 2.07, 5.06, 6.84],
        [1.55, 1.86, 3.57, 6.01],
      ].map(([y, x, a, b]) => [
        [x - 0.04, y, a],
        [x - 0.04, y, b],
        [x + 0.04, y, b],
        [x + 0.04, y, a],
      ]),
      light,
    );

    // Canted black fins with gold caps and a simplified version of 205's tail art.
    const finX = (y: number) => 1.55 + (y - 2.4) * 0.14;
    const thickness = (y: number) => 0.1 - (y - 2.4) * 0.025;
    const fin = [
      [2.4, 3.55, 7.67],
      [2.92, 4.49, 7.85],
      [4.74, 6.5, 8.39],
      [4.86, 6.63, 8.42],
      [5.03, 6.82, 8.45],
    ];
    loft(
      fin.map(([y, a, b]) => {
        const x = finX(y),
          t = thickness(y);
        return [
          [x - t, y, a],
          [x - t, y, b],
          [x + t, y, b],
          [x + t, y, a],
        ];
      }),
      (i) => [navy, navy, gold, gold][i],
    );
    function badge(color: number, yz: [number, number][], layer = 1) {
      face(
        color,
        yz.map(([y, z]) => [finX(y) + thickness(y) + layer * 0.012, y, z]),
      );
    }
    for (const slope of [-0.28, 0.28]) {
      const line = (z: number) => 3.49 + slope * (z - 6.99);
      badge(white, [
        [line(6.32) - 0.05, 6.32],
        [line(6.32) + 0.05, 6.32],
        [line(7.66) + 0.05, 7.66],
        [line(7.66) - 0.05, 7.66],
      ]);
    }
    badge(white, [
      [3.69, 6.86],
      [4.07, 6.6],
      [4.36, 6.67],
      [4.51, 6.94],
      [4.51, 7.18],
      [4.36, 7.4],
      [4.07, 7.45],
      [3.69, 7.22],
    ]);
    for (const z of [6.85, 7.2])
      badge(
        navy,
        [
          [3.97, z],
          [4.15, z - 0.11],
          [4.14, z + 0.12],
        ],
        2,
      );

    wheel(0.17, -5.48, 0.29, 0.18);
    wheel(2.51, 1.78, 0.46, 0.32);
    rod([2.25, 0.46, 1.78], [2.51, 0.46, 1.78], 0.13, light);
    rod([2.25, 0.46, 1.78], [2.28, 1.29, 1.31], 0.085, slate);
    rod([2.28, 1.15, 1.39], [2.34, 2.38, 1.13], 0.135, white);
    rod([2.29, 0.98, 1.48], [2.68, 2.35, 0.45], 0.06, light);
    for (const direction of [-1, 1]) {
      const z = 1.78 + direction * 0.405;
      loft(
        [2.26, 2.76].map((x) => [
          [x, 0, z - 0.15],
          [x, 0.18, z - 0.04],
          [x, 0.18, z + 0.04],
          [x, 0, z + 0.15],
        ]),
        gold,
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.name = "Parked F-14A Tomcat";
  group.add(mesh);
  return group;
}
