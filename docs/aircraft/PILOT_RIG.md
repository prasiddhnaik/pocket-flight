# Posing and dressing the pilot

For anyone, person or agent, who poses, animates, dresses or rebuilds the shared pilot, [fighter-pilot.glb](../../public/assets/pilot/fighter-pilot.glb).
Use the names and angles below. You never need to read or write a bone's quaternion.

## Look before and after

```sh
bun run pilot:shot --pose salute,seated --view body,hand --out output/pilot.png
bun run pilot:shot --outfit Tactical,Valkyrie,Redline,Fleet --pose locker --turn 0,90,180 --columns 3 --out output/locker.png
bun run pilot:shot --outfit Lifeline,Kestrel,Corsair,Spectre --pose locker,seated --out output/field-suits.png
bun run pilot:shot --outfit Jungle --pose '{"joints":{"forearm_R":{"bend":90}},"hands":{"R":"fist"}}'
bun run pilot:check
```

- `pilot:shot` draws a sheet with the game's own materials in a few seconds, without opening the game. Views: `body`, `head`, `chest`, `arm`, `legs`, `back`, `hand`, `gear`, `holster`.
- `--turn 0,90,180` adds views from further round, and `--outfit '{"figure":"woman"}'` draws the woman.
- Use `--model output/trial.glb` to inspect a trial build with the current materials. Omit it to load the game asset.
- `pilot:check` tests both figures, each with every size at either end. It fails on broken weights, uneven sides, a joint that turns the wrong way, a missed arm goal, or, in any named or strained pose, skin that tears, a sleeve that caves in or a strap that slides off the cloth. It also fails when an elbow, wrist, hip, knee or ankle pinches as it bends, or when a hand that the locker room rests on the body hangs clear of it or sinks in. Run it after changing the model, the rig or a pose.

## Axes

The figure's frame is x to the pilot's right, y up, z aft, in metres. Forward is -z. The feet stand at y = 0, the figure is 1.83 m tall and the eye is at `rig.eye`.
Rest is the A-pose in the file. Joint positions, parents and part names are in [pilot-rig.json](../../src/aircraft/pilot-rig.json), which the Blender build writes.

## Set a pose

```ts
import { PilotSkeleton } from "../src/aircraft/pilot-skeleton";
const pilot = new PilotSkeleton(figure); // the loaded model, still at rest
pilot.pose("salute");
pilot.pose({
  joints: { head: { twist: 20 }, upperarm_L: { spread: -30 } },
  arms: { R: { wrist: [0.3, 1.45, -0.35], elbow: [0.6, -1, 0.2], fingers: [0, 0.2, -1], palm: [-1, 0, 0] } },
  hands: { L: "relaxed", R: "point" },
});
```

`pose()` starts from rest every time, so nothing builds up between calls. Named poses include `rest`, `stand`, `herStand`, `seated`, `salute`, `herSalute`, `thumbsUp`, `herThumbsUp` and `wave`.

The locker room's **Stand** button uses [lockerPose(outfit, seconds)](../../src/aircraft/pilot-stance.ts). The man rests both arms by his sides. On the standard women's cut the right hand lies flat on the vest, fingers over the harness strap, when the vest is on and the collar is off. Valkyrie and the other fitted suits rest that hand on the hip. Redline, Nightflare, Lifeline and Corsair shift her weight and rest her left hand at the belt. The clock drives breathing, a small head turn and a weight shift with the feet planted. With the visor open she also blinks and glances sideways. Pause the motion at the top left of the preview. Reduced motion and `pilot:shot --pose locker` use a still frame. None of this changes the cockpit pose.

In `herStand` the woman rests her left hand on her hip with her weight on the right leg. The salute and thumbs-up use a squarer stance. Use `standing("salute", figure)` or `standing("thumbsUp", figure)` to select the matching stance, wrist position and finger angles. In `pilot:shot`, use `--pose herSalute,herThumbsUp` to inspect her gestures.

To place a hand, use `arms`, not guessed shoulder and elbow angles:

