"""Run in a disposable session: blender -b --factory-startup --python-exit-code 1 -P tests/jet-audit.py"""
from pathlib import Path
import runpy
import math

import bpy

audit = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/jet-audit.py"))
run = audit["run"]


def patch(name, u, x):
    data = bpy.data.meshes.new(name)
    data.from_pydata([(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)], [], [(0, 1, 2, 3)])
    layer = data.uv_layers.new(name="Paint")
    for loop in data.loops:
        px, py, _ = data.vertices[loop.vertex_index].co
        layer.uv[loop.index].vector = (u + px / 2, py)
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location.x = x
    return obj


# Two adjacent one-metre sheets on a non-square atlas. Coincident edges
# are legal. The two sheets have identically sized, undistorted pixels.
left = patch("Port", 0, -1)
right = patch("Starboard", 0.5, 0)
spec = dict(objects=[left.name, right.name], frame=1, uvMap="Paint", atlasPx=[1024, 512],
            minM=[-1, 0, 0], maxM=[1, 1, 0], toleranceM=0.001,
            densityPxPerM=[511, 513], maxStretch=1.01)
report = run(spec)
assert report["pass"], report
assert math.isclose(report["parts"][left.name]["densityPxPerM"][0], 512)


def fails(reason, **changes):
    try:
        result = run({**spec, **changes})
    except (KeyError, ValueError) as exc:
        assert reason in str(exc), exc
    else:
        assert not result["pass"] and any(reason in msg for msg in result["errors"]), result


fails("non-negative", toleranceM=-1)
fails("finite", toleranceM=math.nan)
fails("Duplicate", objects=[left.name, left.name])
fails("Missing mesh", objects=["no such part"])
fails("missing UV layer", uvMap="Wrong")
fails("density", atlasPx=[2048, 1024])
# Same pixel area, different aspect ratio. Density alone misses this.
fails("stretch", atlasPx=[2048, 256])
right.location.x = 0.002
fails("maxM.X")
right.location.x = 0
uv = right.data.uv_layers["Paint"].uv
for pt in uv:
    pt.vector.x -= 0.0001
right.data.update()
fails("UV overlap between")
for pt in uv:
    pt.vector.x += 0.01
right.data.update()
fails("outside")
for pt in uv:
    pt.vector.x = 0.5
right.data.update()
fails("collapsed")
# Also cover two coincident faces, containment, and a non-axis-aligned
# shared edge across two different triangles with overlapping bounding boxes.
tri = [(0, 0), (1, 0), (0, 1)]
other = [(1, 1), (0, 1), (1, 0)]
inside = [(0.1, 0.1), (0.2, 0.1), (0.1, 0.2)]
assert not audit["separated"](tri, tri)
assert audit["separated"](tri, other)
assert not (audit["separated"](tri, inside) or audit["separated"](inside, tri))
print("Jet measurement and shared UV checks passed")
