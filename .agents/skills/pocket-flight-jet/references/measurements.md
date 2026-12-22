# Measurement and review guide

Use the jet's brief and calibrated drawings as the independent reference. Keep targets, validation scripts and proofs in the jet's own authoring workspace. Code paths below are relative to the current game checkout. Use a fresh candidate copy for edits.

## Establish the numbers before building

- Record the source, uncertainty, units, axis directions, datum, gear and control state, camera, intended revision and acceptable error. Keep visual plausibility, game behavior and measured geometry distinct.
- For a scalar target use absolute error |measured − expected|. For point displacement use the Euclidean norm of the difference in a common coordinate frame. For rotations use normalized quaternions and 2 acos(clamp(|q₁ · q₂|, 0, 1)) in radians. Convert degrees once. Compare with the unrounded values. Reject missing or nonfinite data.
- Write a regression that knows the expected answer independently. Check a good case and a deliberately broken copy. A mirrored axis, wrong unit conversion, changed pivot or misplaced stencil should be detected. Preserve the actual failed part, frame and error.
- Each result needs a revision or file hash, command, target, tolerance, measured extreme and location, pass or failure, and evidence path. Document approved exceptions. A missing comparison stays open. If a requirement genuinely changes, preserve the previous target and explain the change.

## Use the installed Blender tools

Resolve paths from the active catalog. The following shell example assumes the standard Codex skill layout. Choose actual mesh names and a fresh review directory. The runner opens a separate Blender process. Inspect each JSON result, including warnings and skipped checks.

```sh
skills="${CODEX_HOME:-$HOME/.codex}/skills"
runner="$skills/blender-core/scripts/run_in_blender.py"
jet="$PWD/assets/kestrel31"
model="$jet/models/master.blend"
python3 "$runner" "$skills/blender-core/scripts/env_report.py"
python3 "$runner" --blend "$model" "$skills/blender-scene-setup/scripts/scene_audit.py"
python3 "$runner" --blend "$model" "$skills/blender-retopology-uv/scripts/texel_density.py" -- --res 4096 --objects "Hull"
python3 "$runner" --blend "$model" "$skills/blender-asset-qa/scripts/qa_check.py" -- --profile game --objects "Hull" "Wing.L" "Wing.R"
python3 "$runner" --blend "$model" "$skills/blender-asset-qa/scripts/review_shots.py" -- --mode wire --objects "Hull" "Wing.L" "Wing.R" --out "$jet/review/wire-r01.png"
```

Use the render profile for the cinematic mesh. Check a complete connected assembly with explicit names. If the triangle cap skips tests, split by assembly and include adjacent parts for interface checks. Open the saved wireframe, material and per-object colour sheets. Include cockpit, underside, main gear, nose gear and tail crops. Compare at the same camera before and after corrections.

The review tool uses a perspective lens and elevated side views. Use those for inspection only. For measurements set Blender camera type to `ORTHO` and look exactly along each positive and negative world axis. Lock a common datum, image size, square pixels, render percentage, zero camera shift and upright orientation for each view. For square N × N outputs at p pixels per metre use `ortho_scale = N / p` in metres. For example, a 1,800 px plate at 100 px/m covers 18 m. Verify that a one-metre reference segment parallel to the image plane actually projects to 100 px. Never refit the camera independently to each revision.

## Geometry and UVs

1. Check drawing scale against a known span, then a second independent length. Confirm landmarks in all six views. For mask overlap compute shared foreground pixels divided by union pixels. An empty mask is invalid. Inspect signed differences and local contour offsets. A good global score can hide a bad intake.
2. Verify centreline, mirrored landmarks, station widths, positive thickness, normals, tangent seams, pivots and attachment. Check weighted and evaluated geometry. Remove unintended intersections and inspect the final triangulation. For animated parts sample extremes, the closest approach and intermediate motion including reversals.
3. Read the retopology and UV guide. Choose seams, unwrap, use a checker and measure density per island. Keep labels unique and upright. Separate tiled surfaces, intentional stacks, other atlas pages and multi-material regions from a unique bake. Make isolated evaluated copies for per-material checks when necessary. Check all meshes on the same page together.
4. Save the following **illustrative** specification as `review/hull.json` after replacing every value with the actual project's independent targets. Bounds describe the combined named meshes in Blender world XYZ metres at the selected frame. Use one scene unit per metre. Supply the actual UV map and pixel width and height of the texture being reviewed.

