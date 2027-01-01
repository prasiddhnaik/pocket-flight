"""Build the editable flight-suit wardrobe from the game GLB and pilot:shot --bake."""
import json
import math
from pathlib import Path
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, Quaternion

ROOT = Path(__file__).resolve().parents[1]
ATLAS, OUTPUT = map(Path, sys.argv[sys.argv.index("--") + 1:])
MANIFEST = json.loads((ATLAS / "suits.json").read_text())
SOURCE = json.loads((ROOT / "src/aircraft/pilot-rig.json").read_text())
LOOKS = MANIFEST["looks"]
HANDS = re.compile(r"(thumb|index|middle|ring|little)[123]_")
HELPERS = re.compile(r"(shoulder|elbow|upperroll[12]|foreroll[12]|knee)_")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / "public/assets/pilot/fighter-pilot.glb"), bone_heuristic="BLENDER", disable_bone_shape=True)
scene = bpy.context.scene
pilot = bpy.data.objects["Pilot"]
arm = pilot.data
bones = pilot.pose.bones
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "METERS"
pilot.show_in_front = True
arm.display_type = "OCTAHEDRAL"
arm.show_names = False
view = bpy.context.view_layer


def prop(name, value, minimum, maximum, note):
    pilot[name] = value
    pilot.id_properties_ui(name).update(min=minimum, max=maximum, default=value, description=note)


def variable(driver, name, control):
    var = driver.variables.new()
    var.name = name
    var.type = "SINGLE_PROP"
    var.targets[0].id = pilot
    var.targets[0].data_path = f'["{control}"]'


def drive(owner, path, control, expression="v"):
    driver = owner.driver_add(path).driver
    variable(driver, "v", control)
    driver.expression = expression
    return driver


def widgets():
    # Control shapes never enter a suit mesh or render.
    def outline(label, loops):
        mesh = bpy.data.meshes.new(label)
        points, edges = [], []
        for loop in loops:
            first = len(points)
            points.extend(loop)
            edges.extend((first+i, first+(i+1) % len(loop)) for i in range(len(loop)))
        mesh.from_pydata(points, edges, [])
        return bpy.data.objects.new(label, mesh)

    def ring(axis, count=32):
        return [tuple(0.0 if k == axis else math.cos(2*math.pi*i/count + (k-axis)%3*math.pi/2)
                      for k in range(3)) for i in range(count)]

    torso = outline("WGT • torso", [ring(1)])
    goal = outline("WGT • target", [ring(i) for i in range(3)])
    pole = outline("WGT • pole", [ring(i, 4) for i in range(3)])
    base = outline("WGT • root", [[(x, 0, z) for x,z in [
        (-1,-0.7),(-0.2,-0.7),(0,-1),(0.2,-0.7),(1,-0.7),(1,0.7),(-1,0.7)]]])

    def assign(bone, shape, size):
        bone.custom_shape = shape
        bone.use_custom_shape_bone_size = False
        bone.custom_shape_scale_xyz = size
        bone.custom_shape_wire_width = 2.0

    assign(bones["CTRL_root"], base, (0.31, 1, 0.33))
    for name, radius in (("hips", 0.225), ("spine", 0.165), ("chest", 0.22), ("head", 0.155)):
        assign(bones[name], torso, (radius, 1, radius))
    # Keep the elbow and wrist at the tips of the familiar octahedron.
    # Narrow only its two transverse axes so the sleeve contour stays visible.
    mesh = bpy.data.meshes.new("WGT • forearm")
    points = [(0, 0, 0), (-0.1, 0.1, -0.1), (0.1, 0.1, -0.1),
              (0.1, 0.1, 0.1), (-0.1, 0.1, 0.1), (0, 1, 0)]
    faces = [(0, i, i % 4 + 1) for i in range(1, 5)] + [(5, i % 4 + 1, i) for i in range(1, 5)]
    mesh.from_pydata(points, [], faces)
    forearm = bpy.data.objects.new(mesh.name, mesh)
    for side in ("_L", "_R"):
        control = bones["forearm" + side]
        control.custom_shape = forearm
        control.use_custom_shape_bone_size = True
        control.custom_shape_scale_xyz = (0.7, 1.0, 0.7)
        for key in ("wrist", "ankle"):
            assign(bones["CTRL_" + key + side], goal, (0.064,) * 3)
        for key in ("elbow", "knee"):
            assign(bones["CTRL_" + key + side], pole, (0.04,) * 3)


