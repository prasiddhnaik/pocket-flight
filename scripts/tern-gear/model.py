"""Blender authoring pass. The evaluated parts are exported in the existing rig's local bases."""
import json
import struct
import sys
from math import atan2, cos, sin, tau, pi, radians, sqrt
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector as V
from mathutils.bvhtree import BVHTree

source, dest, project = map(Path, sys.argv[sys.argv.index('--') + 1:])
with source.open('rb') as f:
    magic, version, _, length, chunk = struct.unpack('<5I', f.read(20))
    doc = json.loads(f.read(length))
    size, binary = struct.unpack('<2I', f.read(8))
    data = bytearray(f.read(size))
nodes = {n['name']: n for n in doc['nodes']}
parents = {doc['nodes'][i]['name']: n['name'] for n in doc['nodes'] for i in n.get('children', [])}
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE'
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0
for o in list(scene.objects):
    bpy.data.objects.remove(o, do_unlink=True)
# The game is Y-up. Model with each part's unmodified node basis, then rotate the
# entire assembly into Blender space. No resampling of clips, skins or controls.
to_blender = Matrix.Translation((0, 0, 2.444)) @ Matrix.Rotation(pi / 2, 4, 'X')
def frame(key):
    n = nodes[key]
    x, y, z, w = n.get('rotation', (0,0,0,1))
    return ((frame(parents[key]) if key in parents else to_blender)
            @ Matrix.Translation(n.get('translation', (0,0,0)))
            @ Quaternion((w,x,y,z)).normalized().to_matrix().to_4x4())

# Material families share a draw call per moving part. Tints and cavity shading
# are baked to COLOR_0 so a complete wheel doesn't cost a draw per fastener.
finishes = {
    'paint': ('Undercarriage enamel', .14, .4),
    'metal': ('Forged alloy', .55, .32),
    'polish': ('Polished sliding surfaces', .91, .13),
    'tread': ('Aero radial', .01, .79),
    'lens': ('Fluted landing light', .26, .18),
}
palette = {
    'shell':('paint', 'd9dddc'), 'rim':('paint','e9e9e2'), 'edge':('paint','a5b1b5'),
    'soot':('paint','464e53'), 'carbon':('paint','1a2126'), 'hose':('paint','252b31'),
    'tag':('paint','a4472c'), 'gold':('paint','e6a734'), 'seal':('paint','343838'),
    'steel':('metal','929da0'), 'zinc':('metal','c6c9c4'), 'brake':('metal','635f57'),
    'nut':('metal','666e74'), 'brass':('metal','c2a16c'), 'socket':('metal','2e3336'),
    'bright':('polish','f3f6f8'), 'glass':('lens','fff6dc'), 'rubber':('tread','ffffff'),
}
def linear(c):
    a = int(c,16)/255
    return a/12.92 if a <= .04045 else ((a+.055)/1.055)**2.4
mats = {}
for k, (finish, color) in palette.items():
    m = bpy.data.materials.new('Gear | ' + k)
    m.diffuse_color = tuple(linear(color[i:i+2]) for i in (0,2,4)) + (1,)
    m.metallic, m.roughness = finishes[finish][1:]
    shader = next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Metallic'].default_value = m.metallic
    shader.inputs['Roughness'].default_value = m.roughness
    mats[k] = m

