"""Blender 5.2 staging project. Uses the final camera and per-object transforms from the film."""
import bpy, bmesh, math, json, struct, tempfile, sys
from pathlib import Path
import gzip
from mathutils import Vector, Quaternion
import numpy as np
root = Path(__file__).resolve().parents[2]
dest=root/'output/tern-debut'
source=root/'assets/tern27'
edit=json.loads(gzip.decompress((dest/'staging.json.gz').read_bytes()))
frames=edit['frames']; fps=edit['fps']
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name='01   /   TERN 27  •  Stage'
scene.render.fps=fps
scene.frame_end=len(frames)
scene.render.resolution_x,scene.render.resolution_y=2560,1080
scene.render.resolution_percentage=100
scene.render.engine='BLENDER_EEVEE'
scene.render.image_settings.file_format='PNG'
scene.render.filepath='//stage/frame_'
scene.view_settings.view_transform='AgX'
# Merge the posed local tracks into one glTF animation before importing. This retains the
# native Blender glTF importer's conversions for children of joints on the two skins.
with (source/'flight/game/Tern-27-Full-Motion.glb').open('rb') as fd:
    magic,version,_,n,kind=struct.unpack('<5I',fd.read(20))
    doc=json.loads(fd.read(n)); n,chunk=struct.unpack('<2I',fd.read(8)); buf=bytearray(fd.read(n))
def pack(a,kind):
    off=len(buf);buf.extend(a.astype('<f4').tobytes())
    doc['bufferViews'].append(dict(buffer=0,byteOffset=off,byteLength=len(buf)-off))
    ob=dict(bufferView=len(doc['bufferViews'])-1,componentType=5126,count=len(a),type=kind)
    if kind=='SCALAR':ob.update(min=[float(a.min())],max=[float(a.max())])
    doc['accessors'].append(ob)
    return len(doc['accessors'])-1
clip=dict(name='Tern 27 • Debut',samplers=[],channels=[])
doc['animations']=[clip]
clock=pack(np.arange(len(frames),dtype=np.float32)/fps,'SCALAR')
pose=np.asarray([f['nodes'] for f in frames],dtype=np.float32)
for index,ob in enumerate(doc['nodes']):
    key=ob.get('extras',{}).get('control')
    if key not in edit['names']: continue
    data=pose[:,edit['names'].index(key)]
    for path,arr,kind1 in [('translation',data[:,:3],'VEC3'),('rotation',data[:,3:7],'VEC4'),('scale',data[:,7:],'VEC3')]:
        if np.max(np.abs(arr-arr[0]))<.000002 and np.allclose(arr[0],ob[path],atol=.000003):continue
        clip['channels'].append(dict(sampler=len(clip['samplers']),target=dict(node=index,path=path)))
        clip['samplers'].append(dict(input=clock,output=pack(arr,kind1),interpolation='LINEAR'))
doc['buffers'][0]['byteLength']=len(buf)
meta=json.dumps(doc,separators=(',',':')).encode();meta+=b' '*(-len(meta)%4)
with tempfile.TemporaryDirectory() as tmp:
    fp=Path(tmp)/'Debut.glb'
    fp.write_bytes(struct.pack('<5I',magic,version,28+len(meta)+len(buf),len(meta),kind)+meta+struct.pack('<2I',len(buf),chunk)+buf)
    bpy.ops.import_scene.gltf(filepath=str(fp),import_pack_images=True)
print('Import',len(bpy.data.actions),len(clip['channels']))
def group(name):
    c=bpy.data.collections.new(name);scene.collection.children.link(c);return c
def obj(name,data,col):
    o=bpy.data.objects.new(name,data);col.objects.link(o);return o
stage=group('00   /   Camera and light')
cast=group('02   /   Kite squadron')
hero=obj('Tern 27 • Flight path',None,stage)
for o in list(scene.objects):
    if o!=hero and not o.parent:o.parent=hero