- `wrist` is a point in the figure's frame. The arm reaches about 0.6 m from the shoulder at (±0.19, 1.48, 0.02). Further than that, it straightens towards the point.
- `elbow`, `fingers` and `palm` are directions: where the elbow points, the fingers point and the palm faces.
- Left-hand values are not mirrored for you. Negate x.
- `arms` runs after `joints` and replaces that side's upper arm, forearm and hand angles.

A raised arm lifts its shoulder by itself, as a real one does, and still points where you aimed it. To hold the shoulder down or set it yourself, give the pose a `clavicle_L` or `clavicle_R`; `{}` keeps it at rest.

## Joints

Degrees from rest. Angles past a limit are held at it. Side joints end in `_L` or `_R`, and the same numbers give a mirrored pose.
Trunk joints lean to the pilot's right on `spread` and turn to the pilot's right on `twist`.

| Joint | bend, positive | limits | spread, positive | limits | twist, positive | limits |
|---|---|---|---|---|---|---|
| `hips` | leans forward | -180 to 180 | leans right | -180 to 180 | turns right | -180 to 180 |
| `spine` | leans forward | -25 to 45 | leans right | -25 to 25 | turns right | -25 to 25 |
| `chest` | leans forward | -15 to 25 | leans right | -15 to 15 | turns right | -25 to 25 |
| `neck` | leans forward | -20 to 25 | leans right | -20 to 20 | turns right | -30 to 30 |
| `head` | leans forward | -35 to 35 | leans right | -25 to 25 | turns right | -50 to 50 |
| `clavicle` | shoulder forward | -15 to 25 | shoulder up | -10 to 30 | none | |
| `upperarm` | arm forward | -50 to 150 | arm away from the body | -55 to 120 | elbow outwards | -80 to 80 |
| `forearm` | folds the elbow | -20 to 145 | none | | thumb outwards | -85 to 85 |
| `hand` | towards the palm | -65 to 75 | towards the thumb | -35 to 25 | thumb outwards | -85 to 85 |
| `thigh` | knee forward | -25 to 125 | leg outwards | -20 to 50 | knee outwards | -40 to 40 |
| `shin` | folds the knee | -3 to 145 | none | | none | |
| `foot` | toes down | -25 to 45 | sole outwards | -15 to 15 | none | |

Fingers: `thumb`, `index`, `middle`, `ring` and `little`, three joints each (`index1_R` to `index3_R`). Set them with a shape: `open`, `relaxed`, `fist`, `thumbsUp`, `point`, `flat`.
`fingers(side, shape)` also takes degrees for each joint. Cockpit grips are in `holds`: `stick`, `throttle`, `thigh`.

## Pose the fingers and fitted clothing

A hand can also take a partial set of curls in degrees, from knuckle to fingertip. Omitted fingers stay open. The optional `spread` turns the first joint sideways by up to 25 degrees either way. Positive values fan toward the thumb on either hand. The existing named grips keep their original angles.

```ts
pilot.pose({
  hands: { R: { index: [4, 8, 2], middle: [24, 40, 18], spread: { index: 10, little: -8 } } },
  flex: { bustLift_R: 0.5, seatLift_L: -0.3 },
});
```

The four pose targets are `bustLift_L`, `bustLift_R`, `seatLift_L` and `seatLift_R`. They move the woman's suit and the equipment over it together. Each takes a value from -1 (lower) to 1 (lift). A raised arm lifts its side of the vest and a bent thigh draws its side of the seat down. Supply a value in `flex` to override that side. The other sides keep following the pose.

Call `pilot.flex({ seatLift_R: 0.4 })` to set these targets directly, with omitted values zeroed. `reset()` clears all four. They never write to the saved outfit. Apply the outfit with `wardrobe` before posing the figure. The cockpit driver keeps using `seated()` for cushion compression and its normal control grips.

