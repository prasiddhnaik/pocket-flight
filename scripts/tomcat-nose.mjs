// Cosmetic artwork for the Pocket Flight model. Flight scene coordinates.
// Painted contour and metal recess: VF-84's 205, and USS Hornet's AD-101.
// https://commons.wikimedia.org/wiki/File:F-14A_Tomcat_of_VF-84_in_flight_in_1986.jpg
// https://www.rodbearden.com/California%202019/USS%20Hornet%20Museum/Grumman%20F-14A%20Tomcat%20USN%20162689%20AD-101%203.html
import * as T from "three";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { cutBays } from "./tomcat-bays.mjs";

const tau = Math.PI * 2;
const { smoothstep, lerp } = T.MathUtils;
const start = -8.184,
  end = -6.655,
  join = -7.79;
const top = -0.235,
  bottom = -0.565,
  center = -0.377;
const face = new T.Vector3(-0.622, center, join);

// Collate small mesh details by finish at export. No rendering or procedural
// generation work is needed on a frame, even when inspecting the model.
function finish(doc, name, roughness, metalness, emit) {
  const pieces = [];
  function add(shape, color, at) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (at) g.translate(...at);
    g.deleteAttribute("uv");
    if (!g.attributes.color) {
      const tint = new T.Color(color);
      const n = g.attributes.position.count;
      const colors = new T.Float32BufferAttribute(new Float32Array(3 * n), 3);
      for (let i = 0; i < n; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
      g.setAttribute("color", colors);
    }
    pieces.push(g);
  }
  function save() {
    const g = mergeVertices(mergeGeometries(pieces), 1e-6);
    const material = doc
      .createMaterial(name)
      .setRoughnessFactor(roughness)
      .setMetallicFactor(metalness)
      .setDoubleSided(true);
    const p = doc.createPrimitive().setMaterial(material);
    const attr = (type, array) =>
      doc
        .createAccessor()
        .setBuffer(doc.getRoot().listBuffers()[0])
        .setType(type)
        .setArray(array);
    for (const [key, semantic] of [
      ["position", "POSITION"],
      ["normal", "NORMAL"],
      ["color", "COLOR_0"],
    ])
      p.setAttribute(semantic, attr("VEC3", g.attributes[key].array));
    p.setIndices(attr("SCALAR", g.index.array));
    emit(name, p);
  }
  return { add, save };
}

// A grid of points sharing normals, with optional color variation.
function patch(rows, columns, vertex) {
  const points = [],
    colors = [],
    indices = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= columns; j++) {
      const [p, color] = vertex(i / rows, j / columns, i, j);
      const k = points.length / 3;
      points.push(...p);
      colors.push(...color);
      // +Z crossed with +Y points out of the cheek. The hangar's normal
      // prepass only sees front faces, even on double-sided materials.
      if (i && j)
        indices.push(
          k - columns - 2,
          k,
          k - columns - 1,
          k - columns - 2,
          k - 1,
          k,
        );
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Intersect the original textured triangles before trimming them. This keeps
// the replacement patch flush at its borders, including between loft rings.
function skinSampler(skin) {
  const indices = skin.getIndices().getArray();
  const pos = skin.getAttribute("POSITION");
  const verts = Array.from(
    { length: pos.getCount() },
    (_, i) => new T.Vector3(...pos.getElement(i, [])),
  );
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [
      verts[indices[i]],
      verts[indices[i + 1]],
      verts[indices[i + 2]],
    ];
    if (
      tri.every((p) => p.z < start) ||
      tri.every((p) => p.z > end) ||
      tri.every((p) => p.y > top) ||
      tri.every((p) => p.y < bottom)
    )
      continue;
    triangles.push(tri);
  }
  const ray = new T.Ray(new T.Vector3(), new T.Vector3(1, 0, 0)),
    hit = new T.Vector3();
  return (y, z) => {
    ray.origin.set(-1, y, z);
    for (const [a, b, c] of triangles)
      if (ray.intersectTriangle(a, b, c, false, hit)) return hit.x;
    throw Error("Missing Tomcat cheek at " + [y, z]);
  };
}

