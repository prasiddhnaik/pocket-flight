"""Parts for the propeller aircraft that the jets have no use for: single-engine levers, compass, visors, door trim."""
import math


def lever(k, surface, x, base_y, slot, name, material, height=0.104, node=None):
    """An engine control standing in its own slot. slot is (rear, front) on the surface; the knob says which control it is."""
    frame = k.FRAMES[surface]
    z = k.PLATE_Z
    k.emit(f"{name}_slot", "rubber", k.box(x - 0.0055, slot[0], z - 0.0006, x + 0.0055, slot[1], z + 0.0014), frame)
    for sign in (-1, 1):
        k.emit(f"{name}_slot_lip", "metal_dark", k.box(x + sign * 0.0072 - 0.0018, slot[0] - 0.005, z - 0.0006, x + sign * 0.0072 + 0.0018, slot[1] + 0.005, z + 0.0028), frame)
    base = frame @ k.Matrix.Translation((x, base_y, z))
    owner = k.node(node, base) if node else None
    k.emit(f"{name}_arm", "metal", k.box(-0.0035, -0.009, -0.002, 0.0035, 0.009, height, chamfer=0.0014), base, owner)
    k.emit(f"{name}_collar", "metal_dark", k.box(-0.008, -0.0125, height - 0.012, 0.008, 0.0125, height, chamfer=0.002), base, owner)
    if material == "knob":
        k.emit(f"{name}_grip", material, k.box(-0.0205, -0.0145, height - 0.002, 0.0205, 0.0145, height + 0.029, chamfer=0.0085), base, owner)
        k.emit(f"{name}_button", "red", k.transform(k.lathe([(0.0055, 0.0), (0.0055, 0.0025), (0.0, 0.0038)], 10), k.Matrix.Translation((-0.0202, 0.0, height + 0.014)) @ k.Matrix.Rotation(-math.pi / 2, 4, "Y")), base, owner)
        return
    profile = [(0.0, -0.013), (0.012, -0.013), (0.0175, -0.009), (0.019, 0.0), (0.0175, 0.009), (0.012, 0.013), (0.0, 0.013)]
    k.emit(f"{name}_grip", material, k.transform(k.lathe(profile, 20), k.Matrix.Translation((0.0, 0.0, height + 0.015)) @ k.Matrix.Rotation(math.pi / 2, 4, "Y")), base, owner)
    if material == "blue":
        for i in range(10):
            turn = k.Matrix.Translation((0.0, 0.0, height + 0.015)) @ k.Matrix.Rotation(i / 10 * k.TAU, 4, "X")
            k.emit(f"{name}_rib", material, k.transform(k.box(-0.009, -0.0022, 0.0172, 0.009, 0.0022, 0.0205, chamfer=0.0008), turn), base, owner)


def compass(k, x, y, z):
    """Magnetic compass; its card is a node the game turns with the heading."""
    body = k.Matrix.Translation((x, y, z))
    k.emit("Compass_body", "black", k.box(-0.032, 0.004, -0.026, 0.032, 0.036, 0.026, chamfer=0.006), body)
    for low, high in ((-0.026, -0.0125), (0.0125, 0.026)):
        k.emit("Compass_shell", "black", k.box(-0.032, -0.024, low, 0.032, 0.006, high, chamfer=0.004), body)
    for sign in (-1, 1):
        k.emit("Compass_cheek", "black", k.box(sign * 0.0285 - 0.0035, -0.02, -0.014, sign * 0.0285 + 0.0035, 0.006, 0.014), body)
    owner = k.node("Compass_card", body)
    radius, half, count = 0.0205, 0.0105, 36
    verts, faces, uvs = [], [], []
    for i in range(count + 1):
        bearing = i / count * k.TAU
        for edge in (-1, 1):
            verts.append((-math.sin(bearing) * radius, -math.cos(bearing) * radius, edge * half))
            uvs.append(k.uv_rect("compass", 1 - i / count, (edge + 1) / 2))
    for i in range(count):
        faces.append((i * 2 + 2, i * 2, i * 2 + 1, i * 2 + 3))
    k.emit("Compass_card", "atlas", (verts, faces, uvs), body, owner)
    k.emit("Compass_pivot", "metal_dark", k.lathe([(0.004, -0.0135), (0.004, 0.0135)], 8), body)
    k.emit("Compass_card_hub", "black", k.lathe([(0.0, -0.0105), (0.0203, -0.0105)], 18), body, owner)
    k.emit("Compass_lubber", "orange", k.box(-0.0005, -0.0225, -0.0135, 0.0005, -0.0215, 0.0135), body)
    k.emit("Compass_glass", "glass", ([(-0.026, -0.0218, -0.0128), (0.026, -0.0218, -0.0128), (0.026, -0.0218, 0.0128), (-0.026, -0.0218, 0.0128)], [(0, 1, 2, 3)], []), body)


