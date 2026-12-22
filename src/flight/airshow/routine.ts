import { MathUtils } from "three";
import { readControls } from "../game-input";
import { formations } from "../../../scripts/tern-debut/follow";
import passes from "../../../scripts/tern-debut/passes.json";

const { clamp, damp, smootherstep: ease, degToRad: rad } = MathUtils;
export const acts = [
  "Runway",
  "Cloud break",
  "The needles",
  "Vertical spiral",
  "Kite display",
  "Totality",
] as const;
export const views = ["Chase", "Cockpit", "Wing", "Director"] as const;
export const gates = [
  { x: 4, y: 8, z: -220 },
  { x: -8, y: 11, z: 15 },
  { x: 9, y: 17, z: 222 },
  { x: -7, y: 15, z: 434 },
  { x: 0, y: 16, z: 674 },
  { x: -6, y: 34, z: 963 },
];
export const passEnd = [31.5, 35.75, 40, 44.5];
export const angle = (x: number) =>
  MathUtils.euclideanModulo(x + 180, 360) - 180;
export type AirshowCue = "chime" | "pass" | "impact" | "miss";
export type PlayState = "flying" | "paused" | "missed" | "finished";
export type ShowView = (typeof views)[number];
type Move = "roll" | "climb" | "level" | null;