export function noseArtwork(doc, skin, display, emit) {
  const surface = skinSampler(skin);
  const paint = finish(doc, "CannonFairing", 0.51, 0.115, emit);
  const steel = finish(doc, "CannonRecess", 0.37, 0.55, emit);
  const width = 0.112;
  const taper = (z) => 1 - smoothstep(z, join + 0.06, end - 0.025);
  // The raised contour narrows aft. The remaining strips follow the
  // original skin all the way to the rectangular cut in the texture.
  function edge(sign, z) {
    const fall = smoothstep(z, join, end);
    return center - 0.067 * fall + sign * width * (1 - 0.61 * fall);
  }
  function point(u, z, metal) {
    const y =
      Math.abs(u) <= 1
        ? edge(u, z)
        : lerp(edge(Math.sign(u), z), u < 0 ? bottom : top, Math.abs(u) - 1);
    const curve = Math.sqrt(Math.max(0, 1 - u * u));
    const blend = smoothstep(z, start + 0.009, join);
    const shift = metal ? 0.119 * blend : -0.111 * taper(z);
    return new T.Vector3(surface(y, z) + curve * shift, y, z);
  }
  // The two skins meet along a horseshoe-shaped return. Place a real hole
  // in that face so the front of the display has parallax at shallow angles.
  const arc = Array.from(
    { length: 33 },
    (_, i) => -Math.cos((i * Math.PI) / 32),
  );
  const levels = [-2, -1.75, -1.5, -1.25, ...arc, 1.25, 1.5, 1.75, 2];
  for (const metal of [true, false]) {
    const steps = metal ? 26 : 72;
    const panel = patch(steps, levels.length - 1, (s, t, i, j) => {
      // The two finishes are quantized separately. Tuck the leading edge
      // beneath the metal rim to keep the join covered after export.
      const z = metal ? lerp(start, join, s) : lerp(join - 0.0001, end, s);
      const u = levels[j];
      const seam = metal
        ? i === 1 || i === steps - 1
        : i === 3 || i === 34 || i === steps - 1;
      const base = new T.Color(metal ? 0x8a8174 : 0xc8c8bf);
      const recess = metal
        ? smoothstep(s, 0.05, 1) * Math.sin(t * Math.PI) * 0.9
        : 0.13 * (1 - smoothstep(s, 0, 0.17));
      const lip = Math.abs(u) === 1 && i < steps - 3 ? 0.72 : 1;
      const weather =
        0.018 * Math.sin(i * 13.4 + j * 9.22) +
        0.015 * Math.cos(i * 6.3 - j * 1.7);
      const shade = (seam ? 0.63 : 1) * lip * (1 - recess + weather);
      const p = point(u, z, metal);
      if (Math.abs(u) === 2 || z === start || z === end) p.x += 0.0007;
      return [p, base.multiplyScalar(shade)];
    });
    (metal ? steel : paint).add(panel);
  }
  const wall = arc.map((u) => point(u, join, true));
  const crown = arc
    .slice(1, -1)
    .reverse()
    .map((u) => point(u, join, false));
  const outline = [...wall, ...crown].map((p) => new T.Vector2(p.x, p.y));
  const circle = Array.from(
    { length: 64 },
    (_, i) =>
      new T.Vector2(
        face.x + 0.084 * Math.cos((i * tau) / 64),
        center + 0.084 * Math.sin((i * tau) / 64),
      ),
  );
  const indices = T.ShapeUtils.triangulateShape(outline, [circle]).flat();
  const surround = new T.BufferGeometry().setFromPoints([
    ...outline,
    ...circle,
  ]);
  surround.translate(0, 0, join);
  surround.setIndex(indices.reverse());
  surround.computeVertexNormals();
  steel.add(surround, 0x635d55);
  steel.add(new T.TorusGeometry(0.084, 0.0045, 8, 64), 0xb0aba1, face);
  // Small flush fasteners around the pale fairing and discolored front lip.
  for (const sign of [-1, 1])
    for (let i = 0; i < 23; i++) {
      const z = start + 0.025 + i * 0.067;
      if (sign > 0 && z >= -7.19) continue;
      const y = edge(sign, z) + sign * 0.012;
      const p = new T.Vector3(surface(y, z) - 0.0005, y, z);
      const g = new T.SphereGeometry(0.0042, 8, 5).scale(0.45, 1, 1);
      steel.add(g, z < join ? 0x625c55 : 0x767570, p);
    }
  // Three short dark grilles on the aft part of the cheek in the
  // in-flight photo of 205. Each follows the bend in the skin.
  for (const [z0, z1, n] of [
    [-7.19, -7.046, 5],
    [-7.014, -6.873, 5],
    [-6.84, -6.747, 3],
  ]) {
    const grating = (a, b, d, color) =>
      paint.add(
        patch(10, 4, (s, t) => {
          const z = lerp(a, b, s);
          const y =
            -0.26 -
            0.025 * smoothstep(z, -7.2, -6.74) -
            (1 - t) * (0.044 + 0.045 * (z + 7.19));
          return [new T.Vector3(surface(y, z) - d, y, z), new T.Color(color)];
        }),
      );
    grating(z0, z1, 0.0028, 0x393937);
    for (let k = 1; k < n; k++) {
      const z = lerp(z0, z1, k / n);
      grating(z - 0.002, z + 0.002, 0.0044, 0x8d8b83);
    }
  }
  paint.save();
  steel.save();
  displayModel(doc, display, emit);
  // Leave a narrow overlap with the original skin. Its quantization grid
  // spans the whole airframe and is coarser than the panel's own grid.
  const inset = 0.0007;
  return cutBays(skin, [
    {
      bounds: [
        [0, -0.39, -1],
        [2, start + inset, 1],
        [2, end - inset, -1],
        [1, bottom + inset, 1],
        [1, top - inset, -1],
      ],
    },
  ]);
}

