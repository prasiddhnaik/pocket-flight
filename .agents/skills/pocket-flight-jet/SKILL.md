---
name: pocket-flight-jet
description: Start, refine or verify a Pocket Flight jet using the Tern 27 process. Route each stage to Blender modeling, UV, baking, rigging, export and review skills. Measure the work, inspect renders, fix defects and verify the playable result. Use for new aircraft or individual workshop stages.
---

# Pocket Flight jet workshop

Treat the Tern as a worked example. Give the new aircraft its own proportions, identity, assets and handling decision. Follow the user's requested scope. For a specific repair, start at the relevant stage and recheck downstream dependencies.

## Locate and resume

- Confirm the current game root with `pwd`, `git status -sb`, its AGENTS and README, `src/aircraft/aircraft.ts`, and the actual asset loader. Beware of the older sibling checkout. Resolve paths below from the current game root.
- Read the stage instructions with `sed '/<!-- EMBEDDED PLATES -->/q' docs/aircraft/JET_WORKFLOW.html`. Each stage's `data-skills` and evidence criteria also feed the offline handoff.
- On resume, read the latest user-supplied worksheet's `script#project` JSON, inspect the actual local master, scripts, runtime files and evidence. Browser drafts live only in that browser. Respect work already approved. Resume at the first unresolved decision or failed check.
- For a new major design, first learn what the player should be able to do. Ask one consequential question at a time with a recommendation. Then settle crew, silhouette, handling fidelity, performance target and delivery scope. Skip answered questions. Use the user's brief to decide which optional stages apply.
- Once the name and unused ID are agreed, run `bun run jet:start <id> "Display name"` once. It writes an offline worksheet and empty authoring folders under `assets/<id>/`. Reuse an existing workspace. Never point a Tern rebuild script at a new aircraft without adapting all paths, bindings and assumptions.

## Use the specialist skills

Open the relevant SKILL.md files from the current skill catalog when entering each stage. Follow their procedures and inspect the output. For Blender work always start with `$blender-core` and its environment report. Run `$blender-asset-qa` after geometry changes and again on delivery. Preserve the user's live scene.

| Stage | Skills to apply |
| --- | --- |
| 01–02 | `$blender-scene-setup` for the scale and reference frame. Use `$imagegen` for new concept studies when requested. |
| 03–04 | `$blender-hardsurface-modeling` for shape, construction and normals. Use `$blender-pipeline-automation` for reproducible rebuilds and `$blender-lighting-lookdev` for matched inspections. |
| 05 | `$blender-character-pipeline` for the pilot's fit and deformation, `$blender-hardsurface-modeling` for hardware and `$blender-animation` for reach tests. |
| 06 | `$blender-retopology-uv` before `$blender-pbr-materials`, `$blender-texturing` and `$blender-texture-baking`. Recheck UVs after topology edits, before every bake and on each exported level. |
| 07–09 | `$blender-animation` for clips and constraints, `$blender-game-optimization` for variants, `$blender-export-pipelines` for reimport and game checks. |
| 10–11 | `$blender-lighting-lookdev`, `$blender-rendering` and `$blender-asset-qa` for comparisons and delivery. |

Resolve skill locations on the current machine. If one is unavailable, report the missing coverage, use equivalent checks where possible and continue independent work. Follow the user's scope and permissions. No extra agents, purchases, destructive edits or publication without authorization.

## Match the Tern review standard

- Read [the measurement guide](references/measurements.md) before authoring. Write independent targets, units, frame, axes, budget and tolerances first. Identify assumptions. Never substitute the candidate's output for its target or widen a limit to turn a failure green.
- Work through every requested stage you can complete. The first working version is a review candidate. Inspect its actual renders and exported behavior. Look for the weakest area, fix the cause, rerender the same shots and a second angle, and rerun dependent checks. Keep improving while a concrete in-scope defect or meaningful verification remains.
- For each revision keep a compact record in the jet's `review/` folder. Include input version, expected value, measured worst case, error, frame or part ID, command, evidence path, visible issues, changes and retest result. Preserve the reference and comparison views. Make repeatable regressions into tests.
- Completion requires the actual requested artifacts, quantitative checks and a separate visual review. Verify that files are current, readable and belong to this aircraft. Empty evidence, unavailable checks, unresolved warnings, placeholders, missing views and stale results stay open. A checkbox alone proves nothing.
- Continue after a pass to the next applicable stage. Stop only at the requested scope boundary, an unresolved user decision, a permission boundary or a genuine blocker. State exactly what is open and continue any independent work. Avoid cosmetic churn once every applicable check and review passes.

## Make the aircraft

1. Build a reference map by component. Track source, variant, observation, usage rights and which decision each reference informs. Separate observed facts, artistic choices and gameplay assumptions.
2. Explore three distinct original configurations in a matched view. Rank them using the worksheet criteria. Show the tradeoffs, recommend one and carry forward specific corrections. Keep the user involved in the choice when it remains open.
3. Draw six aligned silhouette targets. Parameterize the key stations, canopy, wing breaks and control splits. Project a clean low-detail model onto each target. Inspect discrepancies in both directions. Render all final plates from one approved master.
4. Build the editable Blender master in metres. Organize by assembly and motion. Separate shared definition data, Blender geometry, paint generation and QA so that one edit can rebuild all affected outputs. Preserve the master when generating game variants.
5. Fit the pilot early. Test canopy, seat, knee, helmet and glove clearance across the motion range. Fit grip and throttle to the hands. Inspect the coaming and panel backs through the glass. Check live instruments from the actual seat camera.
6. UV, texture and label by part and side. Run `bun run jet:audit <model.blend> <targets.json>` per unique atlas group. Keep an ID and placement register. Test bounds, margins, glyph orientation and surface attachment on each exported LOD. Recheck from real viewing distances.
7. Rig and keyframe around measured pivots. Start with the most constrained mechanism. Validate contact through a full wheel turn, compression, retraction and reversal. Separate root motion from reusable local clips. Give detachable props stable IDs and time their visual cues to the same timeline.
8. Export a motion master and a compact runtime candidate. Run `bun run jet:check <motion.glb> <candidate.glb> <world-tolerance-metres>` using the agreed limit. Check source tags, clips, durations, local samples and world origins. Reopen the result in Blender or a compatible viewer, check materials and compare off-axis landmarks through motion.
9. Integrate in the current game only when in scope. Trace the picker, loader, profile, contacts, gear, cameras, HUD, replay and relevant tests. Confirm the selected model actually loads. Do not silently inherit Tern's Peregrine-based handling or its axis corrections.
10. If a debut is requested, map each promised feature to a player input, a visible outcome and a test. Distinguish a film, a playable routine and free flight. Share assets and timings where appropriate. Test restart, pause, seeking and return to flight.
11. Run focused checks, the required repo checks and a final visual pass. Reproduce defects from the reporting camera and other angles. Fix their cause in the owning stage and repeat downstream checks.

## Handoff

- Record the chosen direction, outstanding issues, file locations, budgets, commands, actual test results and next action in the aircraft's own worksheet. Do not mark work complete based on another aircraft's example.
- Deliver the agreed files, proof and limitations. Keep local authoring files separate from tracked runtime assets. Verify recoverable copies before cleanup. Publication, deletion and deployment require their own authorization.