def setup_controls():
    # The glTF importer often stops a bone at its *first* child (e.g. upperroll1).
    # Extend the display to the anatomical joint, keeping every original head.
    bpy.ops.object.select_all(action="DESELECT")
    pilot.select_set(True)
    view.objects.active = pilot
    bpy.ops.object.mode_set(mode="EDIT")
    edit = arm.edit_bones
    for bone in edit:
        bone.use_connect = False
    root = edit.new("CTRL_root")
    root.head = (0, 0, 0)
    root.tail = (0, 0, 0.18)
    root.use_deform = False
    edit["hips"].parent = root
    chains = []
    for side in ("L", "R"):
        suffix = "_" + side
        for upper, lower, end, label, pole in [
            ("upperarm", "forearm", "hand", "wrist", "elbow"),
            ("thigh", "shin", "foot", "ankle", "knee")
        ]:
            a, b, c = [edit[n + suffix] for n in (upper, lower, end)]
            a.tail = b.head
            b.tail = c.head
            b.use_connect = True
            c.use_connect = True
            if end == "foot":
                c.tail = c.head + Vector((0, 0.145, -0.084))
            axis = (c.head - a.head).normalized()
            direction = b.head - a.head
            direction -= axis * axis.dot(direction)
            if direction.length < 0.001:
                direction = Vector((0, -1 if end == "hand" else 1, 0))
            for control, where in [(label, c.head), (pole, b.head + direction.normalized() * 0.28)]:
                handle = edit.new("CTRL_" + control + suffix)
                handle.head = where
                handle.tail = where + Vector((0, 0, 0.095 if control == label else 0.06))
                handle.parent = root
                handle.use_deform = False
            chains.append((a.name, b.name, "CTRL_" + label + suffix, "CTRL_" + pole + suffix))
    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {name: arm.collections.new(name) for name in ("Body • FK", "Fingers", "Hands and feet • IK", "Deformation helpers")}
    groups["Deformation helpers"].is_visible = False
    for bone in arm.bones:
        name = bone.name
        for original in list(bone.collections):
            original.unassign(bone)
        group = ("Deformation helpers" if HELPERS.match(name) else "Fingers" if HANDS.match(name)
                 else "Hands and feet • IK" if name.startswith("CTRL_") and name != "CTRL_root" else "Body • FK")
        groups[group].assign(bone)
        bone.color.palette = "THEME04" if name.endswith("_L") else "THEME01" if name.endswith("_R") else "THEME03"
        pose = bones[name]
        pose.lock_scale = (True,) * 3
        if not name.startswith("CTRL_") and name != "hips":
            pose.lock_location = (True,) * 3
        if name.startswith("CTRL_") and name != "CTRL_root":
            pose.lock_rotation = (True,) * 3
    for side in ("_L", "_R"):
        for name, target, amount, twist in [
            ("elbow", "forearm", 0.5, False), ("knee", "shin", 0.5, False), ("shoulder", "upperarm", 0.5, False),
            ("upperroll1", "upperarm", 1.0, True), ("upperroll2", "upperarm", 0.5, True),
            ("foreroll1", "hand", 0.5, True), ("foreroll2", "hand", 1.0, True)
        ]:
            helper = bones[name + side]
            constraint = helper.constraints.new("COPY_ROTATION")
            constraint.target, constraint.subtarget = pilot, target + side
            constraint.owner_space = constraint.target_space = "LOCAL"
            constraint.influence = amount
            if twist:
                constraint.use_x = constraint.use_z = False
                constraint.invert_y = name.startswith("upper")
            if name == "shoulder":
                constraint.use_y = False
            helper.bone.hide_select = True
    for upper, lower, goal, pole in chains:
        # Solve against Blender's actual rest roll. Imported glTF skeletons
        # can have different local axes even on mirror-image limbs.
        a, b = arm.bones[upper], arm.bones[lower]
        axis = (b.tail_local - a.head_local).normalized()
        def projected(point):
            offset = point - a.head_local
            return offset - axis * axis.dot(offset)
        reference = projected(b.head_local)
        ik = bones[lower].constraints.new("IK")
        ik.target, ik.subtarget = pilot, goal
        ik.pole_target, ik.pole_subtarget = pilot, pole
        ik.chain_count, ik.use_stretch = 2, False
        for _ in range(4):
            view.update()
            solved = projected(bones[lower].head)
            error = math.atan2(axis.dot(reference.cross(solved)), reference.dot(solved))
            ik.pole_angle = (ik.pole_angle - error + math.pi) % (2*math.pi) - math.pi
        view.update()
        if (bones[lower].head - b.head_local).length > 0.0005:
            raise ValueError("IK changed bind pose for " + lower)
        ik.influence = 0.0
        control = goal.replace("CTRL_", "IK_")
        prop(control, 0.0, 0.0, 1.0, "0 for direct joint posing, 1 to reach the target and bend toward its pole")
        drive(ik, "influence", control)
    groups["Hands and feet • IK"].is_visible = False
    view.update()


