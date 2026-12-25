// Build the inlet from the painted nacelle's first ring. Coordinates here are
// local to the flight model (+Z aft). Match the original vertex order at the
// join so the metal edge and the skin share the same silhouette.
import { BufferAttribute, BufferGeometry, Color, Vector3 } from "three";

const steps = 80;
const tau = Math.PI * 2;
const power = (v, p) =>
  Math.abs(v) < 1e-10 ? 0 : Math.sign(v) * Math.abs(v) ** p;

export function intake(doc, shell, side) {
  const position = shell.getAttribute("POSITION");
  if (position.getCount() !== 14 * steps)
    throw Error("Unexpected nacelle rings");
  const vertex = (x, y, z) => new Vector3(side * x, y, z);
  // A narrower chin and a swept-back bottom edge. Blend back into the
  // painted side panels before the first access marks.
  const mouth = [];
  for (let i = 0; i < steps; i++) {
    const a = (i * tau) / steps;
    const u = power(Math.sin(a), 0.15);
    const v = power(Math.cos(a), 0.15);
    const lip = vertex(
      1.285 + 0.064 * v + (0.475 + 0.032 * v) * u,
      -0.27 + 0.485 * v - 0.073 * u,
      -4.18 - 0.341 * v,
    );
    mouth.push(lip);
    const collar = vertex(
      1.29 + 0.066 * v + (0.487 + 0.024 * v) * u,
      -0.279 + 0.495 * v - 0.073 * u,
      -4.046 - 0.317 * v,
    );
    position.setElement(i, lip.toArray());
    position.setElement(steps + i, collar.toArray());
  }
  // Refit just the normals at the two new stations and their shared edge.
  const skin = new BufferGeometry();
  skin.setAttribute("position", new BufferAttribute(position.getArray(), 3));
  skin.setIndex(new BufferAttribute(shell.getIndices().getArray(), 1));
  skin.computeVertexNormals();
  const normal = shell.getAttribute("NORMAL");
  for (let i = 0; i < 3 * steps; i++)
    normal.setElement(
      i,
      new Vector3().fromBufferAttribute(skin.attributes.normal, i).toArray(),
    );

  const points = [],
    colors = [],
    indices = [];
  function ring(row, color) {
    const start = points.length / 3;
    const shade = new Color(color);
    for (const p of row) {
      points.push(...p);
      colors.push(...shade);
    }
    return start;
  }
  function quad(a, b, c, d) {
    if (side > 0) indices.push(a, b, c, a, c, d);
    else indices.push(a, c, b, a, d, c);
  }
  // Clockwise rings seen from ahead. Split normals at the rim, the ramp
  // breaks and the fan surround. Bake in the falloff of light down the duct.
  function strip(rows) {
    let prev;
    for (const [row, color] of rows) {
      const center = row[0].equals(row[steps / 2]);
      const next = ring(center ? [row[0]] : row, color);
      if (prev !== undefined) {
        for (let j = 0; j < steps; j++) {
          const k = (j + 1) % steps;
          if (center) {
            if (side > 0) indices.push(prev + j, prev + k, next);
            else indices.push(prev + j, next, prev + k);
          } else quad(prev + j, prev + k, next + k, next + j);
        }
      }
      prev = next;
    }
  }
  const inset = (s, dz) =>
    mouth.map((p) =>
      vertex(1.285, -0.27, p.z)
        .lerp(p, s)
        .add(new Vector3(0, 0, dz)),
    );
  const inner = inset(0.93, 0.019);
  strip([
    [mouth, 0x888989],
    [inset(0.985, -0.009), 0xe0dfd5],
    [inset(0.955, -0.006), 0xb8b7b0],
    [inner, 0x979994],
  ]);
  function section(z, center, width, top, bottom, slope, roll, exponent) {
    return mouth.map((_, i) => {
      const a = (i * tau) / steps;
      const u = power(Math.sin(a), exponent),
        v = power(Math.cos(a), exponent);
      return vertex(
        center + width * u + roll * v,
        (top + bottom + (top - bottom) * v) / 2 - roll * u,
        z - slope * v,
      );
    });
  }
  const throat = section(
    -3.74,
    1.301,
    0.443,
    -0.037,
    -0.746,
    0.172,
    0.028,
    0.17,
  );
  const ramp = section(-3.39, 1.31, 0.443, -0.126, -0.798, 0.074, 0.015, 0.18);
  const bend = section(-2.94, 1.327, 0.429, -0.171, -0.866, 0, 0, 0.29);
  const end = section(-2.18, 1.351, 0.364, -0.184, -0.912, 0, 0, 1);
  strip([
    [inner, 0xd6d7d2],
    [section(-4.022, 1.297, 0.445, 0.081, -0.73, 0.248, 0.047, 0.16), 0xbfc4c1],
    [throat, 0x949fa1],
  ]);
  strip([
    [throat, 0x858b8b],
    [ramp, 0x6a7173],
  ]);
  strip([
    [ramp, 0x595e61],
    [bend, 0x42484a],
    [end, 0x202629],
  ]);
  // Narrow recessed panel breaks across the overhead ramp.
  for (const row of [throat, ramp]) {
    const top = (i) =>
      row[(i + steps) % steps].clone().add(new Vector3(0, -0.003, 0));
    const edge = Array.from({ length: 19 }, (_, i) => top(i - 9));
    const start = ring(edge, 0x363f40);
    const back = ring(
      edge.map((p) => p.clone().add(new Vector3(0, 0, 0.012))),
      0x666c6b,
    );
    for (let i = 0; i < 18; i++)
      quad(start + i, start + i + 1, back + i + 1, back + i);
  }

  const circle = (radius, z) =>
    section(z, 1.351, radius, -0.548 + radius, -0.548 - radius, 0, 0, 1);
  strip([
    [end, 0x393e40],
    [circle(0.345, -2.189), 0x575c5c],
    [circle(0.339, -2.14), 0x171b1c],
    [circle(0.339, -2.043), 0x101314],
    [circle(0, -2.043), 0x07090a],
  ]);
  for (let i = 0; i < 36; i++) {
    const blade = (t, radius, z) => {
      const a = ((i + t) * tau) / 36;
      return vertex(
        1.351 + radius * Math.sin(a),
        -0.548 + radius * Math.cos(a),
        z,
      );
    };
    const a = ring(
      [blade(0, 0.103, -2.159), blade(0.8, 0.339, -2.126)],
      0x444a4b,
    );
    const b = ring(
      [blade(1, 0.103, -2.075), blade(1.8, 0.339, -2.067)],
      0x101518,
    );
    quad(a, a + 1, b + 1, b);
  }
  strip([
    [circle(0.113, -2.061), 0x181a1c],
    [circle(0.107, -2.16), 0x373b3b],
    [circle(0.084, -2.221), 0x505356],
    [circle(0.048, -2.254), 0x626568],
    [circle(0, -2.267), 0x545759],
  ]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const buffer = position.getBuffer();
  const attr = (array, type = "VEC3") =>
    doc.createAccessor().setType(type).setBuffer(buffer).setArray(array);
  return doc
    .createPrimitive()
    .setAttribute("POSITION", attr(g.attributes.position.array))
    .setAttribute("NORMAL", attr(g.attributes.normal.array))
    .setAttribute("COLOR_0", attr(new Float32Array(colors)))
    .setIndices(attr(g.index.array, "SCALAR"));
}