X, Y, Z = V((1,0,0)), V((0,1,0)), V((0,0,1))
parts = {}
class Part:
    def __init__(self, key, label):
        self.key, self.label = key, label
        self.v, self.f, self.tints = [], [], []
        self.tire_uv = {}
        parts[key] = self
    def loft(self, color, rows, closed=False):
        rings = []
        for pts in rows:
            rings.append(list(range(len(self.v), len(self.v)+len(pts))))
            self.v.extend(pts)
        faces = []
        for a, b in zip(rings, rings[1:] + (rings[:1] if closed else [])):
            for j in range(len(a)):
                faces.append((a[j-1], a[j], b[j], b[j-1]))
        if not closed:
            for ring in (rings[0], rings[-1]):
                c = sum((V(self.v[i]) for i in ring), V()) / len(ring)
                faces.extend((ring[j-1], ring[j], len(self.v)) for j in range(len(ring)))
                self.v.append(c)
        self.f.extend(faces)
        self.tints.extend([color]*len(faces))
    def lathe(self, color, profile, n=24, origin=(0,0,0), axis=Z, loop=False):
        q = Z.rotation_difference(V(axis).normalized())
        u,v,w = q@X, q@Y, q@Z
        rim = [u*cos(tau*i/n)+v*sin(tau*i/n) for i in range(n)]
        self.loft(color, [[V(origin)+w*z+r*d for d in rim] for z,r in profile], loop)
    def pin(self, color, a, b, r, n=12, bevel=0):
        length = (V(b)-V(a)).length
        p = [(0,r),(length,r)]
        if bevel:
            d = min(bevel, length*.36, r*.42)
            p = [(0,r-d),(d,r),(length-d,r),(length,r-d)]
        self.lathe(color, p, n, a, V(b)-V(a))
    def beam(self, color, a, b, width, depth, ref=X, tip=None):
        # Octagonal cross sections give the machined edges a readable glint.
        d = (V(b)-V(a)).normalized()
        v = d.cross(ref).normalized()
        u = v.cross(d)
        shape = [(-.72,-1),(.72,-1),(1,-.72),(1,.72),(.72,1),(-.72,1),(-1,.72),(-1,-.72)]
        self.loft(color, [[V(p)+u*(x*w*.5)+v*(y*depth*.5) for x,y in shape]
                          for p,w in [(a,width),(b,tip or width)]])
    def pipe(self, color, path, r, n=8):
        path = [V(p) for p in path]
        rings = []
        u = (path[1]-path[0]).orthogonal().normalized()
        for i, p in enumerate(path):
            d = (path[min(len(path)-1,i+1)]-path[max(i-1,0)]).normalized()
            v = d.cross(u).normalized()
            u = v.cross(d)
            rings.append([p + r*(u*cos(tau*j/n)+v*sin(tau*j/n)) for j in range(n)])
        self.loft(color, rings)
    def create(self):
        mesh = bpy.data.meshes.new(self.label)
        mesh.from_pydata(self.v, [], self.f)
        names = list(dict.fromkeys(self.tints))
        for k in names: mesh.materials.append(mats[k])
        mesh.polygons.foreach_set('material_index', [names.index(k) for k in self.tints])
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        for f in bm.faces: f.smooth = True
        for e in bm.edges: e.smooth = e.calc_face_angle() < radians(39)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        self.names = names
        self.obj = bpy.data.objects.new(self.label, mesh)
        collection.objects.link(self.obj)
        self.obj.matrix_world = frame(self.key)
        self.obj['control'] = self.key