def rgb(hex_value):
    values = [int(hex_value[i:i+2], 16)/255 for i in (1, 3, 5)]
    return tuple(v/12.92 if v <= 0.04045 else ((v+0.055)/1.055)**2.4 for v in values) + (1.0,)


def surface(name, color, rough=0.56, metal=0.0, texture=None, alpha=False):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    mat.diffuse_color = rgb(color)
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    if texture:
        tex = nodes.new("ShaderNodeTexImage")
        tex.location = (-520, 240)
        tex.image = bpy.data.images.load(str(texture), check_existing=True)
        tex.image.pack()
        nodes.active = tex
        mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
        if alpha:
            mat.node_tree.links.new(tex.outputs["Alpha"], shader.inputs["Alpha"])
    return mat


def unwrap_trim(body):
    # The game colours fittings by material ID and leaves their UVs empty.
    # Unwrap just those materials for painting in Blender. The fabric in slot
    # zero must retain the UVs that the game used to bake the colour atlas.
    bpy.ops.object.select_all(action="DESELECT")
    view.objects.active = body
    body.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="DESELECT")
    bm = bmesh.from_edit_mesh(body.data)
    for face in bm.faces:
        if face.material_index:
            face.select_set(True)
    bmesh.update_edit_mesh(body.data, destructive=False)
    bpy.ops.uv.smart_project(island_margin=0.003, scale_to_bounds=True)
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    body.select_set(False)
    view.objects.active = pilot
    pilot.select_set(True)


