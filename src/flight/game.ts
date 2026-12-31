import { PilotMotion, pilotFlex } from "../aircraft/pilot-motion";
import { currentOutfit } from "../aircraft/pilot-outfit";
import { TernEffects } from "../aircraft/tern/effects";
import { TomcatEffects } from "../aircraft/tomcat/effects";
import * as T from "three";
import { displayDemo } from "../aircraft/cockpit-displays";
import { makeWorld } from "../world/world";
import type { AircraftId, AircraftModel } from "../aircraft/aircraft";
import type { FinchVariant } from "../aircraft/finch/attack";
import { initialJetInput } from "../aircraft/jet-effects";
import { makeAircraft } from "../aircraft/aircraft";
import { batchAircraft, trimShadowCasters } from "../aircraft/draw-batches";
import { FarParts, farAirframes, loadFarModel, type FarModel } from "../aircraft/far-model";
import { PILOT_FAR_URL } from "../aircraft/pilot";
import { STORMBIRD_FAR_URL } from "../aircraft/stormbird/stormbird-config";
import { FlightPhysics } from "./physics";
import { setupEngineOut } from "./engine-out";
import { setupRunwayApproach } from "./runway-approach";
import { instrumentData } from "../hud/instrument-data";
import type { Controls, FlightEvent } from "./physics";
import { ISLAND_FLIGHT_MODEL } from "./flight-envelope";
import { flightRoute, missions, returnToIslands, scoreFlight } from "./missions";
import type { Mission, FlightResult } from "./missions";
import { engineVoice, FlightAudio } from "../audio/audio";
import { catapult, nimitz } from "../world/nimitz-layout";
import { groundAt, groundHeight, onPavement, rangeRunway, runways } from "../world/terrain";
import { FlightVfx, type VfxInput } from "./flight-vfx";
import { CannonEffects } from "./cannon-effects";
import { CombatRange } from "./combat/combat";
import { isFighter, supportsCombat } from "../aircraft/weapons/combat-loadouts";
import { InterceptFlight } from "./combat/stormwatch-flight";
import { F15CFlightInspection } from "./f15c-inspection";
import { ReplayTimeline } from "../replay/replay";
import { ReplayVideoExport } from "../replay/replay-export";
import { ReplayLibrary } from "../replay/replay-library";
import { saveFrames, type SavedReplay } from "../replay/replay-data";
import { ReplayArchive } from "../replay/replay-archive";
import type { CockpitState } from "../aircraft/cockpit-state";
import { GUN_FULL_SPEED } from "../aircraft/f15c/gun-spool";
import type { CameraMode, GameMode, ReplayFrame } from "./game-types";
import { GameInput, readControls } from "./game-input";
import { poseFlightCamera, poseMenuCamera } from "./game-camera";
import type { MenuScene } from "./menu-scene";
import { MissionRings, passedRing } from "./mission-rings";
import { DebrisField } from "./debris";
import { applyReplayVisuals, captureReplayFrame, poseReplay } from "./game-replay";
import { approachGuidance, diagnostics, flightHint, flightPathMarker, navigationData, objectiveText, routeTarget, screenTarget, sortieSnapshot } from "./game-snapshot";
import type { Snapshot } from "./game-types";

export type { CameraMode, GameMode, ReplayFrame, Snapshot } from "./game-types";

const STEP = 1 / 60;

export class PocketFlight {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(48, 1, 0.2, 11000);
  readonly physics = new FlightPhysics();
  aircraft: AircraftModel;
  readonly world: ReturnType<typeof makeWorld>;
  readonly audio = new FlightAudio();
  mode: GameMode = "menu";
  cameraMode: CameraMode = "chase";
  mission: Mission = missions[0];
  night = false;
  ringIndex = 0;
  keys = new Set<string>();
  touch = { pitch: 0, roll: 0, yaw: 0 };
  /** Camera orbit offset from right- or Alt-drag; browser checks set it directly. */
  orbit = { x: 0, y: 0 };
  onSnapshot: (s: Snapshot) => void = () => {};
  onResult: (r: FlightResult) => void = () => {};
  onToast: (text: string) => void = () => {};
  private crashDelay = 0;
  private rings = new MissionRings();
  private debris: DebrisField;
  private input: GameInput;
  private frame = 0;
  private time = 0;
  private last = 0;
  private accumulator = 0;
  private previousPosition = new T.Vector3();
  private previousQuaternion = new T.Quaternion();
  private renderPosition = new T.Vector3();
  private renderQuaternion = new T.Quaternion();
  private emitTime = 0;
  private fps = 60;
  private replay = new ReplayTimeline<ReplayFrame>();
  private library: ReplayLibrary | null = null;
  private recordingId = crypto.randomUUID();
  private recordingDate = Date.now();
  private recordingAircraft: AircraftId = "finch";
  private recordingPaint = 0;
  private recordingVariant: FinchVariant = "trainer";
  private paintIndex = 0;
  private savedFrame: ReplayFrame | null = null;
  private nextArchive = 10;
  private suspended = false;
  pilotLockerOpen = false;
  private backdropReady = false;
  private archive = new ReplayArchive(() => this.replayLibrary);
  readonly replayVideo = new ReplayVideoExport();
  private replayLive: ReplayFrame | null = null;
  private replaySample: ReplayFrame | null = null;
  private replayEnded = false;
  private replayReturnCamera: CameraMode = "chase";
  private replayClock = 0;
  private touchdown?: FlightEvent;
  private airborne = false;
  private returning = false;
  readonly vfx = new FlightVfx();
  readonly cannon: CannonEffects;
  readonly combat: CombatRange;
  private intercept?: InterceptFlight;
  private inspection?: F15CFlightInspection;
  private vfxVelocity = new T.Vector3();
  private vfxUp = new T.Vector3();
  private vfxLoad = 1;
  private readonly pilotMotion = new PilotMotion();
  private vfxViewport = new T.Vector2();
  private result: FlightResult | null = null;
  private disposed = false;
  private menuScene: MenuScene | null = null;
  /** Settles once the menu's own background can draw, or has failed and left the island view in place. */
  readonly menuReady: Promise<void>;
  private farParts: FarParts | null = null;
  private farPilot: FarModel | null = null;
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  get replayLibrary() {
    return (this.library ??= new ReplayLibrary());
  }

