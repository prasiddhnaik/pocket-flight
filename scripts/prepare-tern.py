"""Build the game asset from the local Tern 27 motion edition with Pillow and Bun."""
import io
import json
from pathlib import Path
import struct
import subprocess
import tempfile
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / 'assets/tern27/flight'
assets = root / 'public/assets'
(root / 'src/aircraft/tern/shots.json').write_bytes((source / 'shots.json').read_bytes())
with (source / 'game/Tern-27-Full-Motion.glb').open('rb') as f:
    magic, version, _, length, chunk = struct.unpack('<5I', f.read(20))
    doc = json.loads(f.read(length))
    size, binary = struct.unpack('<2I', f.read(8))
    data = f.read(size)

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
doc['buffers'][0]['byteLength'] = len(buf)
meta = json.dumps(doc, separators=(',', ':')).encode()
meta += b' ' * (-len(meta) % 4)
with tempfile.TemporaryDirectory() as d:
    staged = Path(d) / 'input.glb'
    staged.write_bytes(struct.pack('<5I', magic, version, 28 + len(meta) + len(buf), len(meta), chunk)
                       + meta + struct.pack('<2I', len(buf), binary) + buf)
    subprocess.run(['bunx', 'gltfpack@1.3.0', '-i', staged, '-o', assets / 'tern-27.glb', '-c',
                    '-ce', 'ext', '-kn', '-km', '-ke', '-vp', '16', '-vt', '16',
                    '-as', '22', '-at', '22', '-ar', '16', '-af', '0'], check=True)
(assets / 'tern-27-credits.txt').write_text((source / 'Pilot-credits.txt').read_text() +
    '\nGame edition: reduced texture sizes and Meshopt compression for Pocket Flight.\n')
