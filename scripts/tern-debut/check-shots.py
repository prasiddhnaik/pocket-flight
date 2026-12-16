"""Check the film's camera framing and continuity before spending time on a render."""
import json
from pathlib import Path
import gzip

import numpy as np
from scipy.spatial.transform import Rotation

here = Path(__file__).resolve().parent
timeline = json.loads(gzip.decompress((here.parent.parent / "output/tern-debut/staging.json.gz").read_bytes()))
passes = json.loads((here / "passes.json").read_text())
delta = round(json.loads(Path(__file__).with_name("show.json").read_text())[0]['length']*24)
for row in passes:
    for key in ('release','follow','contact'):
        row[key] += delta
frames = timeline["frames"]


def project(frame, point):
    camera = frames[frame]["eye"]
    x, y, z = Rotation.from_quat(camera[3:7]).inv().apply(np.array(point) - camera[:3])
    assert z < 0, f"Behind the camera on frame {frame}"
    ndc = np.array([x * 27 / 64, y]) / (-z * np.tan(np.radians(frames[frame]["fov"]) / 2))
    assert np.max(abs(ndc)) < 1, f"Out of frame on {frame}: {ndc}"
    return ndc


ends = []
for i in range(32):
    last = max(n for n, f in enumerate(frames) if f["drone"][i])
    project(last, frames[last]["drone"][i][:3])
    ends.append(last + 1)

for i, shot in enumerate(passes):
    lead = 8 * i + shot["lead"]
    first, contact = shot["follow"], shot["contact"]
    assert contact == ends[lead] == min(ends[i * 8:i * 8 + 8])
    assert [n for n, f in enumerate(frames) if f["follow"][i]] == list(range(first, contact))
    asset = timeline["followIds"][i]
    front, back = (1.528, -1.382) if asset.startswith("SBL") else (1.832, -1.658)
    for n in range(first, contact):
        track = frames[n]["follow"][i]
        q = Rotation.from_quat(track[3:])
        project(n, track[:3] + q.apply([0, 0, back]))
        nose = project(n, track[:3] + q.apply([0, 0, front]))
    gap = np.linalg.norm(nose - project(n, frames[n]["drone"][lead][:3]))
    assert gap < .12, f"{asset} leaves a visible gap before the cut"
    print(f"{asset} in frame for {contact-first} frames, first breakup at {contact}")
print("All four inserts and all 32 drone exits passed.")

# Check the long edit in source frame space. Inverted and upright camera views
# share the same coaming but should never draw the crew through the lens.
assert len(frames)==2400 and len(timeline['cuts'])==30
assert sum(bool(f['coast']) for f in frames)==360
for k,frame in enumerate(frames):
    time=k/timeline['fps']
    assert frame['crew'] != (10<=time<12.5 or 33.5<=time<36.5 or 45<=time<49.5)
    assert frame['visible'] or not any(frame['wingmen'])
    assert sum(bool(p) for p in frame['wingmen']) == (1 if 76<=time<81 else 2 if 81<=time<96 else 0)
    for partner in frame['wingmen']:
        if partner:project(k,partner[:3])
    if 76<=time<81:
        assert np.linalg.norm(np.subtract(frame['wingmen'][0][:3], frame['air'][:3]))>7.4
    if frame['coast'] and 33.5<=time<36.5:
        assert frame['coast'][1]<-12 and frame['coast'][1]>-20
    if frame['trails']:
        assert len(frame['trails'])==(2 if time<76 else 3)
        assert np.isfinite(np.array(frame['trails'])).all()
print('Exhibition cameras, formation centres, trail keys and cockpit visibility passed.')
