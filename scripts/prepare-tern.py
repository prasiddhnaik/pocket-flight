"""Build the game asset from the local Tern 27 motion edition with Blender, Pillow and Bun."""
import io
import json
import os
import sys
from pathlib import Path
import struct
import subprocess
import tempfile
from PIL import Image

root = Path(__file__).resolve().parents[1]
gear = root / 'scripts/tern-gear'
sys.path.insert(0, str(gear))
from finish import door, rubber
source = root / 'assets/tern27/flight'
assets = root / 'public/assets'
motion = source / 'game/Tern-27-Full-Motion.glb'


def read_glb(path):
    with path.open('rb') as f:
        magic, version, _, length, chunk = struct.unpack('<4sIII4s', f.read(20))
        document = json.loads(f.read(length))
        size, binary = struct.unpack('<I4s', f.read(8))
        data = f.read(size)
    if (magic, version, chunk, binary) != (b'glTF', 2, b'JSON', b'BIN\0') or len(data) != size:
        raise ValueError(f'Invalid binary glTF: {path}')
    return document, data


def write_glb(path, document, data):
    document['buffers'][0]['byteLength'] = len(data)
    meta = json.dumps(document, separators=(',', ':'), ensure_ascii=False).encode()
    meta += b' ' * (-len(meta) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(meta) + len(data), len(meta), b'JSON')
                     + meta + struct.pack('<I4s', len(data), b'BIN\0') + data)


def airframe_rotations(document):
    for clip in document['animations']:
        for channel in clip['channels']:
            target = channel['target']
            node = document['nodes'][target['node']]
            if target['path'] == 'rotation' and node.get('extras', {}).get('control') == 'Airframe':
                sampler = clip['samplers'][channel['sampler']]
                yield clip['name'], sampler['output']


def restore_airframe_rotations(path, master, data):
    # gltfpack caps rotations at 16 bits. A tiny root angle error moves a
    # child 61 m away by millimetres. Keep just these keys as authored floats.
    packed, binary = read_glb(path)
    payload = bytearray(binary)
    originals = dict(airframe_rotations(master))
    for name, index in airframe_rotations(packed):
        src = master['accessors'][originals.pop(name)]
        view = master['bufferViews'][src['bufferView']]
        count = src['count']
        if (src['componentType'] != 5126 or src['type'] != 'VEC4'
                or view.get('byteStride', 16) != 16 or packed['accessors'][index]['count'] != count):
            raise ValueError(f'Unexpected Airframe rotation layout in {name}')
        start = view.get('byteOffset', 0) + src.get('byteOffset', 0)
        packed['accessors'][index] = dict(bufferView=len(packed['bufferViews']),
                                          componentType=5126, type='VEC4', count=count)
        packed['bufferViews'].append(dict(buffer=0, byteOffset=len(payload), byteLength=count * 16))
        payload.extend(data[start:start + count * 16])
    if originals:
        raise ValueError(f'Missing Airframe rotation tracks: {list(originals)}')
    write_glb(path, packed, payload)


doc, data = read_glb(motion)

# Retain the original instrument graphics and transparent brush textures.
images = {im['bufferView']: im for im in doc['images']}
buf = bytearray()
for i, view in enumerate(doc['bufferViews']):
    offset = view.get('byteOffset', 0)
    payload = data[offset:offset + view['byteLength']]
    if i in images:
        info = images[i]
        name = info['name'].lower()
        detail = 'normal' in name or 'orm' in name
        limit = 512 if detail else 1536
        im = Image.open(io.BytesIO(payload))
        if max(im.size) > limit and not name.startswith(('fx ', '09 ', '16 ')):
            im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            if detail:
                im.save(out, 'PNG', optimize=True)
            else:
                im.convert('RGB').save(out, 'JPEG', quality=91, optimize=True)
                info['mimeType'] = 'image/jpeg'
            payload = out.getvalue()
    view.update(byteOffset=len(buf), byteLength=len(payload))
    buf.extend(payload)
    buf.extend(bytes(-len(buf) % 4))
doc['asset']['copyright'] = doc['asset']['copyright'].replace('Pilot-credits.txt', 'tern-27-credits.txt')
with tempfile.TemporaryDirectory() as d:
    staged = Path(d) / 'input.glb'
    write_glb(staged, doc, buf)
    detailed = Path(d) / 'detailed.glb'
    rubber(Path(d) / 'rubber.png')
    for kind in ('Main', 'Nose'):
        door(Path(d) / (kind + '.png'), kind == 'Nose')
    blender = os.environ.get('BLENDER', '/Applications/Blender.app/Contents/MacOS/Blender')
    subprocess.run([blender, '-b', '--factory-startup', '--python-exit-code', '1',
                    '-P', gear / 'model.py', '--', staged, detailed,
                    root / 'output/tern-gear/Tern-27-Landing-Gear.blend'], check=True)
    result = Path(d) / 'ready.glb'
    subprocess.run(['bunx', 'gltfpack@1.3.0', '-i', detailed, '-o', result, '-c',
                    '-ce', 'ext', '-kn', '-km', '-ke', '-vp', '16', '-vt', '16',
                    '-as', '22', '-at', '22', '-ar', '16', '-af', '0'], check=True)
    restore_airframe_rotations(result, doc, buf)
    subprocess.run(['bun', root / 'scripts/jet-workflow.ts', 'check', motion, result, '0.001'], check=True)
    (assets / 'tern-27.glb').write_bytes(result.read_bytes())
(root / 'src/aircraft/tern/shots.json').write_bytes((source / 'shots.json').read_bytes())
credits = assets / 'tern-27-credits.txt'
sky = credits.read_text().partition('Airshow skies') if credits.exists() else ('','','')
credits.write_text((source / 'Pilot-credits.txt').read_text() +
    '\nGame edition: reduced texture sizes and Meshopt compression for Pocket Flight.\n' +
    ('\n'+sky[1]+sky[2] if sky[1] else ''))