def wheel(part, center, side, r, half, count):
    # Axle-local XY is the wheel plane. The outward face has a concave cast
    # spider. The back of the barrel carries the darker brake pack.
    origin, outward = Z*center, Z*side
    def profile(color, section, n=48, loop=False):
        part.lathe(color, [(a*half,b*r) for a,b in section], n, origin, outward, loop)
    def at(radius, angle, axial):
        return origin + r*radius*V((cos(angle),sin(angle),0)) + outward*(half*axial)
    shoulder = [(.45,.996),(.60,.983),(.76,.948),(.9,.893),(.98,.819),
                (1,.749),(.984,.675),(.93,.614),(.80,.56)]
    ribs = []
    for x in (-.315,0,.315):
        ribs.extend([(x-.053,1),(x-.039,.989),(x-.031,.971),(x+.031,.971),(x+.039,.989),(x+.053,1)])
    first = len(part.v)
    rows = [0,.024,.05,.076,.10,.13,.16,.19,.22]
    vs = rows + [.5+x*.56/.9 for x,_ in ribs] + [1-v for v in rows[::-1]]
    profile('rubber',[(-a,b) for a,b in shoulder[::-1]]+ribs+shoulder,72,True)
    for j,v in enumerate(vs):
        for i in range(72):
            index = first + j*72+i
            point = part.v[index]
            part.tire_uv[index] = ((atan2(point.y*side, point.x)/tau)%1, v)
    profile('edge',[(-.87,.587),(-.85,.614),(.84,.614),(.88,.59),(.84,.491),(-.83,.491)],48,True)
    profile('rim',[(.53,.48),(.64,.505),(.825,.533),(.9,.56),(.92,.599),
                   (.89,.613),(.84,.612),(.802,.57),(.49,.528),(.44,.48)],64,True)
    profile('zinc',[(.902,.574),(.929,.58),(.929,.593),(.898,.592)],48,True)
    profile('brake',[(-.85,.45),(-.79,.52),(.28,.51),(.34,.44)],40)
    profile('socket',[(.325,.45),(.37,.49)],48)
    profile('rim',[(.31,.282),(.59,.285),(.76,.245),(.84,.214),(.86,.185)],40)
    profile('steel',[(.81,.198),(.87,.177),(.89,.151)],32)
    profile('nut',[(.87,.127),(.96,.127),(.99,.106)],12)
    profile('zinc',[(.975,.096),(1,.086)],24)
    profile('socket',[(.997,.057),(1.004,.057)],16)
    profile('brake',[(-.98,.185),(-.92,.32),(-.88,.39),(-.82,.41)],32)
    profile('nut',[(-.926,.345),(-.907,.392),(-.86,.395),(-.888,.35)],32,True)
    for i in range(count):
        a = tau*i/count
        u = V((-sin(a),cos(a),0))
        # Tapered ribs and apertures with a recessed bolt land.
        part.beam('shell', at(.232,a,.64),at(.523,a,.59),.149*r,.218*half,u,.193*r)
        part.pin('steel',at(.365,a,.685),at(.365,a,.75),.049*r,10)
        part.pin('zinc',at(.365,a,.74),at(.365,a,.804),.034*r,6)
        part.pin('socket',at(.365,a,.80),at(.365,a,.818),.018*r,6)
        part.pin('nut',at(.244,a,-.87),at(.244,a,-.957),.041*r,8)
        part.beam('steel',at(.326,a,-.914),at(.485,a,-.829),.061*r,.119*half,u)
    a = pi/count
    part.pin('brass',at(.504,a,.62),at(.46,a,.87),r*.020,8)
    part.pin('carbon',at(.465,a,.84),at(.45,a,.935),r*.023,8)
    part.beam('tag', at(.563,pi,.919), at(.61,pi,.919), .026*r,.027*half,Y)

def pivot(p, center, half, radius):
    c = V(center)
    p.pin('edge', c-X*half, c+X*half, radius, 16, .003)
    for s in (-1,1):
        p.pin('steel',c+X*s*(half-.002),c+X*s*(half+.004),radius*.72)
        p.pin('nut',c+X*s*(half+.002),c+X*s*(half+.011),radius*.5,6,.001)

def scissors(prefix, upper, lower, neck, toe, reach, side):
    # Separate pivots keep the two halves pinned when the oleo compresses.
    span = (frame(upper.key).translation-frame(lower.key).translation).length + toe-neck
    h = span/2
    length = sqrt(h*h+reach*reach)
    for parent, base, sign, label in [(upper,neck,-1,'upper'),(lower,toe,1,'lower')]:
        p = V((-.085*side,.114,-base))
        parent.beam('shell',(0,.022,-base+.012),p,.098,.059,X,.079)
        pivot(parent,p,.066,.036)
        key = prefix+' • '+label+' link'
        node = {'name':key,'translation':list(p),'extras':{'control':key,'reach':length,'span':span}}
        nodes[parent.key].setdefault('children',[]).append(len(doc['nodes']))
        doc['nodes'].append(node)
        nodes[key],parents[key] = node,parent.key
        link = Part(key, prefix+' | '+label+' torque link')
        end = V((0,reach,sign*h))
        for s in (-1,1):
            a,b = X*(s*.041),end+X*s*(.038 if sign<0 else .016)
            link.beam('shell',a,b,.029,.043,X,.023)
            link.beam('edge',a.lerp(b,.19)+X*s*.013,a.lerp(b,.79)+X*s*.011,.005,.016)
        link.pin('steel',(-.042,reach*.32,sign*h*.32),(.042,reach*.32,sign*h*.32),.012)
        if sign<0: pivot(link,end,.056,.029)
        # The hose passes along the inboard face, with a fitting at each pin.
        lateral = -side or 1
        start = X*(lateral*.071)
        stop = end + X*(lateral*.062)
        middle = start.lerp(stop,.5)+X*lateral*.015
        link.pipe('hose',[start.lerp(middle,.09),start.lerp(middle,.42),middle,middle.lerp(stop,.55),middle.lerp(stop,.9)],.009)
        link.pin('brass',start.lerp(middle,-.026),start.lerp(middle,.23),.012,6)
        link.pin('zinc',middle.lerp(stop,.79),middle.lerp(stop,1.034),.012,6)