def wall_x(k, rows, y, z, inset=0.012):
    """Half width of the cabin wall at a station and height."""
    return k.hull_half(rows, z, y, inset)


def wall_patch(k, rows, name, material, side, y0, y1, z0, z1, thick=0.012, inset=0.014, steps=(10, 6)):
    """A trim panel that follows the cabin wall."""
    ny, nz = steps
    point = lambda i, j, depth: (side * (wall_x(k, rows, y0 + (y1 - y0) * i / ny, z0 + (z1 - z0) * j / nz, inset) - depth), y0 + (y1 - y0) * i / ny, z0 + (z1 - z0) * j / nz)
    verts = [point(i, j, thick) for j in range(nz + 1) for i in range(ny + 1)]
    quads = [(j * (ny + 1) + i, j * (ny + 1) + i + 1, (j + 1) * (ny + 1) + i + 1, (j + 1) * (ny + 1) + i) for j in range(nz) for i in range(ny)]
    faces = [q[::-1] for q in quads] if side > 0 else quads
    edge = [(i, 0) for i in range(ny)] + [(ny, j) for j in range(nz)] + [(i, nz) for i in range(ny, 0, -1)] + [(0, j) for j in range(nz, 0, -1)]
    for (i0, j0), (i1, j1) in zip(edge, edge[1:] + edge[:1]):
        n = len(verts)
        verts += [point(i0, j0, -0.004), point(i1, j1, -0.004), point(i1, j1, thick), point(i0, j0, thick)]
        faces.append((n + 3, n + 2, n + 1, n) if side > 0 else (n, n + 1, n + 2, n + 3))
    k.emit(name, material, (verts, faces, []))


def hoop(k, rows, name, material, y0, y1, reach=0.06, count=72):
    """A structural frame right round the cabin."""
    ring = lambda y, shrink: [k._surface(rows, y, i / count * k.TAU, shrink) for i in range(count)]
    k.emit(name, material, k.loft([ring(y1, 0.004), ring(y1, reach), ring(y0, reach), ring(y0, 0.004)], closed=True))


def sun_visor(k, x, y, z, width=0.3, drop=0.105, lean=62.0):
    """A smoked visor swung down from a rail at the top of the windshield."""
    k.emit("Visor_rail", "metal_dark", k.transform(k.lathe([(0.004, -width / 2 - 0.02), (0.004, width / 2 + 0.02)], 10), k.Matrix.Translation((x, y, z)) @ k.Matrix.Rotation(math.pi / 2, 4, "Y")))
    for sign in (-1, 1):
        k.emit("Visor_bracket", "metal_dark", k.box(x + sign * (width / 2 + 0.014) - 0.007, y - 0.008, z - 0.007, x + sign * (width / 2 + 0.014) + 0.007, y + 0.008, z + 0.05, chamfer=0.002))
    frame = k.Matrix.Translation((x, y, z)) @ k.Matrix.Rotation(math.radians(lean), 4, "X")
    k.emit("Visor", "glass_smoke", k.box(-width / 2, -0.0015, -drop, width / 2, 0.0015, 0.0, chamfer=0.0008), frame)
    k.emit("Visor_edge", "black", k.box(-width / 2, -0.003, -0.012, width / 2, 0.003, 0.003, chamfer=0.001), frame)