def paint_face(body, style, portrait, skin):
    # Match the game's undeformed coordinates. Blender imports glTF's -Z
    # forward as +Y. Keep the portrait off the back of the helmet and neck.
    mesh = body.data
    head = SOURCE["parts"].index("head")
    parts = mesh.attributes["_PART"].data
    kit = mesh.attributes["_KIT"].data
    rest = mesh.shape_keys.key_blocks[0].data
    uv = mesh.uv_layers.active.data
    # Match the shader's rounded throat across the neck insert and tunic.
    # The two pieces meet in the open necklines and share no vertices.
    if style in ("redline", "offDuty", "nightflare", "lifeline", "kestrel", "corsair", "spectre"):
        torso = SOURCE["parts"].index("torso")
        insert = MANIFEST["trim"]["skin"]
        throat = {}
        for v in mesh.vertices:
            x, y, z = rest[v.index].co
            if not (1.42 < z < 1.56 and abs(x) < 0.084 and y > 0):
                continue
            if round(parts[v.index].value) != torso and round(kit[v.index].vector[1]) != insert:
                continue
            t = min(1, max(0, (z-1.46)/0.09))
            normal = Vector((x*(4+13*t), 1, 0.62*(1-t))).normalized()
            fade = min(1, (z-1.42)/0.04, (0.084-abs(x))/0.03, y/0.014)
            throat[v.index] = (normal, fade)
        values = [n.vector[:] for n in mesh.corner_normals]
        for loop in mesh.loops:
            if loop.vertex_index in throat:
                normal, fade = throat[loop.vertex_index]
                values[loop.index] = Vector(values[loop.index]).lerp(normal, fade).normalized()
        mesh.normals_split_custom_set(values)
    # Clear the imported hood normals just on the face so Blender evaluates
    # the sculpted lids and jaw. Preserve the authored normals on the gear.
    normals = mesh.attributes.get("custom_normal")
    slot = len(mesh.materials)
    mesh.materials.append(portrait)
    mesh.materials.append(skin)
    for face in mesh.polygons:
        i = face.vertices[0]
        if round(parts[i].value) == head:
            crown = all(rest[j].co.z > 1.774 for j in face.vertices)
            front = not crown and face.center.y > 0.021
            face.material_index = slot if front else slot + 1
            for loop in face.loop_indices:
                x, y, z = rest[mesh.loops[loop].vertex_index].co
                if normals:
                    normals.data[loop].value = (0, 0)
                if crown:
                    uv[loop].uv = (0.5 + x/0.18, 0.88 + y/0.44)
                elif front:
                    uv[loop].uv = (0.5 + x/0.18, (z-1.52)/0.27)
                else:
                    uv[loop].uv = (0.5 + math.atan2(x, -y)/(2*math.pi), (z-1.52)/0.35)
        elif style == "nightflare" and round(parts[i].value) == torso:
            face.material_index = slot + 1
        elif round(kit[i].vector[1]) == MANIFEST["trim"]["skin"]:
            face.material_index = slot + 1
            for loop in face.loop_indices:
                x, y, z = rest[mesh.loops[loop].vertex_index].co
                uv[loop].uv = (0.5 + math.atan2(x, y+0.02)/(2*math.pi), (z-1.44)/0.12)
    mesh.update()


def fit_visor(obj, outfit):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    layer = bm.verts.layers.float["_OPTIC"]
    # glTF duplicates vertices where the coating or UV island changes.
    # Save the material per face before stitching the physical edges together.
    for face in bm.faces:
        face.material_index = round(face.verts[0][layer]) - 1
        face.smooth = True
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    glass = {"smoke":"#77767a", "gold":"#d99a35", "blue":"#2f6fd6", "silver":"#c3cad1", "green":"#2f9a6b"}[outfit["visor"]]
    mesh.materials.append(surface(obj.name, glass, 0.116, 0.9))
    for finish in MANIFEST["visorHardware"]:
        mesh.materials.append(surface(obj.name + " • " + finish["name"], finish["color"], finish["rough"], finish["metal"]))
    mesh.update()