// Museum-inspired prop. Only closed cosmetic surfaces are represented.
// https://www.hickoryaviationmuseum.org/historical-exhibits/
// https://commons.wikimedia.org/wiki/File:M-61A1_20mm_Vulcan_Cannon_(2834534639).jpg
function displayModel(doc, display, emit) {
  // Keep the artwork's transform on the parent. The front rim is also
  // the particle anchor, independent of the rotor and GLB quantization.
  const orientation = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 1, 0),
    0.026,
  );
  const rim = 0.013;
  const anchor = new T.Vector3(0, 0, -rim)
    .applyQuaternion(orientation)
    .add(face);
  display.setTranslation(anchor.toArray()).setRotation(orientation.toArray());
  const part = (name) =>
    finish(doc, name, 0.41, 0.59, (id, g) => emit(id, g, display));
  let model = part("TomcatRotor");
  const gunmetal = 0x45494b,
    edge = 0x949895,
    charcoal = 0x292b2c,
    black = 0x101214;
  const vector = (x, y, z) => new T.Vector3(x, y, z);
  const add = (g, color, p) => {
    const scale = 1 - 0.18 * smoothstep(p.z, 0.96, 1.22);
    g.translate(...p)
      .scale(scale, scale, 1)
      .translate(0, 0, rim);
    model.add(g, color);
  };
  const disk = (color, r, a, b, x = 0, y = 0, sides = 32) => {
    add(
      new T.CylinderGeometry(r, r, b - a, sides).rotateX(Math.PI / 2),
      color,
      vector(x, y, (a + b) / 2),
    );
  };
  const band = (z, r, t, color) =>
    add(new T.TorusGeometry(r, t, 8, 40), color, vector(0, 0, z));
  const radial = (count, r, fn) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) * tau) / count;
      fn(r * Math.cos(a), r * Math.sin(a), a, i);
    }
  };
  // Front face, six dark, capped recesses and highlights on their edges.
  disk(black, 0.088, 0.036, 0.041);
  disk(gunmetal, 0.079, 0.009, 0.033);
  band(0.01, 0.077, 0.0045, edge);
  disk(edge, 0.013, 0, 0.01);
  disk(black, 0.009, -0.001, 0.001);
  radial(6, 0.052, (x, y) => {
    disk(gunmetal, 0.0175, -0.01, 1.276, x, y, 20);
    disk(black, 0.0148, -0.0107, -0.01, x, y, 20);
    add(
      new T.TorusGeometry(0.016, 0.0022, 6, 20),
      0x858784,
      vector(x, y, -0.0108),
    );
    disk(0x77684c, 0.0184, 1.111, 1.155, x, y, 20);
  });
  for (const z of [0.156, 0.889]) {
    disk(charcoal, 0.075, z, z + 0.022);
    band(z + 0.003, 0.074, 0.0038, edge);
    band(z + 0.02, 0.074, 0.0035, gunmetal);
  }
  model.save();
  model = part("TomcatHousing");
  // Faceted cast shape behind the long bundle. The rings, relief ribs,
  // end cap and contrasting finishes also read in silhouette in the hangar.
  disk(gunmetal, 0.094, 1.224, 1.446, 0, 0, 16);
  disk(0x343637, 0.115, 1.397, 1.666, 0, 0, 24);
  for (const [z, r] of [
    [1.223, 0.097],
    [1.27, 0.097],
    [1.39, 0.117],
    [1.616, 0.117],
    [1.665, 0.115],
  ]) {
    disk(charcoal, r, z, z + 0.018);
    band(z + 0.004, r, 0.0038, 0x686861);
  }
  radial(16, 0.114, (x, y, a, i) => {
    const rib = new RoundedBoxGeometry(0.018, 0.025, 0.17, 1, 0.004).rotateZ(a);
    add(rib, i % 2 ? 0x424749 : 0x515657, vector(x, y, 1.516));
    disk(edge, 0.005, 1.667, 1.672, 0.86 * x, 0.86 * y, 8);
  });
  for (const side of [-1, 1]) {
    add(
      new RoundedBoxGeometry(0.049, 0.066, 0.173, 2, 0.008),
      gunmetal,
      vector(side * 0.093, 0, 1.319),
    );
    for (const z of [1.271, 1.365]) {
      add(
        new T.CylinderGeometry(0.009, 0.009, 0.01, 6).rotateZ(Math.PI / 2),
        edge,
        vector(side * 0.12, 0, z),
      );
    }
  }
  disk(gunmetal, 0.088, 1.677, 1.74);
  disk(charcoal, 0.065, 1.74, 1.776);
  band(1.768, 0.063, 0.005, edge);
  disk(0x171819, 0.032, 1.775, 1.778);
  model.save();
}