def light(p):
    # Forward-facing nested reflector, fluted glass, rolled bezel and bracket.
    center = V((.083,-.143,-.59))
    axis = V((0,-.96,-.28)).normalized()
    p.beam('edge',(.024,-.031,-.525),center,.097,.067)
    p.lathe('carbon',[(-.066,.054),(-.041,.087),(.011,.094),(.02,.089)],28,center,axis)
    p.lathe('steel',[(.012,.084),(.024,.092),(.03,.089),(.03,.08),(.018,.073)],32,center,axis,True)
    p.lathe('glass',[(.017,.079),(.029,.078),(.036,.061),(.041,.028)],32,center,axis)
    for i in range(-3,4):
        x = i*.017
        y = sqrt(.074**2-x*x)
        v = axis.cross(X)
        p.pipe('zinc',[center+X*x+v*(t*y)+axis*(.041-.013*t*t-3*x*x) for t in (-1,-.5,0,.5,1)],.0013,5)

def leg(prefix, side):
    global collection
    collection = bpy.data.collections.new(prefix+' | Undercarriage')
    scene.collection.children.link(collection)
    nose = side == 0
    s = side or 1
    k = .84 if nose else 1
    key = prefix+' • '
    upper = Part(key+'turn',prefix+' | Cylinder, lines and trunnion')
    lower = Part(key+'spring',prefix+' | Sliding piston and axle carrier')
    wheels = Part(key+'axle',prefix+' | Tire and wheel')
    for out in ([-1,1] if nose else [-side]):
        wheel(wheels, out*(.15 if nose else .159),out,.295 if nose else .423,.0945 if nose else .146,8 if nose else 10)
    # Remove the old fixed cylinder, single hose and flat landing lamp.
    nodes[key+'swing'].pop('mesh')
    z = -.915 if nose else -.846
    foot = nodes[key+'axle']['translation'][2]
    def barrel(color, profile):
        upper.lathe(color,[(a,b*k) for a,b in profile])
    barrel('shell',[(z,.102),(z+.008,.111),(z+.061,.111),(z+.076,.098),(-.534,.094),
                    (-.498,.105),(-.45,.105),(-.438,.096),(-.2,.105),(-.09,.124),(-.034,.115)])
    barrel('steel',[(z-.012,.093),(z-.006,.111),(z+.016,.112),(z+.022,.105)])
    barrel('carbon',[(z-.026,.080),(z-.022,.093),(z-.009,.092)])
    barrel('zinc',[(z-.032,.073),(z-.029,.083),(z-.018,.083)])
    for a,r in [(-.341,.105),(-.473,.112),(z+.107,.106)]:
        barrel('edge',[(a-.014,r-.007),(a-.01,r),(a+.013,r),(a+.018,r-.008)])
        upper.beam('steel',(-.038,-r*k,a),(.038,-r*k,a),.025,.035,Z)
    pivot(upper,(0,0,-.12),.145*k,.075*k)
    # Forged clevis and gusset paired to the retraction jack.
    attach = (frame(upper.key).inverted() @ frame(key+'rod')).translation
    towards = (frame(upper.key).inverted() @ frame(key+'sleeve')).translation - attach
    for t in (-1,1):
        upper.beam('edge',attach+Z*.119+Y*.033*t,attach+towards.normalized()*.094+Y*.033*t,.025,.06,Y)
    joint=attach+towards.normalized()*.077
    upper.pin('steel',joint-Y*.063,joint+Y*.063,.029,12,.003)
    # Wiring and flexible line runs have individual saddles, ferrules and unions.
    for i in range(2):
        x = (-.043 if i else .005)*s
        off = -.123*k
        r = .009 if i else .013
        path = [(x*.4,-.032,-.08),(x,-.16,-.174),(x,-.172,-.225),
                (x,off,-.338),(x,off,-.471),(x,off,z+.14),
                (x,off-.02,z+.096),(x,off-.013,z+.048),(x,-.072,z+.041)]
        upper.pipe('hose' if i else 'carbon',path,r)
        for h in [-.345,-.474,z+.147]:
            upper.pin('zinc',(x,off,h-.013),(x,off,h+.013),r+.005,10)
        for h in [-.38,z+.183]:
            upper.pin('brass' if i else 'steel',(x,off,h-.015),(x,off,h+.015),r+.006,6)
        if not i:
            upper.pin('tag',(x,off,-.444),(x,off,-.400),r+.0018)
    # Brake pressure accumulator and paired feeds.
    x = -s*.123*k
    upper.lathe('shell',[(-.716,.023),(-.703,.039),(-.58,.039),(-.556,.026)],12,(x,.008,0))
    for h in (-.69,-.589):
        upper.pin('steel',(x,.008,h-.009),(x,.008,h+.009),.043)
        upper.beam('edge',(0,.008,h),(x,.008,h),.05,.035,Z)
    upper.pipe('steel',[(x,.008,-.572),(x,.008,-.521),(x,-.098,-.503),(0,-.107,-.503)],.008)
    if nose: light(upper)
    # A short, deliberately bright piston catches the sky under the wing.
    lower.lathe('bright',[(-.205 if nose else -.326,.064*k),(.166,.064*k)],32)
    lower.lathe('shell',[(foot-.018,.043),(foot+.073,.049),(-.302,.048),(-.263,.071),
                         (-.215,.073),(-.192,.065)] if nose else
                         [(foot-.018,.054),(foot+.073,.077),(-.378,.072),
                          (-.316,.086),(-.286,.086),(-.278,.076)])
    shift = .087 if nose else 0
    lower.lathe('steel',[(-.298+shift,.087*k),(-.283+shift,.088*k),(-.272+shift,.074*k)],20)
    lower.lathe('seal',[(-.274+shift,.072*k),(-.265+shift,.072*k)])
    # The wheel bearing follows the horizontal axle, not the tilted leg.
    axis = (frame(lower.key).inverted() @ frame(wheels.key)).to_3x3() @ Z
    origin=Z*foot
    if nose:
        lower.pin('edge',origin-axis*.133,origin+axis*.133,.05,20,.004)
    else:
        inner = axis*s
        lower.pin('edge',origin+inner*.096,origin-inner*.102,.082,24,.007)
        lower.pin('steel',origin+inner*.09,origin+inner*.1,.064,20)
        lower.pin('nut',origin+inner*.098,origin+inner*.111,.039,8,.003)
        for a in [-1,1]:
            lower.beam('shell',origin+inner*.069+Y*a*.026,V((0,a*.032,-.344)),.026,.042,Y)
        lower.pipe('hose',[(0,-.05,-.298),(-s*.073,-.066,-.33),(-s*.096,-.105,-.399),
                          (-s*.105,-.095,-.465),(-s*.078,-.045,foot),tuple(origin+inner*.07)],.012)
        lower.pin('brass',(-s*.081,-.078,-.357),(-s*.071,-.066,-.329),.017,6)
    scissors(prefix,upper,lower,-z+.004,.231 if nose else .344,.158 if nose else .19,side)
    # Small equipment plate in the open area between the band and the seal.
    x = s*.093*k
    upper.beam('carbon',(x,0,-.668),(x,0,-.55),.013,.072,X)
    for j in range(5):
        h = -.575-j*.016
        upper.beam('edge' if j else 'gold',(x+s*.006, -.027,h),(x+s*.006, .024-j*.003,h),.006,.004 if j else .01,X)

