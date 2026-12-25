import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from "three";

type Point = [number, number, number];

/** Uncrewed flying wing. One vertex-coloured mesh shared by every opponent.
 * The leading edge, painted tips and canted fins are visible from either side. */
export function interceptorModel() {
  const positions: number[] = [],
    colours: number[] = [];
  const skin = new Color("#77869a"),
    belly = new Color("#404b61"),
    edge = new Color("#cad3da");
  const orange = new Color("#ff632b"),
    dark = new Color("#121b2b");
  function face(colour: Color, ...points: Point[]) {
    for (let i = 2; i < points.length; i++)
      for (const vertex of [points[0], points[i - 1], points[i]]) {
        positions.push(...vertex);
        colours.push(colour.r, colour.g, colour.b);
      }
  }
  for (const side of [-1, 1]) {
    const pt = (x: number, y: number, z: number): Point => [x * side, y, z];
    const nose = pt(0, 0, -8.3),
      front = pt(1.58, 0, -3.2),
      spine = pt(0, 1.26, -2.6);
    const keel = pt(0, -0.82, -2.6),
      shoulder = pt(2.36, 0.14, 1.8),
      aft = pt(0, 0.66, 4.8);
    const rear = pt(2.4, 0.22, 5.2),
      lower = pt(2.27, -0.57, 5.1),
      base = pt(0, -0.59, 4.7);
    face(edge, nose, front, spine);
    face(belly, nose, keel, front);
    face(skin, front, shoulder, spine);
    face(skin, spine, shoulder, rear, aft);
    face(belly, keel, base, lower, front);
    face(dark, front, lower, shoulder);
    face(belly, shoulder, lower, rear);
    face(dark, aft, rear, lower, base);
    face(
      orange,
      pt(0.4, 0.32, 4.95),
      pt(1.94, 0.08, 5.19),
      pt(1.94, -0.32, 5.19),
      pt(0.4, -0.33, 4.95),
    );
    // The wing tapers to a knife edge. The coloured strip is part of the skin.
    const outer = pt(7.7, 0.32, 3.32),
      notch = pt(5.25, 0.12, 4.27),
      stripe = pt(7.7, 0.24, 4.9);
    const tip = pt(9.65, 0.5, 5.36),
      corner = pt(9.65, 0.46, 6.13);
    face(edge, front, outer, shoulder);
    face(skin, outer, stripe, notch, shoulder);
    face(belly, shoulder, notch, rear);
    face(belly, front, pt(2.1, -0.24, 2.7), outer);
    face(belly, pt(2.1, -0.24, 2.7), notch, stripe, outer);
    face(orange, outer, tip, corner, stripe);
    const fin = pt(3.1, 0.21, 1.45),
      trailing = pt(3.17, 0.25, 4.92);
    const cap = pt(4.29, 2.42, 4.5),
      top = pt(4.32, 2.42, 5.74);
    face(belly, fin, cap, top, trailing);
    face(orange, cap, pt(4.55, 2.86, 5.11), pt(4.56, 2.86, 5.91), top);
    face(dark, pt(0, 0.64, -5.8), pt(0.7, 0.75, -3.85), pt(0, 1.43, -3.05));
    face(dark, pt(0.7, 0.75, -3.85), pt(0, 1.43, -3.05), pt(0, 1.15, -1.35));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return new Mesh(
    geometry,
    new MeshStandardMaterial({
      vertexColors: true,
      side: DoubleSide,
      emissive: 0x131c2b,
      roughness: 0.54,
      metalness: 0.2,
    }),
  );
}
