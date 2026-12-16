"""Package a portable copy only when needed. Run from the Pocket Flight root."""
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import json,hashlib,os
os.chdir(Path(__file__).resolve().parents[2])
base=Path('output/tern-debut')
final=base/'Tern-27-Production.zip'
file=final.with_suffix('.zip.building')
files=[*sorted(Path('scripts/tern-debut').glob('*.*')),Path('public/branding/emblem-white.svg'),Path('public/media/tern-27-debut.vtt'),Path('src/aircraft/tern/shots.json'),*sorted(Path('assets/tern27/flight').glob('**/*.*')),Path('assets/tern27/debut/kloppenheim_06_puresky.hdr'),Path('assets/tern27/debut/kloofendal_48d_partly_cloudy_puresky.hdr')]
files.extend(base/v for v in ['Poster.jpg','Production.html','Tern-27-Debut.mp4','Tern-27-Debut.en.vtt','Tern-27-Stage.blend','staging.json.gz','geometry.json'])
assert all(path.is_file() for path in files)
with ZipFile(file,'w') as zip:
    for path in files:zip.write(path,'Tern-27/'+str(path),compress_type=ZIP_DEFLATED if path.suffix in ('.ts','.sh','.py','.html','.json','.txt','.svg','.vtt') else ZIP_STORED)
    zip.writestr('Tern-27/package.json',json.dumps({'name':'tern-27-debut','private':True,'type':'module','dependencies':{'playwright':'1.63.0-alpha-2026-08-31','three':'0.180.0'}},indent=2))
    zip.writestr('Tern-27/requirements.txt','numpy==2.4.4\nscipy==1.17.1\nsoundfile==0.14.0\n')
    zip.writestr('Tern-27/Start.html','<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=output/tern-debut/Production.html"><title>Tern 27</title><a href="output/tern-debut/Production.html">Open the film and production guide</a>')
with ZipFile(file) as zip:
    assert zip.testzip() is None
    print('CRC passed', len(zip.namelist()),'files',file.stat().st_size)
    for i in ['Tern-27-Stage.blend','Tern-27-Debut.mp4']:
        assert hashlib.sha256(zip.read('Tern-27/'+str(base/i))).digest()==hashlib.sha256((base/i).read_bytes()).digest()
    print('Master and project verified')
file.replace(final)