for prefix,side in [('Nose',0),('Main.L',1),('Main.R',-1)]:
    leg(prefix,side)
    for key,p in parts.items():
        if key.startswith(prefix): p.create()
bpy.context.view_layer.update()

bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = next(iter(parts.values())).obj
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=radians(58),island_margin=.0009)
bpy.ops.object.mode_set(mode='OBJECT')
# Preserve an editable packed Blender study with the actual material on both
# tire shoulders. The primary UV layer remains available for unique bakes.
tire = mats['rubber']
tire.diffuse_color = (.032,.034,.038,1)
tree = tire.node_tree
image = tree.nodes.new('ShaderNodeTexImage')
image.image = bpy.data.images.load(str(source.with_name('rubber.png')))
image.image.pack()
coord = tree.nodes.new('ShaderNodeUVMap')
coord.uv_map = 'Sidewall'
tree.links.new(coord.outputs[0], image.inputs[0])
tree.links.new(image.outputs[0],next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Base Color'])
for key, p in parts.items():
    obj = p.obj
    if parents[key] in parts:
        before = obj.matrix_world.copy()
        obj.parent = parts[parents[key]].obj
        obj.matrix_world = before
    if p.tire_uv:
        mesh=obj.data
        layer=mesh.uv_layers.new(name='Sidewall')
        for face in mesh.polygons:
            if mesh.materials[face.material_index] != tire: continue
            points = [p.tire_uv[v] for v in face.vertices]
            seam = max(u for u,v in points)-min(u for u,v in points)>.5
            for li,(u,v) in zip(face.loop_indices,points):
                layer.data[li].uv = (u+int(seam and u<.5),1-v)
        mesh.uv_layers.active_index=0
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space = area.spaces.active
        space.shading.color_type='MATERIAL'
        space.shading.show_cavity=True
        space.region_3d.view_distance=8
        space.region_3d.view_location=(0,-1,1)
project.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(project.resolve()),compress=True)

