<h1 align="center"><img src="docs/readme/banner.svg" alt="Pocket Flight. Fly. Fight. Film. A map of Palm Bay with the island loop route." width="100%"></h1>

Pocket Flight is a flight game for desktop browsers: take off from an island runway, fight drones from a fighter jet, then turn the recorded flight into a film.

**[Play Pocket Flight](https://pocket-flight.vercel.app)** · [How to play](#how-to-play) · [Aircraft](#aircraft) · [Scene Studio](#scene-studio) · [For developers](#run-locally)

<img src="docs/readme/island-loop.jpg" alt="The Heron banks over the Palm Bay runway toward a gold checkpoint ring, with flight instruments along the bottom of the screen." width="100%">

Play on a desktop computer with a keyboard and a browser that supports WebGL. There is nothing to install.

## What you can do

The menu has three screens.

- **Fly.** Eight missions, from a first takeoff to an engine-out landing, plus free flight with no clock.
- **Fight.** Stormwatch: clear six drones in three minutes. There is also a weapons sandbox, with launches from USS Nimitz.
- **Film.** Flights are recorded. Open one in Scene Studio, cut it, choose the cameras and export a video.

<table>
  <tr>
    <td width="50%"><img src="docs/readme/stormwatch.jpg" alt="A Tern 27 releases flares over Anvil Key while tracking a drone in Stormwatch." width="100%"><br>Stormwatch: flares defeat a missile over Anvil Key</td>
    <td width="50%"><img src="docs/readme/carrier.jpg" alt="An F-14A Tomcat on the deck of USS Nimitz with deck crew nearby." width="100%"><br>Weapons sandbox: the F-14A on USS Nimitz</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/canyon.jpg" alt="The Finch flies through a checkpoint ring between two green peaks." width="100%"><br>Between the peaks: a ring run through the canyon</td>
    <td width="50%"><img src="docs/readme/cockpit.jpg" alt="The view from the Finch cockpit over the island, with working screens and gauges." width="100%"><br>The Finch cockpit, with working screens and gauges</td>
  </tr>
</table>

| Mission | What you do | Level |
| --- | --- | --- |
| First light | Take off, follow the coast and land | Easy |
| Final approach | Practice landing at Palm Bay | Easy |
| The island loop | Follow nine rings around the islands | Easy |
| Between the peaks | Fly low through the canyon | Medium |
| A small arrival | Land on a 245 m runway | Medium |
| Postcard express | Race the clock through the rings | Medium |
| Quiet skies | Glide to a landing with the engine out | Hard |
| Against the breeze | Land in a crosswind | Hard |
| Nowhere to be | Explore freely | Relaxed |

## Aircraft

There are eight aircraft. The Finch also has an armed version, the Finch A-2.

<table>
  <tr>
    <td width="25%"><img src="docs/readme/aircraft-finch.jpg" alt="Finch U-2" width="100%"><br><b>Finch U-2</b><br>Propeller trainer</td>
    <td width="25%"><img src="docs/readme/aircraft-heron.jpg" alt="Heron UT-9" width="100%"><br><b>Heron UT-9</b><br>Utility turboprop</td>
    <td width="25%"><img src="docs/readme/aircraft-aurelia.jpg" alt="Aurelia S32" width="100%"><br><b>Aurelia S32</b><br>Civilian jet</td>
    <td width="25%"><img src="docs/readme/aircraft-peregrine.jpg" alt="Peregrine HX-27" width="100%"><br><b>Peregrine HX-27</b><br>Fighter</td>
  </tr>
  <tr>
    <td width="25%"><img src="docs/readme/aircraft-stormbird.jpg" alt="Stormbird HX-40" width="100%"><br><b>Stormbird HX-40</b><br>Fighter</td>
    <td width="25%"><img src="docs/readme/aircraft-tern.jpg" alt="Tern 27" width="100%"><br><b>Tern 27</b><br>Fighter, with an airshow</td>
    <td width="25%"><img src="docs/readme/aircraft-f15c.jpg" alt="F-15C Eagle" width="100%"><br><b>F-15C Eagle</b><br>Fighter</td>
    <td width="25%"><img src="docs/readme/aircraft-tomcat.jpg" alt="F-14A Tomcat" width="100%"><br><b>F-14A Tomcat</b><br>Carrier fighter</td>
  </tr>
</table>

Look around any of them, and work their moving systems, in the [aircraft viewer](https://pocket-flight.vercel.app/aircraft.html?aircraft=f15c).

## How to play

### Your first flight

1. On **Fly**, press **Start flight**. The first mission is **First light**, a runway departure.
2. Hold <kbd>Shift</kbd> for power.
3. At the rotation speed shown in the HUD, gently hold <kbd>↓</kbd> or <kbd>S</kbd> to raise the nose.
4. With flight assist on, hold a bank input to turn. Release it to level the wings.
5. Hold <kbd>X</kbd> for smaller keyboard corrections.

Use **Change mission** for **Final approach** to practice landing, or **Nowhere to be** to explore freely.

### Landing

1. Aim for two white lights and two red. More white means high, more red means low.
2. Steer with the green circle. It shows your direction of travel over the ground, which can differ from where the nose points in a crosswind.
3. Ease the nose up at the flare cue and close the throttle with <kbd>Ctrl</kbd>.
4. Hold <kbd>B</kbd> after touchdown.

**AGL** is height above the ground. **MSL** is altitude above sea level. In **Quiet skies**, use the glide speed shown for your aircraft, then slow for landing. Automatic gear and flaps and flight assistance can be changed independently in Settings.

### Flight controls

| Action | Input |
| --- | --- |
| Raise / lower nose | <kbd>↓</kbd> <kbd>S</kbd> / <kbd>↑</kbd> <kbd>W</kbd> |
| Bank left / right | <kbd>←</kbd> <kbd>A</kbd> / <kbd>→</kbd> <kbd>D</kbd> |
| Rudder | <kbd>Q</kbd> / <kbd>E</kbd> |
| More / less throttle | <kbd>Shift</kbd> / <kbd>Ctrl</kbd>, or the HUD slider |
| Speed brake (jets), wheel brakes | Hold <kbd>B</kbd> or <kbd>Space</kbd> |
| Fine control: ¼ pitch, bank, rudder and trim | Hold <kbd>X</kbd> |
| Elevator trim, with flight assist off | <kbd>[</kbd> and <kbd>]</kbd> |
| Change camera | <kbd>C</kbd> |
| Look around | Hold the right mouse button and drag |
| Zoom in the cockpit view | Hold <kbd>Z</kbd> |
| Pause or resume | <kbd>Esc</kbd> or <kbd>P</kbd> |
| Restart flight | <kbd>R</kbd> |
| Toggle sound | <kbd>M</kbd> |

Touch controls are available in the flight HUD. Studio uses its own editing shortcuts.

### Stormwatch

Open **Fight**, select **Start Stormwatch**, choose a fighter and launch. You start airborne over Anvil Key, with assisted arcade handling, and have three minutes to clear six drones.

| Action | Input |
| --- | --- |
| Steer | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrows |
| Pursue the target | Hold <kbd>Space</kbd> |
| Tighten a turn / accelerate | <kbd>B</kbd> / <kbd>Shift</kbd> |
| Next target | <kbd>T</kbd> |
| Cannon | Hold <kbd>J</kbd> |
| Rocket / locked missile | <kbd>K</kbd> / <kbd>L</kbd> |
| Swap missile | <kbd>N</kbd> |
| Release flares on a missile warning | <kbd>V</kbd> |
| Chase or cockpit view | <kbd>C</kbd> |

- Empty missile rails reload in six seconds. Flares recharge in eight.
- Chain kills within ten seconds for extra points.
- Clear a wave without pursuing with <kbd>Space</kbd> for 400 extra points.
- Osprey can decoy a long shot once.

<details>
<summary><b>Missiles</b>: which aircraft carries what</summary>

<br>

| Missile | Carried by | How it behaves |
| --- | --- | --- |
| Rime II | F-15C, Peregrine | Short-range heat seeker with a wide view and hard turns |
| Halcyon | F-15C, Peregrine | Long-range ramjet that finds its target again after flares |
| Jolt | F-15C, Stormbird | Experimental. Drops unlit, surges ahead and makes short sideways kicks through sweeping turns |
| Rime | The other armed aircraft | The original missile |

<kbd>L</kbd> fires whichever suits the distance, and the HUD names it. Halcyon takes over beyond about 1,200 m. <kbd>N</kbd> swaps missiles; Jolt is otherwise kept until the rest are gone.

</details>

<details>
<summary><b>Tern 27</b>: weapons sandbox and airshow</summary>

<br>

**Weapons sandbox.** [Open the Tern 27](https://pocket-flight.vercel.app/?aircraft=tern) (`/?aircraft=tern`) and select **Fight**, then **Weapons sandbox**, for a USS Nimitz launch. The mission picker also offers the Anvil Key runway.

- Hold <kbd>Shift</kbd> to launch.
- <kbd>J</kbd> fires the gun, <kbd>K</kbd> a Sable training rocket, and <kbd>L</kbd> a Rime missile after a drone lock. Each wing carries one of each.
- Stop on a runway to rearm.
- <kbd>C</kbd> cycles the cockpit and wing views. Hold <kbd>Z</kbd> in the cockpit for the instruments.

**Airshow.** Open the same aircraft and choose **Fly the debut**.

- <kbd>Space</kbd> performs the highlighted action. <kbd>C</kbd> cycles views, <kbd>Z</kbd> shows the instruments, <kbd>G</kbd> moves the gear and <kbd>T</kbd> makes smoke.
- Fly through the six rings with the normal steering keys or engage **Line assist**. Manual steering cancels the assist.
- In Kite display, <kbd>L</kbd> runs one staged pass and <kbd>V</kbd> runs all remaining passes.
- <kbd>R</kbd> retries the current act. <kbd>Esc</kbd> pauses and offers six practice starts.
- **Watch debut** plays the original film separately.

</details>

<details>
<summary><b>F-14A Tomcat</b>: carrier launch and landing</summary>

<br>

[Open the Tomcat](https://pocket-flight.vercel.app/?aircraft=tomcat) (`/?aircraft=tomcat`). Land departures and free flight start in the pilot seat.

**Launch.** Select **Fight**, then **Weapons sandbox**, to start aboard USS Nimitz off Anvil Key. The mission picker also offers the Anvil Key runway under **Weapons sandbox**.

1. Hold <kbd>Shift</kbd> to bring the engines up to launch power. Release <kbd>B</kbd> or <kbd>Space</kbd> if holding the brakes.
2. The catapult releases automatically, and flight assist raises the nose at the bow.
3. For manual flight, ease back with <kbd>↓</kbd> or <kbd>S</kbd> when the HUD prompts you.

The on-screen controls show the keyboard shortcuts and remaining rounds. The carrier starts in chase view. Press <kbd>C</kbd> for the cockpit and <kbd>C</kbd> again for a low landing view. Hold <kbd>Z</kbd> to zoom.

**Land.** Select **Carrier landing** to practice with the gear and hook down. In normal flight, press <kbd>H</kbd> or tap **HOOK** to lower the tailhook.

1. Cross the wires on the angled deck from the stern.
2. A catch idles the throttle and brakes the jet.
3. Press <kbd>H</kbd> again once stopped to release the wire.

**Inspect.** In the [gear view](https://pocket-flight.vercel.app/aircraft.html?aircraft=tomcat&view=gear) (`/aircraft.html?aircraft=tomcat&view=gear`):

- Switch between Clean and Landing to cycle the gear. Orbit or use Overview to inspect wing sweep.
- In **Cannon**, use **Hold to spin** to preview the animation on the jet, or check **Isolate cannon** to orbit the model on its own.
- Select **Rocket pods** for a close-up of the sandbox pods.

</details>

## Scene Studio

<img src="docs/readme/studio.jpg" alt="Scene Studio with a recorded Heron flight in the preview, the timeline below it and clip settings on the right." width="100%">

Studio edits the flights you have flown. Open it from **Film** in the menu.

- Trim, split and re-time clips on a timeline.
- Use follow, orbit, side, front or wide shots, or keyframe your own camera.
- Import models, images and audio, and animate objects in the scene.
- Export MP4 or WebM, according to browser support.

Films are saved in your browser. Use **Backup** before you clear site data or move to another browser. See the [video walkthrough](https://pocket-flight.vercel.app/scene-studio-guide.html) and the [manual](https://pocket-flight.vercel.app/scene-studio-manual.html).

<br>

<img src="docs/readme/developers.svg" alt="For developers" width="100%">

**TypeScript · React · Three.js · Vite · Bun**

[Run locally](#run-locally) · [Find the code](#find-the-code) · [Development checks](#development-checks) · [Hosting](#hosting) · [Saved projects](#saved-projects) · [Agent guide](AGENTS.md)

## Run locally

From this repository (`pocket-flight-site/`):

```sh
bun install
bun run dev
```

Open the local URL printed by Vite.

The game requires a browser with WebGL. Runtime assets are already under `public/`; ordinary development does not require Blender, Python, API keys, or an application server beyond Vite.

### Pages

| Page | Local route |
| --- | --- |
| Game, HUD, replay and Scene Studio | `/` |
| Viewer for all eight aircraft and their moving systems | `/aircraft.html?aircraft=f15c` |
| Finch U-2 viewer | `/hangar.html` |
| Aurelia S32 viewer | `/civilian.html` |
| Aurelia Phenom-based reconstruction | `/aurelia-reference.html` |
| Peregrine HX-27 viewer | `/jet.html` |
| Stormbird HX-40 viewer | `/stormbird.html` |
| Heron UT-9 utility turboprop viewer | `/heron.html` |
| Palm Bay scenery viewer | `/scenery.html` |
| Studio walkthrough | `/scene-studio-guide.html` |
| Studio manual | `/scene-studio-manual.html` |

These are separate Vite entry pages. Their URLs are independent of the internal source folder names.

The Aurelia reconstruction has an enlarged airframe, original-size fittings, mechanisms, and animated cockpit and cabin inspection. Its cockpit accepts typed flight and map snapshots. See [Avionics data contract](docs/aircraft/AURELIA_AVIONICS.html) for units, the telemetry adapter, map coordinates and display lifecycle. The reference viewer uses an explicitly labelled demonstration source.

### Private wind tunnel

A separate private app uses the shared aircraft and flight models for experiments and inspection.

```sh
bun run lab:dev
```

The lab runs at `http://127.0.0.1:5186`. It shares flight and aircraft modules with the game, but has its own UI, workers, assets, and Vite configuration. `bun run build` builds the game and viewers; `bun run lab:build` builds the lab into `output/wind-tunnel-build/`.

## Find the code

Source is grouped by the feature it belongs to. Filenames remain descriptive, and imports point directly to their owning files.

```text
src/
  main.tsx       React bootstrap
  app/           Main menus, preferences, game lifecycle, app styling
  hud/           Flight instruments, warnings, springs, touch controls
  flight/        Game loop, physics, aerodynamics, contacts, missions, VFX
  aircraft/      Models, designs, systems, mechanisms, calibration data
  world/         Terrain, scenery, environment assets and materials
  audio/         Engine/event audio, adaptive music, Betty warnings
  replay/        Recording data, serialization, browser library, video capture
  studio/        Film/scene editor, preview, imports, timeline and soundtrack
  viewers/       Standalone aircraft and scenery pages with their styles
lab/             Private wind tunnel and validation workers
tests/           Active test suite; fixtures under tests/fixtures/
scripts/         Asset authoring, measurement, reports and verification tools
public/          Browser-served models, textures, audio, help and media
assets/          Editable CAD/Blender sources and authoring inputs
docs/            Guides, design references, plans and recorded evidence
output/          Local generated builds, reports, captures and working data
```

#### App and HUD

| If you are changing… | Start here | Check next |
| --- | --- | --- |
| Menus or game startup | [app/App.tsx](src/app/App.tsx) | [flight/game.ts](src/flight/game.ts), `tests/flight-ui.test.ts` |
| The main menu and the view behind it | [app/MainMenu.tsx](src/app/MainMenu.tsx), [flight/menu-scene.ts](src/flight/menu-scene.ts) | `tests/menu-scene.test.ts`, `tests/menu-film.test.ts`, [check-menu-flow.ts](scripts/check-menu-flow.ts), [check-menu-browser.ts](scripts/check-menu-browser.ts) |
| Flight instruments or touch controls | [hud/FlightHud.tsx](src/hud/FlightHud.tsx) | [hud/instrument-data.ts](src/hud/instrument-data.ts), `tests/hud-*.test.ts` |

#### Flight and combat

| If you are changing… | Start here | Check next |
| --- | --- | --- |
| Flight handling | [flight/physics.ts](src/flight/physics.ts), [flight/aerodynamics.ts](src/flight/aerodynamics.ts) | `tests/flight.test.ts`, `tests/aerodynamics.test.ts`, aircraft flight tests |
| Contact or ground clearance | [flight/wheel-contact.ts](src/flight/wheel-contact.ts), [flight/airframe-contact.ts](src/flight/airframe-contact.ts) | [world/terrain.ts](src/world/terrain.ts), gear and departure tests |
| Air-to-air missiles | Models: [weapons/missiles.ts](src/aircraft/weapons/missiles.ts). Seeker and motor figures: [combat/loadout.ts](src/flight/combat/loadout.ts) | `tests/missiles.test.ts` |

#### Aircraft

| If you are changing… | Start here | Check next |
| --- | --- | --- |
| Aircraft shape, mechanisms or materials | [aircraft/aircraft.ts](src/aircraft/aircraft.ts) | Aircraft-specific helpers in the same directory; asset and mechanism tests |
| Mass, fuel or systems | [aircraft/aircraft-design.ts](src/aircraft/aircraft-design.ts), [aircraft/aircraft-systems.ts](src/aircraft/aircraft-systems.ts) | [flight/fuel-loading.ts](src/flight/fuel-loading.ts), `tests/fuel-mass.test.ts` |
| F-15C outer skin, pylons and gun clips | [build-f15c-skin.py](scripts/build-f15c-skin.py), [f15c/gun-spool.ts](src/aircraft/f15c/gun-spool.ts) | `tests/f15c-skin.test.ts`, `tests/f15c-gun-spool.test.ts`, `scripts/check-f15c-skin.py` |
| Heron outer skin, modelled on the Grand Caravan | [build-heron-skin.py](scripts/build-heron-skin.py), [check-heron-skin.py](scripts/check-heron-skin.py) | `tests/heron-skin.test.ts`, `tests/heron.test.ts` |
| Canopies: window seals, glass that is clear from the seat and tinted outside | [aircraft/canopy.ts](src/aircraft/canopy.ts). Frames seen from the seat are in each `scripts/cockpit/` layout | `tests/canopy.test.ts` |
| Fewer draws in flight: merged static parts and shadow casters | [aircraft/draw-batches.ts](src/aircraft/draw-batches.ts) | `tests/draw-batches.test.ts` |
| Simpler aircraft and pilot meshes for distant views | [aircraft/far-model.ts](src/aircraft/far-model.ts) | `tests/far-model.test.ts` |

- A transmissive material anywhere on screen makes three.js draw the whole scene twice; keep `transmission` at 0.
- Run `bun run far:build <aircraft>` after rebuilding a model. Until then the game keeps full detail.

#### Detail cockpits

Gauges, live screens and the cockpit HUD.

- **Layouts:** [scripts/cockpit/kit.py](scripts/cockpit/kit.py) and one layout per aircraft beside it, with [light_parts.py](scripts/cockpit/light_parts.py) for the Finch and Heron.
- **Specs and state:** [aircraft/cockpit-specs.ts](src/aircraft/cockpit-specs.ts) and [aircraft/cockpit-state.ts](src/aircraft/cockpit-state.ts).
- **Screens:** [aircraft/cockpit-avionics.ts](src/aircraft/cockpit-avionics.ts), and [aircraft/light-avionics.ts](src/aircraft/light-avionics.ts) for the propeller aircraft.
- **Tests:** `tests/cockpit-interiors.test.ts`, `tests/light-avionics.test.ts`.

```sh
# Rebuild one cockpit
bun run cockpit:build <id>
# Photograph it without opening the game; --suit Nightflare shows another pilot
bun run cockpit:shot <id> --view seat,panel,left,right,down,up,canopy
```

The camera script is [scripts/cockpit-shot.ts](scripts/cockpit-shot.ts).

#### Pilot

**Pose, animate or dress the pilot:** joints and limits, named poses, arm goals, camo, gear and the outfit panel.

- **Start here:** [docs/aircraft/PILOT_RIG.md](docs/aircraft/PILOT_RIG.md), [aircraft/pilot-skeleton.ts](src/aircraft/pilot-skeleton.ts), [aircraft/pilot-outfit.ts](src/aircraft/pilot-outfit.ts), [app/PilotPanel.tsx](src/app/PilotPanel.tsx), [scripts/refine-pilot.py](scripts/refine-pilot.py).
- **Check next:** `bun run pilot:check` and `tests/pilot-rig.test.ts`. `bun run pilot:shot` draws any pose and outfit.

**Seat the pilot in every aircraft:** eye fit, hands and feet on the controls, clear of the canopy, head folded away from the seat.

- **Start here:** [aircraft/pilot.ts](src/aircraft/pilot.ts), and [aircraft/outside-seats.ts](src/aircraft/outside-seats.ts) for the seats seen from outside.
- **Fit report:** [scripts/fit.ts](scripts/fit.ts). `bun run fit <id|all>` reports how the pilot fits a cockpit, then tries five of the locker's other suits in the outside seat.
- **Seat measurements:** [scripts/measure-pilot-seats.ts](scripts/measure-pilot-seats.ts) writes `aircraft/pilot-seats.json`. Remeasure seats after a cockpit rebuild.
- **Pilot model:** [scripts/build-pilot.py](scripts/build-pilot.py). Rebuild with `bun run pilot:build <unpacked download>`.
- **Check next:** `tests/pilot.test.ts`, `tests/fit-airframe.test.ts`.

#### World

| If you are changing… | Start here | Check next |
| --- | --- | --- |
| Terrain or scenery | [world/world.ts](src/world/world.ts), [world/terrain.ts](src/world/terrain.ts) | `tests/scenery.test.ts`, `tests/coastal-assets.test.ts` |
| Island trees: cheap models, one draw per kind and level | [build-tropical-trees.py](scripts/build-tropical-trees.py), [world/tree-field.ts](src/world/tree-field.ts) | |
| Palm Bay landmarks: tower, terminal, lighthouse, marina, church | [build-palm-bay-buildings.py](scripts/build-palm-bay-buildings.py), [world/palm-bay-landmarks.ts](src/world/palm-bay-landmarks.ts) | `tests/palm-bay-landmarks.test.ts` |
| Anvil Key, the weapons sandbox island | [build-range-island.py](scripts/build-range-island.py), [world/range-layout.json](src/world/range-layout.json), [world/range-island.ts](src/world/range-island.ts) | `tests/range-island.test.ts` |

#### Sound, replay, Studio, viewers and lab

| If you are changing… | Start here | Check next |
| --- | --- | --- |
| Music or spoken warnings | [audio/flight-music.ts](src/audio/flight-music.ts), [audio/betty.ts](src/audio/betty.ts) | Music and Betty tests; `public/audio/` |
| Replay storage or format | [replay/replay-data.ts](src/replay/replay-data.ts), [replay/replay-library.ts](src/replay/replay-library.ts) | `tests/replay.test.ts`, `tests/studio.test.ts` |
| Scene Studio | [studio/ReplayStudio.tsx](src/studio/ReplayStudio.tsx), [studio/studio-model.ts](src/studio/studio-model.ts) | `tests/studio.test.ts`, `tests/studio-scene.test.ts` |
| A standalone viewer | [viewers/](src/viewers/) | Its root HTML entry and the shared aircraft/world module |
| Wind-tunnel experiments | [lab/App.tsx](lab/App.tsx), [lab/validation.ts](lab/validation.ts) | `bun run lab:test`; rebuild the game when shared code changes |

### Ownership and execution

`main.tsx` mounts the React app. The app creates `PocketFlight`, sends commands, and receives HUD snapshots. The game loop coordinates physics, aircraft, world, audio, missions, and replay capture. Physics advances at a fixed step; rendering interpolates poses.

Studio loads on demand. It edits serializable project data, while its preview owns the Three.js scene and playback work. Clip trim and speed map film time to source replay time: aircraft pose and camera keys use source time; scene-object keys and soundtrack placement use film time.

The folders organize the existing implementation. Shared dependencies still exist: the lab imports flight code, the HUD consumes game snapshots, and Studio uses aircraft/world/audio modules. Follow actual imports when assessing a change.

### Aircraft parts and ownership

Each aircraft has its own folder under `src/aircraft/`. Start there when changing one plane:

| Aircraft | Owned definitions and parts |
| --- | --- |
| [Finch](src/aircraft/finch/) | Design and mass budget, systems, landing gear, control surfaces, propeller, and the original Finch reference design |
| [Peregrine](src/aircraft/peregrine/) | Design and mass budget, systems, landing gear, and jet effects layout |
| [Aurelia](src/aircraft/aurelia/) | Design and mass budget, systems, landing gear, motion, and effects |
| [F-14A Tomcat](src/aircraft/tomcat/) | Tandem cockpit, variable wing sweep, undercarriage, engine effects and island flight profile |
| [Stormbird](src/aircraft/stormbird/) | Design and mass budget, systems, landing gear, configuration, measured geometry, contacts, kinematics, and mechanisms |
| [Tern 27](src/aircraft/tern/) | Animated model bindings, wheel motion, contacts, instrument readout and timed effects |

- **Aurelia:** the flown Phenom 300E-based airframe's tires, hinges and screens are in `flight-model.ts` and `flight-displays.ts`. The in-flight cockpit's Citation CJ4-specification avionics are in `pro-line.ts` and `pro-line-displays.ts`.
- **F-14A Tomcat:** the [flight asset](public/assets/tomcat-205.glb) includes the instrument pivots and gear rig. To rebuild it from the local authoring file `assets/f14a/Tomcat-205.glb`, run `node scripts/build-tomcat.mjs`. The separate wind tunnel covers fixed planforms.
- **Tern 27:** the jet uses Peregrine-based handling. The sandbox uses the four wing mounts, while free flight retains the staged L and V animations.

The [HX-48 Petrel](assets/petrel48/README.md) is kept as an editable Blender model only. The game doesn't load it.

For a jet with its own flight model, follow the existing `design.ts`, `systems.ts`, and `landing-gear.ts` pattern. The design file groups that aircraft's component mass budget, geometry, aerodynamic coefficients, and propulsion data. Keep aircraft-specific parts in the jet's folder.

The aircraft root owns shared assembly (`aircraft.ts`), mass calculations and the fleet design registry (`aircraft-design.ts`), shared gear contact calculations (`landing-gear.ts`), the systems registry, materials, cockpit displays, and jet helpers. Existing registry exports remain available to simulation and lab callers. Shared calibration datasets remain at the root; browser model assets retain their existing paths under `public/assets/`.

Offline report fingerprints include the per-aircraft definition files through `scripts/aircraft-source.ts`. Update that list when adding definitions that affect report results.

### Scene Studio internals

- [`studio/ReplayStudio.tsx`](src/studio/ReplayStudio.tsx) coordinates session state, undo/redo, save queuing, preview lifecycle, and export.
- [`studio/panels/`](src/studio/panels/) contains the library, timeline, controls, and inspectors. Shared numeric/vector inputs live in `fields.tsx`.
- [`studio/studio-editing.ts`](src/studio/studio-editing.ts) performs clip and object edits as data transformations. It does not save projects or control playback.
- [`studio/studio-placement.ts`](src/studio/studio-placement.ts) measures scene objects and computes the Object inspector's placement commands.
- `studio-model.ts`, `studio-scene.ts`, and `studio-assets.ts` retain the project, scene, and backup contracts; `replay-preview.ts` owns the Three.js preview.

For an editor change, run `bun test ./tests/studio-editing.test.ts ./tests/studio.test.ts ./tests/studio-scene.test.ts ./tests/replay.test.ts`. See the [Studio split and offline verification](docs/studio/SCENE_STUDIO_REFACTOR.html) for scope and compatibility evidence.

## Development checks

```sh
# Resolve local imports, HTML entry scripts, and links throughout retained documentation
bun run repo:check

# Active suite only; historical snapshots under output/ are excluded
bun run test

# Focused checks retain their existing paths
bun test ./tests/replay.test.ts ./tests/studio.test.ts

# Rebuild and verify the Aurelia reference asset, fittings, floor and moving attachments
bun run aurelia:reference-check

# Type-check and build the game/viewers and the private lab
bun run build
bun run lab:build

# Play the built Tern 27 airshow end to end in a muted browser
# Set BROWSER to the path to a Chromium executable if needed
bun scripts/tern-debut/check-game.ts

# Recheck links in the game's production output
bun run repo:check --built

# Serve an already-built game locally
bun run preview
```

Use `bun run test` for the active suite: the package script scopes discovery to `./tests`. Unscoped `bun test` can discover historical nested projects. The game TypeScript configuration covers `src/`; the lab has its own configuration. Asset scripts and tests are not all type-checked by those builds.

For non-trivial work, start with `code-review-graph status` at the repository root. Build a missing graph or update a stale one, then use callers/importers to find affected modules. Confirm graph findings in current source. Refresh the graph after structural changes.

The development game exposes `window.pocketFlight.getState()` for diagnostics. This hook is absent in production. Browser checks are a separate verification step; builds and unit tests do not establish visual acceptance.

The game build packages linked F-15C research downloads and checks all emitted HTML links. References to private lab, source, authoring, or local output files are labelled “local only” in the built documentation. `bun run repo:check` checks source documentation; `bun run repo:check --built` checks an existing `dist/`.

<details>
<summary><b>Performance benchmarks</b>: capped and uncapped comparisons</summary>

<br>

For full-game performance comparisons, start `bun run dev --host 127.0.0.1 --port 5280` in one terminal. Run `bun run engine:benchmark` for the 12-trial collision comparison, or `bun run engine:render-benchmark` for 36 rendering trials. Both keep the aircraft, physics and HUD running, save raw evidence and screenshots under `output/`, and reject hidden/invalid frames, missing HUD/aircraft, browser errors or source changes. Close other performance-heavy work before timing. Generate the HTML summary with `bun scripts/report-engine-benchmark.ts` after the collision comparison.

For uncapped measurements, use the dedicated server to prevent live reload from resetting a run:

```sh
# Terminal 1: serves on 5281 with file watching and HMR disabled
bun x --no-install vite --config scripts/vite-benchmark.config.ts

# Terminal 2: sequential comparisons; choose a fresh run id
FLIGHT_BENCH_URL=http://127.0.0.1:5281 bun run engine:uncapped --run-id=my-run
FLIGHT_BENCH_URL=http://127.0.0.1:5281 bun run engine:render-uncapped --run-id=my-run

# Optional: longer alternating confirmation of a rendering candidate
FLIGHT_BENCH_URL=http://127.0.0.1:5281 bun run engine:render-uncapped --run-id=my-run --confirm=render85
bun scripts/report-uncapped-benchmark.ts my-run
```

The uncapped path creates its own browser configuration and timestamped output tree under `output/full-game-uncapped/`. It checks idle-page, animated DOM and WebGL controls before and after the game; active controls must exceed 90 FPS with hardware acceleration. It also rejects a result when WebGL control headroom is less than 1.5 times the fastest game trial. The shared browser settings and earlier capped evidence are preserved. These measurements describe uncapped local development throughput.

</details>

## Saved projects

Replay frames, projects, and imported assets are stored in IndexedDB (`pocket-flight-studio`); settings and the flight log use local storage. Data belongs to the browser profile and origin, including host and port.

Use Studio's **Backup** action to preserve an editable project before moving browsers or clearing site data. **Export video** creates a watchable recording, using MP4 or WebM according to browser support. Keep the tab visible during a video export.

When changing storage or project models, preserve existing schema validation and verify older backups through import and export. Moving TypeScript files does not require a saved-data migration.

## Hosting

The site is hosted on Vercel (project `pocket-flight`). `main` goes to production and other branches get preview URLs. [vercel.json](vercel.json) holds the build settings: `bun install --frozen-lockfile`, `bun run build`, output in `dist/`. The private wind tunnel (`lab/`) is not deployed. `.vercel/` is the local CLI link and is ignored.

`main` only accepts pull requests whose checks pass ([.github/workflows/ci.yml](.github/workflows/ci.yml)); a green pull request with auto-merge on merges itself. The checks run on a clean checkout, so anything the site needs must be committed. Run them locally with:

| Check | Command |
| --- | --- |
| Build, with the repository and documentation link checks | `bun run repo:check && bun run build` |
| Tests, including the flight physics | `bun run test` |
| Pilot fit in all eight aircraft variants | `bun run fit all --strict` |
| Startup and a 20 s flight in each aircraft (serve the build first: `bunx vite preview --host 127.0.0.1 --port 4173`) | `bun run e2e` |

The browser check uses hardware acceleration when available. To compare the same flight on the CPU, run `bun run e2e --only finch --swiftshader`. The log identifies the renderer and shows the time spent in each phase.

GitHub runs Chromium on a virtual display with Mesa software rendering. To reproduce that setup on Linux with Mesa and Xvfb installed, run `LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a bun run e2e --mesa --only finch`. Each job saves cockpit and chase screenshots and a timing summary as run artifacts.

## Asset and tool workflows

Use [package.json](package.json) for the complete command list. Common task groups include `finch:*`, `fleet:*`, `aurelia:*`, `stormbird:*`, `music:*`, and `lab:*`. Some commands regenerate models, calibration data, reports, or renders; inspect their inputs and destinations before running them.

Authoring sources under `assets/` and browser assets under `public/` have separate roles. Blender/CAD generation may require local source files, Python tooling, or the configured Blender installation. Soundtrack generation and verification use FFmpeg. These tools are optional for running the existing game.

Ignored `assets/` and `output/` content can include editable masters, worktrees, backups, and verification evidence. Keep it unless a cleanup task explicitly covers it.

### Build another jet

Open the [Jet workshop](docs/aircraft/JET_WORKFLOW.html) locally or use the [Pocket Flight jet skill](.agents/skills/pocket-flight-jet/SKILL.md) with `$pocket-flight-jet`. The illustrated checklist follows the Tern 27 from three concepts to a playable debut.

```sh
# Example only. Choose an unused aircraft ID and a display name.
bun run jet:start kestrel31 "Kestrel 31"
# After defining the targets and modeling a unique atlas group, check it in Blender.
bun run jet:audit assets/kestrel31/models/master.blend assets/kestrel31/review/hull.json
# Compare both exports. Replace 0.001 m with the project's agreed world tolerance.
bun run jet:check assets/kestrel31/flight/game/motion.glb public/assets/kestrel31.glb 0.001
# Omit the last argument to measure world drift without enforcing a limit.
bun run jet:check assets/kestrel31/flight/game/motion.glb public/assets/kestrel31.glb
```

Open `assets/kestrel31/workflow.html` and use **Save copy** to keep decisions and evidence with the project. The starter creates local authoring folders only. The [measurement guide](.agents/skills/pocket-flight-jet/references/measurements.md) includes the target JSON, Blender skill commands and review procedure. The audit needs Python 3, Blender and the installed `blender-core` runner. It checks world bounds, texel density, stretch and triangle overlap on one unique UV atlas at a time. The GLB comparison checks tags, local animation and tagged world origins. Inspect texture content, clearances, rotations and gameplay separately.

## Further reading

- [Repository navigation and relocation map](docs/REPOSITORY_NAVIGATION.html) — folder ownership, old-to-new paths, and validation of the navigation pass.
- [Aircraft design principles](docs/aircraft/PRINCIPLES_OF_MAKING_PLANES.md) — design references and acceptance criteria.
- [Aircraft mechanisms](docs/aircraft/AIRCRAFT_MECHANISMS.html) — mechanism behavior and inspection.
- [Fuel and mass calibration](docs/validation/FUEL_MASS_CALIBRATION.html) — data sources and modelling limits.
- [Studio guide](docs/studio/SCENE_STUDIO.html) — editing workflow.
- [Wind-tunnel chamber](docs/wind-tunnel/WIND_TUNNEL_CHAMBER.html) — lab design and scope.

Recorded reports describe their own verification date and scope. Use the current source and tests to establish today's behavior.

<img src="docs/readme/footer.svg" alt="Thanks for flying." width="100%">

<p align="center"><sub>Pilot (<code>public/assets/pilot/fighter-pilot.glb</code>) based on <a href="https://sketchfab.com/3d-models/fighter-pilot-character-9c53b42d13994cefa8916729021b3104">“Fighter Pilot Character”</a> by <a href="https://sketchfab.com/softnote">SoftNote</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; reduced, re-textured into one atlas and rigged for Pocket Flight. See <a href="public/assets/pilot/CREDITS.txt">CREDITS.txt</a>; Settings shows the same credit. Keep the original download outside the repository.</sub></p>