  constructor(
    private container: HTMLElement,
    aircraftId: AircraftId = "finch",
    variant: FinchVariant = "trainer",
  ) {
    this.aircraft = makeAircraft(0, aircraftId, variant);
    this.physics.aircraftId = aircraftId;
    this.audio.voice = engineVoice(aircraftId);
    this.renderer = new T.WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    // Scenery images are freed after upload, so a restored context needs a fresh load.
    this.renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-label", "Pocket Flight 3D island and aircraft");
    this.world = makeWorld(this.scene);
    this.debris = new DebrisField(this.scene);
    this.cannon = new CannonEffects(container, (x, z) => Math.max(0, groundHeight(x, z)));
    if (import.meta.env.DEV && new URLSearchParams(location.search).get("inspect") === "f15c")
      this.inspection = new F15CFlightInspection(container);
    this.combat = new CombatRange(
      container,
      (x, z) => Math.max(0, groundHeight(x, z)),
      (x, z) => groundAt(x, z).water,
      this.audio,
      () => {
        // The ramp crew reloads the gun and tops the tanks along with the stores.
        this.cannon.simulation.reset();
        this.physics.refuel();
        this.onToast("Rearmed and refuelled.");
      },
    );
    this.scene.add(this.cannon.group, this.combat.group, this.combat.replayGroup);
    this.scene.add(this.aircraft.group, this.rings.group, this.camera);
    this.scene.add(this.vfx.group);
    this.physics.reset();
    this.resize();
    window.addEventListener("resize", this.resize);
    this.input = this.bindInput();
    this.camera.position.set(-740, 480, 1100);
    this.camera.lookAt(-20, 50, -120);
    this.frame = requestAnimationFrame(this.tick);
    this.menuReady = import("./menu-scene")
      .then((module) => module.loadMenuScene())
      .then(
        (scene) => {
          if (this.disposed) scene.dispose();
          else this.menuScene = scene;
        },
        (error: unknown) => console.warn("The menu background is unavailable", error),
      );
    const first = this.aircraft;
    void Promise.all([first.ready.then(() => this.lightenAircraft(first)), this.world.ready]).then(
      () => this.warmShaders(),
      () => {},
    );
  }

  private bindInput() {
    const game = this;
    return new GameInput(this.renderer.domElement, {
      get keys() { return game.keys; },
      get orbit() { return game.orbit; },
      get replayBusy() { return game.replayVideo.busy; },
      get mode() { return game.mode; },
      pause: () => this.pause(),
      resume: () => this.resume(),
      stopReplay: () => this.stopReplay(),
      cycleCamera: () => this.cycleCamera(),
      playTern: (all) => this.playTern(all),
      interceptAction: (code) => {
        const mission = this.combat.operation;
        if (!mission || this.mode !== "playing" || this.physics.crashed) return;
        if (code === "KeyT") mission.cycle();
        if (code === "KeyV" && mission.flare(this.physics)) this.audio.launch();
      },
      restart: () => {
        if (this.restartLocked()) this.onToast("Land and stop on a runway to rearm.");
        else this.start(this.mission);
      },
      toggleAudio: () => this.audio.toggle(),
      toggleGear: () => this.toggleGear(),
      toggleHook: () => this.toggleHook(),
      cycleFlaps: () => this.cycleFlaps(),
      adjustTrim: (change) => this.adjustTrim(change),
      blur: () => this.blur(),
      visibility: (hidden) => {
        this.audio.setVisible(!hidden && !this.suspended);
        if (!hidden) return;
        this.blur();
        if (this.mode !== "replay") return;
        if (this.replayVideo.busy)
          this.replayVideo.cancel(
            "Video export stopped because the tab was hidden. Keep this tab visible while downloading; your replay is still available.",
          );
        this.stopReplay();
      },
    });
  }