// The exhibition uses the film's +Z forward frame. The aircraft stays at the
// render origin and the course moves by the negative of the pilot's position.
export class Routine {
  readonly keys = new Set<string>();
  readonly awards = new Set<string>();
  stick = { pitch: 0, roll: 0, yaw: 0 };
  state: PlayState = "flying";
  act = 0;
  phase = 0;
  time = 0;
  elapsed = 0;
  local = 0;
  x = 0;
  y = 0;
  z = 0;
  pitch = 0;
  bank = 0;
  heading = 0;
  speed = 0;
  throttle = 0;
  gear = 1;
  gearDown = true;
  canopy = 0;
  view: ShowView = "Chase";
  instruments = false;
  gate = 0;
  skim = 0;
  assist = false;
  move: Move = null;
  private initialBank = 0;
  private initialPitch = 0;
  private moveTime = 0;
  private lastGate = 0;
  private savedAwards: string[] = [];
  smoke = false;
  formation = 0;
  wave = 0;
  passTime: number | null = null;
  sequence = false;
  hits = 0;
  reason = "";
  revision = 0;
  constructor(readonly cue: (name: AirshowCue) => void = () => {}) {
    this.begin(0);
  }
  get score() {
    return this.awards.size * 100;
  }
  get cleared() {
    return this.awards.has("Arch");
  }
  get action() {
    switch (this.act) {
      case 0:
        return [
          "Close canopy",
          "Full power",
          this.speed >= 52
            ? "Lift off"
            : this.throttle < 0.65
              ? "Full power"
              : "Accelerating",
          "Gear up",
          "Climbing",
        ][this.phase];
      case 1:
        return this.phase ? "Into the clouds" : "Barrel roll";
      case 2:
        return this.assist ? "Take control" : "Line assist";
      case 3:
        return this.phase === 0
          ? "Climb & roll"
          : this.phase === 1
            ? "Roll upright"
            : "Into the clear";
      case 4:
        return this.passTime !== null
          ? "Following"
          : this.wave === 4
            ? "Join formation"
            : "Single pass";
      default:
        return [
          "Call wingman",
          "Join flight",
          "Smoke on",
          "Three-way split",
          "Breaking away",
        ][this.phase];
    }
  }
  get hint() {
    switch (this.act) {
      case 0:
        return [
          "Close the canopy to begin",
          "Advance the throttle for departure",
          this.speed < 52
            ? "Build speed to 101 kt"
            : "Pull up with S or tap Lift off",
          "Retract the landing gear with G",
          "Keep climbing past 50 m",
        ][this.phase];
      case 1:
        return this.phase
          ? "Cloud break complete"
          : "Roll all the way around with A or D, or tap Barrel roll";
      case 2:
        return this.gate < 2
          ? "Skim below 10 m for the spray bonus"
          : this.gate <= 4
            ? "Thread the arch below 30 m"
            : "Climb past the lighthouse";
      case 3:
        return this.phase === 0
          ? "Pull up and roll into an inverted hold"
          : this.phase === 1
            ? "Hold inverted, then roll back to level"
            : "Return to level flight";
      case 4:
        return this.passTime !== null
          ? "Tracking the display pass"
          : this.wave === 4
            ? "Clear sky · call the wingmen"
            : "L for a single pass · V for the full sequence";
      default:
        return [
          "Signal the inverted mirror pass",
          "Fly beside the inverted wingman",
          "Bring in the second wingman and light the smoke",
          "Split beneath the eclipse",
          "Hold the climb as the wingmen peel away",
        ][this.phase];
    }
  }
  get ready() {
    if (this.move || this.state !== "flying") return false;
    if (this.act === 0)
      return (
        this.phase === 0 ||
        (this.phase === 1 && this.canopy >= 1) ||
        (this.phase === 2 && (this.speed >= 52 || this.throttle < 0.65)) ||
        this.phase === 3
      );
    if (this.act === 1) return !this.phase;
    if (this.act === 3) return this.phase < 2;
    if (this.act === 4) return this.passTime === null;
    if (this.act === 5)
      return (
        this.phase === 0 ||
        (this.phase === 1 && this.formation >= 2.2) ||
        (this.phase === 2 && this.formation >= 8.35) ||
        (this.phase === 3 && this.formation >= 12)
      );
    return true;
  }
  release() {
    this.keys.clear();
    this.stick = { pitch: 0, roll: 0, yaw: 0 };
  }
  pause() {
    if (this.state === "flying") {
      this.state = "paused";
      this.release();
    }
  }
  resume() {
    if (this.state === "paused") this.state = "flying";
  }
  private award(name: string) {
    if (this.awards.has(name)) return;
    this.awards.add(name);
    this.cue("chime");
  }
  private nextPhase(n: number) {
    this.phase = n;
    this.local = 0;
  }
  begin(act: number, practice = false) {
    if (!Number.isInteger(act) || act < 0 || act >= acts.length) return;
    if (practice || act === 0) {
      this.awards.clear();
      this.time = 0;
    }
    this.savedAwards = [...this.awards];
    this.release();
    this.instruments = false;
    this.revision++;
    this.state = "flying";
    this.act = act;
    this.elapsed = 0;
    this.nextPhase(0);
    this.x = this.bank = this.heading = this.pitch = 0;
    this.skim = this.gate = this.lastGate = 0;
    this.z = act === 2 ? -460 : 0;
    this.y = [2.444, 840, 13, 78, 710, 860][act];
    this.speed = [0, 114, 58, 103, 116, 92][act];
    this.throttle = act === 0 ? 0 : act === 2 ? 0.53 : 0.79;
    this.gear = act === 0 ? 1 : 0;
    this.gearDown = act === 0;
    this.canopy = act === 0 ? 0 : 1;
    this.view = act === 0 || act === 5 ? "Director" : "Chase";
    this.move = null;
    this.assist = false;
    this.smoke = false;
    this.formation = 0;
    this.wave = this.hits = 0;
    this.sequence = false;
    this.passTime = null;
    this.reason = "";
  }
  retry() {
    const awards = this.savedAwards;
    this.awards.clear();
    for (const item of awards) this.awards.add(item);
    this.begin(this.act);
  }
  miss(reason: string) {
    if (this.state !== "flying") return;
    this.reason = reason;
    this.state = "missed";
    this.release();
    this.cue("miss");
  }
  private trick(type: Move) {
    this.move = type;
    this.moveTime = 0;
    this.initialBank = angle(this.bank);
    this.initialPitch = this.pitch;
  }
  command(code: string) {
    if (code === "Escape" || code === "KeyP") {
      if (this.state === "paused") this.resume();
      else this.pause();
      return;
    }
    if (code === "KeyR") {
      this.retry();
      return;
    }
    if (this.state !== "flying") return;
    if (code === "KeyZ" && this.passTime === null) {
      this.view = "Cockpit";
      this.instruments = !this.instruments;
      return;
    }
    if (code === "KeyC" && this.passTime === null) {
      this.instruments = false;
      this.view = views[(views.indexOf(this.view) + 1) % views.length];
      return;
    }
    if (
      this.act === 0 &&
      this.phase === 2 &&
      (code === "KeyS" || code === "ArrowDown")
    ) {
      if (this.speed >= 52) this.command("Space");
      return;
    }
    if (code === "KeyG" && (this.act !== 0 || this.phase >= 3)) {
      this.gearDown = !this.gearDown;
      if (this.act === 0) this.nextPhase(this.gearDown ? 3 : 4);
      return;
    }
    if (code === "KeyT" && this.act > 0) {
      this.smoke = !this.smoke;
      if (
        this.act === 5 &&
        this.phase === 2 &&
        this.formation >= 8.35 &&
        this.smoke
      )
        this.nextPhase(3);
      return;
    }
    if (code === "KeyV" && this.act === 4 && this.wave < 4) {
      this.sequence = true;
      if (this.passTime === null) this.startPass();
      return;
    }
    if (
      !(
        code === "Space" ||
        (code === "KeyL" && this.act === 4 && this.wave < 4)
      ) ||
      !this.ready
    )
      return;
    switch (this.act) {
      case 0:
        if (this.phase === 0) {
          this.nextPhase(1);
          return;
        }
        if (this.phase === 1) {
          this.throttle = 1;
          this.nextPhase(2);
          return;
        }
        if (this.phase === 2) {
          if (this.speed < 52) {
            this.throttle = 1;
            return;
          }
          this.pitch = 10;
          this.view = "Chase";
          this.nextPhase(3);
          return;
        }
        this.command("KeyG");
        break;
      case 1:
        this.trick("roll");
        break;
      case 2:
        this.assist = !this.assist;
        break;
      case 3:
        this.trick(this.phase === 0 ? "climb" : "level");
        break;
      case 4:
        if (this.wave < 4) this.startPass();
        else this.begin(5);
        break;
      case 5:
        if (this.phase === 1) this.award("Mirror");
        if (this.phase === 2) this.smoke = true;
        if (this.phase === 3) {
          this.formation = 14;
          this.view = "Director";
          this.award("Eclipse");
          this.trick("roll");
        }
        this.nextPhase(this.phase + 1);
        break;
    }
  }
  private startPass() {
    this.passTime = passes[this.wave].release / 24;
    this.cue("pass");
  }
  private display(dt: number) {
    if (this.passTime === null) return;
    const start = this.passTime;
    this.passTime += dt;
    const contact = passes[this.wave].contact / 24;
    if (start < contact && this.passTime >= contact) {
      this.cue("impact");
    }
    for (const { beat } of formations[this.wave]) {
      if (start < beat && this.passTime >= beat) this.hits++;
    }
    if (this.passTime >= passEnd[this.wave]) {
      this.award("Kites " + this.wave);
      this.wave++;
      this.passTime = null;
      if (this.wave === 4) this.sequence = false;
      else if (this.sequence) this.startPass();
    }
  }
  private maneuver(dt: number) {
    this.moveTime += dt;
    const u =
      this.moveTime /
      (this.move === "climb"
        ? 5.4
        : this.move === "level"
          ? 2.25
          : this.act === 5
            ? 6
            : 3.15);
    const target =
      this.move === "climb"
        ? 540
        : this.move === "roll"
          ? 360
          : Math.round(this.initialBank / 360) * 360;
    this.bank = MathUtils.lerp(this.initialBank, target, ease(u, 0, 1));
    this.pitch =
      this.initialPitch * (1 - ease(u, 0, 0.34)) +
      (this.move === "climb"
        ? 81 * ease(u, 0, 0.53) * (1 - ease(u, 0.63, 1))
        : this.act === 5
          ? 28 * ease(u, 0, 0.74)
          : 9 * Math.sin(Math.min(1, u) * Math.PI));
    if (u < 1) return;
    if (this.act === 3) {
      if (this.move === "climb") {
        this.view = "Cockpit";
        this.award("Spiral");
        this.nextPhase(1);
      } else {
        this.award("Inverted");
        this.nextPhase(2);
      }
    }
    if (this.act === 1) {
      this.award("Cloud roll");
      this.nextPhase(1);
    }
    this.move = null;
    this.bank = angle(this.bank);
  }
  private coast(dt: number, roll: number, pitch: number, yaw: number) {
    if (roll || pitch || yaw) this.assist = false;
    const goal = gates[Math.min(this.gate, gates.length - 1)];
    const bank = this.assist
      ? clamp((this.x - goal.x) * 4, -43, 43)
      : roll * 65;
    const rise = this.assist
      ? clamp((goal.y - this.y) * 2, -11, 17)
      : pitch * 24;
    this.bank = damp(this.bank, bank, 4.6, dt);
    this.pitch = damp(this.pitch, rise, 5.6, dt);
    this.heading = damp(
      this.heading,
      -26 * Math.sin(rad(this.bank)) - yaw * 13,
      4.8,
      dt,
    );
  }
  private route(dt: number) {
    if (this.y < 1.45 + Math.abs(Math.sin(rad(this.bank))) * 5.9) {
      this.miss("Touched the water");
      return;
    }
    if (Math.abs(this.x) > 85 || this.y > 105) {
      this.miss("Outside the coastal course");
      return;
    }
    if (this.y < 10) {
      this.skim += dt;
      if (this.skim >= 1.25) this.award("Spray");
    }
    const goal = gates[this.gate];
    if (goal && this.z >= goal.z) {
      const error = Math.hypot(this.x - goal.x, this.y - goal.y);
      if (this.gate === 4) {
        if (Math.abs(this.x) > 17 || this.y > 30) {
          this.miss("Missed the arch");
          return;
        }
        this.award("Arch");
      }
      if (error < 9.8) {
        this.award("Gate " + this.gate);
        this.lastGate++;
      }
      this.gate++;
    }
    if (this.z >= 1050) {
      this.award("Beacon");
      this.begin(3);
    }
  }
  get gatesHit() {
    return this.lastGate;
  }
  step(dt: number) {
    if (this.state !== "flying") return;
    this.time += dt;
    this.elapsed += dt;
    this.local += dt;
    const input = readControls(this.keys, this.stick);
    const pitch = clamp(input.pitch, -1, 1),
      roll = clamp(input.roll, -1, 1),
      yaw = clamp(input.yaw, -1, 1);
    if (this.act === 0 && this.phase === 1) {
      this.canopy = Math.min(1, this.canopy + dt * 0.62);
      if (this.canopy >= 1 && input.throttle > 0) this.nextPhase(2);
    }
    if (this.act !== 0 || this.phase >= 2)
      this.throttle = clamp(this.throttle + input.throttle * dt * 0.42, 0, 1);
    const moving = this.act !== 0 || this.phase >= 2;
    const cruise =
      this.act === 2 ? 37 + this.throttle * 40 : 52 + this.throttle * 68;
    this.speed = damp(
      this.speed,
      moving
        ? this.act === 0 && this.phase < 3
          ? this.throttle * 82
          : cruise
        : 0,
      this.act === 0 ? 0.38 : 0.64,
      dt,
    );
    this.gear = clamp(this.gear + ((this.gearDown ? 1 : -1) * dt) / 3.2, 0, 1);
    if (this.act === 0) {
      if (this.phase === 2 && this.speed >= 52 && pitch > 0)
        this.command("Space");
      if (this.phase >= 3) {
        this.pitch = damp(this.pitch, 8 + pitch * 13, 3, dt);
        this.bank = damp(this.bank, roll * 30, 3, dt);
      }
    } else if (this.act === 2) this.coast(dt, roll, pitch, yaw);
    else if (this.move) this.maneuver(dt);
    else {
      // Outside the low-level course, roll is unrestricted. Hands off holds inverted flight.
      this.bank += roll * dt * 140;
      if (!roll)
        this.bank = damp(this.bank, Math.round(this.bank / 180) * 180, 3.6, dt);
      this.pitch = damp(
        this.pitch,
        pitch * (this.act === 3 ? 84 : 47),
        3.2,
        dt,
      );
      this.heading = damp(
        this.heading,
        -Math.sin(rad(this.bank)) * 15 - yaw * 19,
        3,
        dt,
      );
    }
    const v = this.speed * dt;
    this.x += Math.sin(rad(this.heading)) * Math.cos(rad(this.pitch)) * v;
    this.z += Math.cos(rad(this.heading)) * Math.cos(rad(this.pitch)) * v;
    this.y += v * Math.sin(rad(this.pitch));
    if (this.act === 0) {
      this.y = Math.max(this.y, 2.444);
      if (this.phase === 4 && this.y >= 50 && this.gear === 0) this.begin(1);
    } else if (this.act === 2) this.route(dt);
    else {
      this.y = Math.max(this.y, 30);
      if (this.act === 1) {
        if (this.phase === 0 && !this.move && Math.abs(this.bank) >= 350) {
          this.nextPhase(1);
          this.award("Cloud roll");
        }
        if (this.phase === 1 && this.local > 2) this.begin(2);
      } else if (this.act === 3) {
        if (
          this.phase === 0 &&
          !this.move &&
          this.y > 180 &&
          Math.abs(angle(this.bank)) > 160
        ) {
          this.nextPhase(1);
          this.award("Spiral");
        }
        if (this.phase === 1 && !this.move && Math.abs(angle(this.bank)) < 15) {
          this.nextPhase(2);
          this.award("Inverted");
        }
        if (this.phase === 2 && this.local > 1.6) this.begin(4);
      } else if (this.act === 4) this.display(dt);
      else if (this.act === 5 && this.phase) {
        const end = [0, 3.05, 8.7, 13.8, 20][this.phase];
        this.formation = Math.min(end, this.formation + dt);
        if (this.phase === 2 && this.formation >= 8.35 && this.smoke)
          this.nextPhase(3);
        if (this.phase === 4 && this.formation >= 20) {
          this.award("Split");
          this.state = "finished";
          this.release();
        }
      }
    }
  }
}