def vent(k, frame, r=0.024):
    """An eyeball air outlet facing along the frame's Z."""
    k.emit("Vent_bezel", "metal_dark", k.lathe([(r, -0.002), (r, 0.002), (r * 0.8, 0.0065), (r * 0.62, 0.004)], 20), frame)
    k.emit("Vent_ball", "knob", k.lathe([(r * 0.62, 0.002), (r * 0.62, 0.008), (r * 0.42, 0.013), (r * 0.2, 0.0135)], 16), frame)
    k.emit("Vent_throat", "rubber", k.lathe([(r * 0.2, 0.0135), (r * 0.16, 0.006), (0.0, 0.006)], 12), frame)


def trim_wheel(k, x, y, z, side, r=0.075):
    """A trim wheel on the side of a pedestal."""
    wheel = k.Matrix.Translation((x, y, z)) @ k.Matrix.Rotation(side * math.pi / 2, 4, "Y")
    k.emit("Trim_wheel", "knob", k.lathe([(r, -0.012), (r, 0.012), (r - 0.009, 0.012), (r - 0.009, -0.012), (r, -0.012)], 28), wheel)
    k.emit("Trim_hub", "metal", k.lathe([(0.02, -0.014), (0.02, 0.014), (0.0, 0.014)], 12), wheel)
    for i in range(12):
        k.emit("Trim_rib", "knob", k.transform(k.box(r - 0.001, -0.003, -0.012, r + 0.0025, 0.003, 0.012), k.Matrix.Rotation(i / 12 * k.TAU, 4, "Z")), wheel)
    for i in range(4):
        k.emit("Trim_spoke", "knob", k.transform(k.box(-0.007, 0.018, -0.004, 0.007, r - 0.007, 0.004), k.Matrix.Rotation(i * math.pi / 2, 4, "Z")), wheel)


def fire_bottle(k, x, y, z):
    """A hand extinguisher clamped upright to whatever stands behind it."""
    frame = k.Matrix.Translation((x, y, z))
    k.emit("Extinguisher", "red", k.lathe([(0.0, 0.0), (0.036, 0.004), (0.036, 0.2), (0.026, 0.222), (0.013, 0.232), (0.0, 0.232)], 20), frame)
    k.emit("Extinguisher_head", "metal_dark", k.box(-0.014, -0.02, 0.228, 0.014, 0.024, 0.254, chamfer=0.004), frame)
    k.emit("Extinguisher_lever", "black", k.box(-0.008, -0.056, 0.248, 0.008, 0.02, 0.258, chamfer=0.003), frame)
    for height in (0.055, 0.165):
        k.emit("Extinguisher_clamp", "metal", k.lathe([(0.0365, height - 0.007), (0.0385, height - 0.007), (0.0385, height + 0.007), (0.0365, height + 0.007)], 20), frame)
        k.emit("Extinguisher_mount", "metal_dark", k.box(-0.012, 0.03, height - 0.012, 0.012, 0.05, height + 0.012), frame)


def breakers(k, surface, x, y, across, down, columns, rows):
    """Push-pull circuit breakers in rows, starting from the top left."""
    for i in range(columns):
        for j in range(rows):
            frame = k.at(surface, x + i * across, y - j * down, k.PLATE_Z)
            k.emit("Breaker_collar", "metal_dark", k.lathe([(0.0078, -0.0008), (0.0078, 0.0014), (0.006, 0.0022), (0.0, 0.0022)], 10), frame)
            k.emit("Breaker", "white" if (i + j) % 5 == 0 else "knob", k.lathe([(0.0052, 0.002), (0.0052, 0.0075), (0.0036, 0.0098), (0.0, 0.0102)], 10), frame)
