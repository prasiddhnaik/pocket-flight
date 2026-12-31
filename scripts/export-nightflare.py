"""Bake the Flight Crop master into the shared pilot's bind space. See docs/aircraft/PILOT_RIG.md."""
import gzip
import json
from pathlib import Path

import bmesh
import bpy

arm = bpy.data.objects["Pilot"]
body = bpy.data.objects["Crimson Halter • suit"]
arm.data.pose_position = 'REST'
arm["FlightCrop"] = True
arm.update_tag()
bpy.context.view_layer.update()

# Transfer sizing along with the masked surface through the reduction pass.
# The independent jacket follows bones only. Neither layer inherits lift.
sizes = ("shoulders", "arms", "bust", "waist", "hips", "seat", "legs")
for name in sizes:
    key = body.data.shape_keys.key_blocks[name]
    change = body.data.attributes.new("size_" + name, 'FLOAT_VECTOR', 'POINT')
    for point, before, after in zip(change.data, key.relative_key.data, key.data):
        point.vector = after.co - before.co

finishes = {
    "matte nylon": "nylon", "rib knit": "ribbing", "pocket facing": "facing",
    "zipper tape": "rubber", "brushed nickel": "steel",
}
# Material names on the halter are from the pilot wardrobe, on the MA-1 from Blender.
def finish(obj, mesh, face):
    if obj == body:
        i = face.vertices[0]
        if round(mesh.attributes["_PART"].data[i].value) == 0:
            return "torso"
        mask, trim = mesh.attributes["_KIT"].data[i].vector
        if round(mask) == 2048:  # Ignore the shared belt, neck and trousers.
            return {1: "fabric", 3: "brass", 11: "inlay"}[round(trim)]
        return None
    name = mesh.materials[face.material_index].name.split(" • ")[-1]
    return finishes.get(name)  # Omit the individual sub-millimetre stitches.


def xyz(v):
    return [round(n, 6) for n in (v.x, v.z, -v.y)]


vertices, triangles, changes = [], [], {}
def collect(obj, ratio):
    for mod in obj.modifiers:
        if mod.type in ('ARMATURE', 'SOLIDIFY'):
            mod.show_viewport = False  # Double-sided in the game.
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    names = []
    keep = []
    for face in mesh.polygons:
        name = finish(obj, mesh, face)
        if name not in names:
            names.append(name)
        keep.append(name)
        face.material_index = names.index(name)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context='FACES')
    bm.to_mesh(mesh)
    bm.free()
    piece = bpy.data.objects.new("Export", mesh)
    bpy.context.collection.objects.link(piece)
    groups = [group.name for group in obj.vertex_groups]
    for group in groups:
        piece.vertex_groups.new(name=group)
    reduce = piece.modifiers.new("Game resolution", 'DECIMATE')
    reduce.ratio = ratio
    result = piece.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    # Keep short edges where raising an arm transfers load from chest to sleeve.
    # Collapse alone leaves long triangles across the back of the armhole.
    if obj.name in ("Flight crop", "Tailoring"):
        bm = bmesh.new()
        bm.from_mesh(result)
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        skin = bm.verts.layers.deform.active
        arms = [groups.index("upperarm_" + side) for side in ("L", "R")]
        def transition(edge):
            a, b = edge.verts
            return min(a.co.z, b.co.z) > 1.2 and any(
                abs(a[skin].get(i, 0) - b[skin].get(i, 0)) > 0.125 for i in arms)
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if transition(e)], cuts=1, use_grid_fill=True)
        result = bpy.data.meshes.new("Shoulders")
        bm.to_mesh(result)
        bm.free()
    result.calc_loop_triangles()
    indices, seen = {}, set()
    for face in result.loop_triangles:
        # Armhole subdivision can produce coincident faces with reversed winding.
        corners = tuple(sorted(face.vertices))
        if corners in seen:
            continue
        seen.add(corners)
        kind = names[face.material_index]
        for i in face.vertices:
            if (i, kind) not in indices:
                v = result.vertices[i]
                weights = [(groups[g.group], g.weight) for g in v.groups if groups[g.group] in arm.data.bones and g.weight > 0]
                weights = sorted(weights, key=lambda pair: -pair[1])[:4]
                assert weights and v.normal.length > 0.9, (obj.name, i, weights, v.normal)
                total = sum(w for _, w in weights)
                at = v.co.copy()
                index = len(vertices)
                if obj == body:
                    for size in sizes:
                        delta = result.attributes["size_" + size].data[i].vector
                        if delta.length > 0.00001:
                            changes.setdefault(size, []).append([index, *xyz(delta)])
                            at -= delta * arm[size]
                indices[i, kind] = index
                vertices.append([kind, xyz(at), xyz(v.normal), [[b, round(w/total, 6)] for b, w in weights]])
            triangles.append(indices[i, kind])
    print(obj.name, len(indices), "vertices,", len(seen), "triangles", names)


collect(body, 0.39)
collect(bpy.data.objects["Flight crop"], 0.32)
collect(bpy.data.objects["Tailoring"], 0.28)
collect(bpy.data.objects["Hardware"], 1)
print(len(triangles) // 3, "triangles")
source = json.dumps(dict(vertices=vertices, indices=triangles, changes=changes), separators=(',', ':'))
Path(__file__).with_name("nightflare.json.gz").write_bytes(gzip.compress(source.encode(), mtime=0))
