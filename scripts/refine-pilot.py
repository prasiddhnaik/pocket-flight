"""Prepares the marked pilot for pilot:woman and records the shared rig in src/aircraft/pilot-rig.json.

Run with: blender --background --factory-startup --python scripts/refine-pilot.py -- <base.glb> [out.glb]
<base.glb> is the output of scripts/build-pilot.py. The copy this was authored on is in git:
    git show b930bf4:public/assets/pilot/fighter-pilot.glb > base.glb

What it does, in order: names the gear each vertex belongs to (_PART), closes the visor, rounds off the faceted
helmet, collar and sleeves, joins the sleeve seams, cuts extra rings down the sleeves, lays the
life preserver's bands on them, adds a balaclava, night-vision
goggles, a kneeboard, a holster, survival gear and two marks (patch, callsign), sews the gloves, finishes the vest with a zip, panel seams and a hem, adds finger bones and
the shoulder, elbow, knee and roll helpers, and evens the textures out to neutral cloth that src/aircraft/pilot-outfit.ts colours.
"""
import json
import math
import re
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector, kdtree
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "output/pilot-wardrobe/marked.glb"
RIG = ROOT / "src/aircraft/pilot-rig.json"
WIDTH, HEIGHT = 4096, 2048
CELLS = {
    "PANTS": (0, 0, 1024), "GLOVES": (1024, 0, 1024), "JACKET": (2048, 0, 1024), "VEST": (3072, 0, 1024),
    "STRAPS": (0, 1024, 1024), "COLLAR": (1024, 1024, 1024), "H-STRAPS": (2048, 1024, 1024),
    "HELMET": (3072, 1024, 512), "MASK": (3584, 1024, 512), "VISOR": (3072, 1536, 512), "HOSE": (3584, 1536, 512),
}
# The order is the _PART number, shared with src/aircraft/pilot-outfit.ts through pilot-rig.json.
PARTS = ["torso", "legs", "gloves", "boots", "vest", "harness", "collar", "helmet", "trim", "mask", "hose", "head", "kneeboard", "paper", "goggles", "lens", "visor", "patch", "callsign",
         "holster", "pistol", "radio", "flares", "flareCaps", "knife", "knifeGrip", "watch", "dial", "strobe", "beacon", "vestZip", "tailoring"]
FLAT = ("kneeboard", "paper", "lens", "holster", "pistol", "radio", "knife", "knifeGrip", "strobe")
PART = {name: i for i, name in enumerate(PARTS)}
# Per cell: how much of the woven detail survives, the target roughness, and whether bare metal is kept.
CLOTH = {
    "PANTS": (0.28, 0.88, True), "GLOVES": (0.7, 0.62, True), "JACKET": (0.16, 0.82, True), "VEST": (0.35, 0.8, True),
    "STRAPS": (0.7, 0.66, True), "COLLAR": (0.7, 0.62, True), "H-STRAPS": (0.6, 0.6, True),
    "HELMET": (0.35, 0.3, False), "MASK": (0.6, 0.58, False), "VISOR": (0.5, 0.45, False), "HOSE": (0.6, 0.45, True),
}
NEUTRAL = 0.18
MAX_TRIANGLES = json.loads(RIG.read_text())["triangleBudget"]
# Reproduce the shared base mesh. Extra capacity is available for authored detail.
SMOOTHING_TARGET = 49_900
# The left hand seen square on to its back, in metres from HAND_CENTRE: knuckle and tip of each finger.
HAND_CENTRE = Vector((-0.59556, 0.03231, 0.92668))
HAND_ACROSS = Vector((-0.12220, -0.98068, -0.15275))
HAND_UP = Vector((0.61263, -0.19562, 0.76578))
HAND_OUT = Vector((-1, 0, 0.8)).normalized()
PIXEL = 0.3 / 800
FINGERS = {
    "thumb": ((262, 235), (233, 408), (0.42, 0.32, 0.26)),
    "index": ((335, 335), (314, 578), (0.44, 0.3, 0.26)),
    "middle": ((410, 345), (412, 598), (0.44, 0.3, 0.26)),
    "ring": ((472, 335), (496, 556), (0.44, 0.3, 0.26)),
    "little": ((517, 310), (549, 485), (0.44, 0.3, 0.26)),
}


def cell_of(face, uv):
    u = sum(l[uv].uv.x for l in face.loops) / len(face.loops) * WIDTH
    v = (1 - sum(l[uv].uv.y for l in face.loops) / len(face.loops)) * HEIGHT
    return next((k for k, (x, y, s) in CELLS.items() if x <= u < x + s and y <= v < y + s), "PANTS")


def part_of(cell, low, high):
    """The gear a loose piece belongs to, from its texture cell and where it sits on the standing figure."""
    c = (low + high) / 2
    if cell == "JACKET":
        return "legs" if c.z < 0.9 else "vest" if c.y > 0.08 else "torso"
    if cell == "PANTS":
        return "legs"
    if cell == "GLOVES":
        return "gloves" if c.z > 0.5 else "boots"
    if cell == "VEST":
        return "harness" if c.z < 0.95 else "vest"
    if cell == "STRAPS":
        return "harness"
    if cell == "COLLAR":
        return "collar" if c.z > 1.1 else "harness" if c.z > 0.6 else "legs"
    if cell == "H-STRAPS":
        return "trim" if low.z > 1.665 and abs(c.x) > 0.085 else "mask"
    if cell == "HELMET":
        return "helmet" if c.z > 1.5 else "legs"
    if cell == "VISOR":
        return "trim"
    return "mask" if cell == "MASK" else "hose"


def islands(bm, key):
    seen = set()
    for face in bm.faces:
        if face in seen:
            continue
        name, stack, found = key(face), [face], []
        seen.add(face)
        while stack:
            f = stack.pop()
            found.append(f)
            for v in f.verts:
                for g in v.link_faces:
                    if g not in seen and key(g) == name:
                        seen.add(g)
                        stack.append(g)
        yield name, found


def tag_parts(bm):
    layer = bm.faces.layers.int.new("part")
    uv = bm.loops.layers.uv.active
    cells = {f: cell_of(f, uv) for f in bm.faces}
    for cell, faces in list(islands(bm, cells.get)):
        points = [v.co for f in faces for v in f.verts]
        low = Vector([min(p[i] for p in points) for i in range(3)])
        high = Vector([max(p[i] for p in points) for i in range(3)])
        for f in faces:
            f[layer] = PART[part_of(cell, low, high)]
    return layer


def round_off(bm, layer, budget):
    """Splits the edges that cut furthest inside the curve their normals describe, and lifts the new points onto it."""
    wanted = {PART[p] for p in ("helmet", "collar", "torso", "legs", "gloves", "hose", "trim", "vest")}
    while budget > 0:
        bm.normal_update()
        errors = []
        for e in bm.edges:
            if len(e.link_faces) != 2 or e.link_faces[0][layer] not in wanted or e.link_faces[0][layer] != e.link_faces[1][layer]:
                continue
            a, b = e.verts
            turn = a.normal.angle(b.normal, 0)
            tip = e.link_faces[0][layer] == PART["gloves"]
            if turn > (1.7 if tip else 1.0) or e.calc_face_angle(4) > (1.3 if tip else 0.7):
                continue
            weight = {PART["helmet"]: 4.0, PART["collar"]: 2.0, PART["gloves"]: 5.0}.get(e.link_faces[0][layer], 1.0)
            errors.append((e.calc_length() * turn / 8 * weight, e))
        errors.sort(key=lambda t: t[0], reverse=True)
        batch = [e for error, e in errors[: max(1, min(700, budget // 2))] if error > 0.0006]
        if not batch:
            break
        middles = {}
        for e in batch:
            a, b = e.verts
            d = b.co - a.co
            middles[e] = (a.co + b.co) / 2 + (a.normal * d.dot(a.normal) - b.normal * d.dot(b.normal)) * -0.125
        before = sum(len(f.verts) - 2 for f in bm.faces)
        ends = {frozenset(e.verts): p for e, p in middles.items()}
        made = bmesh.ops.subdivide_edges(bm, edges=batch, cuts=1, use_grid_fill=False)
        for v in made["geom_inner"]:
            if not isinstance(v, bmesh.types.BMVert):
                continue
            near = [e.other_vert(v) for e in v.link_edges]
            for i, a in enumerate(near):
                hit = next((ends[frozenset((a, b))] for b in near[i + 1:] if frozenset((a, b)) in ends), None)
                if hit:
                    v.co = hit
                    break
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        budget -= sum(len(f.verts) - 2 for f in bm.faces) - before


def set_zip_aside(bm, layer):
    """The left sleeve's zip is two thin strips over a seam. Closing the seams would sew their edges into the cloth, so they
    wait as a part of their own until lay_zip puts them back."""
    strips = []
    for part, faces in islands(bm, lambda f: f[layer]):
        if part != PART["torso"] or len(faces) < 30:
            continue
        spots = [v.co for f in faces for v in f.verts]
        if max(max(c) - min(c) for c in zip(*spots)) < 0.2 and max(p.x for p in spots) < -0.2 and min(p.z for p in spots) > 1.28:
            strips += faces
    for f in strips:
        f[layer] = -1
    bmesh.ops.remove_doubles(bm, verts=list({v for f in strips for v in f.verts}), dist=0.0005)


def lay_zip(bm, layer, clear=0.0016):
    """Lays the zip on the finished sleeve, no part of it closer than `clear`."""
    sleeve = tree_of(bm, layer, ["torso"])
    strips = [f for f in bm.faces if f[layer] == -1]
    for v in {v for f in strips for v in f.verts}:
        hit, normal, _, _ = sleeve.find_nearest(v.co)
        v.co += normal * max(0.0, clear - (v.co - hit).dot(normal))
    for f in strips:
        f[layer] = PART["torso"]


def lay_bands(bm, layer, reach=0.012, clear=0.0025):
    """The life preserver's bands stood up to 9 mm off the sleeves in the source: lays them on the cloth, with points enough to follow it round."""
    sleeve = tree_of(bm, layer, ["torso"])

    def above(v):
        hit, normal, _, _ = sleeve.find_nearest(v.co)
        return normal, (v.co - hit).dot(normal), (v.co - hit).length

    lies = lambda v: abs(v.co.x) > 0.2 and all(f[layer] == PART["collar"] for f in v.link_faces) and above(v)[2] < reach
    long = [e for e in bm.edges if e.calc_length() > 0.022 and all(lies(v) for v in e.verts)]
    bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3 and f[layer] == PART["collar"]])
    for v in [v for v in bm.verts if v.link_faces and lies(v)]:
        normal, off, _ = above(v)
        v.co += normal * (clear + max(0.0, off - clear) * 0.15 - off)


def close_seams(bm, layer, reach=0.005):
    """The source's panels were thinned one by one, which left slits: pulls each panel's rim onto its neighbour's."""
    cloth = {PART["torso"], PART["legs"]}
    panels = [faces for _, faces in islands(bm, lambda f: f[layer]) if faces[0][layer] in cloth and len(faces) > 40]
    rims = [[e for e in {e for f in faces for e in f.edges} if e.is_boundary] for faces in panels]
    for i, rim in enumerate(rims):
        part = panels[i][0][layer]
        others = [e for j, other in enumerate(rims) if j != i and panels[j][0][layer] == part for e in other]
        if not others:
            continue
        near = kdtree.KDTree(len(others))
        for k, e in enumerate(others):
            near.insert((e.verts[0].co + e.verts[1].co) / 2, k)
        near.balance()
        for v in {v for e in rim for v in e.verts}:
            best = None
            for _, k, _ in near.find_n(v.co, 6):
                a, b = (w.co for w in others[k].verts)
                t = max(0.0, min(1.0, (v.co - a).dot(b - a) / max((b - a).length_squared, 1e-12)))
                at = a.lerp(b, t)
                if best is None or (at - v.co).length < (best - v.co).length:
                    best = at
            if best and (best - v.co).length < reach:
                v.co = best.copy()


def zip_seams(bm, layer, reach=0.002):
    """Gives touching rims the same vertices, so a bent elbow cannot pull the panels apart."""
    for part in (PART["torso"], PART["legs"]):
        rim = [e for e in bm.edges if e.is_boundary and e.link_faces[0][layer] == part]
        verts = {v for e in rim for v in e.verts}
        near = kdtree.KDTree(len(rim))
        for k, e in enumerate(rim):
            near.insert((e.verts[0].co + e.verts[1].co) / 2, k)
        near.balance()
        cuts = {}
        for v in verts:
            for _, k, far in near.find_range(v.co, 0.09):
                a, b = rim[k].verts
                along = b.co - a.co
                t = (v.co - a.co).dot(along) / max(along.length_squared, 1e-12)
                if v not in (a, b) and 0 < t < 1 and min(t, 1 - t) * along.length > reach and (a.co + along * t - v.co).length < reach:
                    cuts.setdefault(k, []).append((t, v.co.copy()))
        for k, points in cuts.items():
            e, start, done = rim[k], rim[k].verts[0], 0.0
            for t, at in sorted(points, key=lambda c: c[0]):
                if t - done < 1e-3:
                    continue
                e, new = bmesh.utils.edge_split(e, start, (t - done) / (1 - done))
                e = next(x for x in new.link_edges if x.is_boundary and start not in x.verts)
                new.co, start, done = at, new, t
                verts.add(new)
        bmesh.ops.remove_doubles(bm, verts=list(verts), dist=reach)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])


