"""Read-only Blender measurements for one set of meshes sharing a unique UV atlas."""
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np


def validate(spec):
    def numeric(v):
        return type(v) in (float, int) and math.isfinite(v)

    def vector(key, size):
        v = spec[key]
        if not isinstance(v, list) or len(v) != size or not all(map(numeric, v)):
            raise ValueError(f"{key} needs {size} finite numbers")
        return v

    names = spec["objects"]
    if not isinstance(names, list) or not names or not all(isinstance(n, str) and n.strip() for n in names):
        raise ValueError("List the mesh names sharing this unique atlas")
    if len(set(names)) != len(names):
        raise ValueError("Duplicate mesh names")
    if type(spec["frame"]) is not int or not isinstance(spec["uvMap"], str) or not spec["uvMap"].strip():
        raise ValueError("Specify an integer frame and a named UV map")
    if any(a > b for a, b in zip(vector("minM", 3), vector("maxM", 3))):
        raise ValueError("Inverted world bounds")
    if any(type(v) is not int or v <= 0 for v in vector("atlasPx", 2)):
        raise ValueError("atlasPx must give a positive width and height in pixels")
    low, high = vector("densityPxPerM", 2)
    if not 0 < low <= high:
        raise ValueError("Specify positive ordered texel density limits")
    if not numeric(spec["maxStretch"]) or spec["maxStretch"] < 1:
        raise ValueError("Stretch must be at least 1")
    if not numeric(spec["toleranceM"]) or spec["toleranceM"] < 0:
        raise ValueError("Use a non-negative finite tolerance in metres")


def separated(a, b):
    # The triangles have counterclockwise winding. If every vertex of b is
    # on or outside one edge of a, the interiors do not overlap. Shared edges
    # and vertices are legal. Subtract first to avoid large-origin cancellation.
    for i, (x, y) in enumerate(a):
        u, v = a[i - 1]
        if all((x-u)*(py-v) <= (y-v)*(px-u) for px, py in b):
            return True
    return False


def overlaps(triangles):
    # Sweep by U, then use both triangles' edge normals as separating axes.
    active = []
    for x0, x1, y0, y1, label, points in sorted(triangles):
        active = [t for t in active if t[0] > x0]
        for _, bottom, top, other, shape in active:
            if top > y0 and bottom < y1 and not (separated(shape, points) or separated(points, shape)):
                yield other, label
        active.append((x1, y0, y1, label, points))


def measure(obj, mesh, spec, triangles):
    layer = mesh.uv_layers.get(spec["uvMap"])
    if not layer or not mesh.loop_triangles:
        raise ValueError(f"{obj.name} has no triangles or is missing UV layer {spec['uvMap']}")
    vertices = np.array([v.co[:] for v in mesh.vertices], dtype=float)
    matrix = np.asarray(obj.matrix_world, dtype=float)
    world = vertices @ matrix[:3, :3].T + matrix[:3, 3]
    uv = np.array([p.vector[:] for p in layer.uv], dtype=float)
    if not np.isfinite(world).all() or not np.isfinite(uv).all():
        raise ValueError(f"{obj.name} has non-finite coordinates")
    if uv.min() < 0 or uv.max() > 1:
        raise ValueError(f"{obj.name} extends outside the 0–1 UV tile")
    faces = mesh.loop_triangles
    xyz = world[[t.vertices[:] for t in faces]]
    pixels = uv[[t.loops[:] for t in faces]] * spec["atlasPx"]
    edges = xyz[:, 1:] - xyz[:, :1]
    delta = pixels[:, 1:] - pixels[:, :1]
    area = np.linalg.norm(np.cross(edges[:, 0], edges[:, 1]), axis=1)
    signed = np.linalg.det(delta)
    bad = np.flatnonzero((area <= 1e-12) | (np.abs(signed) <= 1e-10))
    if bad.size:
        raise ValueError(f"{obj.name} has a collapsed mesh or UV triangle at index {bad[0]}")

    # Both areas are doubled. The singular values of the pixel-to-world
    # derivative measure the longest and shortest metres per pixel.
    density = np.sqrt(np.abs(signed) / area)
    axes = np.linalg.svd(np.linalg.solve(delta, edges), compute_uv=False)
    stretch = axes[:, 0] / axes[:, 1]
    if not np.isfinite(stretch).all() or not np.isfinite(density).all():
        raise ValueError(f"{obj.name} has undefined UV density or stretch")
    for i, points in enumerate(pixels.tolist()):
        if signed[i] < 0:
            points.reverse()
        x, y = zip(*points)
        triangles.append((min(x), max(x), min(y), max(y), f"{obj.name} T{i}", points))
    return {
        "triangles": len(faces),
        "minM": xyz.min(axis=(0, 1)).tolist(),
        "maxM": xyz.max(axis=(0, 1)).tolist(),
        "densityPxPerM": [float(density.min()), float(density.max())],
        "maxStretch": float(stretch.max()),
        "worstTriangle": int(stretch.argmax()),
        "reversedUVTriangles": int((signed < 0).sum()),
    }


def run(spec):
    validate(spec)
    scene = bpy.context.scene
    if scene.unit_settings.scale_length != 1:
        raise ValueError("The workflow expects one Blender unit per metre")
    scene.frame_set(spec["frame"])
    if scene.frame_current != spec["frame"]:
        raise ValueError("Frame is outside Blender's supported range")
    graph = bpy.context.evaluated_depsgraph_get()
    parts, triangles, errors = {}, [], []
    for name in spec["objects"]:
        obj = bpy.context.view_layer.objects.get(name)
        if not obj or obj.type != "MESH":
            raise ValueError(f"Missing mesh in active view layer: {name}")
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=graph)
        try:
            mesh.calc_loop_triangles()
            stats = parts[name] = measure(evaluated, mesh, spec, triangles)
        finally:
            evaluated.to_mesh_clear()
        low, high = stats["densityPxPerM"]
        if low < spec["densityPxPerM"][0] or high > spec["densityPxPerM"][1]:
            errors.append(f"{name} outside texel density limits")
        if stats["maxStretch"] > spec["maxStretch"]:
            errors.append(f"{name} exceeds stretch limit at triangle {stats['worstTriangle']}")
    for key, extreme in (("minM", min), ("maxM", max)):
        for i, axis in enumerate("XYZ"):
            actual = extreme(p[key][i] for p in parts.values())
            expected = spec[key][i]
            if abs(actual - expected) > spec["toleranceM"]:
                errors.append(f"{key}.{axis} expected {expected} m, measured {actual:.8g} m")
    for a, b in overlaps(triangles):
        errors.append(f"UV overlap between {a} and {b}")
        if len(errors) >= 10:
            break
    return {"pass": not errors, "file": bpy.data.filepath, "targets": spec, "parts": parts, "errors": errors}


if __name__ == "__main__":
    try:
        result = run(json.loads(Path(sys.argv[-1]).read_text(encoding="utf8")))
    except (KeyError, ValueError, OSError, TypeError, np.linalg.LinAlgError) as exc:
        result = {"pass": False, "errors": [str(exc)]}
    print("@@JSON@@" + json.dumps(result, allow_nan=False))