[PilotMotion](../../src/aircraft/pilot-motion.ts) drives the four lifts with damped springs. The dressing room adds motion when you change poses or drag to turn the pilot. Flight uses vertical load and roll acceleration at each physics step. Without the harness, seated travel is capped at 0.10 for the seat and 0.58 for the upper lifts. The parachute harness reduces secondary travel to 35% and increases spring damping by 70% in both the locker room and flight. It leaves the underlying pose unchanged. Replays store the offsets so a seek shows the same pose each time. Older recordings default to zero. Reduced motion disables the effect in the dressing room and game. `pilot:shot` always uses a fixed pose, so supply `flex` to inspect a particular frame.

## Leave these bones alone

`shoulder`, `upperroll1`, `upperroll2`, `elbow`, `foreroll1`, `foreroll2` and `knee`, on each side, are helpers. `ease()` sets them from the joints around them:

- `shoulder`, `elbow` and `knee` take half of the joint's turn, so the skin folds round a curve and not a crease. The shoulder and elbow also swell a little, to keep the fold as thick as the arm.
- The rolls share out a twist along the arm. Without them all of it lands on one ring of the sleeve, which pinches like a sweet wrapper.

`pose()`, `reach()` and `orient()` call `ease()`. **If you turn an arm, hand or shin any other way, call `ease()` afterwards.** To animate, blend the angles or goals and call `pose()` on each frame. Blending bone quaternions directly skips the limits and the helpers.

## Clothes and gear

[pilot-outfit.ts](../../src/aircraft/pilot-outfit.ts) holds every pattern, palette, visor, helmet finish and design, patch, preset and piece of gear.

```ts
setOutfit({ ...currentOutfit(), pattern: "tiger", callsign: "ECHO", gear: { ...currentOutfit().gear, holster: false } });
```

- `figure` is `man` or `woman`. Both share every bone, seat and piece of gear, and any pose works on either. Her hands and boots are smaller; the helmet and mask are the same. `build` sets body sizes from -1 to 1 about that figure's average: `shoulders`, `arms`, `bust` (hers only), `waist`, `hips`, `seat` and `legs`.
- In a cockpit the cushion presses the seat and thighs flat, so every body sits as low as the average man and reaches the same controls. `Pilot` and the Tern's crew get this from `seated()`; pass it to `wardrobe(figure, seated)` for any other seated pilot.
- An outfit applies to every pilot at once and is saved in the browser under `pocket-flight-pilot`. `setOutfit(null)` goes back to the default.
- Choosing **Woman** starts with **Valkyrie**. Only **Woman** shows Valkyrie and the **Flight suits** tab. Selecting one of the twelve complete outfits restores its build and equipment and keeps the callsign. The seven shared presets keep the current figure and slider values and use the original cut. Switching figures in the open panel recalls each outfit. Older fitted saves use Valkyrie and retain their gear choices.
- **Woman → Standard → Tactical** applies a slate digital suit, orange helmet flash, blue visor, oxygen mask, vest, harness and kneeboard. It uses the standard cut with the same slider settings as Valkyrie and keeps your callsign.
- The parachute harness starts on for Valkyrie, Black Widow, Desert Rose, High Altitude, Spectre and the woman's standard presets. Redline, Afterburner, Off Duty, Nightflare, Lifeline, Kestrel and Corsair leave it off to show the belt or jacket. Nightflare uses a fitted black zip-up top under a vest or harness. Removing both brings back the open bomber and halter. All gear remains editable. Removing her vest activates `harnessWithoutVest` when the harness is worn. The harness replaces the tied jacket and tags, and the life preserver covers the scarf.
- All twelve fitted outfits start with the curved tinted visor down. In **Helmet → Visor**, choose **Open** to show her face or select a tint to lower the lens again. Saved outfits keep their visor setting. Both pilots wear the same fitted visor. Without the oxygen mask it sits lower at the bridge to cover the eyes. Putting the mask on raises the bridge to fit over it. The padded liner and chin strap stay in place with the visor open. The goggles are a separate switch.
- `helmet` paints the shell over `tints.helmet`: a `finish` (`gloss`, `satin`, `matte`, `metallic`), a `design` (`none`, `stripe`, `twin`, `split`, `flash`, `chevrons`, `checker`, `flames`) in two `colors`, the `trim` round the edge and visor, and an `emblem` on both sides, one of the shoulder patches. `pilotShell` in the shader draws it, so it costs no triangles. A callsign keeps a plain strip across the back.
- Gear: `mask`, `vest`, `harness`, `collar`, `goggles`, `kneeboard`, `holster`, `radio`, `flares`, `knife`, `watch`, `strobe`. The radio and flares hang on the vest and come off with it.
- A new pilot in a scene needs `loadPilot()`, then `wardrobe(figure)`, which sets the man or woman and the gear. Call the function it returns now and on each `onOutfit` change.
- Until the player picks an outfit, the Tern 27 keeps its own pilot. After that, [crew.ts](../../src/aircraft/tern/crew.ts) seats this one.
- To add gear: model it in `add_tools` in [refine-pilot.py](../../scripts/refine-pilot.py), rebuild, then add it to `GearId`, `gear` and `jetGear` in `pilot-outfit.ts`. The panel lists it by itself. The 32nd part is `tailoring`. The gear mask uses 32-bit operations, so extend it before assigning another part.