def ring_sleeves(bm, layer, bones):
    """Cuts rings across each sleeve, closest at the elbow: the source has long slivers there that fold into a cleft."""
    for side in "LR":
        shoulder, elbow, wrist = (bones[f"{n}_{side}"].head_local for n in ("upperarm", "forearm", "hand"))
        axis = (wrist - shoulder).normalized()
        for step in range(-4, 5):
            at = elbow + axis * step * 0.018
            near = [f for f in bm.faces if f[layer] == PART["torso"] and any((v.co - elbow).length < 0.2 for v in f.verts)]
            geom = list({v for f in near for v in f.verts}) + list({e for f in near for e in f.edges}) + near
            bmesh.ops.bisect_plane(bm, geom=geom, dist=0.004, plane_co=at, plane_no=axis, use_snap_center=False)
        run = elbow - shoulder
        for t in (0.26, 0.36, 0.46, 0.56, 0.66):
            bm.normal_update()
            near = [f for f in bm.faces if f[layer] == PART["torso"] and any(on_sleeve(v.co, v.normal, shoulder, run) for v in f.verts)]
            geom = list({v for f in near for v in f.verts}) + list({e for f in near for e in f.edges}) + near
            bmesh.ops.bisect_plane(bm, geom=geom, dist=0.004, plane_co=shoulder + run * t, plane_no=run.normalized(), use_snap_center=False)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])


def on_sleeve(p, normal, shoulder, run):
    """How far down the upper arm a point of the sleeve is, 0 to 1. None for the flank and the vest side, which face the arm."""
    t = (p - shoulder).dot(run) / run.length_squared
    away = p - shoulder - run * t
    return t if 0 < t <= 1.2 and away.length < 0.12 and away.dot(normal) > 0 else None


def soft_seams(obj):
    """Shades across a panel's rim as one cloth, though the panels do not share vertices."""
    mesh = obj.data
    parts = [round(a.value) for a in mesh.attributes["_PART"].data]
    counts = {}
    for f in mesh.polygons:
        for key in f.edge_keys:
            counts[key] = counts.get(key, 0) + 1
    rim = {v for key, n in counts.items() if n == 1 for v in key}
    normals = [v.normal.copy() for v in mesh.vertices]
    near = kdtree.KDTree(len(rim))
    for v in rim:
        near.insert(mesh.vertices[v].co, v)
    near.balance()
    shaded = list(normals)
    for v in rim:
        same = [normals[w] for _, w, _ in near.find_range(mesh.vertices[v].co, 0.006) if parts[w] == parts[v] and normals[w].dot(normals[v]) > 0.35]
        shaded[v] = sum(same, Vector()).normalized()
    mesh.normals_split_custom_set_from_vertices(shaded)


def close_vents(bm):
    """The glass has two vents with rims turned inwards: removes the rims and domes the glass over them."""
    bm.normal_update()
    for side in (-1, 1):
        centre = Vector((side * 0.037, 0.1205, 1.7335))
        rim = [f for f in bm.faces if abs(f.calc_center_median().x - centre.x) < 0.0185 and abs(f.calc_center_median().z - centre.z) < 0.0105]
        bmesh.ops.delete(bm, geom=rim, context="FACES")
    for edge in list(bm.edges):
        if not edge.is_valid or not edge.is_boundary:
            continue
        loop, v = [edge.verts[0]], edge.verts[1]
        used = {edge}
        while v is not loop[0] and len(loop) < 80:
            loop.append(v)
            following = [e for e in v.link_edges if e.is_boundary and e not in used]
            if not following:
                break
            used.add(following[0])
            v = following[0].other_vert(v)
        middle = sum((p.co for p in loop), Vector()) / len(loop)
        if v is not loop[0] or len(loop) > 60 or not 0.015 < abs(middle.x) < 0.06 or middle.z < 1.715:
            continue
        normal = sum((p.normal for p in loop), Vector()).normalized()
        dome = bm.verts.new(middle + normal * sum((p.co - middle).dot(p.normal) for p in loop) / len(loop) / 2)
        for a, b in zip(loop, loop[1:] + loop[:1]):
            face = bm.faces.new((a, b, dome))
            face.normal_update()
            if face.normal.dot(normal) < 0:
                face.normal_flip()


def add_mesh(bm, layer, part, verts, faces, uvs=None):
    uv = bm.loops.layers.uv.active
    made = [bm.verts.new(v) for v in verts]
    for f in faces:
        face = bm.faces.new([made[i] for i in f])
        face[layer] = PART[part]
        face.smooth = True
        for loop, i in zip(face.loops, f):
            loop[uv].uv = uvs[i] if uvs else (0.7, 0.05)
    return made


def tube(rings, segments=16, caps=True):
    """A lofted tube through (centre, axis u, axis v) rings; u and v carry the radii."""
    verts, faces = [], []
    for c, u, v in rings:
        verts += [c + u * math.cos(t) + v * math.sin(t) for t in (2 * math.pi * i / segments for i in range(segments))]
    for r in range(len(rings) - 1):
        for i in range(segments):
            j = (i + 1) % segments
            faces.append((r * segments + i, r * segments + j, (r + 1) * segments + j, (r + 1) * segments + i))
    if caps:
        faces.append(tuple(reversed(range(segments))))
        faces.append(tuple((len(rings) - 1) * segments + i for i in range(segments)))
        # Rings may run either way along the tube: a negative volume means it came out inside out.
        middle = sum(verts, Vector()) / len(verts)
        corners = [[verts[i] - middle for i in (f[0], f[k], f[k + 1])] for f in faces for k in range(1, len(f) - 1)]
        if sum(a.dot(b.cross(c)) for a, b, c in corners) < 0:
            faces = [tuple(reversed(f)) for f in faces]
    return verts, faces


def box(centre, x, y, z):
    verts = [centre + x * i + y * j + z * k for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
    return verts, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]


def block(centre, x, y, z, bevel=0.0015):
    """A box with its edges broken, so it catches light like a moulded part. x, y and z are half sizes."""
    small = bmesh.new()
    verts, faces = box(centre, x, y, z)
    made = [small.verts.new(v) for v in verts]
    for f in faces:
        small.faces.new([made[i] for i in f])
    bmesh.ops.recalc_face_normals(small, faces=small.faces)
    if bevel:
        bmesh.ops.bevel(small, geom=list(small.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5)
    small.verts.index_update()
    out = [v.co.copy() for v in small.verts], [tuple(v.index for v in f.verts) for f in small.faces]
    small.free()
    return out


def strap(tree, centre, z, half, part, bm, layer, segments=40):
    """A flat band drawn tight round one leg: each spoke takes the outermost cloth on its own side of the crotch."""
    radii, spokes, up = [], [], Vector((0, 0, half))
    origin, sign = Vector((centre.x, centre.y, z)), math.copysign(1, centre.x)

    def cloth(d, h):
        start, reach = 0.02, 0.0
        while found := tree.ray_cast(origin + h + d * start, d, 0.16 - start)[0]:
            if found.x * sign < 0.002:
                break
            reach = (found - origin - h).length
            start = reach + 0.001
        return reach

    for i in range(segments):
        t = 2 * math.pi * i / segments
        spokes.append(Vector((math.cos(t), math.sin(t), 0)))
        radii.append(max(cloth(spokes[-1], h) for h in (-up, up * 0, up)))
    # Webbing bridges the hollows between folds, it never dips into them.
    n = segments
    radii = [max(radii[i], (radii[i - 1] + radii[(i + 1) % n]) / 2) + 0.004 for i in range(n)]
    verts = [origin + d * r + h for h in (-up, up) for d, r in zip(spokes, radii)]
    add_mesh(bm, layer, part, verts, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])


