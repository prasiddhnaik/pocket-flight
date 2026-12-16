import * as T from "three";
import { Batch, outline } from "./nimitz-geometry";
import { catapult, deckOutline, deckWires, elevators, nimitz } from "./nimitz-layout";

const V = T.Vector3;
const haze = 0x87939b,
  edge = 0xaab4b8,
  shadow = 0x3d4b55,
  dark = 0x24323e;
const sides = [-1, 1];

export function createHull(map: T.Texture) {
  const root = new T.Group();
  const steel = new Batch(),
    lights = new Batch();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    target = steel,
  ) {
    target.loft(outline(x, y - h / 2, z, w, d), outline(x, y + h / 2, z, w, d), color);
  }
  // A flared bow, narrow waterline, and overhanging, squared transom.
  // Stations list z and half-beam at the waterline and hangar ceiling.
  const stations = [
    [-156, 0.28, 1.5],
    [-148, 2.3, 7.9],
    [-132, 6.6, 12.1],
    [-113, 10.7, 14.9],
    [-90, 15.2, 17.8],
    [-63, 18.2, 20.5],
    [-37, 19.8, 21],
    [0, 20.4, 21],
    [84, 20.4, 21],
    [118, 19.9, 20.5],
    [141, 17.5, 18.7],
    [153, 14.8, 16.8],
    [161, 11, 15.5],
  ];
  function section(y: number, t: number) {
    const side = stations.map(
      ([z, low, high]) =>
        new V(
          T.MathUtils.lerp(low, high, t),
          y,
          z + t * (z < -132 ? (z + 132) * 0.34 : Math.max(0, z - 140) * 0.14),
        ),
    );
    return [...side, ...[...side].reverse().map((p) => new V(-p.x, y, p.z))];
  }
  const water = -nimitz.y;
  steel.loft(section(water - 2, 0), section(water + 0.78, 0.01), 0x242a30);
  steel.loft(section(water + 0.78, 0.01), section(-11.6, 0.46), 0x76858f);
  steel.loft(section(-11.6, 0.46), section(-3.2, 1), haze);
  steel.loft(section(-3.2, 1), section(-1, 1), shadow);

  const shape = new T.Shape(deckOutline.map(([x, z]) => new T.Vector2(x, -z)));
  const fascia = new T.ExtrudeGeometry(shape, { depth: 1.85, bevelEnabled: false })
    .rotateX(-Math.PI / 2)
    .translate(0, -1.88, 0);
  root.add(new T.Mesh(fascia, new T.MeshStandardMaterial({ color: 0x65727b })));
  const deck = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const pos = deck.attributes.position;
  for (let i = 0; i < pos.count; i++)
    deck.attributes.uv.setXY(i, 0.5 + pos.getX(i) / 84, 0.5 - pos.getZ(i) / nimitz.length);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const surface = new T.Mesh(deck, new T.MeshStandardMaterial({ map, roughness: 0.9 }));
  surface.name = "CVN-68 flight deck";
  surface.receiveShadow = true;
  root.add(surface);
  // Outboard gallery walkways, safety net frames, edge lights and scuppers.
  for (const [i, [x, z]] of deckOutline.entries()) {
    const [bx, bz] = deckOutline[(i + 1) % deckOutline.length];
    const len = Math.hypot(bx - x, bz - z),
      ux = (bx - x) / len,
      uz = (bz - z) / len;
    function strip(
      along: number,
      out: number,
      y: number,
      l: number,
      w: number,
      h: number,
      color: number,
      target = steel,
    ) {
      const rim = (dy: number) =>
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => {
          const t = along + (a * l) / 2,
            r = out - (b * w) / 2;
          return new V(x + ux * t + uz * r, y + dy, z + uz * t - ux * r);
        });
      target.loft(rim(-h / 2), rim(h / 2), color);
    }
    strip(len / 2, 0, -0.22, len, 0.19, 0.37, edge);
    strip(len / 2, 0.58, -1.25, len, 1.48, 0.16, shadow);
    for (const y of [-0.98, -0.6, -0.21]) strip(len / 2, 1.28, y, len, 0.07, 0.06, edge);
    for (let t = 0.8; t < len; t += 2.25) {
      strip(t, 1.28, -0.75, 0.08, 0.08, 1.15, haze);
      strip(t, 0.68, -1.48, 0.16, 1.39, 0.35, haze);
      if (t % 9 < 2.25) {
        strip(t, 0.23, -0.08, 0.47, 0.34, 0.26, dark);
        strip(t, 0.23, 0.075, 0.3, 0.24, 0.09, z > 151 ? 0xf1482f : 0x89efff, lights);
      }
    }
  }
  for (const s of sides) {
    // Box galleries carved around the four recessed elevator bays.
    const bays = elevators.filter(([side]) => side === s).map(([, z]) => z);
    let start = -55;
    for (const z of [...bays, 130]) {
      const end = z - 12.5;
      if (end - start < 7) continue;
      const x = s * (s < 0 ? 34 : 33);
      const mid = (start + end) / 2;
      steel.loft(
        outline(s * 20, -10, mid, 3, end - start - 7),
        outline((x + s * 19) / 2, -1.85, mid, Math.abs(x) - 19, end - start),
        0x74828b,
      );
      box(x, -2.39, mid, 1.2, 1.15, end - start, shadow);
      box(x + s * 0.45, -3.05, mid, 0.9, 0.25, end - start, edge);
      for (let i = start + 1; i < end - 1; i += 2.65) {
        box(x + s * 0.61, -2.28, i, 0.1, 0.58, 1.68, dark);
        if (i % 4 > 2) box(x + s * 0.69, -2.26, i, 0.1, 0.19, 0.83, 0xf7d99d, lights);
        box(x + s * 0.2, -1.4, i, 0.5, 0.95, 0.28, haze);
      }
      start = z + 12.5;
    }
    for (const z of bays) {
      box(s * 21.14, -6.2, z, 0.5, 7.9, 21.2, 0x182632);
      box(s * 27.6, -10.23, z, 15.4, 0.52, 23.6, shadow);
      for (const d of [-11.3, 11.3]) {
        box(s * 28.1, -6.1, z + d, 15.7, 8.55, 0.8, haze);
        box(s * 35.8, -6.1, z + d, 0.48, 8.8, 1.1, edge);
      }
      for (let j = -9; j <= 9; j += 3) {
        box(s * 22, -3.3, z + j, 1, 0.18, 1.8, 0xffeaca, lights);
        box(s * 28, -2.23, z + j, 15, 0.76, 0.26, shadow);
      }
    }
    for (const z of [-111, -81, -57, 49, 125, 144]) {
      const x = s * (z < -100 ? 15 : z < -75 ? 18 : z > 138 ? 19 : z > 122 ? 22 : 35);
      steel.loft(outline(x - s * 2.9, -8.1, z, 1.8, 8, 0.84), outline(x, -3.4, z, 7.4, 12, 1.4), haze);
      box(x, -3.25, z, 7.4, 0.35, 10, shadow);
      for (let i = 0; i < 4; i++) box(x + s * 2.65, -2.62, z - 3.8 + 2.35 * i, 1.36, 0.89, 1.85, edge);
    }
    // Gallery windows, drains and vertical strakes along the hangar belt.
    for (let i = 0; i < 53; i++) {
      const z = -35 + i * 2.84;
      if (bays.some((b) => Math.abs(z - b) < 12)) continue;
      const x = s * (20.48 - Math.max(0, z - 84) * 0.018);
      box(x, -10.65, z, 0.72, 0.49, 1.48, shadow);
      box(x + s * 0.36, -10.57, z, 0.12, 0.28, 1.19, dark);
      if (i % 5 === 0) box(x, -13, z + 1.23, 0.34, 5, 0.19, 0x65747f);
    }
    for (const z of [-94, -78, -66, 57, 134]) {
      const x = s * (z < 0 ? 17 + (z + 94) * 0.076 : z > 110 ? 19.2 : 20.8);
      box(x, -7, z, 0.69, 1.9, 5.7, shadow);
      for (let i = 0; i < 5; i++) box(x + s * 0.37, -7.76 + i * 0.36, z, 0.19, 0.11, 5.63, haze);
    }
    for (let z = -134; z < -70; z += 11) box(s * (12 + (z + 134) * 0.105), -3.2, z, 1, 0.9, 2, shadow);
    for (const h of [-2.4, -5.5, -8.5]) {
      box(s * 8, h, 163, 12, 0.43, 2.8, haze);
      for (let j = 0; j < 7; j++) box(s * (2.6 + 1.7 * j), h + 0.45, 164.2, 0.06, 0.98, 0.06, edge);
      box(8 * s, h + 0.94, 164.2, 12, 0.07, 0.08, edge);
    }
  }
  // Recessed cable guides. The moving spans are separate from the hull batch.
  for (const { left, right } of deckWires) {
    for (const { x, z } of [left, right]) {
      box(x, 0.029, z, 1.05, 0.058, 0.55, shadow);
      for (const d of [-0.18, 0.18]) box(x, 0.076, z + d, 0.86, 0.084, 0.085, edge);
      box(x, 0.06, z, 0.76, 0.042, 0.22, dark);
    }
  }
  for (const s of sides) {
    box(catapult.x + s * 0.176, 0.012, -101, 0.085, 0.027, 107, 0xb3b3aa);
    for (let z = -52; z > -152; z -= 4) box(catapult.x + s * 0.49, 0.016, z, 0.085, 0.032, 0.1, dark);
    for (let z = -51; z > -155; z -= 8)
      box(catapult.x + s * 3.68, 0.025, z, 0.18, 0.047, 0.3, 0x92efc4, lights);
  }
  root.add(
    steel.mesh(
      "Hull, galleries and fittings",
      new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.81 }),
    ),
    lights.mesh("Deck lamps", new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
  );
  return root;
}