```json
{
  "frame": 1,
  "objects": ["Hull"],
  "uvMap": "UVMap",
  "minM": [-1.2, 0, -0.9],
  "maxM": [1.2, 12, 1.1],
  "toleranceM": 0.002,
  "atlasPx": [4096, 4096],
  "densityPxPerM": [300, 390],
  "maxStretch": 1.5
}
```

```sh
bun run jet:audit "$model" "$jet/review/hull.json"
```

The audit reads evaluated triangles through Blender Core. It reports part bounds, area-equivalent density, worst directional stretch and UV winding counts. It rejects missing data, collapsed triangles, UVs outside the single tile, positive-area overlaps within and between the listed meshes, out-of-budget density or stretch and world bounds outside tolerance. A shared edge is allowed. The first reported overlaps are enough to fail.

To verify the checker itself run `blender -b --factory-startup --python-exit-code 1 -P tests/jet-audit.py` with the Blender executable found by the runner. The test creates two adjacent sheets entirely in memory and injects known errors. Use `bun test tests/jet-workflow.test.ts` for routing, workspace protection and export comparisons.

Density in px/m is √(UV area × width × height / world area in m²). Stretch is the ratio of largest to smallest singular value of the pixel-to-world derivative. One means undistorted. A normal density can hide severe stretching. Compare the per-triangle extrema with the skill's island averages. Keep intentionally mirrored, tiled or untextured materials in their own checks. Winding alone cannot prove text is readable.

5. Independently check gutters and decal clearance against actual texture dimensions and mip levels. A horizontal margin of p pixels is p / width in U, a vertical margin p / height in V. A six-pixel gap on a 4096 sheet becomes 2.25 pixels at 1536. Review bake dilation and compressed versions. Verify the unique placement register by atlas, ID, face and side. Check corners and interiors against the intended faces and test labels in the final view. The numerical audit does not inspect texture content, packaging, padding or decal intent.
6. Run the skill's bake procedure on a candidate after UV sign-off. Check cage misses, tangent convention, colour spaces and ORM channels. Recheck each LOD and final runtime map. Any change to triangulation, UVs, normals or topology invalidates affected bakes and checks.

## Cockpit, motion and runtime

- Check seat and eye anchors against the design. Measure signed clearances between pilot, canopy, controls and panels at rest and through combined control travel. Check face intersections as well as closest vertices. Record intentional contact and inspect the actual camera.
- Derive hinge axes in the local parent frame. A rigid point on the axis stays fixed relative to that parent. For wheel radius r > 0 and signed travel s, spin = s / r radians with the sign chosen for the axle. Travel 2πr should return to the initial orientation. Check the intermediate quarter turns, axle direction, hub height and contact on an actual surface. At the Tern's level rest pose, −2.149 − 0.295 and −2.021 − 0.423 both give −2.444 m.
- Use effective fps = fps / fps_base. Elapsed time between frame numbers is (end − start) / effective fps. A movie with N displayed frames runs N / effective fps. Check frame boundaries, skipped frames, loops and event order. Use the animation skill's loop check only on cycles. Compare one-shot starts, holds, releases and resets separately.
- Before packing, derive the allowable world drift from the smallest relevant clearance and visual budget. Keep tighter checks for the pilot, controls and contact points. The last argument below is an illustrative tolerance in metres. Replace it with the agreed value.

```sh
bun run jet:check "$jet/flight/game/motion.glb" public/assets/kestrel31.glb 0.001
```

The checker samples both key sets and midpoints. It checks source tags, clips, durations and local tracks, then plays the hierarchies and compares tagged world origins. With no last argument it only reports world drift. Missing tags cannot establish world agreement. Compare independent landmarks and off-axis points too. A stationary pivot can rotate incorrectly. Reimport and inspect the actual game view, lighting, skinning, draw calls and performance.
- For a new handling model check total mass Σm, centre of mass Σ(m·position) / Σm, left and right balance, usable fuel and conservation through burn and reload. Require positive total mass. Check dimensions, sign conventions and conversions at the simulation boundary. Use existing calibration and contact tests. State when handling is borrowed.
- Exercise real inputs on the selected build, muted by default. Inspect runway and air, takeoff, touchdown, replay seek and reset, multiple viewpoints and relevant screen sizes. Verify any promised film feature through its own player action.

## Finish a review pass

Find the weakest visible area at normal player distance, then inspect close up. Fix it at the source. Rebuild affected variants and repeat the original measurement and views. Check another angle, a different pose and an adjacent system. Save a compact before/after and evidence of the last verified revision. Close the stage only after opening the artifacts and accounting for each outstanding issue. Record a specific blocker and the next reproducible action if work remains.