def add_tools(bm, layer, armature, trees):
    """What the pilot carries: sidearm, radio, flares, rescue knife, watch and helmet strobe."""
    bones, up = armature.data.bones, Vector((0, 0, 1))
    put = lambda part, made: add_mesh(bm, layer, part, *made)

    # Sidearm on the front of the left thigh, where the kneeboard clears the cockpit on the right one.
    thigh = bones["thigh_L"].head_local
    out = Vector((-0.42, 0.91, 0)).normalized()
    side = out.cross(up).normalized() * -1  # towards the outside of the leg
    if side.x > 0:
        side = -side
    axis = Vector((thigh.x, -0.01, 0.655))
    hit, _, _, _ = trees["leg"].ray_cast(axis + out * 0.3, -out, 0.4)
    face = hit + out * 0.006
    at = lambda s, o, z: face + side * s + out * o + up * z
    put("holster", block(at(0, 0, 0), side * 0.042, out * 0.004, up * 0.074, 0.003))
    put("holster", block(at(-0.004, 0.021, -0.014), side * 0.0235, out * 0.0165, up * 0.056, 0.005))
    put("holster", block(at(0.014, 0.021, 0.034), side * 0.030, out * 0.0145, up * 0.016, 0.004))
    put("holster", block(at(-0.004, 0.0405, 0.010), side * 0.007, out * 0.0022, up * 0.034, 0.001))
    put("holster", tube([(at(-0.004, 0.021, -0.070 - d), side * r, out * r) for d, r in ((0, 0.017), (0.008, 0.013))], 10))
    for z in (0.612, 0.690):
        strap(trees["leg"], Vector((thigh.x, -0.01, 0)), z, 0.0125, "holster", bm, layer)
    tilt = (side * 0.95 + up * 0.30).normalized()
    across = (up * 0.95 - side * 0.30).normalized()
    put("pistol", block(at(-0.012, 0.021, 0.066), side * 0.0125, out * 0.0115, up * 0.020, 0.002))
    put("pistol", block(at(0.030, 0.021, 0.062), tilt * 0.040, out * 0.0125, across * 0.0155, 0.004))
    put("pistol", block(at(0.068, 0.021, 0.074), tilt * 0.004, out * 0.0140, across * 0.0175, 0.0015))
    put("pistol", block(at(-0.012, 0.021, 0.0885), side * 0.0035, out * 0.0030, up * 0.004, 0.001))

    # Survival radio on the left of the vest, three pen flares on the right, below the belt.
    def on_vest(x, z):
        found, _, _, _ = trees["vest"].ray_cast(Vector((x, 0.5, z)), Vector((0, -1, 0)), 0.6)
        return found
    x, y = Vector((1, 0, 0)), Vector((0, 1, 0))
    c = on_vest(-0.118, 1.150) + y * 0.013
    put("radio", block(c, x * 0.027, y * 0.014, up * 0.036, 0.003))
    put("radio", block(c + y * 0.0155 + up * 0.012, x * 0.018, y * 0.0025, up * 0.013, 0.001))
    put("radio", tube([(c + x * 0.017 + up * (0.036 + d), x * r, y * r) for d, r in ((0, 0.0062), (0.011, 0.0062), (0.013, 0.0042), (0.062, 0.0032), (0.064, 0.002))], 10))
    put("radio", tube([(c - x * 0.013 + up * (0.036 + d), x * 0.007, y * 0.007) for d in (0, 0.009)], 10))
    c = on_vest(0.105, 1.150) + y * 0.004
    put("flares", block(c, x * 0.034, y * 0.004, up * 0.022, 0.0015))
    for i in (-1, 0, 1):
        stem = c + x * (i * 0.0205) + y * 0.012
        put("flares", tube([(stem + up * d, x * r, y * r) for d, r in ((-0.036, 0.0070), (-0.034, 0.0082), (0.024, 0.0082))], 12))
        put("flareCaps", tube([(stem + up * d, x * r, y * r) for d, r in ((0.024, 0.0087), (0.036, 0.0087), (0.039, 0.0060))], 12))
    put("flares", block(c + y * 0.0125 - up * 0.004, x * 0.0335, y * 0.0100, up * 0.0065, 0.002))

    # Rescue knife, handle up, on the outside of the right calf.
    shin = bones["shin_R"].head_local
    out = Vector((0.93, 0.36, 0)).normalized()
    side = out.cross(up).normalized()
    hits = [trees["leg"].ray_cast(Vector((shin.x, 0, z)) + out * 0.3, -out, 0.35)[0] for z in (0.30, 0.36, 0.42)]
    face = max((h for h in hits if h), key=lambda h: h.dot(out)).copy()
    face.z = 0.35
    at = lambda s, o, z: face + side * s + out * o + up * z
    put("knife", block(at(0, 0.008, -0.005), side * 0.0165, out * 0.0075, up * 0.062, 0.003))
    put("knife", block(at(0, 0.008, 0.060), side * 0.021, out * 0.0095, up * 0.005, 0.0015))
    put("knifeGrip", block(at(0, 0.008, 0.100), side * 0.0115, out * 0.0085, up * 0.036, 0.004))
    put("knifeGrip", block(at(0, 0.008, 0.139), side * 0.0140, out * 0.0095, up * 0.004, 0.0015))
    for z in (0.315, 0.385):
        strap(trees["leg"], Vector((shin.x, 0.0, 0)), z, 0.008, "knife", bm, layer)

    # Watch over the left cuff, face on the back of the wrist.
    elbow, wrist = bones["forearm_L"].head_local, bones["hand_L"].head_local
    along = (wrist - elbow).normalized()
    centre = wrist - along * 0.072
    back = (HAND_OUT - along * HAND_OUT.dot(along)).normalized()
    side = along.cross(back)
    rim, middle = [], Vector()
    for i in range(24):
        t = 2 * math.pi * i / 24
        d = back * math.cos(t) + side * math.sin(t)
        found, _, _, _ = trees["arm"].ray_cast(centre + d * 0.12, -d, 0.14)
        rim.append(found + d * 0.0045 if found else centre + d * 0.045)
    put("watch", ([p + along * h for h in (-0.010, 0.010) for p in rim], [(i, (i + 1) % 24, 24 + (i + 1) % 24, 24 + i) for i in range(24)]))
    top = rim[0]
    put("watch", tube([(top + back * h, along * r, side * r) for h, r in ((-0.004, 0.0205), (0.006, 0.0205), (0.0085, 0.0180))], 20))
    put("watch", block(top + side * 0.0215 + back * 0.002, along * 0.0030, side * 0.0025, back * 0.0028, 0.0008))
    put("dial", tube([(top + back * h, along * 0.0150, side * 0.0150) for h in (0.0080, 0.0100)], 20))
    # Ten past ten, and a mark at each quarter.
    def mark(angle, near, far, half):
        way = -along * math.cos(angle) + side * math.sin(angle)
        put("watch", block(top + back * 0.0108 + way * ((near + far) / 2), way * ((far - near) / 2), back.cross(way) * half, back * 0.0004, 0))
    for angle, near, far, half in [(math.radians(d), 0.0112, 0.0138, 0.0006) for d in (0, 90, 180, 270)] + [(math.radians(305), -0.002, 0.0070, 0.0009), (math.radians(60), -0.002, 0.0108, 0.0006)]:
        mark(angle, near, far, half)

    # Strobe on the crown of the helmet.
    found, normal, _, _ = trees["back"].ray_cast(Vector((0, -0.075, 2.1)), Vector((0, 0, -1)), 0.6)
    normal = normal if normal.z > 0 else -normal
    fore = (Vector((0, 1, 0)) - normal * normal.y).normalized()
    put("strobe", block(found + normal * 0.006, Vector((0.017, 0, 0)), fore * 0.026, normal * 0.008, 0.003))
    put("beacon", tube([(found + normal * h + fore * 0.007, Vector((r, 0, 0)), fore * r) for h, r in ((0.013, 0.0125), (0.018, 0.0115), (0.022, 0.0065))], 14))


def round_tips(bm, layer, hand):
    """The source's fingertips are cut to a few flat facets: halves them along a curve."""
    tips = [Vector((t.x * sign, t.y, t.z)) for joints in hand.values() for t in joints[-1:] for sign in (1, -1)]
    edges = [e for e in bm.edges if e.link_faces and e.link_faces[0][layer] == PART["gloves"] and any((v.co - t).length < 0.020 for t in tips for v in e.verts)]
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, smooth=1.0, smooth_falloff="LINEAR", use_smooth_even=True)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])


def thin(bm, layer, part, ratio):
    """Collapses a part's least visible edges, to pay for detail elsewhere."""
    faces = [f for f in bm.faces if f[layer] == PART[part]]
    rest = set(bm.faces) - set(faces)
    copy = bm.copy()
    tag = copy.faces.layers.int[layer.name]
    bmesh.ops.delete(copy, geom=[f for f in copy.faces if f[tag] != PART[part]], context="FACES")
    mesh = bpy.data.meshes.new("thin")
    copy.to_mesh(mesh)
    copy.free()
    obj = bpy.data.objects.new("thin", mesh)
    bpy.context.scene.collection.objects.link(obj)
    modifier = obj.modifiers.new("thin", "DECIMATE")
    modifier.ratio, modifier.use_collapse_triangulate = ratio, True
    done = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bmesh.ops.delete(bm, geom=faces, context="FACES")
    bm.from_mesh(done)
    # New faces take over the memory of deleted ones, so their order says nothing.
    for f in bm.faces:
        if f not in rest:
            f[layer] = PART[part]
    bpy.data.objects.remove(obj)


def balaclava():
    """A cloth-covered head that fills the helmet, so the oxygen mask can come off."""
    # height, half width, front, back
    rows = [
        (1.535, 0.050, 0.030, -0.062), (1.560, 0.052, 0.046, -0.066), (1.572, 0.050, 0.078, -0.070), (1.584, 0.055, 0.092, -0.074),
        (1.598, 0.060, 0.097, -0.079), (1.612, 0.063, 0.094, -0.083), (1.626, 0.066, 0.098, -0.086), (1.642, 0.069, 0.095, -0.088),
        (1.660, 0.071, 0.092, -0.090), (1.682, 0.073, 0.088, -0.091), (1.705, 0.074, 0.088, -0.091), (1.730, 0.073, 0.082, -0.087),
        (1.755, 0.064, 0.064, -0.076), (1.775, 0.044, 0.040, -0.052),
    ]
    segments, verts = 28, []
    for z, half, front, back in rows:
        middle, reach = (front + back) / 2, (front - back) / 2
        for i in range(segments):
            t = 2 * math.pi * i / segments
            c, s = math.cos(t), math.sin(t)
            # Fuller cheeks than an ellipse, narrowing towards the front of the face.
            x = half * math.copysign(abs(c) ** 0.86, c) * (1 - 0.14 * max(0, s) ** 2)
            y = middle + reach * math.copysign(abs(s) ** 0.92, s)
            nose = math.exp(-((x / 0.0125) ** 2)) * math.exp(-(((z - 1.640) / 0.0165) ** 2)) * 0.019 if s > 0 else 0
            brow = math.exp(-((z - 1.690) / 0.011) ** 2) * 0.004 if s > 0.5 else 0
            sockets = math.exp(-(((abs(x) - 0.031) / 0.014) ** 2)) * math.exp(-(((z - 1.668) / 0.011) ** 2)) * 0.010 if s > 0.4 else 0
            verts.append(Vector((x, y + nose + brow - sockets, z)))
    faces = [(r * segments + i, r * segments + (i + 1) % segments, (r + 1) * segments + (i + 1) % segments, (r + 1) * segments + i) for r in range(len(rows) - 1) for i in range(segments)]
    faces.append(tuple((len(rows) - 1) * segments + i for i in range(segments)))
    return verts, faces


def goggles():
    """Binocular night-vision goggles, lowered in front of the visor on a helmet mount."""
    x, y, z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    shells, lenses = [], []
    for side in (-1, 1):
        c = Vector((side * 0.033, 0, 1.690))
        profile = [(0.150, 0.0175), (0.156, 0.0205), (0.170, 0.0205), (0.172, 0.0165), (0.196, 0.0165), (0.198, 0.0195), (0.222, 0.0195), (0.226, 0.0175)]
        shells.append(tube([(c + y * d, x * r, z * r) for d, r in profile], 18))
        lenses.append(tube([(c + y * 0.2262, x * 0.0150, z * 0.0150), (c + y * 0.2275, x * 0.0135, z * 0.0135)], 18))
    shells.append(box(Vector((0, 0.176, 1.713)), x * 0.040, y * 0.009, z * 0.005))
    shells.append(box(Vector((0, 0.158, 1.737)), x * 0.009, y * 0.010, z * 0.026))
    shells.append(box(Vector((0, 0.132, 1.767)), x * 0.018, y * 0.034, z * 0.007))
    return shells, lenses