## Edit the wardrobe in Blender

Build an editable scene from the finished game model. This bakes the game's colours and marks for each suit and packs them into the file.

```sh
bun run pilot:shot --bake output/pilot-wardrobe/atlas
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P scripts/pilot-blender.py -- "$PWD/output/pilot-wardrobe/atlas" "$PWD/output/pilot-wardrobe/Pilot.blend"
```

Select **Pilot** and open **Object Properties → Custom Properties**. Set **Suit** to a number in this table. The file opens on Redline. Set **VisorOpen** to 0 for the tinted lens or 1 to see the face. The visor has separate material slots for glass, rubber, anodised housing, titanium and brass. The **Pilot • portrait** material shares the packed `portrait.png` across all twelve outfits. Nightflare’s jacket follows the skeleton. Its halter follows the size sliders. Both ignore the lift controls.

| Suit | Name | Details |
|---|---|---|
| 1 | Valkyrie | Sage vest, brown webbing, fitted trousers, quilted knees and brass piping |
| 2 | Black Widow | Graphite panels, black harness and smoke visor |
| 3 | Redline | Burgundy jacket with rolled lapels, leather panels, dipped belt and a scalloped black lace edge |
| 4 | Desert Rose | Rolled sleeves and red scarf |
| 5 | Afterburner | Navy suit with white and gold stripes |
| 6 | Off Duty | Ribbed tank, tags and a flight jacket tied at the waist |
| 7 | High Altitude | White pressure suit, knee pads, blue visor and regulator |
| 8 | Nightflare | Open black cropped bomber, crimson halter, red flight trousers, gold piping and a gold visor |
| 9 | Lifeline | Open-shoulder rescue jacket, reflective tape, lace-up hip panels, rescue knife, helmet beacon and chart board |
| 10 | Kestrel | Cross-back desert halter, scarf, twin snap pockets, patrol shorts, tall field boots and thigh holster |
| 11 | Corsair | One-sleeve navy top with a plunging neckline, flight wings, gold rank bands, belt suspenders and striped trousers |
| 12 | Spectre | High-cut fleck camouflage bodysuit, armored thigh-high boots, harness and night-vision goggles |

The front fittings on Lifeline, Kestrel and Corsair tuck away under a vest or harness. Corsair’s shoulder strap also comes off under the life preserver. Change gear in the locker before judging the fit.