for arm in bpy.data.objects:
    if arm.type=='ARMATURE':arm.name='Tern 27 • Motion rig'
aircraft_parts=[o for o in scene.objects if o.type=='MESH']
camera=obj('Camera • Debut',bpy.data.cameras.new('Panavision gate'),stage)
camera.data.sensor_fit='VERTICAL';camera.data.sensor_height=24;camera.data.clip_start=.04
scene.camera=camera
axis=Quaternion((1,0,0),math.pi/2)
def xyz(v):return (v[0],-v[2],v[1])
def orient(v):return Quaternion((v[6],v[3],v[4],v[5])).normalized()
def pose_key(o,v,k,cam=False):
    o.rotation_mode='QUATERNION';o.location=xyz(v)
    q=axis@orient(v)
    if not cam:q=q@axis.inverted()
    if o.rotation_quaternion.dot(q)<0:q.negate()
    o.rotation_quaternion=q
    for path in ['location','rotation_quaternion']:o.keyframe_insert(path,frame=k)
def hide(o,visible,k):
    for path in ('hide_render','hide_viewport'):
        setattr(o,path,not visible);o.keyframe_insert(path,frame=k)
def kite():
    verts=[];polys=[];indices=[];colors=[]
    for item in edit['geo']:
        col=item['color']
        if col not in colors:colors.append(col)
        off=len(verts)
        verts.extend(xyz(v) for v in np.array(item['points']).reshape(-1,3))
        for a,b,c in np.array(item['triangles']).reshape(-1,3):
            # Adjacent paint bands meet edge to edge. Omit their internal cap triangles.
            if any(all(abs(abs(verts[off+k][0])-3.31*joint)<.0001 for k in [a,b,c])
                   for joint in [.64,.7,.76]):continue
            polys.append((a+off,b+off,c+off));indices.append(colors.index(col))
    mesh=bpy.data.meshes.new('Kite • shared geometry')
    mesh.from_pydata(verts,[],polys)
    for col in colors:
        mat=bpy.data.materials.new(['Mist','Graphite','Amber','Tangerine','Beacon'][len(mesh.materials)])
        mat.diffuse_color=(*col,1);mat.use_nodes=True
        p=mat.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value=(*col,1)
        if max(col)>1:p.inputs['Emission Color'].default_value=(*col,1);p.inputs['Emission Strength'].default_value=1
        mesh.materials.append(mat)
    for f,i in zip(mesh.polygons,indices):f.material_index=i
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free();mesh.update();return mesh
mesh=kite()
fleet=[obj('Kite • %02d'%(i+1),mesh,cast) for i in range(32)]
crew=bpy.data.objects.get('Crew mesh')
for k,f in enumerate(frames,1):
    pose_key(camera,f['eye'],k,True)
    camera.data.lens=12/math.tan(math.radians(f['fov'])/2)
    camera.data.keyframe_insert('lens',frame=k)
    pose_key(hero,f['air'],k)
    if k==1 or frames[k-2]['visible']!=f['visible']:
        hero.scale=(1,1,1) if f['visible'] else (.000001,)*3
        hero.keyframe_insert('scale',frame=k)
        if k>1:
            before=hero.scale.copy();hero.scale=(.000001,)*3 if f['visible'] else (1,1,1)
            hero.keyframe_insert('scale',frame=k-1);hero.scale=before
    if crew and (k==1 or frames[k-2]['crew']!=f['crew']):hide(crew,f['crew'],k)
    for j,drone in enumerate(fleet):
        v=f['drone'][j]
        if v:pose_key(drone,v,k)
        if k==1 or bool(frames[k-2]['drone'][j])!=bool(v):hide(drone,bool(v),k)