# Keep the entire motion edition intact, replacing only the groups being
# modeled. gltfpack drops unreferenced buffers and packs the new meshes.
def view(payload):
    index = len(doc['bufferViews'])
    doc['bufferViews'].append(dict(buffer=0,byteOffset=len(data),byteLength=len(payload)))
    data.extend(payload)
    data.extend(bytes(-len(data)%4))
    return index

def texture(path, name):
    b = path.read_bytes()
    doc['images'].append(dict(name=name,mimeType='image/png',bufferView=view(b)))
    doc['textures'].append({'source':len(doc['images'])-1})
    return {'index':len(doc['textures'])-1}

def accessor(values, kind, component=5126, bounds=False):
    a = np.asarray(values,dtype={5126:'<f4',5125:'<u4',5121:'u1'}[component])
    ref = dict(type=kind,componentType=component,count=len(a),bufferView=view(a.tobytes()))
    if bounds: ref.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
    if component==5121: ref['normalized']=True
    doc['accessors'].append(ref)
    return len(doc['accessors'])-1

out_mats = {}
for family, (title, metal, rough) in finishes.items():
    spec = dict(metallicFactor=metal,roughnessFactor=rough)
    if family=='tread': spec['baseColorTexture'] = texture(source.with_name('rubber.png'),'Tern | Sidewall and tread')
    entry = dict(name='Gear | '+title,pbrMetallicRoughness=spec)
    if family=='lens': entry['emissiveFactor'] = [.54,.5,.4]
    out_mats[family] = len(doc['materials'])
    doc['materials'].append(entry)

def occlusion(mesh):
    # Hemisphere visibility, baked separately for each articulated unit.
    bvh = BVHTree.FromPolygons([v.co for v in mesh.vertices],[p.vertices[:] for p in mesh.polygons])
    samples = []
    for i in range(16):
        z=sqrt((i+.5)/16)
        xy = sqrt(1-z*z)
        samples.append(V((xy*cos(i*2.39996),xy*sin(i*2.39996),z)))
    shade = []
    for v in mesh.vertices:
        q = Z.rotation_difference(v.normal)
        point = v.co + v.normal*.0005
        distances = [bvh.ray_cast(point,q@direction,.126)[3] for direction in samples]
        shade.append(1-.75*sum(1-d/.126 for d in distances if d is not None)/len(samples))
    return shade

