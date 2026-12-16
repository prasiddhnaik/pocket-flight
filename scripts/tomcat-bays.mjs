// Take the door skins from the actual painted airframe. Clip each triangle
// against the opening in flight coordinates, carrying its UVs and normals.
export function cutBays(primitive, bays, emit) {
  const keys = primitive.listSemantics();
  const attributes = keys.map((k) => primitive.getAttribute(k));
  const position = keys.indexOf("POSITION");
  const indices = primitive.getIndices().getArray();
  const samples = [];
  function sample(index) {
    return (samples[index] ??= attributes.map((a) => a.getElement(index, [])));
  }
  function interpolate(a, b, t) {
    return a.map((v, i) => v.map((x, j) => x + (b[i][j] - x) * t));
  }
  function cut(polygon, axis, bound, sign) {
    const inside = [],
      outside = [];
    let prev = polygon.at(-1),
      last = (prev[position][axis] - bound) * sign;
    for (const vertex of polygon) {
      const distance = (vertex[position][axis] - bound) * sign;
      if (last * distance < 0) {
        const at = interpolate(prev, vertex, last / (last - distance));
        inside.push(at);
        outside.push(at);
      }
      if (distance >= 0) inside.push(vertex);
      if (distance <= 0) outside.push(vertex);
      prev = vertex;
      last = distance;
    }
    return [inside, outside];
  }
  const hull = [],
    panels = bays.map(() => []);
  for (let i = 0; i < indices.length; i += 3) {
    let remaining = [
      [sample(indices[i]), sample(indices[i + 1]), sample(indices[i + 2])],
    ];
    for (const [k, { bounds }] of bays.entries()) {
      const next = [];
      for (let poly of remaining) {
        if (
          bounds.some(([axis, bound, sign]) =>
            poly.every((v) => (v[position][axis] - bound) * sign < 0),
          )
        ) {
          next.push(poly);
          continue;
        }
        for (const [axis, bound, sign] of bounds) {
          const [inner, outer] = cut(poly, axis, bound, sign);
          if (outer.length >= 3) next.push(outer);
          poly = inner;
          if (poly.length < 3) break;
        }
        if (poly.length >= 3) panels[k].push(poly);
      }
      remaining = next;
    }
    hull.push(...remaining);
  }
  function rebuild(polys) {
    const vertices = new Map(),
      tris = [];
    const index = (v) => {
      if (!vertices.has(v)) vertices.set(v, vertices.size);
      return vertices.get(v);
    };
    for (const poly of polys)
      for (let i = 2; i < poly.length; i++)
        tris.push(index(poly[0]), index(poly[i - 1]), index(poly[i]));
    const p = primitive.clone();
    p.setIndices(
      primitive.getIndices().clone().setArray(new Uint32Array(tris)),
    );
    for (const [i, key] of keys.entries()) {
      const data = new Float32Array([...vertices.keys()].flatMap((v) => v[i]));
      p.setAttribute(key, attributes[i].clone().setArray(data));
    }
    return p;
  }
  for (const [i, panel] of panels.entries()) {
    if (emit && panel.length) emit(bays[i], rebuild(panel));
  }
  return rebuild(hull);
}

// Keep both pieces of a leg rigid. Connected rods are classified as units,
// even when the telescopic piston overlaps the upper barrel.
export function groupStrut(p, front, emit) {
  const pos = p.getAttribute("POSITION"),
    ids = p.getIndices().getArray();
  const sets = new Map(),
    triangles = new Map();
  // Vertices on the seam of a cylinder have different normals but share a point.
  const key = (i) =>
    pos
      .getElement(i, [])
      .map((x) => Math.round(x * 1e5))
      .join(",");
  const root = (i) => {
    while (sets.has(i)) i = sets.get(i);
    return i;
  };
  for (let i = 0; i < ids.length; i += 3) {
    const a = root(key(ids[i]));
    for (let j = 1; j <= 2; j++) {
      const b = root(key(ids[i + j]));
      if (a !== b) sets.set(b, a);
    }
  }
  for (const id of ids) {
    const group = root(key(id));
    if (!triangles.has(group)) triangles.set(group, []);
    triangles.get(group).push(id);
  }
  const pieces = { upper: [], slider: [], axle: [] };
  for (const tri of triangles.values()) {
    const points = tri.map((i) => pos.getElement(i, []));
    const ys = points.map((p) => p[1]),
      zs = points.map((p) => p[2]);
    const base = Math.min(...ys),
      top = Math.max(...ys);
    const depth = Math.max(...zs) - Math.min(...zs);
    const material = p.getMaterial().getName();
    // The long, fixed display-pose braces and hoses are replaced by jointed links.
    if (material === "Rubber") continue;
    if (front && depth > 0.26 && top - base < 0.56) continue;
    if (!front && material === "Brushed alloy" && top - base < 0.14) continue;
    if (
      !front &&
      material === "Gear enamel" &&
      base > -1.7 &&
      top - base > 0.13 &&
      top - base < 1.08
    )
      continue;
    const group =
      material === "Phosphate"
        ? "axle"
        : base < (front ? -1.47 : -1.43)
          ? "slider"
          : "upper";
    pieces[group].push(...tri);
  }
  for (const [name, indices] of Object.entries(pieces)) {
    if (!indices.length) continue;
    const part = p
      .clone()
      .setIndices(p.getIndices().clone().setArray(new Uint32Array(indices)));
    for (const key of p.listSemantics())
      part.setAttribute(
        key,
        p
          .getAttribute(key)
          .clone()
          .setArray(p.getAttribute(key).getArray().slice()),
      );
    emit(name, part);
  }
}