- Pose the joints and fingers directly in Pose Mode. Each forearm control uses a custom octahedron at 70% of the usual width and full bone length. Adjust its X and Z display scales under Bone Properties → Viewport Display → Custom Shape. The root moves the entire character. Bend and roll helpers follow the joints and approximate the game's deformation.
- For inverse kinematics, start at rest. Show **Hands and feet • IK** in the armature's bone collections. Set `IK_wrist_L`, `IK_wrist_R`, `IK_ankle_L` or `IK_ankle_R` to 1. Move the round target and use the diamond to aim the elbow or knee. Rotate the hand or foot itself for orientation.
- With IK off, select a one-frame action in the Action Editor to load `tacticalStand`, `valkyrieStand`, `redlineStand`, `herStand`, `herSalute`, `herThumbsUp`, `wave` or `seated`. The Tactical pose is available on the twelve fitted outfits. The standard Tactical uniform lives in the game. The `seated` control blends in the same cushion compression as the game and folds the tied jacket across the lap. Clear the action and reset pose transforms and cloth controls before switching to IK.
- Use the `Select •` vertex groups in Edit Mode to isolate garment parts. The embedded **READ ME • Pocket Flight** includes rig instructions and attribution. Save edits under a separate filename before rebuilding. The Blender scene contains authoring controls and twelve individually editable outfits. Use the build below to preserve runtime masks, poses and materials in the shared GLB.

## Rebuild the model

For shape edits, keep `output/pilot-wardrobe/marked.glb` and run `bun run pilot:woman`. That reuses the same vertices and skin weights. The full Blender pass below replaces the marked file and can split edges differently. To compare a fresh export without replacing either working file, give `refine-pilot.py` a separate output path after the base and pass that path and a new destination to `bun run pilot:woman`.

```sh
git show b930bf4:public/assets/pilot/fighter-pilot.glb > /tmp/base.glb
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P scripts/refine-pilot.py -- /tmp/base.glb
bun run pilot:woman
bun run far:build pilot
bun run pilot:check && bun test tests/pilot.test.ts tests/pilot-rig.test.ts tests/pilot-motion.test.ts tests/tern.test.ts
bun run pilot:shot --outfit 'Black Widow,Redline,Off Duty,Nightflare' --pose herStand,seated --view body --out output/pilot.png
bun run fit all
```

The `woman` morph target on each mesh is a shape key in Blender. Its value is 0 for the man and 1 for the woman. Each size in `build` has its own target from -1 to 1. [shape-pilot-woman.ts](../../scripts/shape-pilot-woman.ts) builds these targets from `output/pilot-wardrobe/marked.glb`. After the first Blender pass, edit the curves and run `bun run pilot:woman` again. To test a change elsewhere, pass an explicit marked input and a separate output path.

[pilot-figure.ts](../../scripts/pilot-figure.ts) shapes both figures after the garments and trousers are in place. Edit `him` for the man, `standard` for the woman's standard cut, `fitted` for her fitted suits and `herLimbs` for the limbs shared by both women's cuts. The shirt tucks into the waistband so the layers stay together when seated. The shaping pass moves clothing and webbing with the body while keeping the joints, gloves, boots and headgear in place.

The woman's standard proportions start from the US Army's ANSUR II survey, scaled to 1.83 m. The `valkyrie` target adds a stylised silhouette only when `figure` is `woman` and `tailored` is true. Older outfits without a cut keep the standard cut. At the preset slider values, the fitted suit measures about 61 cm (24 inches) around the waist at 1.15 m above the floor, before adding the vest and harness.

[pilot-face.ts](../../scripts/pilot-face.ts) adds detail to the hood, helmet and chin strap before building the woman target. It spaces the vertices most closely along the eyelids and lips. Its new vertices lie on the original surface for the man. Every female cut uses the same warm complexion, brown eyes, dark brows, winged liner and red lipstick. [pilot-suit-material.ts](../../src/aircraft/pilot-suit-material.ts) paints the sculpt in rest coordinates and supplies the same face to the Blender bake. The man's hood stays black, with a rib knit and stitched seams from `pilotHood`. The lids wrap around the eyes, the jaw tapers into the throat and the chin strap closes below it. The head bone, helmet shell, mask and eye point stay fixed. The Blender step records the base count and the shape step updates it with the final triangle count when writing the game asset.

