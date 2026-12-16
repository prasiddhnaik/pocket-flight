import { Batch, outline } from "./nimitz-geometry";
import * as THREE from "three";

const V = THREE.Vector3;
const plate = 0x939fa8,
  edge = 0xbac4c9,
  wall = 0x83909c,
  rib = 0x667684;
const deck = 0x495968,
  recess = 0x273441,
  white = 0xf3f3e9,
  amber = 0xffb64a;

/** Static CVN-68 scenery. Origin at the flight deck, +X starboard and -Z forward. */
export function createNimitzIsland(): THREE.Group {
  const steel = new Batch(),
    glass = new Batch(),
    lights = new Batch();
  const sides = [-1, 1];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    cut = 0,
    batch = steel,
  ) {
    batch.loft(outline(x, y - h / 2, z, w, d, cut), outline(x, y + h / 2, z, w, d, cut), color);
  }
  function beam(a: THREE.Vector3, b: THREE.Vector3, size: number, color = rib) {
    const axis = b.clone().sub(a).normalize();
    const u = new V(0, 1, 0);
    if (Math.abs(axis.y) > 0.99) u.set(1, 0, 0);
    u.cross(axis)
      .normalize()
      .multiplyScalar(size / 2);
    const v = u.clone().cross(axis);
    const end = (p: THREE.Vector3) => [
      p.clone().sub(u).sub(v),
      p.clone().add(u).sub(v),
      p.clone().add(u).add(v),
      p.clone().sub(u).add(v),
    ];
    steel.loft(end(a), end(b), color);
  }
  function drum(x: number, y: number, z: number, bottom: number, top: number, height: number, color: number) {
    const ring = (r: number, level: number) =>
      Array.from(
        { length: 12 },
        (_, i) => new V(x + r * Math.cos((i * Math.PI) / 6), level, z + r * Math.sin((i * Math.PI) / 6)),
      );
    steel.loft(ring(bottom, y), ring(top, y + height), color);
  }
  function dome(x: number, y: number, z: number, r: number) {
    drum(x, y, z, r * 0.76, r * 0.76, r * 0.45, rib);
    drum(x, y + 0.45 * r, z, r * 0.78, r, 0.52 * r, edge);
    drum(x, y + 0.97 * r, z, r, r * 0.85, 0.48 * r, white);
    drum(x, y + 1.45 * r, z, r * 0.85, r * 0.48, 0.37 * r, white);
    drum(x, y + 1.82 * r, z, r * 0.48, r * 0.12, 0.12 * r, white);
  }
  function rail(a: THREE.Vector3, b: THREE.Vector3, height = 0.92) {
    const up = new V(0, height, 0);
    const n = Math.ceil(a.distanceTo(b) / 2.4);
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      beam(p, p.clone().add(up), 0.056, plate);
    }
    for (const t of [0.48, 1])
      beam(a.clone().addScaledVector(up, t), b.clone().addScaledVector(up, t), 0.052, edge);
  }
  function perimeter(points: THREE.Vector3[], height = 0.92) {
    points.forEach((p, i) => rail(p, points[(i + 1) % points.length], height));
  }
  function ladder(x: number, z: number, base: number, top: number) {
    for (const s of sides) box(x, (base + top) / 2, z + s * 0.29, 0.085, top - base, 0.08, deck);
    for (let y = base + 0.25; y < top; y += 0.36) box(x, y, z, 0.06, 0.058, 0.58, edge);
  }

  // The numerals have clipped corners, open counters and an offset black shadow.
  function number68(side: number, center: number) {
    const octagon = (x: number, y: number, w: number, h: number, c: number) => [
      [x + c, y],
      [x + w - c, y],
      [x + w, y + c],
      [x + w, y + h - c],
      [x + w - c, y + h],
      [x + c, y + h],
      [x, y + h - c],
      [x, y + c],
    ];
    for (const eight of [false, true]) {
      const origin = eight ? 0.65 : -4.65;
      const lower = octagon(0.91, 0.87, 2.18, 2.93, 0.28);
      const outer = eight
        ? [
            [0, 0.62],
            [0.62, 0],
            [3.38, 0],
            [4, 0.62],
            [4, 3.8],
            [3.56, 4.25],
            [4, 4.7],
            [4, 7.88],
            [3.38, 8.5],
            [0.62, 8.5],
            [0, 7.88],
            [0, 4.7],
            [0.44, 4.25],
            [0, 3.8],
          ]
        : [
            [0, 0.62],
            [0.62, 0],
            [3.38, 0],
            [4, 0.62],
            [4, 4.08],
            [3.38, 4.7],
            [0.91, 4.7],
            [0.91, 7.35],
            [1.19, 7.63],
            [2.81, 7.63],
            [3.09, 7.35],
            [3.09, 6.38],
            [4, 6.38],
            [4, 7.88],
            [3.38, 8.5],
            [0.62, 8.5],
            [0, 7.88],
          ];
      const paths = [outer, lower];
      if (eight) paths.push(octagon(0.91, 4.7, 2.18, 2.93, 0.28));
      const [contour, ...holes] = paths.map((path) => path.map(([x, y]) => new THREE.Vector2(x, y)));
      const faces = THREE.ShapeUtils.triangulateShape(contour, holes);
      for (const shadow of [true, false]) {
        const pts = paths
          .flat()
          .map(
            ([x, y]) =>
              new V(
                side * (shadow ? 5.435 : 5.49),
                3.04 + y - (shadow ? 0.26 : 0),
                center - side * (origin + x + (shadow ? 0.22 : 0)),
              ),
          );
        const base = steel.vertices(pts, shadow ? 0x202733 : white);
        for (const [a, b, c] of faces) steel.indices.push(base + a, base + b, base + c);
      }
      // Studs along the strokes catch the light at deck level.
      for (const x of [0.46, 3.54]) {
        for (let i = 0; i < 12; i++) {
          if (!eight && x > 1 && i >= 6 && i <= 8) continue;
          box(side * 5.54, 3.87 + i * 0.62, center - side * (origin + x), 0.13, 0.12, 0.12, rib);
        }
      }
      for (const y of [0.45, 4.25, 8.05])
        for (let i = 0; i < 5; i++)
          box(side * 5.54, 3.04 + y, center - side * (origin + 1 + i * 0.5), 0.13, 0.12, 0.12, rib);
    }
    ladder(side * 5.58, center, 0.1, 12.5);
  }

  box(0, 6.25, 0, 10.8, 12.5, 35.6, wall, 1.3);
  box(0, 0.28, 0, 10.98, 0.56, 35.78, deck, 1.35);
  for (const s of sides) {
    number68(s, s < 0 ? 0.15 : -10.55);
    for (const z of s < 0 ? [-15.8, -6.6, 5.9, 12.4] : [-15.8, -7, 0, 7, 10.1]) {
      box(s * 5.412, 6.45, z, 0.03, 11.8, 0.048, rib);
      box(s * 5.5, 1.38, z, 0.16, 2.14, 1.23, deck);
      box(s * 5.6, 1.37, z, 0.085, 1.99, 1.09, plate);
      box(s * 5.67, 1.74, z, 0.08, 0.39, 0.45, recess);
      box(s * 5.69, 1.1, z + 0.28, 0.09, 0.06, 0.33, edge);
      box(s * 5.77, 2.62, z, 0.72, 0.18, 0.92, rib);
      box(s * 5.92, 2.55, z, 0.39, 0.09, 0.67, 0xffecbc, 0, lights);
    }
    for (const z of s < 0 ? [-14.8, -14.36, 7.28, 7.72] : [-4.66, -4.16, 8.52]) {
      box(s * 5.58, 6.35, z, 0.2, 12.15, 0.21, plate);
      for (const y of [1, 4, 7, 10]) box(s * 5.55, y, z, 0.35, 0.13, 0.33, rib);
    }
    for (const z of s < 0 ? [-10.3, 10.2] : [-1.6, 10.2]) {
      box(s * 5.47, 7.4, z, 0.15, 1.76, 3.15, recess);
      for (let i = 0; i < 7; i++) box(s * 5.64, 6.6 + i * 0.25, z, 0.28, 0.1, 3.2, rib);
    }
  }

  // Cantilevered gallery on the outboard side, with two flights of open stairs aft.
  const flights = [
    { x: 6.02, width: 0.84, base: 0, top: 4.35, start: 11.4, end: 16.5 },
    { x: 7.63, width: 1.08, base: 4.35, top: 8.35, start: 16.5, end: 11.4 },
  ];
  for (const { x, width, top: y } of flights) {
    const left = x - width / 2 - 0.05,
      right = x + width / 2 + 0.05;
    box(6.65, y - 0.14, 5.9, 3.3, 0.28, 10.6, plate);
    box((5 + left) / 2, y - 0.14, 13.77, left - 5, 0.28, 5.14, plate);
    box((right + 8.3) / 2, y - 0.14, 13.77, 8.3 - right, 0.28, 5.14, plate);
    box(6.65, y - 0.14, 16.77, 3.3, 0.28, 0.86, plate);
    rail(new V(8.2, y, 1.1), new V(8.2, y, 16.73));
    rail(new V(5.42, y, 0.71), new V(7.91, y, 0.71));
    rail(new V(5.42, y, 17.1), new V(8.2, y, 17.1));
    for (const z of [1.5, 5.5, 9.5, 16.91]) beam(new V(4.95, y - 2, z), new V(8.12, y - 0.24, z), 0.19);
    for (const z of [3.1, 10.2]) box(5.51, y + 1, z, 0.24, 2, 1.08, deck);
  }
  for (const { x, width, base, top, start, end } of flights) {
    const a = new V(x, base + 0.055, start),
      b = new V(x, top, end);
    for (let i = 1; i <= 16; i++) {
      const p = a.clone().lerp(b, i / 16);
      box(x, p.y - 0.055, p.z, width, 0.11, 0.34, edge);
    }
    for (const s of sides) {
      const offset = new V((s * width) / 2, 0, 0);
      beam(a.clone().add(offset), b.clone().add(offset), 0.13, deck);
      rail(a.clone().add(offset), b.clone().add(offset));
    }
  }

  // The three galleries step back from the bow. Slanted panes follow the
  // chamfered corners, with the mullions bridging the lower and upper rims.
  function cabin(x: number, y: number, z: number, w: number, d: number, cut: number) {
    box(x, y + 0.55, z, w, 1.1, d, plate, cut);
    box(x, y + 0.14, z, w + 0.78, 0.28, d + 0.78, rib, cut + 0.18);
    box(x, y + 1.07, z, w + 0.24, 0.14, d + 0.24, edge, cut);
    const lower = outline(x, y + 1.13, z, w, d, cut);
    const upper = outline(x, y + 2.55, z, w + 0.88, d + 0.88, cut + 0.26);
    glass.loft(lower, upper, 0x193b4b);
    lower.forEach((p, i) => {
      const j = (i + 1) % lower.length;
      const count = Math.max(1, Math.round(p.distanceTo(lower[j]) / 1.55));
      for (let k = 0; k < count; k++) {
        const a = p.clone().lerp(lower[j], k / count);
        const b = upper[i].clone().lerp(upper[j], k / count);
        beam(a, b, k === 0 ? 0.19 : 0.12, wall);
        if (i === 0 || i === 4) box(b.x, y + 2.62, b.z + (i === 0 ? -0.27 : 0.27), 0.54, 0.11, 0.12, edge);
      }
    });
    box(x, y + 2.64, z, w + 1.35, 0.22, d + 1.35, deck, cut + 0.44);
    box(x, y + 2.83, z, w + 1.52, 0.19, d + 1.52, edge, cut + 0.48);
    rail(
      new V(x - w / 2 + cut, y + 0.28, z - d / 2 - 0.33),
      new V(x + w / 2 - cut, y + 0.28, z - d / 2 - 0.33),
      0.72,
    );
  }

  box(0, 12.48, 0.05, 13.95, 0.48, 37.95, rib, 1.55);
  box(0, 12.77, 0.05, 14.14, 0.16, 38.14, edge, 1.61);
  for (const s of sides) {
    for (const z of s < 0 ? [-15, -11, -6, 5.8, 9, 13, 16] : [-16, -5, 0, 5, 9, 13, 16]) {
      beam(new V(s * 5.32, 10.45, z), new V(s * 6.85, 12.25, z), 0.26);
      box(s * 6.05, 12.13, z, 1.59, 0.28, 0.23, deck);
    }
    for (const x of [2, 4.05]) {
      beam(new V(s * x, 9.4, -17.7), new V(s * x, 12.51, -20.85), 0.34);
      box(s * x, 12.57, -19.2, 0.37, 0.36, 3.85, rib);
    }
  }
  for (let level = 0; level < 3; level++) {
    const y = 12.85 + level * 2.92;
    const aft = 18.85 - level * 0.68;
    const half = [6.7, 6.36, 6.03][level];
    const depth = aft + 10;
    const z = (aft - 10) / 2;
    box(0, y + 1.44, z, 2 * half - 1.26, 2.88, depth - 0.85, recess, 1.2);
    box(0, y + 0.77, z, half * 2, 1.54, depth, plate, 1.45);
    box(0, y + 2.57, z, half * 2, 0.7, depth, wall, 1.45);
    box(0, y + 1.51, z, half * 2 + 0.14, 0.095, depth + 0.14, edge, 1.48);
    for (const s of sides) {
      for (let k = -6; k < aft - 1; k += 3.15) box(s * (half - 0.45), y + 1.89, k, 0.39, 0.72, 0.18, rib);
      rail(new V(s * (half - 0.08), y + 2.92, -6), new V(s * (half - 0.08), y + 2.92, aft - 1.6), 0.72);
    }
    cabin(-0.35, y, -14.05 + level * 0.29, 15.45 - level * 0.7, 13.85 - level * 0.5, 2.23);
  }
  // Projecting port-side observation cab and its flared, ribbed roof.
  box(-6.77, 14.05, 9.8, 3.86, 0.42, 8.65, rib, 1.12);
  for (const z of [7.2, 9.8, 12.4]) beam(new V(-5.31, 10.75, z), new V(-8.48, 13.92, z), 0.24);
  cabin(-7.3, 14.22, 9.8, 4.25, 7.4, 1.61);
  cabin(-7.25, 17.14, 9.8, 4.65, 7.6, 1.69);
  drum(-7.25, 20.05, 9.8, 3.48, 4.55, 1.37, rib);
  drum(-7.25, 21.42, 9.8, 4.59, 4.59, 0.21, edge);
  for (let i = 0; i < 12; i++) {
    const angle = ((i + 0.5) * Math.PI) / 6;
    const point = (r: number, y: number) => new V(-7.25 + Math.cos(angle) * r, y, 9.8 + Math.sin(angle) * r);
    beam(point(3.39, 20.06), point(4.45, 21.45), 0.13, plate);
  }
  dome(-8.1, 21.63, 10.6, 1.5);

  // Aft landing, access trunk and ventilation grilles.
  box(0, 6.8, 18.95, 9.1, 0.3, 2.75, rib, 0.49);
  rail(new V(-4, 6.95, 20.19), new V(4, 6.95, 20.19));
  ladder(-3.26, 17.97, 0.13, 6.83);
  ladder(3.26, 17.97, 6.95, 12.32);
  for (const x of [-3.66, 0, 3.66]) beam(new V(x, 4.67, 17.68), new V(x, 6.73, 20.07), 0.2);
  for (const s of sides) {
    rail(new V(4.43 * s, 6.95, 17.83), new V(4.43 * s, 6.95, 19.86));
    box(s * 1.44, 3.02, 17.87, 2.18, 2.64, 0.15, recess);
    for (let i = 0; i < 10; i++) box(s * 1.44, 1.84 + i * 0.26, 17.99, 2.21, 0.13, 0.25, rib);
    box(s * 1.25, 8.04, 17.89, 1.31, 2.18, 0.19, deck);
    box(s * 1.25, 8.04, 18.03, 1.14, 2.05, 0.12, plate);
    box(s * 1.25, 8.44, 18.12, 0.53, 0.48, 0.1, recess);
    for (const y of [13.74, 16.66, 19.58]) {
      const z = 18.85 - ((y - 13.74) * 0.68) / 2.92;
      box(s * 3.4, y, z, 1.53, 0.62, 0.63, rib, 0.19);
      box(s * 3.4, y, z + 0.32, 1.31, 0.34, 0.05, deck);
    }
  }

  // Stylized gold wings on the forward bulkhead.
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      beam(
        new V(s * 0.67, 3.06 + i * 0.29, -17.92),
        new V(s * (2.09 + i * 0.42), 3.45 + i * 0.41, -17.92),
        0.23,
        amber,
      );
    }
    beam(new V(0, 2.44, -17.92), new V(s * 0.77, 3.16, -17.92), 0.23, amber);
    beam(new V(s * 0.77, 3.16, -17.92), new V(s * 0.77, 4.48, -17.92), 0.23, amber);
    box(s * 3.67, 5.68, -18.03, 0.94, 0.16, 0.54, deck);
    box(s * 3.67, 5.59, -18.17, 0.81, 0.09, 0.22, 0xffebca, 0, lights);
  }
  box(0, 4.48, -17.92, 1.76, 0.23, 0.23, amber);
  box(0, 3.61, -17.92, 0.24, 1.51, 0.23, amber);

  // Smaller forward shelf, fairings, deck lighting and roof fixtures.
  box(0, 8.9, -19.2, 9.4, 0.32, 3.8, rib, 0.64);
  rail(new V(-4.03, 9.06, -21), new V(4.03, 9.06, -21));
  for (const s of sides) {
    beam(new V(s * 3.3, 6.2, -17.65), new V(s * 3.3, 8.8, -20.88), 0.3);
    dome(s * 3.24, 9.06, -19.53, 1.01);
    dome(s * 4.54, 21.61, -15.55, s === 1 ? 1.57 : 1.13);
    for (let i = 0; i < 6; i++) {
      const x = s * (0.5 + i * 0.86);
      box(x, 22.29, -19.08, 0.085, 1.42, 0.085, rib);
      box(x, 22.96, -19.09, 0.41, 0.37, 0.51, deck);
      box(x, 22.96, -19.36, 0.32, 0.26, 0.055, 0xffefca, 0, lights);
    }
    for (const z of [-12, -9, 1, 5, 15]) {
      const x = s * (z < 0 ? 7.94 : 6.85);
      box(x, 15.69, z, 0.81, 1.4, 0.87, plate, 0.29);
      for (const y of [15.39, 15.99]) box(x + s * 0.98, y, z, 1.49, 0.055, 0.06, deck);
    }
  }
  rail(new V(-5.06, 21.61, -19.14), new V(4.4, 21.61, -19.14));
  rail(new V(-4.45, 21.61, 17.41), new V(4.45, 21.61, 17.41));
  for (const x of [-2.62, 2.62]) {
    drum(x, 21.6, 12.3, 1, 0.77, 2.44, plate);
    dome(x, 24.04, 12.3, 1.32);
    for (const z of [-11.6, 7, 15.5]) {
      box(x, 21.91, z, 2.28, 0.62, 1.94, rib, 0.19);
      for (let i = 0; i < 5; i++) box(x - 0.84 + i * 0.42, 22.26, z, 0.22, 0.09, 1.66, deck);
    }
  }

  // Tapered trunk with three levels of braced yards, cables and pennants.
  const mastZ = 2.45;
  steel.loft(outline(0, 21.58, mastZ, 3.76, 4.65, 0.39), outline(0, 39.45, mastZ, 1.28, 1.74, 0.18), plate);
  drum(0, 21.6, -6.52, 1.26, 0.79, 3.46, rib);
  box(0, 26.88, -6.52, 6.94, 5.01, 0.61, rib, 0.22);
  for (const s of sides) {
    for (let i = -3; i <= 3; i++) box(i * 1.09, 26.88, -6.52 + s * 0.33, 0.084, 5.1, 0.1, plate);
    for (let i = -2; i <= 2; i++) box(0, 26.88 + i * 1.19, -6.52 + s * 0.39, 6.92, 0.07, 0.075, plate);
    beam(new V(s * 2.17, 21.58, 4.91), new V(s * 0.49, 31.5, 3.54), 0.14, rib);
  }
  const halyard = new V(-6.24, 33.37, 3.64);
  beam(halyard, new V(-5.2, 21.62, 6.71), 0.035, edge);
  for (let i = 0; i < 4; i++) {
    const p = halyard.clone().lerp(new V(-5.2, 21.62, 6.71), 0.16 + i * 0.092);
    box(p.x, p.y, p.z + 0.62, 0.045, 0.76, 1.26, [0xc64738, white, 0x195689, amber][i]);
    box(p.x, p.y, p.z + 0.69, 0.06, 0.76, 0.29, [white, 0x195689, white, 0xc64738][i]);
  }
  for (const [y, span, depth] of [
    [27.4, 20, 3.5],
    [33.3, 16.8, 2.81],
    [38.2, 15.3, 2.42],
  ]) {
    box(0, y, mastZ, span, 0.43, depth, deck, 0.34);
    box(0, y + 0.21, mastZ, span + 0.12, 0.15, depth + 0.12, plate, 0.38);
    box(0, y, mastZ, 4.62, 0.54, depth + 3.1, rib, 0.92);
    perimeter(outline(0, y + 0.29, mastZ, span - 0.28, depth - 0.25), 0.81);
    for (const s of sides) {
      const end = s * (span / 2 - 0.38);
      beam(new V(s * 0.75, y - 3.46, mastZ), new V(end * 0.82, y - 0.2, mastZ), 0.23, rib);
      beam(new V(end, y + 0.24, mastZ), new V(end, y + 2.19, mastZ), 0.095, plate);
      box(end, y + 2.17, mastZ, 0.23, 0.26, 0.24, s < 0 ? 0xff4b35 : 0x82f8c5, 0, lights);
      beam(new V(end, y + 0.15, mastZ), new V(s * 4.98, 21.6, s < 0 ? -13 : 14.6), 0.031, deck);
      for (const dx of [1.6, 2.14, 2.68]) {
        box(end - s * dx, y + 0.98, mastZ, 0.08, 1.44, 0.08, edge);
        box(end - s * dx, y + 1.68, mastZ, 0.27, 0.39, 0.24, deck);
      }
    }
  }
  for (const s of sides) {
    const x = s * 3.17;
    beam(new V(x, 38.4, mastZ), new V(x, 42.17, mastZ), 0.11, plate);
    for (let i = 0; i < 4; i++) box(x, 39.65 + i * 0.62, mastZ, 1.68 - i * 0.2, 0.069, 0.075, rib);
    beam(new V(s * 0.94, 38.4, mastZ), new V(0, 43.08, mastZ), 0.116, rib);
  }
  drum(0, 39.4, mastZ, 0.5, 0.22, 3.82, deck);
  drum(0, 43.22, mastZ, 0.13, 0.065, 2.63, plate);
  box(0, 45.93, mastZ, 0.22, 0.19, 0.22, 0xff4a30, 0, lights);
  box(0, 43.2, mastZ, 3.31, 0.18, 0.36, edge);
  beam(new V(0, 21.61, -19), new V(0, 27.36, -28.84), 0.087, plate);

  const island = new THREE.Group();
  island.name = "USS Nimitz • CVN-68 island";
  island.add(
    steel.mesh(
      "Painted steel and markings",
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.78 }),
    ),
    glass.mesh(
      "Bridge glass",
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 0.2,
        metalness: 0.25,
      }),
    ),
    lights.mesh("Island lights", new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
  );
  return island;
}