def wardrobe():
    base = bpy.data.objects["Pilot_body"]
    part = base.data.attributes["_PART"].data
    kit = base.data.attributes["_KIT"].data
    codes = [f"{round(p.value)}/{round(k.vector[0])}" for p, k in zip(part,kit)]
    prop("Suit", 3, 1, len(LOOKS), "   ".join(f"{i} {look['name']}" for i,look in enumerate(LOOKS,1)))
    prop("VisorOpen", 0, 0, 1, "Open the visor to see the face, or lower the coloured lens")
    tone = MANIFEST["portraitPalette"]["skin"]
    portrait = surface("Pilot • portrait", tone, 0.55, texture=ATLAS / "portrait.png")
    skin = surface("Pilot • skin", tone, 0.62)
    shared = {**LOOKS[0]["outfit"]["build"], **{f"{zone}Lift_{side}": 0.0 for zone in ("bust","seat") for side in ("L","R")}}
    prop("seated", 0.0, 0.0, 1.0, "Press the seat against the cushion and fold the tied jacket over the lap")
    flat, large = MANIFEST["cushion"]
    for name, default in shared.items():
        prop(name, float(default), -1.0, 1.0, "Shared shape control for all outfits")
    for number, look in enumerate(LOOKS, 1):
        outfit, name = look["outfit"], look["name"]
        style, tints, cloth = outfit["suit"], outfit["tints"], outfit["camo"]
        collection = bpy.data.collections.new(f"{number:02d}  {name}")
        scene.collection.children.link(collection)
        visible = set(look["visible"])
        body = base.copy()
        body.data = base.data.copy()
        collection.objects.link(body)
        body.name = name + " • suit"
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if codes[v.index] not in visible], context="VERTS")
        bm.to_mesh(body.data)
        bm.free()
        body.data.update()
        if len(body.data.polygons) != look["triangles"]:
            raise ValueError((name, "game vs Blender triangles", look["triangles"], len(body.data.polygons)))
        body.data.materials.clear()
        body.data.materials.append(surface(name, cloth[0], texture=ATLAS / (style + ".png")))
        finishes = {
            "fabric": cloth[0], "leather": "#78462a" if style=="rose" else "#402c24",
            "rubber": "#191920", "brass": "#e5ad58", "steel": "#b6b7be", "light": "#63eaff",
            "scarf": "#ac241d", "ivory": "#eee8dc", "webbing": tints["harness"], "ribbing": "#191920", "inlay": cloth[1],
            "polymer": "#3a3e42", "gunmetal": "#555b63", "grip": "#2b2d30",
            "nylon": "#222228", "facing": "#1b1b20"
        }
        if style == "lifeline":
            finishes["ribbing"] = cloth[1]
        elif style == "kestrel":
            finishes["scarf"] = cloth[2]
        elif style == "corsair":
            finishes["fabric"] = cloth[3]
        elif style == "spectre":
            finishes["ivory"] = cloth[1]
        slots = {}
        finish = {v:k for k,v in MANIFEST["trim"].items()}
        kit = body.data.attributes["_KIT"].data
        parts = body.data.attributes["_PART"].data
        for f in body.data.polygons:
            i = f.vertices[0]
            kind = finish.get(round(kit[i].vector[1]))
            if kind and kind != "skin":
                if kind not in slots:
                    shiny = kind in ("brass", "steel", "gunmetal")
                    slots[kind] = len(body.data.materials)
                    mat = surface(name + " • " + kind, finishes[kind], 0.32 if shiny else 0.54, 0.8 if shiny else 0)
                    body.data.materials.append(mat)
                f.material_index = slots[kind]
            else:
                f.material_index = 0
        # Semantic selection sets keep the garments editable without losing shape keys.
        group_indices = {}
        for vertex in body.data.vertices:
            label = SOURCE["parts"][round(parts[vertex.index].value)]
            if label == "tailoring":
                label = finish[round(kit[vertex.index].vector[1])]
            group_indices.setdefault(label, []).append(vertex.index)
        for label, indices in group_indices.items():
            body.vertex_groups.new(name="Select • " + label).add(indices,1.0,"REPLACE")
        unwrap_trim(body)
        paint_face(body, style, portrait, skin)
        objects = [body]
        for source in ("Pilot_visor", "Pilot_marks"):
            if source == "Pilot_marks" and outfit["patch"] == "none":
                continue
            obj = bpy.data.objects[source].copy()
            obj.data = obj.data.copy()
            obj.name = name + (" • visor" if source=="Pilot_visor" else " • squadron patch")
            collection.objects.link(obj)
            obj.data.materials.clear()
            if source == "Pilot_visor":
                fit_visor(obj, outfit)
            else:
                obj.data.materials.append(surface(obj.name,"#24252c",texture=ATLAS/(style+"-marks.png"),alpha=True))
            objects.append(obj)
        for obj in objects:
            for key, value in look["weights"].items():
                shape = obj.data.shape_keys.key_blocks[key]
                shape.slider_min = -1.0
                shape.value = value
                if key == "seat":
                    shape.slider_min = min(-1.0, flat, large)
                    driver = drive(shape, "value", key, f"v*(1-sit) + sit*({flat} + ({large-flat})*max(legs,0))")
                    variable(driver, "legs", "legs")
                    variable(driver, "sit", "seated")
                elif key == "jacketLap":
                    drive(shape, "value", "seated")
                elif key in shared:
                    drive(shape, "value", key)
            visor = obj.name.endswith(" • visor")
            for path in ("hide_viewport", "hide_render"):
                hidden = f"v != {number}" + (" or raised > 0.5" if visor else "")
                driver = drive(obj, path, "Suit", hidden)
                if visor:
                    variable(driver, "raised", "VisorOpen")
        print(name, len(body.data.polygons), "triangles", len(body.data.shape_keys.key_blocks), "keys")
    for source in ("Pilot_body", "Pilot_visor", "Pilot_marks"):
        obj = bpy.data.objects[source]
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)