def export(p):
    mesh = p.obj.data
    shade = occlusion(mesh)
    mesh.calc_loop_triangles()
    # Rubber gets its albedo from the trim sheet. Its dark Workbench
    # viewport swatch must not multiply the texture a second time.
    colors = [(1,1,1) if k == 'rubber' else tuple(mats[k].diffuse_color)[:3] for k in p.names]
    batches = {}
    normals = mesh.corner_normals
    for tri in mesh.loop_triangles:
        mat = tri.material_index
        family = palette[p.names[mat]][0]
        mapped = family=='tread'
        ids, pos, norm, tint, uv, ix = batches.setdefault(family,({},[],[],[],[],[]))
        seam = mapped and max(p.tire_uv[i][0] for i in tri.vertices)-min(p.tire_uv[i][0] for i in tri.vertices)>.5
        for vi,li in zip(tri.vertices, tri.loops):
            normal = tuple(normals[li].vector)
            tex = ()
            if mapped:
                u,v = p.tire_uv[vi]
                tex = (u+int(seam and u<.5),v)
            key = (vi,normal,tex,mat)
            if key not in ids:
                ids[key] = len(pos)
                pos.append(tuple(mesh.vertices[vi].co))
                norm.append(normal)
                tint.append([round(255*c*shade[vi]) for c in colors[mat]]+[255])
                if mapped: uv.append(tex)
            ix.append(ids[key])
    primitives = []
    for family,(_,pos,norm,tint,uv,ix) in batches.items():
        attributes = dict(POSITION=accessor(pos,'VEC3',bounds=True),NORMAL=accessor(norm,'VEC3'),
                          COLOR_0=accessor(tint,'VEC4',5121))
        if uv: attributes['TEXCOORD_0'] = accessor(uv,'VEC2')
        primitives.append(dict(attributes=attributes,indices=accessor(ix,'SCALAR',5125),material=out_mats[family]))
    nodes[p.key]['mesh']=len(doc['meshes'])
    doc['meshes'].append(dict(name=p.label,primitives=primitives))

# Fit the two outer door skins by their existing hinge-local vertices.
for kind in ('Main', 'Nose'):
    layer = texture(source.with_name(kind+'.png'),'Gear | '+kind+' panels')
    mat = dict(name='Gear | '+kind+' doors', doubleSided=True,
               pbrMetallicRoughness=dict(metallicFactor=.12,roughnessFactor=.57,baseColorTexture=layer))
    doc['materials'].append(mat)
    for side in ('L','R'):
        node=nodes['Door '+kind+' • forward.'+side]
        skin=doc['meshes'][node['mesh']]['primitives'][0]
        a=doc['accessors'][skin['attributes']['POSITION']]
        buf=doc['bufferViews'][a['bufferView']]
        coords=np.ndarray((a['count'],3),np.float32,buffer=data,
            offset=buf.get('byteOffset',0)+a.get('byteOffset',0),strides=(buf.get('byteStride',12),4)).copy()
        x,z = abs(coords[:,0]), coords[:,2]
        u,v=(z-z.min())/np.ptp(z), (x-x.min())/np.ptp(x)
        skin['attributes']['TEXCOORD_0']=accessor(np.column_stack([1-u if side=='L' else u,v]),'VEC2')
        skin['material']=len(doc['materials'])-1
for p in parts.values(): export(p)
doc['buffers'][0]['byteLength'] = len(data)
meta = json.dumps(doc,separators=(',',':')).encode()
meta += b' ' * (-len(meta)%4)
dest.write_bytes(struct.pack('<5I',magic,version,28+len(meta)+len(data),len(meta),chunk)
                 +meta+struct.pack('<2I',len(data),binary)+data)