  private resize = () => {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.backdropReady = false;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private blur() {
    this.keys.clear();
    this.cannon.suspend();
    this.combat.suspend();
    if (this.mode === "playing") this.pause();
  }

  setSuspended(value: boolean) {
    this.suspended = value;
    this.audio.setVisible(!value && !document.hidden);
    if (value) this.audio.update(0, 0, false);
    this.keys.clear();
    if (value) { this.cannon.suspend(); this.combat.suspend(); }
    this.last = performance.now();
  }

  // ---- Replay storage -------------------------------------------------------

  captureSavedReplay(): SavedReplay | null {
    const details = this.savedReplayDetails();
    return details && { ...details, frames: saveFrames(this.replay.toArray()) };
  }
  private savedReplayDetails(): Omit<SavedReplay, "frames"> | null {
    if (this.replay.duration < 1) return null;
    return {
      schemaVersion: 1,
      flightModel: ISLAND_FLIGHT_MODEL,
      id: this.recordingId,
      name: this.mission.name,
      aircraft: this.recordingAircraft,
      ...(this.recordingVariant === "attack" ? { variant: this.recordingVariant } : {}),
      paint: this.recordingPaint,
      mission: this.mission.id,
      createdAt: this.recordingDate,
      updatedAt: Date.now(),
      duration: this.replay.duration,
      trimmed: this.replay.trimmed,
    };
  }
  async archiveReplay() {
    const replay = this.savedReplayDetails();
    if (!replay) return null;
    // A full ring can advance without changing its length or duration.
    const last = this.replay.at(this.replay.length - 1);
    if (last === this.savedFrame) return this.recordingId;
    await this.archive.save(replay, this.replay);
    if (replay.id === this.recordingId) this.savedFrame = last;
    return replay.id;
  }
  private archiveQuietly() {
    void this.archiveReplay().catch(() =>
      this.onToast("Replay could not save to browser storage. Your current replay is still available."),
    );
  }

  // ---- Pilot commands -------------------------------------------------------

  toggleHook() {
    const p = this.physics;
    if (this.mode !== "playing" || this.intercept || this.aircraft.id !== "tomcat" || p.crashed) return;
    if (!p.toggleHook()) {
      this.onToast(p.carrierLaunch ? "Hook locked during launch." : "Wait for the jet to stop before releasing the wire.");
      return;
    }
    this.onToast(p.recovery.down ? "Lowering tailhook" : "Raising tailhook");
    this.emit();
  }
  toggleGear() {
    if (this.mode !== "playing" || this.intercept) return;
    if (!this.physics.jet) {
      this.onToast(`${this.aircraft.id === "heron" ? "Heron" : "Finch"} has fixed landing gear.`);
      return;
    }
    if (this.physics.automaticConfiguration) {
      this.onToast("For manual gear, turn off Automatic gear and flaps in Settings → Controls.");
      return;
    }
    if (!this.physics.toggleGear()) this.onToast("Gear stays down while weight is on the wheels.");
    else this.onToast(this.physics.gearCommand ? "Gear commanded down." : "Gear commanded up.");
  }
  cycleFlaps() {
    if (this.mode !== "playing" || this.intercept) return;
    if (!this.physics.hasFlaps) {
      this.onToast("Finch has no movable flaps.");
      return;
    }
    if (!this.physics.cycleFlaps())
      this.onToast("For manual flaps, turn off Automatic gear and flaps in Settings → Controls.");
    else this.onToast(`Flaps commanded ${Math.round(this.physics.flapCommand * 100)}%.`);
  }
  adjustTrim(change: number) {
    if (this.mode !== "playing" || this.intercept) return;
    if (this.physics.beginnerAssist) {
      this.onToast("Flight assist handles trim. For manual trim, turn it off in Settings → Controls.");
      return;
    }
    this.physics.elevatorTrim = T.MathUtils.clamp(this.physics.elevatorTrim + change, -1, 1);
    this.onToast(`Elevator trim ${(this.physics.elevatorTrim * 100).toFixed(1)}%.`);
  }
  private controls(): Controls {
    const controls = readControls(this.keys, this.touch);
    if (this.intercept) controls.brake = this.keys.has("KeyB");
    return controls;
  }

  // ---- Aircraft -------------------------------------------------------------

  async selectAircraft(id: AircraftId, variant: FinchVariant = "trainer") {
    if (this.mode !== "menu" || (id === this.aircraft.id && variant === this.aircraft.variant)) return;
    const next = makeAircraft(0, id, variant);
    try {
      await next.ready;
    } catch (error) {
      next.dispose();
      throw error;
    }
    if (this.disposed || this.mode !== "menu") {
      next.dispose();
      return;
    }
    this.lightenAircraft(next);
    this.aircraft.group.removeFromParent();
    this.farParts?.dispose();
    this.farParts = null;
    this.aircraft.dispose();
    this.aircraft = next;
    this.scene.add(next.group);
    this.physics.aircraftId = id;
    this.audio.voice = engineVoice(id);
    this.warmShaders();
  }
  /** Cuts draws that cannot be seen; the model's parts, poses and collisions stay as authored. */
  private lightenAircraft(aircraft: AircraftModel) {
    trimShadowCasters(aircraft.group, this.world.shadowTexel);
    batchAircraft(aircraft);
    // The full models draw until these arrive, and still do if they fail.
    const skipped = (error: unknown) => console.warn("Distant models are unavailable", error);
    if (aircraft.pilot && !this.farPilot) loadFarModel(PILOT_FAR_URL).then((model) => { this.farPilot = model; }, skipped);
    const asset = farAirframes[aircraft.id];
    const url = asset ? `/assets/${asset}-far.bin` : aircraft.id === "stormbird" ? STORMBIRD_FAR_URL : null;
    if (url)
      loadFarModel(url).then((model) => {
        if (this.aircraft === aircraft && !this.disposed) this.farParts = new FarParts(aircraft.group, model);
      }, skipped);
  }
  /** Simplifies whatever is too far away to show the difference. */
  private updateDetail(camera = this.camera) {
    const pixels = this.renderer.domElement.height;
    this.farParts?.update(camera, pixels);
    if (this.farPilot) this.aircraft.pilot?.setDetail(this.farPilot, camera, pixels);
  }
  /** The menu keeps the aircraft in a scene of its own; every other mode needs it back in the world. */
  private leaveMenuScene() {
    if (this.aircraft.group.parent === this.scene) return;
    this.scene.add(this.aircraft.group);
    this.menuScene?.rest();
  }
  // Programs otherwise compile on first draw: takeoff dust, flames, rings and
  // dusk would each stall a frame. Compile hidden objects and night lighting
  // up front, in parallel where the browser supports it.
  private warmShaders() {
    if (this.disposed) return;
    // Compile the aircraft for the flight's lighting too; the next menu frame takes it back.
    this.scene.add(this.aircraft.group);
    const hidden: T.Object3D[] = [];
    this.scene.traverse((object) => {
      if (!object.visible && !(object instanceof T.Light)) {
        hidden.push(object);
        object.visible = true;
      }
    });
    // Async readiness polling outlives materials removed by aircraft and mission switches.
    // Compile ahead of the first draw without retaining those materials in a poller.
    this.renderer.compile(this.scene, this.camera);
    hidden.forEach((object) => (object.visible = false));
  }
  private get ternDisplay() {
    return this.aircraft.effects instanceof TernEffects && this.mission.id !== "combat" && !this.landingPractice
      ? this.aircraft.effects : null;
  }
  playTern(all: boolean) {
    const effects = this.ternDisplay;
    if (!effects || this.mode !== "playing" || this.physics.crashed) return;
    if (this.physics.grounded) {
      this.onToast("Flight animations are available in the air.");
      return;
    }
    effects.play(all);
    this.emit();
  }
  toggleWingView() {
    if (this.aircraft.id !== "tern" || this.mode !== "playing") return;
    this.cameraMode = this.cameraMode === "wing" ? "chase" : "wing";
    this.orbit = { x: 0, y: 0 };
    this.emit();
  }
  private updateJet(dt: number) {
    this.aircraft.setConfiguration(this.mode === "menu" ? 0 : this.physics.flapPosition, this.physics.gearSteering);
    const effects = this.aircraft.effects;
    if (!effects) return;
    const p = this.physics,
      menu = this.mode === "menu";
    const input = {
      ...initialJetInput(),
      ...this.aircraft.surfaces.snapshot(),
      throttle: menu ? 0.45 : p.engineOut || p.crashed ? 0 : p.enginePower,
      speed: menu ? 50 : p.airspeed,
      canopy: effects instanceof TernEffects && !menu && p.grounded && p.throttle < 0.03 && effects.motion.canopy === 1,
      gunFiring: !menu && this.cannon.firing && (effects instanceof TomcatEffects || this.aircraft.id === "f15c"),
      grounded: !menu && p.grounded,
      speedBrake: this.aircraft.id === "f15c" && !menu && this.controls().brake ? 1 : 0,
      controlsResolved: !menu,
      powerResolved: !menu && (this.aircraft.id === "f15c" || effects instanceof TomcatEffects || effects instanceof TernEffects),
      sweep: menu ? 0.2 : p.wingSweep,
      groundSpeed: p.velocity.dot(new T.Vector3(0, 0, -1).applyQuaternion(p.quaternion)),
      ...(!menu ? { gearPosition: p.gearPosition, gearSteering: p.gearSteering } : effects instanceof TomcatEffects ? { gearPosition: 0 } : {}),
      gear: !menu && p.gearPosition > 0.5,
      damage: menu ? 0 : p.damage.engine,
    };
    input.burner = input.throttle > (this.aircraft.id === "f15c" || effects instanceof TernEffects ? .88 : .9);
    input.flaps = menu ? 0 : p.flapPosition;
    if ("setAtmosphericEffects" in effects) effects.setAtmosphericEffects(false);
    effects.setReducedMotion(this.reducedMotion);
    const step = menu && this.reducedMotion ? 0 : dt;
    if (effects instanceof TomcatEffects) {
      effects.motion.hookAngle = menu ? 0 : p.recovery.angle;
      effects.update(step, input, menu ? [] : p.wheelContacts);
    } else effects.update(step, input);
  }
  setPaint(index: number) {
    this.paintIndex = index;
    this.aircraft.setPaint(index);
  }

  // ---- Game flow ------------------------------------------------------------

  /** In the sandbox, R cannot stand in for a landing. */
  restartLocked() {
    return this.mission.id === "combat" && !this.mission.stormwatch && this.mode === "playing";
  }
  private get landingPractice() {
    return this.mission.airStart && !!this.mission.land;
  }
  start(mission: Mission) {
    const combatId = this.aircraft.id === "finch" && this.aircraft.variant === "attack" ? "finch-attack" : this.aircraft.id;
    if (mission.stormwatch && !isFighter(combatId)) {
      this.onToast("Choose a fighter to fly Stormwatch."); return;
    }
    if (mission.id === "combat" && !supportsCombat(combatId)) {
      this.onToast("Choose a combat aircraft to enter the range."); return;
    }
    if (mission.carrier && mission.airStart && this.aircraft.id !== "tomcat") {
      this.onToast("Select the F-14A for carrier landing practice.");
      return;
    }
    this.leaveMenuScene();
    this.combat.stop();
    this.archiveQuietly();
    this.recordingId = crypto.randomUUID();
    this.recordingDate = Date.now();
    this.recordingAircraft = this.aircraft.id;
    this.recordingPaint = this.paintIndex;
    this.recordingVariant = this.aircraft.variant;
    this.nextArchive = 10;
    this.savedFrame = null;
    this.replayVideo.reset();
    this.replayLive = this.replaySample = null;
    this.mission = flightRoute(mission, this.aircraft.id);
    this.crashDelay = 0;
    const p = this.physics;
    p.strongWind = mission.id === "crosswind";
    const departure = mission.id === "combat" ? (mission.carrier ? nimitz : rangeRunway) : undefined;
    p.reset(mission.airStart, mission.short, departure);
    this.intercept = mission.stormwatch ? new InterceptFlight(p) : undefined;
    if (this.landingPractice && mission.id !== "emergency")
      setupRunwayApproach(p, runways[mission.short ? 1 : 0]);
    this.pilotMotion.reset();
    this.aircraft.surfaces.reset();
    this.aircraft.propellerMotion.reset();
    if (this.aircraft.effects instanceof TernEffects) this.aircraft.effects.reset(mission.airStart);
    else this.aircraft.effects?.reset();
    if (mission.id === "emergency") setupEngineOut(p);
    if (mission.id === "canyon") {
      p.position.set(95, 110, 470);
      p.initializeAirStart(p.jet ? Math.max(48, p.stallSpeed * 1.4) : 34);
    }
    if (mission.id === "free") {
      p.position.y += 100;
      p.yaw = Math.PI;
      p.initializeAirStart(Math.max(p.design.trimSpeed, p.stallSpeed * 1.4));
    }
    this.aircraft.group.scale.setScalar(1);
    this.aircraft.group.position.copy(p.position);
    this.aircraft.group.quaternion.copy(p.quaternion);
    if (mission.id === "combat" && !this.combat.start(combatId, this.aircraft.group, p, mission.stormwatch)) {
      this.onToast("Combat hardpoints are not ready. Finish loading the aircraft first.");
      this.menu(); return;
    }
    this.showWholeAircraft();
    this.keys.clear();
    this.touch = { pitch: 0, roll: 0, yaw: 0 };
    this.ringIndex = 0;
    this.airborne = mission.airStart;
    this.returning = false;
    this.touchdown = undefined;
    this.result = null;
    this.accumulator = 0;
    this.previousPosition.copy(p.position);
    this.previousQuaternion.copy(p.quaternion);
    this.mode = "playing";
    this.vfx.group.visible = true;
    this.replay.clear();
    this.replayClock = 0;
    this.vfx.reset();
    this.vfxVelocity.copy(p.velocity);
    this.cameraMode = this.aircraft.id === "tomcat" && !mission.carrier && !this.intercept ? "cockpit" : "chase";
    if (this.aircraft.id === "tomcat") this.updateJet(0);
    this.orbit = { x: 0, y: 0 };
    this.rings.build(this.mission.rings, p.position);
    const effects = this.aircraft.effects;
    this.cannon.reset(p, this.aircraft.id === "f15c" && !this.landingPractice && mission.id !== "combat", effects instanceof TomcatEffects ? effects.flashAnchor : undefined);
    this.warmShaders();
    this.debris.clear();
    this.camera.position
      .copy(p.position)
      .add(
        new T.Vector3(0, 8, 25)
          .multiplyScalar(this.aircraft.cameraScale)
          .applyAxisAngle(new T.Vector3(0, 1, 0), p.yaw),
      );
    this.camera.lookAt(p.position);
    this.audio.start();
    this.recordReplay(true);
    this.onToast(mission.carrier || this.intercept ? "" : this.briefing(mission));
    this.emit();
  }
  private briefing(mission: Mission) {
    const p = this.physics;
    if (mission.id === "emergency") return "Keep the runway in reach. Lower the nose for speed and ease back to slow on final.";
    if (mission.short && p.aircraftId === "f15c") return "Short field. Aim for two white lights. At 210 m, idle and hold B. Flare early.";
    if (this.landingPractice)
      return `Aim for two white and two red lights. Hold X for fine corrections. Approach at ${p.profile.approachKnots} knots.`;
    const rotate = `Pull back with ↓ at ${p.profile.rotationKnots} knots.`;
    const opening = mission.airStart
      ? "You have the controls. Enjoy the view."
      : !p.jet
        ? `Hold Shift to add throttle. ${rotate}`
        : this.aircraft.id === "tern"
          ? `Hold Shift for thrust. ${rotate} Full power lights the afterburner. Use Wing for close-ups once airborne.`
        : this.aircraft.id === "stormbird"
          ? `Hold Shift for thrust. ${rotate} Stormbird accelerates quickly; plan a longer approach.`
          : this.aircraft.id === "aurelia"
            ? `Hold Shift for thrust. ${rotate} ${p.automaticConfiguration ? "Gear and flaps operate automatically." : "G toggles gear; F cycles flaps."}`
            : `Hold Shift for thrust. ${rotate} Full power lights the afterburners.`;
    const departure =
      !mission.airStart && !mission.short && mission.id !== "combat"
        ? " Depart toward open water; climb before turning toward the ridge."
        : "";
    const weapons =
      mission.id === "combat"
        ? ` K: rocket. L: missile once the seeker locks a drone.${this.combat.hasGun ? " J: gun." : ""} Land and stop on a runway to rearm.`
        : this.aircraft.id === "f15c"
          ? " Hold J or FIRE to use the cannon; aim at the orange practice targets."
          : "";
    const cameraHint = this.ternDisplay && mission.airStart
      ? " L for one shot, V for the full sequence. Select Wing for close-ups."
      : this.aircraft.id === "tomcat" ? " C for chase view. Hold Z to zoom." : "";
    return opening + departure + cameraHint + weapons;
  }
  private showWholeAircraft() {
    this.aircraft.group.visible = true;
    this.aircraft.gear.visible = true;
    for (const w of this.aircraft.wings) w.visible = true;
    this.aircraft.propeller.visible = true;
  }
  pause() {
    if (this.mode !== "playing") return;
    this.recordReplay(true);
    this.archiveQuietly();
    this.mode = "paused";
    this.cannon.suspend();
    this.combat.suspend();
    this.keys.clear();
    this.touch = { pitch: 0, roll: 0, yaw: 0 };
    this.emit();
  }
  resume() {
    if (this.mode !== "paused") return;
    this.replayVideo.reset();
    this.mode = "playing";
    this.keys.clear();
    this.emit();
  }
  menu() {
    this.archiveQuietly();
    if (this.mode === "replay") this.stopReplay();
    if (this.replayVideo.busy) this.replayVideo.cancel();
    this.mode = "menu";
    this.intercept = undefined;
    this.pilotMotion.reset();
    this.aircraft.pilotSkeleton?.flex({});
    if (this.aircraft.effects instanceof TernEffects) this.aircraft.effects.reset(true);
    this.combat.stop();
    this.cannon.suspend();
    this.combat.suspend();
    this.cannon.render(false, this.camera, this.aircraft.group);
    this.vfx.group.visible = false;
    this.aircraft.surfaces.reset();
    this.rings.group.visible = false;
    this.keys.clear();
    this.showWholeAircraft();
    this.emit();
  }
  cycleCamera() {
    const modes: CameraMode[] = this.intercept ? ["chase", "cockpit"] : this.aircraft.id === "tern"
      ? ["chase", "cockpit", "wing", "landing", "cinematic"]
      : this.aircraft.id === "tomcat" && !this.mission.carrier
      ? ["cockpit", "chase", "landing", "cinematic"]
      : ["chase", "cockpit", "landing", "cinematic"];
    this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
    this.orbit = { x: 0, y: 0 };
    if (!this.intercept) this.onToast(`${this.cameraMode[0].toUpperCase() + this.cameraMode.slice(1)} camera`);
    // Project the target and flight path after the new camera has been posed.
    this.emitTime = 0.1;
  }
  private finish(success: boolean) {
    if (this.mode !== "playing") return;
    const p = this.physics;
    const score = scoreFlight(
      p.flightTime,
      this.mission.par,
      p.health,
      this.touchdown?.sink ?? 0,
      this.mission.land ? this.touchdown?.accuracy ?? 0 : 1,
      this.ringIndex,
    );
    this.result = {
      success,
      title: success ? "A flight to remember." : "Every pilot has a story.",
      medal: success ? score.medal : null,
      score: success ? score.score : 0,
      time: p.flightTime,
      smoothness: score.smoothness,
      accuracy: (this.touchdown?.accuracy ?? 0) * 100,
      touchdown: success && this.mission.land && this.touchdown?.centerlineOffset !== undefined ? {
        sinkFpm: Math.round((this.touchdown.sink ?? 0) * 196.8504),
        offsetMetres: this.touchdown.centerlineOffset,
      } : undefined,
      health: p.health,
      mission: this.mission.name,
    };
    const op = this.combat.operation;
    if (op) {
      this.result.intercept = { destroyed: op.sim.destroyed, dodged: op.dodged, manualWaves: op.manualWaves, outcome: op.outcome ?? "lost" };
      this.result.title = success ? "Anvil Key secured." : op.outcome === "timeout" ? "Time expired." : "Aircraft lost.";
      this.result.score = op.score;
      this.result.health = p.crashed ? 0 : op.hull;
      this.result.medal = !success ? null : op.score >= 6200 ? "gold" : op.score >= 5200 ? "silver" : "bronze";
    }
    this.recordReplay(true);
    this.mode = "result";
    this.archiveQuietly();
    this.audio.chime(success);
    this.onResult(this.result);
    this.emit();
  }
  private updateMission(previous: T.Vector3) {
    const p = this.physics;
    if (p.crashed && this.crashDelay > 0) {
      this.crashDelay -= STEP;
      if (this.crashDelay <= 0) this.finish(false);
      return;
    }
    for (const e of p.events) {
      if (e.type === "takeoff") {
        this.airborne = true;
        if (!this.touchdown) this.onToast("Beautiful. You’re flying.");
      }
      if (e.type === "impact") {
        this.vfx.impact(this.vfxInput(), e.severity);
        this.debris.spawn(p, this.aircraft, e.severity, e.part, e.point);
        this.onToast("Hard impact. Check your aircraft and find a runway.");
        this.audio.chime(false);
      }
      if (e.type === "crash") {
        this.vfx.impact(this.vfxInput(), e.severity);
        this.debris.spawn(p, this.aircraft, e.severity, e.part, e.point);
        this.crashDelay = 2.5;
        this.onToast("Heavy impact. Your flight recorder is still running.");
        return;
      }
      if (e.type === "landing") {
        this.vfx.touchdown(this.vfxInput(), e.sink ?? 0);
        this.touchdown = e;
        if (!e.runway) continue;
        if (e.runway === nimitz.name && p.aircraftId === "tomcat") continue;
        this.onToast(
          `${e.part && e.part !== "gear" ? "Airframe touchdown. Assess the damage." : e.sink! < 2 ? "Butter-smooth touchdown." : "Touchdown."} Hold B to brake.`,
        );
      }
    }
    if (!p.grounded && p.readyForLanding) this.touchdown = undefined;
    const target = this.mission.rings[this.ringIndex];
    if (target && passedRing(previous, p.position, target)) {
      this.rings.rings[this.ringIndex].visible = false;
      this.ringIndex++;
      this.audio.chime();
      this.onToast(
        this.ringIndex === this.mission.rings.length
          ? this.mission.land
            ? "Route complete. Bring it home to Palm Bay."
            : "Route complete. A beautiful flight."
          : `Checkpoint ${this.ringIndex} of ${this.mission.rings.length}`,
      );
    }
    const outcome = this.combat.operation?.outcome;
    if (outcome) return this.finish(outcome === "clear");
    if (this.mission.id === "free" || this.mission.id === "combat") return;
    if (this.ringIndex === this.mission.rings.length) {
      if (!this.mission.land) this.finish(true);
      else if (this.airborne && p.grounded && this.touchdown?.runway === this.mission.land && p.velocity.length() <= 1 &&
        groundAt(p.position.x, p.position.z).runway?.name === this.mission.land)
        this.finish(true);
    }
    if (this.mission.id === "race" && p.flightTime > this.mission.par * 1.5) {
      this.onToast("The mail missed its connection. Give it another go.");
      this.finish(false);
    }
    const returning = returnToIslands(p, STEP, this.returning);
    if (returning && !this.returning) this.onToast("Heading back toward the islands.");
    this.returning = returning;
  }

  // ---- Replay playback ------------------------------------------------------

  private captureReplayFrame(): ReplayFrame {
    const frame = captureReplayFrame({
      physics: this.physics,
      aircraft: this.aircraft,
      worldTime: this.time,
      night: this.night,
      ring: this.ringIndex,
      debris: this.debris,
      combat: this.mission.id === "combat" ? this.combat.capture(this.cannon.takeFlash()) : undefined,
    });
    if (this.pilotMotion.offsets.some(Boolean)) frame.pilotMotion = [...this.pilotMotion.offsets];
    return frame;
  }
  private recordReplay(force = false) {
    const last = this.replay.length ? this.replay.at(this.replay.length - 1) : null;
    if (force || !last || this.physics.flightTime - last.t >= 1 / 15 - 1e-6)
      this.replay.push(this.captureReplayFrame());
  }
  private poseReplay(snapCamera = false) {
    const sample = this.replay.sample(this.replayClock);
    if (!sample) return;
    this.replaySample = poseReplay(
      {
        aircraft: this.aircraft,
        rings: this.rings,
        debris: this.debris,
        combat: this.combat,
        camera: this.camera,
        world: this.world,
        vfx: this.vfx,
        vfxHeight: this.renderer.getDrawingBufferSize(this.vfxViewport).y,
        reducedMotion: this.reducedMotion,
        clock: this.replayClock,
        snapCamera,
      },
      sample.a,
      sample.b,
      sample.mix,
    );
  }
  get canReplay() {
    return this.replay.length > 1;
  }
  playReplay() {
    if (!this.canReplay || this.replayVideo.busy) return;
    this.combat.suspend();
    this.cannon.suspend();
    this.vfx.group.visible = true;
    if (this.mode !== "replay") {
      this.replayLive = this.captureReplayFrame();
      this.replayReturnCamera = this.cameraMode;
    }
    if (this.mission.id === "combat") this.combat.beginReplay(this.replay.toArray());
    this.mode = "replay";
    this.replayClock = 0;
    this.replayEnded = false;
    this.aircraft.group.visible = true;
    this.poseReplay(true);
    this.last = performance.now();
    this.emit();
  }
  downloadReplay() {
    if (!this.canReplay || this.replay.duration < 1 || this.replayVideo.busy) return;
    this.playReplay();
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    if (
      !this.replayVideo.start(
        this.mission.name,
        this.audio.captureTrack(),
        this.renderer.domElement,
        this.replay.duration,
      )
    )
      this.stopReplay();
    this.last = performance.now();
    this.emit();
  }
  stopReplay() {
    if (this.replayVideo.state.phase === "recording") this.replayVideo.cancel();
    this.combat.endReplay();
    this.mode = this.result ? "result" : "paused";
    this.cameraMode = this.replayReturnCamera;
    if (this.replayLive)
      applyReplayVisuals({ aircraft: this.aircraft, rings: this.rings, debris: this.debris }, this.replayLive);
    this.aircraft.pilotSkeleton?.flex(pilotFlex(this.pilotMotion.offsets));
    this.world.update(this.time, this.night);
    this.renderVfx(this.physics.flightTime);
    this.aircraft.group.position.copy(this.physics.position);
    this.aircraft.group.quaternion.copy(this.physics.quaternion);
    this.replaySample = this.replayLive = null;
    this.replayEnded = false;
    this.emit();
  }

  // ---- Frame loop -----------------------------------------------------------

  private vfxInput(): VfxInput {
    const p = this.physics;
    return {
      id: this.aircraft.id,
      time: p.flightTime,
      position: p.position,
      rotation: p.quaternion,
      velocity: p.velocity,
      wind: p.wind,
      damage: p.damage.engine,
      speed: p.airspeed,
      grounded: p.grounded,
      load: this.vfxLoad,
      sweep: p.wingSweep,
      suspension: p.suspension,
      power: p.engineOut ? 0 : p.enginePower,
      burner: this.aircraft.effects?.motion.burner ?? 0,
    };
  }
  private renderVfx(time: number) {
    this.vfx.render(
      time,
      this.renderer.getDrawingBufferSize(this.vfxViewport).y,
      this.reducedMotion,
      this.camera.aspect,
    );
  }
  private cockpitState(fuel: number | null): CockpitState {
    const p = this.physics;
    const input = this.controls();
    const aero = p.aerodynamics;
    const target = routeTarget(this.mission, this.ringIndex);
    const magazine = this.mission.id === "combat" ? this.combat.magazine() : null;
    return {
      time: p.flightTime,
      mode: "flight",
      speed: p.airspeed,
      altitude: p.position.y,
      bodyVelocity: p.velocity.clone().applyQuaternion(p.quaternion.clone().invert()),
      pitch: p.pitch,
      roll: p.roll,
      heading: -p.yaw,
      verticalSpeed: p.velocity.y,
      power: p.enginePower,
      fuel,
      x: p.position.x,
      z: p.position.z,
      engineOut: p.engineOut || p.crashed || p.fuelKg <= 0,
      stall: p.stall,
      aoa: aero && !p.grounded ? T.MathUtils.radToDeg(aero.alpha + p.design.geometry.incidence) : 0,
      gLoad: aero && !p.grounded ? aero.lift / (p.loadedMass * 9.81) : 1,
      gear: p.gearPosition,
      flaps: p.flapPosition,
      stick: {
        pitch: T.MathUtils.clamp(input.pitch, -1, 1),
        roll: T.MathUtils.clamp(input.roll, -1, 1),
        yaw: T.MathUtils.clamp(input.yaw, -1, 1),
      },
      speedBrake: p.airbrakePosition,
      night: this.night,
      grounded: p.grounded,
      slowingToLand: p.slowingToLand && !p.grounded,
      approachKnots: p.profile.approachKnots,
      target: target ? {
        x: target.x, z: target.z,
        name: this.ringIndex >= this.mission.rings.length ? this.mission.land : undefined,
      } : null,
      contacts: this.combat.targets().map((target) => ({
        x: target.position.x,
        z: target.position.z,
        y: target.position.y,
        air: target.kind === "air",
      })),
      stores: magazine && { ...magazine, gun: this.cannon.simulation.ammunition },
      groundSpeed: Math.hypot(p.velocity.x, p.velocity.z),
      wind: { x: p.wind.x, z: p.wind.z },
    };
  }
  private cameraUpdate(dt: number) {
    const p = this.physics,
      model = this.aircraft.group;
    const live = this.mode !== "menu" && this.mode !== "replay";
    if (this.aircraft.effects instanceof TernEffects) {
      const inside = this.cameraMode === "cockpit" && live;
      this.aircraft.effects.cockpit(inside, inside ? this.cockpitState(null) : undefined);
    }
    if (this.aircraft.effects instanceof TomcatEffects)
      this.aircraft.effects.cockpit(this.cameraMode === "cockpit" && live, p, routeTarget(this.mission, this.ringIndex) ?? undefined);
    this.aircraft.interior?.setActive(this.cameraMode === "cockpit" && live);
    this.aircraft.pilot?.setFirstPerson(this.cameraMode === "cockpit" && this.mode !== "menu");
    if (this.mode === "menu") {
      poseMenuCamera(this.camera, this.aircraft, this.time, dt);
    } else if (this.mode === "replay") {
      this.replayClock = Math.min(this.replayClock + dt, this.replay.duration);
      this.poseReplay();
      this.replayEnded = this.replayClock >= this.replay.duration;
    } else {
      // Physics advances at 60 Hz; interpolate its poses for smooth rendering at any refresh rate.
      const alpha = this.mode === "playing" ? this.accumulator * 60 : 1;
      const position = this.renderPosition.lerpVectors(this.previousPosition, p.position, alpha);
      const quaternion = this.renderQuaternion.slerpQuaternions(this.previousQuaternion, p.quaternion, alpha);
      model.scale.setScalar(1);
      model.position.copy(position);
      model.position.add(
        new T.Vector3(0, -this.aircraft.bodyCompression(p.suspension, true), 0).applyQuaternion(quaternion),
      );
      this.aircraft.setSuspension(p.suspension);
      model.quaternion.copy(quaternion);
      model.visible = true;
      poseFlightCamera({
        camera: this.camera,
        intercept: !!this.intercept,
        aircraft: this.aircraft,
        physics: p,
        mode: this.cameraMode,
        playing: this.mode === "playing",
        position: this.aircraft.id === "tomcat" || this.aircraft.id === "tern" ? model.position : position,
        quaternion,
        orbit: this.orbit,
        dragging: this.input.dragging,
        reducedMotion: this.reducedMotion,
        zoom: this.keys.has("KeyZ"),
        time: this.time,
        dt,
      });
    }
    const effects = this.aircraft.effects;
    if (effects instanceof TernEffects) {
      const { x, z } = model.position;
      const overPavement = this.mode !== "menu" && effects.motion.gear > 0.99 && onPavement(x, z);
      effects.wheels.project(overPavement ? groundHeight(x, z) : undefined);
    }
    this.camera.near = this.cameraMode === "cockpit" && this.mode !== "replay" ? 0.025 : 0.2;
    this.camera.updateProjectionMatrix();
  }
  /** One fixed 60 Hz simulation step: physics, weapons, effects and mission rules. */
  private simulate() {
    const p = this.physics;
    this.previousPosition.copy(p.position);
    this.previousQuaternion.copy(p.quaternion);
    this.vfxVelocity.copy(p.velocity);
    const held = p.carrierLaunch === "held";
    const caught = p.recovery.caught;
    const rollRate = p.angularVelocity.z;
    if (this.intercept) {
      const pursuit = this.keys.has("Space") ? this.combat.operation?.selected?.position : undefined;
      this.intercept.step(p, STEP, this.controls(), pursuit, this.world.collisionObstacles);
    } else p.step(STEP, this.controls(), this.world.collisionObstacles);
    if (held && p.carrierLaunch === "stroke") this.audio.catapult();
    if (!caught && p.recovery.caught) this.audio.wireCatch();
    const combat = this.mission.id === "combat";
    if (this.aircraft.id === "f15c" || combat) {
      const allowed = !p.crashed && !document.querySelector('[role="dialog"]');
      const trigger = this.keys.has("KeyJ") || (combat && this.combat.gunPressed());
      const result = this.cannon.step(STEP, p,
        trigger && allowed && (!combat || this.combat.hasGun),
        combat ? this.combat.targets() : undefined, combat ? this.combat.gun : undefined,
        this.aircraft.bodyCompression(p.suspension, true));
      if (result.fired) this.audio.cannonBurst();
      if (combat && !(this.intercept && p.crashed))
        this.combat.step(STEP, p, this.keys, allowed, result.hits, p.grounded && !p.crashed, onPavement(p.position.x, p.position.z));
    }
    if (!p.crashed) this.aircraft.surfaces.apply(p.surfaces);
    // Felt load factor along the aircraft's up axis drives wing vapour and shake.
    this.vfxUp.set(0, 1, 0).applyQuaternion(p.quaternion);
    this.vfxVelocity.subVectors(p.velocity, this.vfxVelocity).multiplyScalar(60);
    this.vfxVelocity.y += 9.81;
    const load = this.vfxVelocity.dot(this.vfxUp) / 9.81;
    this.vfxLoad = p.grounded ? 1 : Math.abs(load);
    // Keep the signed load and touchdown impulse even when wing vapour is off.
    const outfit = currentOutfit();
    if (!this.reducedMotion && outfit.figure === "woman") {
      this.pilotMotion.harness = outfit.gear.harness;
      this.pilotMotion.step(STEP, load, (p.angularVelocity.z - rollRate) / STEP);
    } else this.pilotMotion.reset();
    this.vfx.step(STEP, this.vfxInput());
    this.updateMission(this.previousPosition);
  }
  /** Propeller, jet effects, cockpit screens and pilot pose for menu and live flight. */
  private animateAircraft(dt: number) {
    const p = this.physics;
    const menu = this.mode === "menu";
    if (menu && this.reducedMotion) this.aircraft.propellerMotion.reset();
    else
      this.aircraft.propellerMotion.update(
        {
          throttle: menu ? 0.45 : p.enginePower,
          airspeed: p.airspeed,
          damage: menu ? 0 : p.damage.propeller,
          engineOut: !menu && p.engineOut,
          crashed: !menu && p.crashed,
        },
        dt,
      );
    this.updateJet(dt);
    const fuelCapacity = p.design.massBudget
      .filter((part) => part.category === "fuel")
      .reduce((sum, part) => sum + part.mass, 0);
    const fuel = fuelCapacity ? p.fuelKg / fuelCapacity : null;
    const distance = this.camera.position.distanceTo(this.aircraft.group.position);
    this.aircraft.displays?.update(
      menu
        ? displayDemo(this.time)
        : {
            time: p.flightTime,
            mode: "flight",
            speed: p.airspeed,
            altitude: p.position.y,
            pitch: p.pitch,
            roll: p.roll,
            heading: -p.yaw,
            verticalSpeed: p.velocity.y,
            power: p.enginePower,
            fuel,
            x: p.position.x,
            z: p.position.z,
            engineOut: p.engineOut || p.crashed || p.fuelKg <= 0,
            stall: p.stall,
          },
      // Chase view sits behind the pilot; redraw quickly only when screens are readable.
      menu
        ? distance < 30
        : (this.cameraMode === "cockpit" && !this.aircraft.interior?.active) || distance < 10,
    );
    if (this.aircraft.interior?.active) this.aircraft.interior.update(this.cockpitState(fuel), dt);
    if (this.aircraft.pilot && !menu) {
      const tomcat = this.aircraft.effects instanceof TomcatEffects;
      const input = tomcat ? this.aircraft.surfaces.snapshot() : this.controls();
      this.aircraft.pilot.update({ pitch: input.pitch, roll: input.roll, yaw: input.yaw, power: tomcat ? p.throttle : p.enginePower });
    }
    if (!menu) this.aircraft.pilotSkeleton?.flex(pilotFlex(this.pilotMotion.offsets));
  }
  private updateAudio() {
    const sound = this.replaySample;
    const p = this.physics;
    const motion = this.aircraft.effects?.motion;
    this.audio.update(
      sound ? (sound.engineOut ? 0 : sound.throttle) : p.engineOut ? 0 : p.enginePower,
      sound?.speed ?? p.airspeed,
      this.mode === "playing" || this.mode === "replay",
      1,
      {
        burner: motion?.burner ?? 0,
        gunSpool: (motion?.gunSpeed ?? 0) / GUN_FULL_SPEED,
        inferGun: this.mode === "replay",
      },
    );
    this.audio.updateMusic({
      mode: this.mode,
      speed: sound?.speed ?? p.airspeed,
      grounded: sound ? sound.p.y < groundHeight(sound.p.x, sound.p.z) + 3 : p.grounded,
      night: sound?.night ?? this.night,
      warning: this.mode === "playing" && (p.stall || p.crashed || p.engineOut),
      visible: !document.hidden && !this.suspended,
    });
  }
  private tick = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    if (this.suspended) {
      this.last = now;
      return;
    }
    // The locker has its own live 3D view. Keep the last frame behind it
    // until the canvas is resized or the panel closes, leaving music running.
    if (this.pilotLockerOpen && this.backdropReady && (this.mode === "menu" || this.mode === "paused")) {
      this.last = now;
      this.updateAudio();
      return;
    }
    const elapsed = (now - (this.last || now)) / 1000;
    const dt = Math.min(elapsed, 0.05);
    this.last = now;
    this.fps = T.MathUtils.damp(this.fps, 1 / Math.max(0.001, elapsed), 2, dt);
    const active = this.mode === "playing" || this.mode === "menu" || this.mode === "replay";
    if (active && this.mode !== "replay" && !(this.mode === "menu" && this.reducedMotion)) this.time += dt;
    if (this.mode === "playing") {
      this.accumulator += dt;
      while (this.accumulator >= STEP) {
        this.simulate();
        this.accumulator -= STEP;
        if (this.mode !== "playing") {
          this.accumulator = 0;
          break;
        }
      }
    } else this.accumulator = 0;
    const menuScene = this.mode === "menu" ? this.menuScene : null;
    if (this.mode === "playing" || this.mode === "menu") {
      if (!menuScene) this.world.update(this.time, this.night, this.mode === "playing" ? this.physics.wind : undefined);
      this.animateAircraft(dt);
      if (this.mode === "playing") {
        this.recordReplay();
        if (this.physics.flightTime >= this.nextArchive) {
          this.nextArchive = this.physics.flightTime + 10;
          this.archiveQuietly();
        }
      }
    }
    this.aircraft.gear.rotation.z = 0;
    this.rings.show(this.ringIndex);
    if (active && this.mode !== "replay") this.debris.step(dt);
    if (this.mode !== "replay") this.renderVfx(this.physics.flightTime);
    this.cameraUpdate(this.mode === "replay" ? elapsed : dt);
    this.inspection?.update(this.aircraft, this.camera, this.physics, this.mode, this.cannon.simulation.ammunition, this.cannon.firing);
    const combat = this.mission.id === "combat";
    const readingPanel = this.aircraft.id === "tern" && this.cameraMode === "cockpit" && this.keys.has("KeyZ");
    this.cannon.render(
      (this.aircraft.id === "f15c" || (combat && this.combat.hasGun)) && this.mode === "playing",
      this.camera, this.aircraft.group, !this.landingPractice && !readingPanel, !combat && !this.landingPractice, this.cameraMode === "cockpit",
    );
    this.combat.render(
      combat && this.mode === "playing", this.cannon.simulation.ammunition, this.camera, this.physics,
      combat && this.mode !== "menu" && this.mode !== "replay", this.renderer.domElement.height, !readingPanel,
    );
    this.updateAudio();
    if (this.mode !== "replay") {
      const { position, quaternion } = this.aircraft.group;
      const flight = this.mode !== "menu" ? this.physics : undefined;
      this.world.updateCarrier(position, flight?.deckMotion, flight?.recovery.cable(position, quaternion));
    }
    if (menuScene) {
      this.updateDetail(menuScene.camera);
      menuScene.render(this.renderer, this.aircraft, { time: this.time, night: this.night });
    } else {
      this.world.focusSun(this.aircraft.group.position);
      this.updateDetail();
      this.renderer.render(this.scene, this.camera);
    }
    this.backdropReady = true;
    this.replayVideo.draw(this.renderer.domElement);
    if (this.mode === "replay" && this.replayEnded) {
      this.replayVideo.finish();
      this.stopReplay();
    }
    this.emitTime += dt;
    if (this.emitTime > 0.1) {
      this.emitTime = 0;
      this.emit();
    }
  };