def pose_assets():
    # Convert world-space game deltas to each imported bone's Blender basis.
    # Stored as actions with one key, leaving the working rig free in the A pose.
    conversion = Matrix.Rotation(math.pi/2, 4, "X")
    for name, take in MANIFEST.get("poses", {}).items():
        targets = {}
        for joint, data in take["bones"].items():
            delta = Matrix([data[i:i+4] for i in range(0,16,4)]).transposed()
            targets[joint] = conversion @ delta @ conversion.inverted() @ arm.bones[joint].matrix_local
        for joint, target in targets.items():
            if HELPERS.match(joint):
                continue
            bone = bones[joint]
            parent = bone.parent
            bone.matrix_basis = bone.bone.convert_local_to_pose(
                target, bone.bone.matrix_local, parent_matrix=targets.get(parent.name, parent.bone.matrix_local),
                parent_matrix_local=parent.bone.matrix_local, invert=True)
            bone.keyframe_insert(data_path="rotation_quaternion", frame=1, group=joint)
            if joint == "hips":
                bone.keyframe_insert(data_path="location", frame=1, group=joint)
        for control, value in take["flex"].items():
            pilot[control] = value
            pilot.keyframe_insert(data_path=f'["{control}"]', frame=1, group="Cloth")
        action = pilot.animation_data.action
        action.name = "Pilot • " + name
        action.use_fake_user = True
        action.asset_mark()
        pilot.animation_data.action = None
        for bone in bones:
            bone.matrix_basis = Matrix.Identity(4)
        for control in take["flex"]:
            pilot[control] = 0.0


setup_controls()
widgets()
wardrobe()
pose_assets()
view.update()
for name, coords in SOURCE["joints"].items():
    x,y,z = coords
    assert (arm.bones[name].head_local - Vector((x,-z,y))).length < 0.001, name
scene["Instructions"] = """POCKET FLIGHT    /    PILOT
Select Pilot and open Object Properties > Custom Properties.
Choose a numbered suit below. The body controls are shared across looks.
VisorOpen is 1 for an open helmet and 0 for the tinted lens.
All faces share the packed portrait.png texture in Pilot • portrait.
""" + "\n".join(f"{i}  {entry['name']}" for i,entry in enumerate(LOOKS,1)) + """

Use Pose Mode to rotate joints and fingers. The helper collection follows the joints.
To work in IK start at rest, show Hands and feet • IK in Armature > Bone Collections,
set the matching IK slider to 1, then move the target or the elbow or knee pole.
The round wrist and ankle handles drive position. The diamonds steer elbows and knees.
Rotate hand and foot bones for orientation. The torso rings rotate about each joint.
The root moves the whole figure. Use the hips to move the body over planted feet.

Choose an action from the Action Editor to load a game pose. Clear the action and
reset pose transforms before turning on IK. The shared lift sliders move each side
of the suit. The seated slider applies the cushion and tied jacket corrections.
Use Select • groups in Edit Mode to isolate clothing and hardware.

This scene is the editable wardrobe. Build the runtime model with the steps in
docs/aircraft/PILOT_RIG.md so the game's shader and visibility masks stay intact."""
scene["Credit"] = (ROOT / "public/assets/pilot/CREDITS.txt").read_text()
bpy.data.texts.new("READ ME • Pocket Flight").write(scene["Instructions"] + "\n\n" + scene["Credit"])
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        space = area.spaces.active
        space.region_3d.view_location = (0,0,0.91)
        space.region_3d.view_distance = 2.85
        space.region_3d.view_rotation = Quaternion((0,0,1),math.pi) @ Quaternion((1,0,0),math.pi/2)
        space.region_3d.view_perspective = "ORTHO"
        space.overlay.show_floor = False
        space.overlay.show_relationship_lines = False
        space.shading.color_type = "TEXTURE"
    elif area.type == "PROPERTIES":
        area.spaces.active.context = "OBJECT"
bpy.ops.object.mode_set(mode="POSE")
bpy.ops.pose.select_all(action="DESELECT")
arm.bones.active = arm.bones["hips"]
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), compress=True)