[pilot-holster.ts](../../scripts/pilot-holster.ts) replaces the two thin bands and block shapes on the left thigh with bound webbing, a padded back, a molded shell, a snap keeper and the exposed sidearm. Both parts follow `thigh_L` and the same holster switch. The `fittedWebbing` morph draws both bands in to the surface of the fitted trousers. Use `bun run pilot:shot --outfit Redline,Fleet --view holster --pose rest --turn 10,-35` to check the side view.

[pilot-chest.ts](../../scripts/pilot-chest.ts) evens out the chest of the suit and vest before the figures are shaped. It splits long edges to about 13 mm, blends into the coarser cloth around them and turns the slivers. The armholes keep their long faces, which fold when an arm goes up. New points lie on the old faces, so the man keeps his shape. On the woman they move up to 3 mm to round off the corners between faces.

On the fitted cut, `drape` in [pilot-figure.ts](../../scripts/pilot-figure.ts) sets how the front of the jacket hangs from the chest to the belt, and `strap` draws the harness waist strap in to the vest. Both are off for the man and the standard cut.

[pilot-optics.ts](../../scripts/pilot-optics.ts) builds the curved lens, rounded seal and pivot hardware in millimetres. It replaces the marked export's lens on both pilots. The `_OPTIC` attribute identifies each finish. On the visor, the `woman` target only lowers the bridge, so `shape` applies it to either pilot without the mask. The Blender wardrobe joins the shared edges across UV and material seams.

[pilot-helmet.ts](../../scripts/pilot-helmet.ts) rounds the painted shell and the life preserver for both pilots, using [pilot-surface.ts](../../scripts/pilot-surface.ts). Shell points move by up to 1.6 mm and preserver points by up to 5 mm, so the outline follows the reflections. The same pass closes a small gap in the suit beside the neck zip. It also builds the woman's ear seals and chin cushion, and the strap keepers and fasteners that both pilots wear. Each fitting is rigid on the head bone. The dog tags on Off Duty use a continuous ball chain fitted over each shoulder.

[pilot-suits.ts](../../src/aircraft/pilot-suits.ts) defines the two values in `_KIT` for each vertex. The first combines suit visibility and any gear that covers the piece. On `tailoring`, a zero mask marks the helmet padding shared by all female cuts, and `headgear` marks the fittings on both pilots' helmets. The second selects the material for hardware and trim. [pilot-garments.ts](../../scripts/pilot-garments.ts) attaches the extra clothing. `standCollar` there traces the neck of the suit for the Valkyrie, Black Widow and Afterburner collars, so they sit on the cloth all the way round. [pilot-redline.ts](../../scripts/pilot-redline.ts) and [pilot-trousers.ts](../../scripts/pilot-trousers.ts) create the replacement surfaces. `bareArms`, `rolledSleeves`, `jacketLap` and `fittedWebbing` follow the original morphs. They shape the exposed arms, fold the tied sleeves over the lap when seated and bring the harness against fitted trousers.

[pilot-nightflare.ts](../../scripts/pilot-nightflare.ts) adds the jacket, halter and uncovered torso from the checked-in `scripts/nightflare.json.gz` after the shared figure is shaped. This keeps the sleeves aligned to the arm bones. The `nightflareWaist` target lowers the belt and fitted trousers together. The game loads these pieces from the shared GLB.

To update the pattern from the optional archived Flight Crop master, run the following from the repository root. A regular wardrobe rebuild only needs the checked-in pattern.

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b "scrap/Crimson-Halter/Flight-Crop/Crimson-Halter-Flight-Crop.blend" --factory-startup --python-exit-code 1 -P scripts/export-nightflare.py
bun run pilot:woman
bun run far:build pilot
```

Always start from the base file in the command above, never from the current model. The complete model has 299,827 triangles, including all gear. The Blender build, shape exporter, rig check and tests use the 300,000-triangle limit in [pilot-rig.json](../../src/aircraft/pilot-rig.json). `sew_vest` adds the vest's zip, seams, stitching and hem last. They follow the vest cloth in every pose and body size. A second argument writes a trial file and leaves the game's copy alone.
Keep the height, eye point, joint names and joint positions: every cockpit's seat is measured from them.