# Timing proxies for the procedural fire/smoke volumes. Key the originating drone positions.
effects=group('03   /   Breakup cues • proxy volumes')
proxy=bpy.data.meshes.new('Flash • guide')
bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=2,radius=1)
for v in bm.verts:v.co*=1+.18*math.sin(v.co.x*8+v.co.y*11+v.co.z*6.2)
bm.to_mesh(proxy);bm.free()
spark=bpy.data.materials.new('Flash • warm core');spark.diffuse_color=(1,.21,.027,1)
spark.use_nodes=True;p=spark.node_tree.nodes.get('Principled BSDF')
p.inputs['Emission Color'].default_value=(1,.127,.018,1);p.inputs['Emission Strength'].default_value=2.8
smoke=bpy.data.materials.new('Smoke • guide');smoke.diffuse_color=(.08,.085,.11,1)
proxy.materials.append(spark)
haze=proxy.copy();haze.materials[0]=smoke
# Reuse the original paint and meshes on independently keyed editorial inserts.
passes=json.loads(Path(__file__).with_name("passes.json").read_text())
delta = round(json.loads(Path(__file__).with_name("show.json").read_text())[0]['length']*24)
for row in passes:
    for key in ('release','follow','contact'):
        row[key] += delta
follow=group('04   /   Follow cameras • picture props')
for j,asset in enumerate(edit['followIds']):
    model=next(o for o in scene.objects if o.get("asset_id")==asset)
    shot=obj('Follow • '+asset,model.data,follow)
    shot['source_prop']=asset
    first,last=passes[j]['follow'],passes[j]['contact']
    hide(shot,False,1);hide(shot,True,first+1);hide(shot,False,last+1)
    tail=min(v.co.y for v in shot.data.vertices)
    path=bpy.data.curves.new('Wake • '+asset,'CURVE')
    path.dimensions='3D';path.bevel_depth=.096;path.bevel_resolution=3
    line=path.splines.new('POLY');line.points.add(last-first-1)
    wake=obj('Wake • '+asset,path,follow)
    hide(wake,False,1);hide(wake,True,first+1);hide(wake,False,last+15)
    for idx in range(first,last):
        pose=frames[idx]['follow'][j]
        pose_key(shot,pose,idx+1)
        point=shot.location+shot.rotation_quaternion@Vector((0,tail,0))
        line.points[idx-first].co=(*point,1.)
        path.bevel_factor_end=(idx-first)/(last-first-1)
        path.keyframe_insert('bevel_factor_end',frame=idx+1)
    path.bevel_factor_start=0;path.keyframe_insert('bevel_factor_start',frame=last)
    path.bevel_factor_start=1;path.keyframe_insert('bevel_factor_start',frame=last+14)
