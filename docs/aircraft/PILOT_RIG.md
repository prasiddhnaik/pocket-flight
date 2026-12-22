# Posing and dressing the pilot

For anyone, person or agent, who poses, animates, dresses or rebuilds the shared pilot, [fighter-pilot.glb](../../public/assets/pilot/fighter-pilot.glb).
Use the names and angles below. You never need to read or write a bone's quaternion.

## Look before and after

```sh
bun run pilot:shot --pose salute,seated --view body,hand --out output/pilot.png
bun run pilot:shot --outfit Jungle --pose '{"joints":{"forearm_R":{"bend":90}},"hands":{"R":"fist"}}'
bun run pilot:check
```

- `pilot:shot` draws a sheet with the game's own materials in a few seconds, without opening the game. Views: `body`, `head`, `chest`, `arm`, `legs`, `back`, `hand`, `gear`.
- `--turn 0,90,180` adds views from further round, and `--outfit '{"figure":"woman"}'` draws the woman.
- `pilot:check` tests both figures, each with every size at either end. It fails on broken weights, uneven sides, a joint that turns the wrong way, a missed arm goal, or, in any named or strained pose, skin that tears, a sleeve that caves in or a strap that slides off the cloth. Run it after changing the model, the rig or a pose.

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

The woman stands with her weight on the right leg, left knee easy and feet closer. Use `standing("salute", figure)` or `standing("thumbsUp", figure)` to select the matching stance, wrist position and finger angles. In `pilot:shot`, use `--pose herSalute,herThumbsUp` to inspect her gestures.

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
- Choosing **Woman** starts with **Valkyrie**, the fitted sage flight suit and brown parachute harness. Switching between figures in the open panel recalls each outfit. The game saves the active outfit. Choose **Valkyrie** again to restore her default measurements and gear. It sets the woman and her build, keeps the callsign and leaves the collar, mask, radio and flares off. The clasp follows the vest zip, the rear straps follow the hips and the leg loops wrap under the seat. Every female preset starts with the parachute harness on. Removing the vest activates the `harnessWithoutVest` morph so the straps fit directly over the flight suit. Saved outfits retain their gear choices. The other presets return to the standard cut and keep the current figure and slider values. All gear and sizes remain editable.
- `helmet` paints the shell over `tints.helmet`: a `finish` (`gloss`, `satin`, `matte`, `metallic`), a `design` (`none`, `stripe`, `twin`, `split`, `flash`, `chevrons`, `checker`, `flames`) in two `colors`, the `trim` round the edge and visor, and an `emblem` on both sides, one of the shoulder patches. `pilotShell` in the shader draws it, so it costs no triangles. A callsign keeps a plain strip across the back.
- Gear: `mask`, `vest`, `harness`, `collar`, `goggles`, `kneeboard`, `holster`, `radio`, `flares`, `knife`, `watch`, `strobe`. The radio and flares hang on the vest and come off with it.
- A new pilot in a scene needs `loadPilot()`, then `wardrobe(figure)`, which sets the man or woman and the gear. Call the function it returns now and on each `onOutfit` change.
- Until the player picks an outfit, the Tern 27 keeps its own pilot. After that, [crew.ts](../../src/aircraft/tern/crew.ts) seats this one.
- To add gear: model it in `add_tools` in [refine-pilot.py](../../scripts/refine-pilot.py), rebuild, then add it to `GearId`, `gear` and `jetGear` in `pilot-outfit.ts`. The panel lists it by itself. The hidden-gear mask has room for 31 parts and all 31 are used, so new gear has to share a part or the mask in `hiddenParts` has to grow.

## Rebuild the model

```sh
git show b930bf4:public/assets/pilot/fighter-pilot.glb > /tmp/base.glb
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P scripts/refine-pilot.py -- /tmp/base.glb
bun run pilot:woman
bun run pilot:check && bun test tests/pilot.test.ts tests/pilot-rig.test.ts tests/tern.test.ts
bun run fit all
```

The woman is a morph target on each mesh, a shape key in Blender, named `woman`: 0 for the man and 1 for her. One more for each size in `build` runs from -1 to 1. [shape-pilot-woman.ts](../../scripts/shape-pilot-woman.ts) writes it from smooth curves near the top of the file, in about a second: change a number and run `pilot:woman` again.
Her standard proportions follow the US Army's ANSUR II survey, scaled to the same 1.83 m. The `valkyrie` target adds a stylised silhouette only when `figure` is `woman` and `tailored` is true. Older outfits without a cut keep the standard cut. The fitted suit measures roughly 38, 22 and 42 inches around the bust, waist and hips under the vest at the preset slider values. The shoulder joints stay where the man's are, so poses and seats carry over.

[pilot-face.ts](../../scripts/pilot-face.ts) splits triangles on the front of the hood before the woman target is built. Its new vertices lie on the original surface for the man. The woman's sculpt has a solid black finish under the visor. The head bone, helmet, mask and eye point stay fixed. The Blender step records the base count and the shape step updates it with the final triangle count when writing the game asset.

Always start from that base file, never from the current model. The current model has 61,095 triangles. The budget for the complete pilot, including all gear, is 120,000 triangles. `sew_vest` adds the vest's zip, seams, stitching and hem last. They follow the vest cloth in every pose and body size. A second argument writes a trial file and leaves the game's copy alone.
Keep the height, eye point, joint names and joint positions: every cockpit's seat is measured from them.