  // ---- HUD and diagnostics --------------------------------------------------

  private emit() {
    const p = this.physics;
    const replay = this.replaySample;
    const motion = this.aircraft.effects?.motion;
    const taxi = replay ? undefined : p.carrierTaxi;
    this.camera.updateMatrixWorld();
    const approach = this.mode === "playing" ? approachGuidance(p, this.mission, this.ringIndex) : null;
    const hideRunway = this.ringIndex >= this.mission.rings.length && (p.grounded || approach?.flare);
    const target = taxi
      ? taxi.liningUp ? null : new T.Vector3(nimitz.x + catapult.x, nimitz.y, nimitz.z + catapult.z)
      : hideRunway ? null : routeTarget(this.mission, this.ringIndex);
    const op = this.combat.operation;
    this.onSnapshot({
      sortie: op && this.intercept ? sortieSnapshot(op, this.intercept, p, this.camera) : undefined,
      speed: p.airspeed * 1.94384,
      altitude: p.position.y * 3.28084,
      agl: (p.position.y - groundHeight(p.position.x, p.position.z)) * 3.28084,
      throttle: p.throttle * 100,
      health: p.crashed ? p.health : op?.hull ?? p.health,
      heading: ((((-p.yaw * 180) / Math.PI) % 360) + 360) % 360,
      verticalSpeed: p.verticalSpeed,
      ...navigationData(p),
      approach,
      fineControl: this.keys.has("KeyX"),
      flightPath: this.mode === "playing" && !p.grounded && !p.crashed &&
        (this.cameraMode === "chase" || this.cameraMode === "cockpit") && this.mission.id !== "combat"
        ? flightPathMarker(p.velocity, this.camera) : null,
      time: p.flightTime,
      ring: this.ringIndex,
      totalRings: this.mission.rings.length,
      objective: objectiveText({
        mode: this.mode,
        mission: this.mission,
        ringIndex: this.ringIndex,
        airborne: this.airborne,
        physics: p,
        hasGun: this.combat.hasGun,
        canRearm: this.combat.canRearm,
        landedAt: this.touchdown?.runway,
      }),
      hint: flightHint(p),
      engineOut: p.engineOut,
      stall: p.stall,
      crashed: p.crashed,
      grounded: p.grounded,
      carrierLaunch: p.carrierLaunch,
      carrierTaxi: taxi,
      onDeck: p.grounded && groundAt(p.position.x, p.position.z).runway === nimitz,
      gearPosition: replay ? (motion?.gear ?? replay.gearPosition ?? 1) : p.gearPosition,
      flapPosition: replay ? (motion?.flaps ?? replay.flapPosition ?? 0) : p.flapPosition,
      automaticConfiguration: replay?.automaticConfiguration ?? p.automaticConfiguration,
      slowingToLand: !replay && p.slowingToLand,
      speedBrake: replay ? 0 : p.airbrakePosition,
      tern: this.ternDisplay?.status,
      tomcat: this.aircraft.effects instanceof TomcatEffects ? {
        hook: p.recovery.extension >= 1 ? "down" : p.recovery.extension <= 0 ? "up" : p.recovery.down ? "lowering" : "raising",
        wire: p.recovery.caught ? p.recovery.wire!.index + 1 : undefined,
        stopped: p.recovery.stopped,
        sweep: 20 + 48 * this.aircraft.effects.motion.sweep,
        load: p.loadFactor,
        burner: this.aircraft.effects.motion.burner > 0.12,
      } : undefined,
      speedProtection: p.speedProtectionActive,
      elevatorTrim: replay?.elevatorTrim ?? p.elevatorTrim,
      damage: { ...p.damage },
      x: p.position.x,
      z: p.position.z,
      pitch: p.pitch,
      roll: p.roll,
      target: screenTarget(target, this.camera, p.position),
      camera: this.cameraMode,
      mode: this.mode,
      fps: this.fps,
      replayDuration: this.replay.duration,
      replayElapsed: this.replayClock,
      replayTrimmed: this.replay.trimmed,
      exportSupported: this.replayVideo.supported,
      replayExport: this.replayVideo.state,
      instruments: instrumentData(p, this.aircraft.propellerMotion.snapshot().rpm),
    });
  }
  getState() {
    return diagnostics({
      mode: this.mode,
      aircraft: this.aircraft,
      audio: this.audio,
      physics: this.physics,
      ringIndex: this.ringIndex,
      mission: this.mission,
      fps: this.fps,
      renderer: this.renderer,
      vfx: this.vfx,
    });
  }
  dispose() {
    this.disposed = true;
    this.replayVideo.reset();
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.resize);
    this.input.dispose();
    this.farParts?.dispose();
    this.menuScene?.dispose();
    this.aircraft.dispose();
    this.vfx.dispose();
    this.cannon.dispose();
    this.combat.dispose();
    this.archive.dispose();
    this.inspection?.dispose();
    this.world.dispose();
    this.renderer.dispose();
    this.audio.dispose();
    this.library?.close();
    this.renderer.domElement.remove();
  }
}