for j in range(32):
    last=max(n for n,f in enumerate(frames) if f['drone'][j])
    center=Vector(xyz(frames[last]['drone'][j]))
    finish=round([31.5,35.75,40,44.5][j//8]*fps)+delta+1
    for layer,mesh in enumerate([proxy,haze]):
        cue=obj(('Flash' if not layer else 'Smoke')+' • %02d'%(j+1),mesh,effects)
        start=last+2+layer*3
        primary=j%8==passes[j//8]['lead']
        hide(cue,False,1);hide(cue,True,start);hide(cue,False,finish if layer else min(finish,start+14))
        for offset,amount in ([(0,.7),(4,2.5),(12,.02)] if not layer else [(0,.7),(15,2.45),(48,3.64)]):
            cue.location=center+Vector((0,-offset*.023,offset*offset*.0019))
            cue.rotation_euler=(offset*.02,j*.95,offset*.016)
            cue.scale=(amount*(1.9 if primary else .82),)*3
            for path in ['location','scale','rotation_euler']:cue.keyframe_insert(path,frame=start+offset)
# One shared, clean flight pose for both independently animated partners.
show=group('05   /   Airshow')
def placed(name,parts,keys):
    inst=obj(name,None,show)
    inst.instance_type='COLLECTION'
    inst.instance_collection=parts
    prior=None
    for k,v in enumerate(keys,1):
        if bool(v)!=prior:hide(inst,bool(v),k)
        if v:pose_key(inst,v,k)
        prior=bool(v)
    return inst

assembly=bpy.data.collections.new('Tern 27 • Shared formation aircraft')
scene.frame_set(next(i+1 for i,f in enumerate(frames) if f['wingmen'][0]))
dep=bpy.context.evaluated_depsgraph_get()
inv=hero.matrix_world.inverted_safe()
for part in aircraft_parts:
    ev=part.evaluated_get(dep)
    if ev.hide_render or part.get('asset_id') or ev.dimensions.length<.0009:continue
    data=bpy.data.meshes.new_from_object(ev,depsgraph=dep) if part.modifiers else part.data
    twin=obj('Flight pose • '+part.name,data,assembly)
    twin.matrix_world=inv@ev.matrix_world
for j,wing in enumerate(['Blue','Vermilion']):
    placed('Wingman • '+wing,assembly,[f['wingmen'][j] for f in frames])

# Use linked rocks in a shared local frame. The guide water follows the same keys.
from mathutils import Matrix
offshore=bpy.data.collections.new('Stacks and beacon • shared coast')
def paint(name,values):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*values,1)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*values,1)
    return mat

isles=edit['landscape']
coast_meshes=[]
for i,raw in enumerate(isles['geometry']):
    rock=bpy.data.meshes.new('Coastal geometry • %02d'%i)
    rock.from_pydata([xyz(v) for v in np.asarray(raw['points']).reshape(-1,3)],[],
                     np.asarray(raw['faces']).reshape(-1,3).tolist())
    rock.update()
    coast_meshes.append(rock)
conversion=axis.to_matrix().to_4x4()
paints={}
for j,item in enumerate(isles['pieces']):
    mesh=coast_meshes[item['mesh']]
    title='Basalt' if item['mesh']<6 else 'Arch' if item['mesh']==6 else 'Lighthouse'
    part=obj(title+' • %03d'%j,mesh,offshore)
    matrix=Matrix(np.array(item['world']).reshape(4,4).T.tolist())
    part.matrix_world=conversion@matrix@conversion.inverted()
    color=tuple(item['color'])
    if color not in paints:paints[color]=paint(title,color)
    if not mesh.materials:mesh.materials.append(paints[color])
plate=bpy.data.meshes.new('Water level • guide')
plate.from_pydata([(-1800,-2000,0),(1800,-2000,0),(1800,1800,0),(-1800,1800,0)],[],[(0,1,2,3)])
plate.materials.append(paint('Sea glass',(.027,.183,.231)))
obj('Sea surface',plate,offshore)
placed('Coast • relative motion',offshore,[f['coast'] for f in frames])
# Sample the rendered plumes as editable, tapered curves on the 24 fps timeline.
for count,colors in [(2,[(.7,.84,1.)]*2),(3,[(1.,.85,.61),(.04,.32,.92),(.93,.086,.03)])]:
    for j,color in enumerate(colors):
        name=('Vapour' if count==2 else 'Display smoke')+' • %02d'%(j+1)
        path=bpy.data.curves.new(name,'CURVE')
        path.dimensions='3D'
        path.bevel_depth=.104 if count==2 else .335
        path.bevel_resolution=2
        path.materials.append(paint(name,color))
        line=path.splines.new('POLY')
        line.points.add(29)
        trail=obj(name,path,show)
        prior=None
        for k,f in enumerate(frames,1):
            paths=f.get('trails') or []
            visible=len(paths)==count
            if visible!=prior:hide(trail,visible,k)
            prior=visible
            if not visible:continue
            for n,(pt,coord) in enumerate(zip(line.points,paths[j])):
                pt.co=(*xyz(coord),1.)
                pt.radius=(.5+n*.055)*min(1.,(30-n)/8.)
                pt.keyframe_insert('co',frame=k)

for shot in edit['cuts']:
    scene.timeline_markers.new(shot['name'],frame=round(fps*shot['start'])+1)
# The sky and floor in this scene are editorial guides. The film renderer owns effects and grading.
world=scene.world=bpy.data.worlds.new('Kloppenheim light • Poly Haven')
world.use_nodes=True
tex=world.node_tree.nodes.new('ShaderNodeTexEnvironment')
tex.image=bpy.data.images.load(str(source/'debut/kloppenheim_06_puresky.hdr'));tex.image.pack()
bg=world.node_tree.nodes.get('Background');bg.inputs[1].default_value=.41
world.node_tree.links.new(tex.outputs[0],bg.inputs[0])
for name,loc,power,color in [('Key',(-4.,3.,1.6),3.4,(1,.76,.52)),('Bounce',(4,-1,2),1.14,(.66,.8,1))]:
    light=obj(name,bpy.data.lights.new(name,'SUN'),stage)
    light.data.energy=power;light.data.angle=.065;light.data.color=color
    light.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler()
floor=bpy.data.meshes.new('Runway guide');floor.from_pydata([(-21,-600,0),(21,-600,0),(21,600,0),(-21,600,0)],[],[(0,1,2,3)])
mat=bpy.data.materials.new('Asphalt');mat.diffuse_color=(.04,.055,.074,1);floor.materials.append(mat)
runway=obj('Runway • guide',floor,stage)
for frame,z in [(1,-2.444),(348,-2.444),(349,-3.84),(432,-50.0)]:
    runway.location.z=z;runway.keyframe_insert('location',frame=frame)
hide(runway,True,1);hide(runway,False,433)
for action in bpy.data.actions:
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    if 'hide_' in curve.data_path:continue
                    for keyframe in curve.keyframe_points:keyframe.interpolation='LINEAR'
bpy.ops.object.select_all(action='DESELECT')
scene.frame_set(98)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='MATERIAL'
notes=bpy.data.texts.new('READ ME • Film production')
notes.write('TERN 27   /   POCKET FLIGHT\n\nAnimation staging at 24 fps. Use the camera view. Timeline markers mark each cut. The coast, both wingmen and five airshow trails follow the film timeline. The exhibition drones share one mesh. Four follow shots use the original painted props, with keyed wakes and one primary impact each.\nThe master film uses the offline Three.js renderer in scripts/tern-debut with procedural water, photographic skies, lighting, smoke, debris, titles and original music. Those layers live in the renderer.\n\nPoly Haven • https://polyhaven.com/a/kloppenheim_06_puresky and https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky\n\n'+(source/'flight/Pilot-credits.txt').read_text())
# Pack the original score into the staging scene. Place the finished film on a separate timeline.
mix=scene.sequence_editor_create().strips.new_sound('Undertow • stereo mix',str(dest/'Undertow.wav'),1,1)
mix.sound.pack()
assert mix.sound.packed_file.data==(dest/'Undertow.wav').read_bytes()
mix.volume=.759
scene.render.use_sequencer=False
movie=dest/'Tern-27-Debut.mp4'
if movie.exists():
    film=bpy.data.scenes.new('02   /   TERN 27  •  Final film')
    film.render.resolution_x,film.render.resolution_y=2560,1080
    film.render.resolution_percentage=100;film.view_settings.view_transform='Standard'
    film.render.fps=fps;film.frame_end=len(frames)
    seq=film.sequence_editor_create()
    video=seq.strips.new_movie('Final film',str(movie),2,1)
    assert video.frame_duration==len(frames),video.frame_duration
    sequence_audio=seq.strips.new_sound('Final stereo',str(movie),1,1)
    video.filepath=sequence_audio.sound.filepath='//'+movie.name
    for shot in edit['cuts']:film.timeline_markers.new(shot['name'],frame=1+round(fps*shot['start']))
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Tern-27-Stage.blend'),compress=True)
print('Stage',len(scene.objects),'objects',len(bpy.data.materials),'materials',len(fleet[0].data.polygons),'drone faces')