def sew_vest(bm, layer):
    """Finishes the vest as a sewn shell: a zip between two plackets, a curved seam down each side of the front, a seam across the top and a stiff hem.

    Everything is laid on the vest and marked `_SEWN`, so rig() and scripts/shape-pilot-woman.ts move it exactly as the cloth under it.
    """
    sewn, uv = bm.verts.layers.float.new("_SEWN"), bm.loops.layers.uv.active
    bm.faces.ensure_lookup_table()
    panels = [f for f in bm.faces if f[layer] == PART["vest"]]
    vest = tree_of(bm, layer, ["vest"])
    ahead, up = Vector((0, 1, 0)), Vector((0, 0, 1))

    def front(x, z, lift):
        hit, normal, _, _ = vest.ray_cast(Vector((x, 0.5, z)), -ahead, 0.6)
        if hit is None:
            raise RuntimeError(f"No vest at {x:.3f}, {z:.3f}")
        return hit + (normal if normal.dot(ahead) > 0 else -normal) * lift

    def weave(centre):
        """The vest's own cloth at a point, so what is sewn on has the same weave."""
        spot, _, index, _ = vest.find_nearest(centre)
        loops = panels[index].loops[:3]
        return barycentric_transform(spot, *(loop.vert.co for loop in loops), *(loop[uv].uv.to_3d() for loop in loops)).to_2d()

    def put(part, verts, faces, away=None, uv_at=None, smooth=True, raised=0.0):
        if away:
            a, b, c = (verts[i] for i in faces[len(faces) // 2][:3])
            if (b - a).cross(c - a).dot(away) < 0:
                faces = [tuple(reversed(f)) for f in faces]
        made = add_mesh(bm, layer, part, verts, faces, [uv_at] * len(verts) if uv_at else [weave(v + up * raised) for v in verts] if part == "vest" else None)
        for v in made:
            v[sewn] = 1
            for f in v.link_faces:
                f.smooth = smooth

    def ribbon(line, profile, part="vest", uv_at=None):
        """Cloth along a line of (x, z) points on the front: `profile` holds (offset across, lift) pairs."""
        rows = []
        for i, (x, z) in enumerate(line):
            (ax, az), (bx, bz) = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
            run = Vector((bx - ax, bz - az)).normalized()
            rows += [front(x + run.y * across, z - run.x * across, lift) for across, lift in profile]
        n = len(profile)
        put(part, rows, [(r * n + i, r * n + i + 1, (r + 1) * n + i + 1, (r + 1) * n + i) for r in range(len(line) - 1) for i in range(n - 1)], ahead, uv_at)

    def stitches(line, across, step=0.0125, long=0.0065, half=0.0006, lift=0.0011):
        """A run of thread beside a seam."""
        lengths = [0.0]
        for (ax, az), (bx, bz) in zip(line, line[1:]):
            lengths.append(lengths[-1] + math.hypot(bx - ax, bz - az))
        def at(s):
            i = max(1, next((k for k, l in enumerate(lengths) if l >= s), len(line) - 1))
            (ax, az), (bx, bz), t = line[i - 1], line[i], (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
            run = Vector((bx - ax, bz - az)).normalized()
            return ax + (bx - ax) * t + run.y * across, az + (bz - az) * t - run.x * across, run
        s = step / 2
        while s + long < lengths[-1]:
            corners = []
            for (x, z, run), sides in ((at(s), (-half, half)), (at(s + long), (half, -half))):
                corners += [front(x + run.y * d, z - run.x * d, lift) for d in sides]
            put("vestZip", corners, [(0, 1, 2, 3)], ahead)
            s += step

    # Where the vest starts and ends at the middle of the front.
    found = [z / 1000 for z in range(1050, 1500, 2) if vest.ray_cast(Vector((0, 0.5, z / 1000)), -ahead, 0.46)[0]]
    foot, top = found[0] + 0.030, found[-1] - 0.006
    even = lambda a, b, n: [a + (b - a) * i / n for i in range(n + 1)]

    # The zip, from the cloth up: dark tape, a stitched placket each side, two rows of teeth that mesh, a slider with its pull, and stops.
    # Single points of the atlas: bare steel, and a cloth darker than the vest's.
    steel, tape = Vector((0.31165, 0.38452)), Vector((0.19617, 0.4939))
    middle = [(0, z) for z in even(foot, top, 22)]
    ribbon(middle, [(-0.0100, 0.0020), (0, 0.0020), (0.0100, 0.0020)], uv_at=tape)
    for sign in (-1, 1):
        ribbon(middle, [(sign * d, h) for d, h in ((0.0082, 0.0004), (0.0090, 0.0036), (0.0192, 0.0033), (0.0206, 0.0))])
        stitches(middle, sign * 0.0168, lift=0.0043)

    def metal(verts, faces):
        """A small solid part, each face turned away from its middle and left flat."""
        heart = sum(verts, Vector()) / len(verts)
        turned = []
        for f in faces:
            a, b, c = (verts[i] for i in f[:3])
            turned.append(f if (b - a).cross(c - a).dot(a - heart) > 0 else tuple(reversed(f)))
        put("vestZip", verts, turned, uv_at=steel, smooth=False)

    def stand(z):
        """A flat place to build on at height z: (across, up, out) in metres."""
        spot, along = front(0, z, 0), (front(0, z + 0.008, 0) - front(0, z - 0.008, 0)).normalized()
        across = Vector((1, 0, 0))
        out = along.cross(across).normalized()
        return lambda x, u, h: spot + across * x + along * u + out * h

    def plate(at, outline, low, high, inset):
        """An outline raised from `low` to `high` with a chamfered rim."""
        n, shrink = len(outline), lambda x, u: (x * (1 - inset / max(abs(x), 0.004)), u - math.copysign(inset, u))
        verts = [at(x, u, low) for x, u in outline] + [at(x, u, high - inset) for x, u in outline] + [at(*shrink(x, u), high) for x, u in outline]
        metal(verts, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(2) for i in range(n)] + [tuple(range(2 * n, 3 * n))])

    slide, pitch = top - 0.020, 0.0084
    for sign in (-1, 1):
        for i in range(int((slide - 0.006 - foot - 0.012) / pitch)):
            at = stand(foot + 0.012 + (i + (0.5 if sign > 0 else 0)) * pitch)
            # A square shank on the tape, narrowing to a nose that reaches past the middle.
            metal([at(sign * x, u, h) for h, shank, nose in ((0.0010, 0.0024, 0.0017), (0.0040, 0.0019, 0.0012)) for x, u in ((0.0056, -shank), (0.0056, shank), (-0.0024, nose), (-0.0024, -nose))],
                  [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])

    at = stand(slide)
    plate(at, [(-0.0052, -0.0095), (0.0052, -0.0095), (0.0066, -0.0020), (0.0076, 0.0065), (0.0050, 0.0095), (-0.0050, 0.0095), (-0.0076, 0.0065), (-0.0066, -0.0020)], 0.0012, 0.0062, 0.0010)
    metal([at(x, u, h) for u, h in ((-0.0062, 0.0058), (-0.0040, 0.0094), (0.0040, 0.0094), (0.0062, 0.0058)) for x in (-0.0016, 0.0016)], [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (0, 2, 4, 6), (1, 7, 5, 3)])
    # The pull: a plate with a slot the slider's bridge passes through, and a thicker grip at its end.
    at = stand(slide - 0.0150)
    rim, slot = [(-0.0040, 0.0130), (0.0040, 0.0130), (0.0046, 0.0000), (-0.0046, 0.0000)], [(-0.0023, 0.0108), (0.0023, 0.0108), (0.0023, 0.0040), (-0.0023, 0.0040)]
    for (a, b), (c, d) in zip(zip(rim, rim[1:] + rim[:1]), zip(slot, slot[1:] + slot[:1])):
        metal([at(x, u, h) for h in (0.0068, 0.0086) for x, u in (a, b, d, c)], [(4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6)])
    plate(at, [(-0.0050, 0.0010), (0.0050, 0.0010), (0.0058, -0.0110), (0.0040, -0.0140), (-0.0040, -0.0140), (-0.0058, -0.0110)], 0.0058, 0.0096, 0.0010)
    # A stop on each tape above the slider, and the box that joins them at the foot.
    for sign in (-1, 1):
        metal(*box(stand(top - 0.0060)(sign * 0.0042, 0, 0.0025), Vector((0.0018, 0, 0)), ahead * 0.0016, up * 0.0026))
    plate(stand(foot + 0.0045), [(-0.0066, -0.0045), (0.0066, -0.0045), (0.0066, 0.0045), (-0.0066, 0.0045)], 0.0010, 0.0050, 0.0010)

    # Two curved seams shape the front from the yoke to the hem, inside the moulded side pieces.
    yoke = top - 0.048
    for sign in (-1, 1):
        line = [(sign * (0.056 + 0.022 * math.sin(math.pi * min(1, t * 1.15)) ** 1.2), foot + (yoke - foot) * t) for t in even(0, 1, 12)]
        ribbon(line, [(-0.0042, 0.0), (0, 0.0038), (0.0042, 0.0)])
        ribbon(line, [(sign * 0.0028, 0.0018), (sign * 0.0050, 0.0008)], uv_at=tape)  # The fold's dark line.
        for across in (-0.0075, 0.0075):
            stitches(line, across, 0.0155)
        across_top = [(sign * x, yoke) for x in even(0.0212, 0.098, 5)]
        ribbon(across_top, [(-0.0042, 0.0), (0, 0.0036), (0.0042, 0.0)])
        ribbon(across_top, [(sign * 0.0028, 0.0017), (sign * 0.0050, 0.0008)], uv_at=tape)
        stitches(across_top, 0.0075 * -sign, 0.0155)

    # The hem: a stiff rolled band right round the lower edge.
    count, centre = 40, Vector((0, -0.025, 0))
    spokes, feet, reach = [Vector((math.sin(a), math.cos(a), 0)) for a in (2 * math.pi * i / count for i in range(count))], [], []
    outer = lambda d, z: vest.ray_cast(centre + d * 0.5 + up * z, -d, 0.48)[0]
    for d in spokes:
        feet.append(next(z / 1000 for z in range(1040, 1240, 2) if outer(d, z / 1000)))
    feet = [min(feet[i - 1], feet[i], feet[(i + 1) % count]) for i in range(count)]
    feet = [(feet[i - 1] + feet[i] * 2 + feet[(i + 1) % count]) / 4 for i in range(count)]
    for d, z in zip(spokes, feet):
        reach.append(max((h - centre - up * h.z).length for h in (outer(d, z + dz) for dz in (0.004, 0.010, 0.017, 0.024)) if h))
    reach = [max(r, (reach[i - 1] + reach[(i + 1) % count]) / 2) for i, r in enumerate(reach)]
    profile = ((-0.002, -0.005), (-0.004, 0.0015), (0.002, 0.0048), (0.016, 0.0050), (0.0225, 0.0030), (0.0240, -0.002))
    verts = [centre + d * (r + out) + up * (z + h) for h, out in profile for d, r, z in zip(spokes, reach, feet)]
    middle = spokes[count // 2]
    put("vest", verts, [(k * count + i, k * count + (i + 1) % count, (k + 1) * count + (i + 1) % count, (k + 1) * count + i) for k in range(len(profile) - 1) for i in range(count)], middle, raised=0.028)


def project(tree, centre, across, up, out, columns, rows, lift):
    """A grid of points dropped onto the figure along -out, with 0-1 UVs."""
    verts, faces, uvs = [], [], []
    for j in range(rows + 1):
        for i in range(columns + 1):
            u, v = i / columns, j / rows
            origin = centre + across * (u - 0.5) + up * (v - 0.5) + out * 0.2
            hit, normal, _, _ = tree.ray_cast(origin, -out, 0.4)
            if hit is None:
                raise RuntimeError("A mark misses the figure")
            verts.append(hit + (normal if normal.dot(out) > 0 else -normal) * lift)
            uvs.append((u, v))
    for j in range(rows):
        for i in range(columns):
            a = j * (columns + 1) + i
            faces.append((a, a + 1, a + columns + 2, a + columns + 1))
    return verts, faces, uvs


def tree_of(bm, layer, parts):
    ids = {PART[p] for p in parts}
    index, verts, faces = {}, [], []
    for f in bm.faces:
        if f[layer] not in ids:
            continue
        row = []
        for v in f.verts:
            if v not in index:
                index[v] = len(verts)
                verts.append(v.co.copy())
            row.append(index[v])
        faces.append(row)
    return BVHTree.FromPolygons(verts, faces)


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def finger_joints(points):
    """Joint positions of the left hand's fingers, centred in the glove."""
    def place(pixel):
        flat = HAND_CENTRE + HAND_ACROSS * ((pixel[0] - 400) * PIXEL) + HAND_UP * ((400 - pixel[1]) * PIXEL)
        near = [(p - flat).dot(HAND_OUT) for p in points if ((p - flat) - HAND_OUT * (p - flat).dot(HAND_OUT)).length < 0.011]
        return flat + HAND_OUT * ((min(near) + max(near)) / 2 if near else 0)
    out = {}
    for name, (knuckle, tip, parts) in FINGERS.items():
        a, b, at, joints = place(knuckle), place(tip), 0.0, []
        for part in parts:
            # Follow the glove's own bend between knuckle and tip.
            pixel = tuple(k + (t - k) * at for k, t in zip(knuckle, tip))
            joints.append(place(pixel))
            at += part
        out[name] = joints + [b]
    return out


def add_bones(armature, hand):
    bpy.context.view_layer.objects.active = armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    edit = armature.data.edit_bones
    for side, sign in (("L", 1), ("R", -1)):
        mirror = lambda p: Vector((p.x * sign, p.y, p.z))
        # Helpers that turn half as far as the joint keep its volume when it folds.
        for helper, lower, parent in (("knee", "shin", "thigh"), ("elbow", "forearm", "upperarm")):
            source, bone = edit[f"{lower}_{side}"], edit.new(f"{helper}_{side}")
            bone.head, bone.tail, bone.roll = source.head, source.tail, source.roll
            bone.parent = edit[f"{parent}_{side}"]
        # The shoulder gives half the arm's swing; the rolls share a twist out along the arm instead of wringing one ring of cloth.
        along = lambda a, b, t: edit[f"{a}_{side}"].head.lerp(edit[f"{b}_{side}"].head, t)
        for helper, source, parent, head in (
            ("shoulder", "upperarm", "clavicle", along("upperarm", "forearm", 0)),
            ("upperroll1", "upperarm", "upperarm", along("upperarm", "forearm", 0.1)), ("upperroll2", "upperarm", "upperarm", along("upperarm", "forearm", 0.5)),
            ("foreroll1", "forearm", "forearm", along("forearm", "hand", 0.5)), ("foreroll2", "forearm", "forearm", along("forearm", "hand", 0.9)),
        ):
            source, bone = edit[f"{source}_{side}"], edit.new(f"{helper}_{side}")
            bone.head, bone.tail, bone.roll = head, head + (source.tail - source.head), source.roll
            bone.parent = edit[f"{parent}_{side}"]
        for name, joints in hand.items():
            parent = edit[f"hand_{side}"]
            for i in range(len(joints) - 1):
                bone = edit.new(f"{name}{i + 1}_{side}")
                bone.head, bone.tail = mirror(joints[i]), mirror(joints[i + 1])
                bone.parent = parent
                parent = bone
    bpy.ops.object.mode_set(mode="OBJECT")


def strongest(weights):
    """The four bones a vertex may have, adding up to one."""
    top = sorted(((w, n) for n, w in weights.items() if w > 0.004), reverse=True)[:4]
    total = sum(w for w, _ in top)
    return {n: w / total for w, n in top}


def loose_pieces(mesh, wanted):
    """The wanted vertices, grouped into pieces that touch."""
    spot, root = {}, {}
    def find(a):
        while root[a] != a:
            root[a] = root[root[a]]
            a = root[a]
        return a
    keys = [spot.setdefault(tuple(round(c, 5) for c in v.co), len(spot)) for v in mesh.vertices]
    root = {k: k for k in keys}
    for e in mesh.edges:
        a, b = e.vertices
        if wanted[a] and wanted[b]:
            root[find(keys[a])] = find(keys[b])
    pieces = {}
    for i, yes in enumerate(wanted):
        if yes:
            pieces.setdefault(find(keys[i]), []).append(i)
    return list(pieces.values())


def sewn_on(mesh, wanted):
    """The vertices of the zip and its snaps: loose pieces under 18 cm. Longer ones are panels of the cloth itself."""
    span = lambda piece: max(max(c) - min(c) for c in zip(*(mesh.vertices[i].co for i in piece)))
    return {i for piece in loose_pieces(mesh, wanted) if span(piece) < 0.18 for i in piece}


ARM = ("shoulder", "upperroll1", "upperroll2", "upperarm", "elbow", "forearm", "foreroll1", "foreroll2", "hand")


def joint_blend(p, above, joint, below, half):
    """Weights (upper, helper, lower) around a hinge."""
    axis = ((joint - above).normalized() + (below - joint).normalized()).normalized()
    s = (p - joint).dot(axis) / half
    if abs(s) >= 1:
        return (1.0, 0.0, 0.0) if s < 0 else (0.0, 0.0, 1.0)
    helper = 1 - smoothstep(abs(s))
    return (1 - helper, helper, 0.0) if s < 0 else (0.0, helper, 1 - helper)


def finger_weights(p, side, hand):
    """Weights over one hand's bones: rigid palm, then each finger bending at its joints."""
    q = Vector((p.x * (1 if side == "L" else -1), p.y, p.z))
    flat = lambda v: Vector(((v - HAND_CENTRE).dot(HAND_ACROSS), (v - HAND_CENTRE).dot(HAND_UP)))
    best = None
    for name, joints in hand.items():
        a, b = flat(joints[0]), flat(joints[-1])
        t = max(0.0, min(1.0, (flat(q) - a).dot(b - a) / (b - a).length_squared))
        distance = (flat(q) - a.lerp(b, t)).length
        if best is None or distance < best[0]:
            best = (distance, name)
    _, name = best
    joints, weights, remaining = hand[name], {}, 1.0
    chain = [f"hand_{side}"] + [f"{name}{i + 1}_{side}" for i in range(len(joints) - 1)]
    for i in range(len(joints) - 1):
        direction = (joints[i + 1] - joints[i]).normalized()
        half = 0.011 if i == 0 else 0.0075
        past = smoothstep(((q - joints[i]).dot(direction) + half) / (2 * half))
        weights[chain[i]] = remaining * (1 - past)
        remaining *= past
    weights[chain[-1]] = remaining
    return weights


def rig(body, armature, old, hand, cloth):
    """Old smooth weights for the trunk, hinges for knees and elbows, fingers for the gloves; harness follows the suit."""
    bones = armature.data.bones
    at = {b.name: b.head_local.copy() for b in bones}
    layer = body.data.attributes["_PART"].data
    groups = {b.name: body.vertex_groups.new(name=b.name) for b in bones}

    def base(p):
        hit, _, index, _ = old["tree"].find_nearest(p)
        i, j, k = old["tris"][index]
        shares = barycentric(hit, old["co"][i], old["co"][j], old["co"][k])
        out = {}
        for vertex, share in zip((i, j, k), shares):
            for name, w in old["weights"][vertex].items():
                out[name] = out.get(name, 0) + w * share
        return out

    def hinge(p, weights, normal=None):
        for side in "LR":
            leg = weights.get(f"thigh_{side}", 0) + weights.get(f"shin_{side}", 0)
            if leg > 0:
                up, mid, low = joint_blend(p, at[f"thigh_{side}"], at[f"shin_{side}"], at[f"foot_{side}"], 0.07)
                weights.update({f"thigh_{side}": leg * up, f"knee_{side}": leg * mid, f"shin_{side}": leg * low})
            arm = sum(weights.pop(f"{n}_{side}", 0) for n in ("upperarm", "forearm", "hand"))
            own = arm
            if normal:
                # Below the armpit the sleeve is all arm, right round: a side that still follows the shoulder folds into the other.
                shoulder = at[f"upperarm_{side}"]
                t = on_sleeve(p, normal, shoulder, at[f"forearm_{side}"] - shoulder)
                arm = max(arm, smoothstep(((t or 0) - 0.12) / 0.40))
            if arm > 0:
                # Where cloth is shared between trunk and arm, the shoulder helper takes the middle of the blend.
                trunk = max(0.0, 1 - 2 * arm) / max(1 - own, 1e-6)
                for n in weights:
                    weights[n] *= trunk
                weights[f"shoulder_{side}"] = 1 - abs(2 * arm - 1)
                sleeve(p, side, max(0.0, 2 * arm - 1), weights)
        return weights

    def outer_sleeve(p, side):
        """How far a point must belong to the arm: wholly, on the outside of the sleeve below the shoulder cap."""
        shoulder, elbow = at[f"upperarm_{side}"], at[f"forearm_{side}"]
        run = elbow - shoulder
        t = (p - shoulder).dot(run) / run.length_squared
        away = p - shoulder - run * t
        if t <= 0.08 or away.length > 0.12:
            return 0.0
        outward = Vector((1 if side == "R" else -1, 0, 0.62))
        outward = (outward - run * outward.dot(run) / run.length_squared).normalized()
        facing = away.normalized().dot(outward) if away.length > 1e-6 else 1.0
        return smoothstep((t - 0.08) / 0.20) * smoothstep((facing + 0.35 + max(0.0, t - 0.35) * 5) / 0.5)

    def claim(p, weights):
        for side in "LR":
            arm, own = sum(weights.get(f"{n}_{side}", 0) for n in ("upperarm", "forearm", "hand")), outer_sleeve(p, side)
            if own > arm:
                for n in weights:
                    weights[n] *= own / max(arm, 1e-6) if n[:-2] in ARM and n[-1] == side else (1 - own) / max(1 - arm, 1e-6)
                if arm < 1e-6:
                    weights[f"upperarm_{side}"] = own

    def share(t, names, amount, weights):
        """Spreads an amount over three bones standing at 0.1, 0.5 and 0.9 along a limb."""
        t = max(0.0, min(2.0, (t - 0.1) / 0.4))
        for name, w in zip(names, (max(0.0, 1 - t), 1 - abs(t - 1), max(0.0, t - 1))):
            weights[name] = weights.get(name, 0) + amount * w

    def sleeve(p, side, arm, weights):
        shoulder, elbow, wrist = (at[f"{n}_{side}"] for n in ("upperarm", "forearm", "hand"))
        # The point of the elbow turns over a shorter run than the crook, so it reads as a joint and not as a bent hose.
        up, mid, low = joint_blend(p, shoulder, elbow, wrist, 0.08 - 0.03 * smoothstep((elbow.y - p.y) / 0.03))
        weights[f"elbow_{side}"] = arm * mid
        part_way = lambda a, b: (p - a).dot(b - a) / (b - a).length_squared
        share(part_way(shoulder, elbow), [f"{n}_{side}" for n in ("upperroll1", "upperroll2", "upperarm")], arm * up, weights)
        share(part_way(elbow, wrist), [f"{n}_{side}" for n in ("forearm", "foreroll1", "foreroll2")], arm * low, weights)

    def worn(p, part, weights):
        """Gear is worn on the trunk: it ignores the head, and only the loops round the shoulder give with the arm, part of the way."""
        keep = 0 if part == "legs" else 0.9 * smoothstep((p.z - 1.30) / 0.10)
        trunk = "chest" if p.z > 1.18 else "spine" if p.z > 1.02 else "hips"
        out = {}
        for name, w in weights.items():
            arm = name[:-2] in ARM
            kept = keep if arm else 0 if name in ("neck", "head") else 1
            for bone, some in ((f"shoulder{name[-2:]}" if arm else name, w * kept), (trunk, w * (1 - kept))):
                out[bone] = out.get(bone, 0) + some
        return out

    def spread(chosen, rounds):
        """Evens the weights out along the surface, across split seams, so no single edge takes a whole joint's turn."""
        spot, key = {}, {}
        for i in chosen:
            key[i] = spot.setdefault((sheet[parts[i]], *(round(c, 5) for c in points[i])), len(spot))
        near, mean = [set() for _ in spot], [None] * len(spot)
        for e in body.data.edges:
            a, b = (key.get(v) for v in e.vertices)
            if a is not None and b is not None and a != b:
                near[a].add(b)
                near[b].add(a)
        # Panels that only lie edge to edge count as joined.
        rims = {}
        for e in rim_edges:
            for v in e:
                if v in key:
                    rims[key[v]] = v
        tree = kdtree.KDTree(len(rims))
        for at_spot, v in rims.items():
            tree.insert(points[v], at_spot)
        tree.balance()
        for at_spot, v in rims.items():
            for _, other, _ in tree.find_range(points[v], 0.007):
                if other != at_spot:
                    near[at_spot].add(other)
                    near[other].add(at_spot)
        for i, at_spot in key.items():
            mean[at_spot] = result[i]
        for _ in range(rounds):
            after = []
            for own, around in zip(mean, near):
                mixed = {n: w * (0.5 if around else 1) for n, w in own.items()}
                for other in around:
                    for n, w in mean[other].items():
                        mixed[n] = mixed.get(n, 0) + 0.5 * w / len(around)
                after.append(mixed)
            mean = after
        for i, at_spot in key.items():
            result[i] = dict(mean[at_spot])

    sides = {}
    for f in body.data.polygons:
        for edge in f.edge_keys:
            sides[edge] = sides.get(edge, 0) + 1
    rim_edges = [edge for edge, n in sides.items() if n == 1]
    sheet = {"torso": 0, "legs": 0, "vest": 1, "collar": 2, "hose": 3, "harness": 4}
    points = [v.co for v in body.data.vertices]
    parts = [PARTS[round(layer[i].value)] for i in range(len(points))]
    result, laid = [None] * len(points), []
    trimmings = sewn_on(body.data, [part == "torso" for part in parts])
    if "_SEWN" in body.data.attributes:
        trimmings |= {i for i, a in enumerate(body.data.attributes["_SEWN"].data) if a.value}
    for i, (p, part) in enumerate(zip(points, parts)):
        if part in ("helmet", "trim", "mask", "head", "goggles", "lens", "visor", "callsign", "strobe", "beacon"):
            result[i] = {"head": 1.0}
        elif part in ("holster", "pistol"):
            result[i] = {"thigh_L": 1.0}
        elif part in ("knife", "knifeGrip"):
            result[i] = {"shin_R": 1.0}
        elif part in ("radio", "flares", "flareCaps"):
            # One set of weights for the whole thing, so it moves with the vest but never bends.
            result[i] = worn(Vector((0, 0, 1.15)), "vest", base(Vector((-0.118 if p.x < 0 else 0.105, 0.14, 1.15))))
        elif part in ("kneeboard", "paper"):
            result[i] = {"thigh_R": 1.0}
        elif part == "gloves":
            side = "L" if p.x < 0 else "R"
            result[i] = finger_weights(p, side, hand)
            # The glove's gauntlet turns with the cuff but does not tip with the wrist.
            wrist, elbow = at[f"hand_{side}"], at[f"forearm_{side}"]
            palm = f"hand_{side}"
            past = smoothstep(((p - wrist).dot((wrist - elbow).normalized()) + 0.022) / 0.044)
            result[i][f"foreroll2_{side}"] = result[i].get(palm, 0) * (1 - past)
            result[i][palm] = result[i].get(palm, 0) * past
        elif part in ("harness", "patch", "watch", "dial") or i in trimmings:
            laid.append(i)
        else:
            weights = base(p)
            if part == "torso":
                weights["neck"] = weights.get("neck", 0) + weights.pop("head", 0)
            result[i] = worn(p, part, weights) if part in ("vest", "collar", "legs") else weights
    cloth_only = [i for i, part in enumerate(parts) if part in sheet and part != "harness" and i not in trimmings]
    for rounds in (30, 8):
        for i in cloth_only:
            if parts[i] == "torso":
                claim(points[i], result[i])
        spread(cloth_only, rounds)
    # After the evening out: a hinge has its own width, and must not creep up the limb.
    for v, part, weights in zip(body.data.vertices, parts, result):
        if part in ("torso", "legs") and weights:
            hinge(v.co, weights, v.normal if part == "torso" else None)
    # The armpit is where sleeve and flank face each other: even out the step between them.
    pits = [at[f"upperarm_{side}"].lerp(at[f"forearm_{side}"], 0.2) for side in "LR"]
    fade = {i: smoothstep((0.17 - min((points[i] - pit).length for pit in pits)) / 0.08) for i in cloth_only if parts[i] == "torso"}
    fade = {i: amount for i, amount in fade.items() if amount > 0}
    sharp = {i: result[i] for i in fade}
    spread(list(fade), 12)
    for i, amount in fade.items():
        result[i] = {n: result[i].get(n, 0) * amount + sharp[i].get(n, 0) * (1 - amount) for n in {*result[i], *sharp[i]}}
    # Panels that meet at a seam there move as one, or the seam opens.
    rim = sorted({v for edge in rim_edges for v in edge if parts[v] == "torso" and result[v] and any((points[v] - pit).length < 0.15 for pit in pits)})
    tree = kdtree.KDTree(len(rim))
    for v in rim:
        tree.insert(points[v], v)
    tree.balance()
    joined = {}
    for v in rim:
        near, joined[v] = [w for _, w, _ in tree.find_range(points[v], 0.009)], {}
        for w in near:
            for n, share_of in result[w].items():
                joined[v][n] = joined[v].get(n, 0) + share_of / len(near)
    result = [joined.get(i, w) for i, w in enumerate(result)]
    # The front of the suit, where the vest covers it, bends with the vest, or its own seam comes through as the pilot leans forward.
    over = [i for i in cloth_only if parts[i] == "vest"]
    tree = kdtree.KDTree(len(over))
    for i in over:
        tree.insert(points[i], i)
    tree.balance()
    for i in cloth_only if over else ():
        x, y, z = points[i]
        amount = smoothstep((0.14 - abs(x)) / 0.04) * smoothstep(y / 0.04) * smoothstep((z - 1.08) / 0.04) * smoothstep((1.40 - z) / 0.04)
        if parts[i] != "torso" or not amount:
            continue
        near = [(result[v], 1 / (far + 0.004)) for _, v, far in tree.find_n(points[i], 6)]
        whole = sum(pull for _, pull in near)
        mixed = {n: w * (1 - amount) for n, w in result[i].items()}
        for weights, pull in near:
            for n, w in weights.items():
                mixed[n] = mixed.get(n, 0) + w * amount * pull / whole
        result[i] = mixed
    result = [w and strongest(w) for w in result]
    # Webbing and patches lie on the suit: they take the weights of the cloth under them.
    under = cloth.setdefault("weights", result)

    def beneath(p):
        hit, _, index, _ = cloth["tree"].find_nearest(p)
        corners, weights = cloth["tris"][index], {}
        for vertex, share in zip(corners, barycentric(hit, *(cloth["co"][c] for c in corners))):
            for name, w in under[vertex].items():
                weights[name] = weights.get(name, 0) + w * share
        return weights

    # The life preserver's straps run on round each sleeve, and there they go where the sleeve goes.
    for piece in loose_pieces(body.data, [part == "collar" for part in parts]):
        if max(abs(points[i].x) for i in piece) < 0.25:
            continue
        for i in piece:
            weights = beneath(points[i])
            lies = smoothstep(sum(w for n, w in weights.items() if n[:-2] in ARM) / 0.3)
            mixed = {n: w * (1 - lies) for n, w in result[i].items()}
            for n, w in weights.items():
                mixed[n] = mixed.get(n, 0) + w * lies
            result[i] = strongest(mixed)
        spread(piece, 2)
    for i in laid:
        weights = beneath(points[i])
        result[i] = worn(points[i], "harness", weights) if parts[i] == "harness" else strongest(weights)
    spread([i for i in laid if parts[i] == "harness"], 28)
    for i, weights in enumerate(result):
        for name, w in strongest(weights).items():
            groups[name].add([i], w, "REPLACE")


def barycentric(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    d = d00 * d11 - d01 * d01
    if abs(d) < 1e-18:
        return (1.0, 0.0, 0.0)
    v, w = (d11 * d20 - d01 * d21) / d, (d00 * d21 - d01 * d20) / d
    return (1 - v - w, v, w)


def blur(a, radius):
    """Three box passes, close to a Gaussian, with the edges held."""
    for axis in (0, 1):
        for _ in range(3):
            pad = [(0, 0)] * a.ndim
            pad[axis] = (radius + 1, radius)
            total = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
            hi = np.take(total, range(2 * radius + 1, total.shape[axis]), axis=axis)
            lo = np.take(total, range(0, total.shape[axis] - 2 * radius - 1), axis=axis)
            a = (hi - lo) / (2 * radius + 1)
    return a


def pixels(image):
    w, h = image.size
    a = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1]


def save_image(name, rgb, colour, folder):
    h, w, _ = rgb.shape
    image = bpy.data.images.new(name, w, h, alpha=False)
    image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    image.pixels.foreach_set(np.dstack([rgb, np.ones((h, w))])[::-1].astype(np.float32).ravel())
    image.filepath_raw, image.file_format = str(folder / f"{name}.jpg"), "JPEG"
    bpy.context.scene.render.image_settings.quality = 90
    image.save(quality=90)
    loaded = bpy.data.images.load(str(folder / f"{name}.jpg"))
    loaded.name = name
    loaded.colorspace_settings.name = image.colorspace_settings.name
    return loaded


def glove_detail(bm, layer, hand):
    """Sewing for the plain gloves, drawn on their texture from the shape of the hand: (rows, columns, height in metres,
    leather 0-1, metres a texel, texels drawn on). Both hands share the texture, so only the left one is measured."""
    w, h = 4096, 2048
    uv = bm.loops.layers.uv.active
    bm.normal_update()
    faces = [f for f in bm.faces if f[layer] == PART["gloves"] and f.calc_center_median().x < 0]
    spots = np.array([[(l[uv].uv.x * w - 0.5, (1 - l[uv].uv.y) * h - 0.5) for l in f.loops[:3]] for f in faces])
    low, high = np.floor(spots.min((0, 1))).astype(int) - 8, np.ceil(spots.max((0, 1))).astype(int) + 9
    size = (high[1] - low[1], high[0] - low[0])
    place, normal, drawn = np.zeros((*size, 3)), np.zeros((*size, 3)), np.zeros(size, bool)
    area = [0.0, 0.0]
    for f, tri in zip(faces, spots - low):
        (ax, ay), (bx, by), (cx, cy) = tri
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1e-9:
            continue
        area[0] += f.calc_area()
        area[1] += abs(det) / 2
        x0, y0 = np.maximum(np.floor(tri.min(0)).astype(int) - 1, 0)
        x1, y1 = np.ceil(tri.max(0)).astype(int) + 2
        yy, xx = np.mgrid[y0:min(y1, size[0]), x0:min(x1, size[1])]
        b = ((xx - ax) * (cy - ay) - (cx - ax) * (yy - ay)) / det
        c = ((bx - ax) * (yy - ay) - (xx - ax) * (by - ay)) / det
        # A little past each edge, so neighbouring islands never show an undrawn rim.
        edge = 1.5 / math.sqrt(abs(det))
        hit = (b > -edge) & (c > -edge) & (b + c < 1 + edge)
        shares = np.stack([1 - b - c, b, c], -1)[hit]
        place[yy[hit], xx[hit]] = shares @ np.array([v.co for v in f.verts])
        normal[yy[hit], xx[hit]] = shares @ np.array([v.normal for v in f.verts])
        drawn[yy[hit], xx[hit]] = True
    normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-9)
    back = normal @ np.array(HAND_OUT)
    ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    bell = lambda d, r: np.exp(-(d / r) ** 2)
    flat = np.stack([(place - np.array(HAND_CENTRE)) @ np.array(v) for v in (HAND_ACROSS, HAND_UP)], -1)

    nearest, run, bends = np.full(size, 9.0), np.zeros(size), np.zeros(size)
    height = np.zeros(size)
    top, under = ease((back - 0.05) / 0.35), ease((-back - 0.05) / 0.35)
    for name, joints in hand.items():
        points, lengths = [np.array(j) for j in joints], [0.0]
        for a, b in zip(points, points[1:]):
            lengths.append(lengths[-1] + np.linalg.norm(b - a))
        far, along = np.full(size, 9.0), np.zeros(size)
        for i, (a, b) in enumerate(zip(points, points[1:])):
            t = ((place - a) @ (b - a)) / ((b - a) @ (b - a))
            t = np.clip(t, -1 if i == 0 else 0, 1)
            d = np.linalg.norm(place - a - t[..., None] * (b - a), axis=-1)
            closer = d < far
            far, along = np.where(closer, d, far), np.where(closer, lengths[i] + t * (lengths[i + 1] - lengths[i]), along)
        mine = far < nearest
        nearest, run = np.where(mine, far, nearest), np.where(mine, along, run)
        folds = np.zeros(size)
        for joint in lengths[1:-1]:
            d = along - joint
            # Three soft folds over each joint, one sharp crease inside it.
            folds += top * 0.0010 * bell(d, 0.0068) * np.cos(2 * math.pi * d / 0.0048) - under * 0.0011 * bell(d, 0.0015)
        # A nail-side seam round the fingertip.
        folds += 0.0005 * bell(along - (lengths[-1] - 0.017), 0.0011) * top
        bends = np.where(mine, folds, bends)
        if name != "thumb":
            height += top * 0.0022 * bell(np.linalg.norm(place - points[0], axis=-1), 0.0125)
    finger = ease((run - 0.004) / 0.010) * (nearest < 0.03)
    height += bends * finger
    # The seam where the back of the hand meets the leather, with its stitches.
    seam = bell(back, 0.16)
    stitch = 0.5 + 0.5 * np.cos(2 * math.pi * np.where(finger > 0.5, run, flat[..., 1]) / 0.0034)
    height += seam * (0.0010 + 0.0008 * stitch)
    # Three raised lines run back from between the knuckles, and elastic gathers the wrist.
    knuckles = [np.array([(joints[0] - HAND_CENTRE).dot(HAND_ACROSS), (joints[0] - HAND_CENTRE).dot(HAND_UP)]) for n, joints in hand.items() if n != "thumb"]
    for a, b in zip(knuckles, knuckles[1:]):
        start = (a + b) / 2
        end = np.array([start[0] * 0.72, 0.060])
        t = np.clip(((flat - start) @ (end - start)) / ((end - start) @ (end - start)), 0.08, 1)
        height += top * 0.0008 * bell(np.linalg.norm(flat - start - t[..., None] * (end - start), axis=-1), 0.0013)
    gather = ease((flat[..., 1] - 0.064) / 0.004) * ease((0.088 - flat[..., 1]) / 0.004)
    height += top * gather * bell(flat[..., 0], 0.024) * 0.0006 * np.cos(2 * math.pi * flat[..., 1] / 0.0046)
    leather = ease((0.02 - back) / 0.12)
    height += leather * 0.00012 * blur(np.random.default_rng(7).normal(size=size), 1) * 2
    height[~drawn] = 0
    return low, height, leather, math.sqrt(area[0] / area[1]), drawn


def sew_gloves(colour, orm, normals, glove):
    low, height, leather, texel, drawn = glove
    rows, columns = height.shape
    c = np.s_[low[1]:low[1] + rows, low[0]:low[0] + columns]
    # Folds hold shadow and wear pale along their tops.
    relief = np.clip((height - blur(height, 6)) / 0.0007, -1, 1)
    shade = np.exp(np.where(relief < 0, relief * 0.5, relief * 0.18)) * (1 - 0.30 * leather)
    colour[c] = np.where(drawn[..., None], np.clip(colour[c] * shade[..., None] ** (1 / 2.2), 0, 1), colour[c])
    half = lambda a: a[:rows // 2 * 2, :columns // 2 * 2].reshape(rows // 2, 2, columns // 2, 2).mean((1, 3))
    y, x = low[1] // 2, low[0] // 2
    small, on = half(height), half(drawn.astype(float)) > 0.5
    o = np.s_[y:y + rows // 2, x:x + columns // 2]
    orm[o][..., 1][on] = np.clip(orm[o][..., 1] - 0.16 * half(leather), 0.25, 1)[on]
    down, across = np.gradient(small, texel * 2)
    n = normals[o] * 2 - 1
    slope = np.stack([n[..., 0] / np.maximum(n[..., 2], 0.2) * 0.6 - across, n[..., 1] / np.maximum(n[..., 2], 0.2) * 0.6 + down, np.ones_like(small)], -1)
    slope /= np.linalg.norm(slope, axis=-1, keepdims=True)
    normals[o] = np.where(on[..., None], slope * 0.5 + 0.5, normals[o])


def neutral_textures(material, folder, glove):
    """Evens every cloth out to one mid grey, keeping weave, seams and bare metal, and gives it cloth's roughness."""
    images = {n.image.name.split(".")[0]: n.image for n in material.node_tree.nodes if n.type == "TEX_IMAGE"}
    colour, orm = pixels(images["atlas-color"])[..., :3].copy(), pixels(images["atlas-orm"])[..., :3].copy()
    srgb = lambda x: np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-6), 1 / 2.4) - 0.055)
    linear = lambda x: np.where(x <= 0.04045, x / 12.92, np.power((x + 0.055) / 1.055, 2.4))
    for name, (x, y, s) in CELLS.items():
        keep, rough, metals = CLOTH[name]
        c = np.s_[y:y + s, x:x + s]
        o = np.s_[y // 2:(y + s) // 2, x // 2:(x + s) // 2]
        light = linear(colour[c]) @ np.array([0.2126, 0.7152, 0.0722])
        log = np.log(np.maximum(light, 0.0015))
        # The weave and stitching, without the broad patches of the original's own camouflage.
        detail = np.clip((log - blur(log, 5)) * keep, -0.45, 0.45)
        metal = orm[o][..., 2].copy()
        shine = np.kron(metal, np.ones((2, 2)))[..., None] if metals else np.zeros((s, s, 1))
        shine = np.clip((shine - 0.45) / 0.2, 0, 1)
        neutral = srgb(NEUTRAL * np.exp(detail))[..., None].repeat(3, axis=2)
        steel = np.clip(colour[c], 0.28, 0.7).mean(axis=2, keepdims=True).repeat(3, axis=2)
        colour[c] = neutral * (1 - shine) + steel * shine
        was = orm[o][..., 1].copy()
        grain = np.clip((was - blur(was, 7)) * 0.5, -0.1, 0.1)
        bare = np.clip((metal - 0.45) / 0.2, 0, 1) if metals else np.zeros_like(metal)
        orm[o] = np.dstack([np.ones_like(was), np.clip(rough + grain, 0.2, 1) * (1 - bare) + 0.36 * bare, bare])
    normals = pixels(images["atlas-normal"])[..., :3].copy()
    sew_gloves(colour, orm, normals, glove)
    made = {"atlas-normal": save_image("pilot-normal", normals, False, folder), "atlas-color": save_image("pilot-color", colour, True, folder), "atlas-orm": save_image("pilot-orm", orm, False, folder)}
    for node in material.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image.name.split(".")[0] in made:
            node.image = made[node.image.name.split(".")[0]]
    return images


def mask_factor(material):
    """The file on its own shows the black outfit; the game sets this factor back to white and colours each part."""
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    nodes, links = material.node_tree.nodes, material.node_tree.links
    source = shader.inputs["Base Color"].links[0].from_socket
    mix = nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs[0].default_value = 1
    links.new(source, mix.inputs[6])
    mix.inputs[7].default_value = (0.2, 0.2, 0.21, 1)
    links.new(mix.outputs[2], shader.inputs["Base Color"])


def plain(name, colour, rough, metal=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*colour, 1)
    shader.inputs["Roughness"].default_value, shader.inputs["Metallic"].default_value = rough, metal
    return material


def bring(obj, bm, part_values, material, armature):
    """Writes a bmesh back with its _PART vertex attribute, a skin and one material."""
    bm.to_mesh(obj.data)
    for name in [a.name for a in obj.data.attributes if a.name in ("_PART", "part")]:
        obj.data.attributes.remove(obj.data.attributes[name])
    obj.data.attributes.new("_PART", "FLOAT", "POINT").data.foreach_set("value", part_values)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.data.shade_smooth()
    obj.parent = armature
    if not any(m.type == "ARMATURE" for m in obj.modifiers):
        obj.modifiers.new("Skeleton", "ARMATURE").object = armature


def split_by_part(bm, layer):
    """Gives touching parts their own vertices, so each vertex has one _PART."""
    border = [e for e in bm.edges if len({f[layer] for f in e.link_faces}) > 1]
    if border:
        bmesh.ops.split_edges(bm, edges=border)
    for v in [v for v in bm.verts if len({f[layer] for f in v.link_faces}) > 1]:
        first = v.link_faces[0][layer]
        for f in [f for f in v.link_faces if f[layer] != first]:
            bmesh.utils.face_vert_separate(f, v)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.verts.index_update()
    return [float(v.link_faces[0][layer]) for v in bm.verts]


def main(base, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(base), merge_vertices=True)
    armature, body, visor = (bpy.data.objects[n] for n in ("Pilot", "Pilot_body", "Pilot_visor"))
    if "index1_L" in armature.data.bones:
        raise SystemExit("This file is already refined: start from the output of build-pilot.py.")
    for obj in [o for o in bpy.data.objects if o not in (armature, body, visor)]:
        bpy.data.objects.remove(obj)
    for obj in (body, visor):
        if obj.data.has_custom_normals:
            with bpy.context.temp_override(active_object=obj, object=obj):
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
    names = {g.index: g.name for g in body.vertex_groups}
    body.data.calc_loop_triangles()
    old = {
        "co": [v.co.copy() for v in body.data.vertices],
        "tris": [tuple(t.vertices) for t in body.data.loop_triangles],
        "weights": [{names[g.group]: g.weight for g in v.groups if g.weight > 0} for v in body.data.vertices],
    }
    old["tree"] = BVHTree.FromPolygons(old["co"], old["tris"])
    folder = Path(tempfile.mkdtemp())
    material = body.data.materials[0]

    bm = bmesh.new()
    bm.from_mesh(body.data)
    layer = tag_parts(bm)
    set_zip_aside(bm, layer)
    close_seams(bm, layer)
    zip_seams(bm, layer)
    ring_sleeves(bm, layer, armature.data.bones)
    hand = finger_joints([v.co.copy() for f in bm.faces if f[layer] == PART["gloves"] for v in f.verts if v.co.x < 0])
    neutral_textures(material, folder, glove_detail(bm, layer, hand))
    mask_factor(material)
    thin(bm, layer, "boots", 0.53)
    round_tips(bm, layer, hand)
    head, (shells, lenses) = balaclava(), goggles()
    arm, back = tree_of(bm, layer, ["torso"]), tree_of(bm, layer, ["helmet"])
    leg, vest = tree_of(bm, layer, ["legs"]), tree_of(bm, layer, ["vest"])
    thigh = armature.data.bones["thigh_R"].head_local
    knee_up, knee_right, front = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))
    centre = Vector((thigh.x + 0.005, 0, 0.650))
    # The board leans with the thigh and stops short of the harness strap.
    rests = []
    for z in (0.060, -0.060):
        hits = [leg.ray_cast(centre + knee_right * x + knee_up * (z + dz) + front * 0.4, -front, 0.6)[0] for x in (-0.05, -0.025, 0, 0.025, 0.05) for dz in (-0.012, 0, 0.012)]
        rests.append(Vector((centre.x, max(h.y for h in hits if h), centre.z + z)))
    knee_up = (rests[0] - rests[1]).normalized()
    front = knee_up.cross(knee_right) if knee_up.cross(knee_right).y > 0 else knee_right.cross(knee_up)
    pad = (rests[0] + rests[1]) / 2 + front * 0.010
    # What the added parts below will need, so the smoothing knows what is left.
    spent = sum(len(f.verts) - 2 for f in bm.faces) + 2 * 28 * 13 + 1700 + 1400 + 3340
    round_off(bm, layer, SMOOTHING_TARGET - spent)
    add_mesh(bm, layer, "head", *head)
    for verts, faces in shells:
        add_mesh(bm, layer, "goggles", verts, faces)
    for verts, faces in lenses:
        add_mesh(bm, layer, "lens", verts, faces)
    add_mesh(bm, layer, "kneeboard", *box(pad, knee_right * 0.066, front * 0.006, knee_up * 0.077))
    add_mesh(bm, layer, "kneeboard", *box(pad + front * 0.010 + knee_up * 0.067, knee_right * 0.030, front * 0.005, knee_up * 0.007))
    add_mesh(bm, layer, "paper", *box(pad + front * 0.0075, knee_right * 0.058, front * 0.0015, knee_up * 0.063))
    for z in (0.610, 0.690):
        strap(leg, Vector((thigh.x, -0.01, 0)), z, 0.0125, "kneeboard", bm, layer)
    add_tools(bm, layer, armature, {"leg": leg, "arm": arm, "back": back, "vest": vest})
    lay_zip(bm, layer)
    lay_bands(bm, layer)
    sew_vest(bm, layer)
    arm = tree_of(bm, layer, ["torso"])
    bmesh.ops.dissolve_degenerate(bm, dist=2e-5, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    values = split_by_part(bm, layer)
    bring(body, bm, values, material, armature)
    bm.free()
    for face in body.data.polygons:
        if PARTS[round(values[face.vertices[0]])] in FLAT:
            face.use_smooth = False
    soft_seams(body)

    # The visor: one closed sheet of dark glass.
    bm = bmesh.new()
    bm.from_mesh(visor.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    close_vents(bm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    glass = plain("Pilot_visor", (0.012, 0.014, 0.018), 0.08)
    bm.verts.index_update()
    bring(visor, bm, [float(PART["visor"])] * len(bm.verts), glass, armature)
    bm.free()

    # The marks: a round patch on each shoulder and a callsign across the back of the helmet.
    marks = bpy.data.objects.new("Pilot_marks", bpy.data.meshes.new("Pilot_marks"))
    bpy.context.scene.collection.objects.link(marks)
    bm = bmesh.new()
    layer = bm.faces.layers.int.new("part")
    bm.loops.layers.uv.new("UVMap")
    bones = armature.data.bones
    for side, sign in (("L", -1), ("R", 1)):
        top, elbow = bones[f"upperarm_{side}"].head_local, bones[f"forearm_{side}"].head_local
        up = (top - elbow).normalized()
        outward = (Vector((sign, 0.0, 0.62)) - up * Vector((sign, 0.0, 0.62)).dot(up)).normalized()
        across = up.cross(outward).normalized()
        # The bone runs nearer the front of the sleeve than its middle: centre the patch on the cloth that faces outwards.
        middle, facing = top.lerp(elbow, 0.40), []
        for step in range(-50, 51):
            hit, normal, _, _ = arm.ray_cast(middle + across * step * 0.002 + outward * 0.2, -outward, 0.4)
            if hit is not None and abs(normal.dot(outward)) > 0.6 and (hit - middle).dot(outward) > 0.01:
                facing.append(step * 0.002)
        middle += across * (min(facing) + max(facing)) / 2
        verts, faces, uvs = project(arm, middle, across * 0.064, up * 0.064, outward, 10, 10, 0.005)
        add_mesh(bm, layer, "patch", verts, faces, [(u * 0.5, v) for u, v in uvs])
    verts, faces, uvs = project(back, Vector((0.002, 0, 1.722)), Vector((-0.118, 0, 0)), Vector((0, 0, 0.0295)), Vector((0, -1, 0)), 12, 3, 0.0022)
    add_mesh(bm, layer, "callsign", verts, faces, [(1 - u * 0.5, v * 0.5) for u, v in uvs])
    bm.normal_update()
    for f in bm.faces:
        centre = f.calc_center_median()
        away = Vector((0, -1, 0)) if f[layer] == PART["callsign"] else Vector((math.copysign(1, centre.x), 0, 0.5))
        if f.normal.dot(away) < 0:
            f.normal_flip()
    values = split_by_part(bm, layer)
    bring(marks, bm, values, plain("Pilot_marks", (0.2, 0.2, 0.21), 0.8), armature)
    bm.free()

    add_bones(armature, hand)
    suit = [f for f in body.data.polygons if PARTS[round(body.data.attributes["_PART"].data[f.vertices[0]].value)] in ("torso", "legs", "vest")]
    coords, tris = [v.co.copy() for v in body.data.vertices], [tuple(f.vertices) for f in suit]
    zips = sewn_on(body.data, [PARTS[round(a.value)] == "torso" for a in body.data.attributes["_PART"].data])
    zips |= {i for i, a in enumerate(body.data.attributes["_SEWN"].data) if a.value}
    tris = [t for t in tris if t[0] not in zips]
    cloth = {"tree": BVHTree.FromPolygons(coords, tris), "co": coords, "tris": tris}
    for obj in (body, visor, marks):
        obj.vertex_groups.clear()
        rig(obj, armature, old, hand, cloth)
        # The patches are sewn to the sleeves, so they must not pick up the vest or the trunk behind them.
        sleeves = [t for t in tris if all(sum(w for n, w in (cloth["weights"][v] or {}).items() if n[:-2] in ARM[:5]) > 0.6 for v in t)]
        cloth.update(tree=BVHTree.FromPolygons(coords, sleeves), tris=sleeves)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in (armature, body, visor, marks):
        obj.select_set(True)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:
        trial = Path(folder) / out.name
        bpy.ops.export_scene.gltf(
            filepath=str(trial), export_format="GLB", use_selection=True, export_yup=True, export_apply=False, export_skins=True,
            export_animations=False, export_morph=False, export_normals=True, export_tangents=False, export_materials="EXPORT",
            export_image_format="AUTO", export_cameras=False, export_lights=False, export_extras=False, export_attributes=True,
        )
        # Export drops degenerate faces. Count the indexed triangles the game will actually draw.
        with trial.open("rb") as glb:
            glb.seek(12)  # GLB header, then the length and type of its JSON chunk.
            length = int.from_bytes(glb.read(4), "little")
            if glb.read(4) != b"JSON":
                raise ValueError("Missing GLB JSON chunk")
            doc = json.loads(glb.read(length))
        triangles = sum(doc["accessors"][p["indices"]]["count"] // 3 for mesh in doc["meshes"] for p in mesh["primitives"])
        if triangles > MAX_TRIANGLES:
            raise ValueError(f"Pilot has {triangles:,} triangles, over the {MAX_TRIANGLES:,} limit")
        trial.replace(out)
    game = lambda p: [round(p.x, 4), round(p.z, 4), round(-p.y, 4)]
    data = json.loads(RIG.read_text())
    data.update({
        "triangles": triangles, "parts": PARTS, "neutral": NEUTRAL,
        # The left hand at rest: towards the fingertips, and out of the palm. The right hand mirrors x.
        "hand": {"fingers": game((-HAND_UP).normalized()), "palm": game((-HAND_OUT).normalized())},
        "fingers": {name: len(joints) - 1 for name, joints in hand.items()},
        # Every bone's origin in the rest pose, and what it hangs from.
        "joints": {b.name: game(b.head_local) for b in armature.data.bones},
        "parents": {b.name: b.parent.name if b.parent else None for b in armature.data.bones},
    })
    if out == OUT:
        RIG.write_text(re.sub(r"\[\s+([^\[\]]*?)\s+\]", lambda m: "[" + re.sub(r"\s+", " ", m[1]) + "]", json.dumps(data, indent=1)) + "\n")
    counts = {}
    values = body.data.attributes["_PART"].data
    for f in body.data.polygons:
        name = PARTS[round(values[f.vertices[0]].value)]
        counts[name] = counts.get(name, 0) + len(f.vertices) - 2
    print("PILOT", json.dumps({"triangles": triangles, "bones": len(armature.data.bones), "bytes": out.stat().st_size, "parts": counts, "rig": data}))


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    main(Path(args[0]), Path(args[1]).resolve() if len(args) > 1 else OUT)
