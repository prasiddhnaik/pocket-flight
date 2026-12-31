import { type Camera, Object3D, Vector3 } from "three";
import { CannonFlash } from "../cannon-flash";
import { combatAircraft } from "../../aircraft/weapons/combat-loadouts";
import type { AircraftId } from "../../aircraft/aircraft";
import type { FinchVariant } from "../../aircraft/finch/attack";
import { aircraftChoice, choiceName } from "../../app/flight-ui";
import { CombatSimulation, moveOrbit, type Ordnance } from "./simulation";
import { rangeTargets } from "./range";
import { interceptors } from "./stormwatch";
import { stores } from "./loadout";
import { CombatVisuals, type Blast } from "./visuals";
import type { BlastSurface } from "./explosions";

// What the sandbox adds to a replay frame. Plain numbers and strings, so it saves
// with the frame. Each frame holds full state, so any moment can be shown alone.
export type CombatFrame = {
  /** Drone circuit clock. */
  clock: number;
  /** Dummies that are down at this moment. */
  down: string[];
  /** Rounds left on each station. */
  stores: number[];
  /** Rounds in flight: id, body (see BODIES), position, velocity, optional unlit flag and signed Jolt puff. */
  rounds: number[][];
  /** Stormwatch slots: position, velocity and bank. Old tapes use range orbits. */
  tracks?: number[][];
  /** Blasts since the previous frame: position, surface, size. */
  blasts: number[][];
  /** Visual variation for a burst since the last frame. Absent on old tapes. */
  flash?: number;
};
type TapeFrame = { t: number; combat?: CombatFrame };

const SURFACES: BlastSurface[] = ["ground", "water", "air"];
// Position is the saved code, so only add to the end.
const BODIES = ["rocket", "air-to-air", "rime-2", "halcyon", "jolt"];
const metres = (n: number) => Math.round(n * 100) / 100;
// Smoke from anything older than this has already cleared.
const SETTLE = 6;
const STEP = 1 / 15;
// A longer jump is a seek, so the effects are rebuilt instead of played through.
const LONGEST_STEP = 0.5;

export function encodeBlast({ point, surface, size }: Blast) {
  return [metres(point.x), metres(point.y), metres(point.z), SURFACES.indexOf(surface), size];
}
const decodeBlast = ([x, y, z, surface, size]: number[]): Blast => ({
  point: new Vector3(x, y, z),
  surface: SURFACES[surface] ?? "ground",
  size,
});

export function captureCombat(simulation: CombatSimulation, blasts: number[][], stormwatch = false): CombatFrame {
  return {
    ...(stormwatch && { tracks: simulation.targets.map(t =>
      [...t.position.toArray(), ...t.velocity!.toArray(), t.bank ?? 0].map(metres)) }),
    clock: metres(simulation.clock),
    down: simulation.targets.filter((target) => target.health <= 0).map((target) => target.id),
    stores: simulation.stations.map((station) => station.remaining),
    rounds: simulation.visibleRounds.map((round) => [
      round.id,
      round.kind === "rocket" ? 0 : Math.max(1, BODIES.indexOf(round.store ?? "")),
      metres(round.position.x), metres(round.position.y), metres(round.position.z),
      metres(round.velocity.x), metres(round.velocity.y), metres(round.velocity.z),
      ...(round.pulse ? [0, round.pulse] : round.coasting ? [1] : []),
    ]),
    blasts,
  };
}

/** Which model a recording flew. Only the A-2 could enter the sandbox as a Finch,
 * so sandbox recordings made before the variant was saved are A-2s too. */
export function replayVariant(replay: { aircraft: string; mission: string; variant?: FinchVariant }): FinchVariant {
  return replay.variant ?? (replay.aircraft === "finch" && replay.mission === "combat" ? "attack" : "trainer");
}

/** Plays a recording's dummies, rounds and blasts back at any time, forward or scrubbed. */
export class ReplayCombat {
  readonly visuals: CombatVisuals;
  private readonly simulation: CombatSimulation;
  private last: number | null = null;
  private readonly anchor?: Object3D;
  private flash?: CannonFlash;
  private readonly position = new Vector3();
  private readonly direction = new Vector3();
  private readonly velocity = new Vector3();
  private readonly still = new Vector3();
  constructor(
    id: string,
    aircraft: Object3D,
    height: (x: number, z: number) => number,
    water: (x: number, z: number) => boolean,
    private readonly onBlast?: (point: Vector3) => void,
    stormwatch = false,
  ) {
    const configuration = combatAircraft(id, aircraft);
    if (!configuration) throw new Error(`${id} has no combat configuration.`);
    this.simulation = new CombatSimulation(configuration.hardpoints, configuration.loadout,
      stormwatch ? interceptors() : rangeTargets(height));
    this.visuals = new CombatVisuals(this.simulation, aircraft, water, configuration.keepStores);
    if (id === "tomcat") this.anchor = aircraft.getObjectByName("TomcatCannon");
  }
  private frameAt(frames: readonly TapeFrame[], time: number) {
    let lo = 0,
      hi = frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (frames[mid].t <= time) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  private apply(frame: TapeFrame, time: number) {
    const tape = frame.combat;
    const since = time - frame.t;
    const clock = (tape?.clock ?? frame.t) + since;
    for (const [index, target] of this.simulation.targets.entries()) {
      const track = tape?.tracks?.[index];
      if (track && target.velocity) {
        target.velocity.fromArray(track, 3);
        target.position.fromArray(track).addScaledVector(target.velocity, since);
        target.bank = track[6];
      } else moveOrbit(target, clock);
      target.health = tape?.down.includes(target.id) ? 0 : (target.maxHealth ?? 3);
    }
    this.simulation.stations.forEach((station, i) => {
      station.remaining = tape?.stores[i] ?? stores[station.store].rounds;
    });
    this.simulation.projectiles = (tape?.rounds ?? []).map((round): Ordnance => {
      const velocity = new Vector3(round[5], round[6], round[7]);
      return {
        id: round[0],
        kind: round[1] === 0 ? "rocket" : "missile",
        store: BODIES[round[1]],
        coasting: round[8] === 1,
        pulse: round[9],
        position: new Vector3(round[2], round[3], round[4]).addScaledVector(velocity, since),
        velocity,
        age: 0,
        target: null,
        damage: 0,
        lifetime: 0,
      };
    });
  }
  private advance(frames: readonly TapeFrame[], from: number, to: number, viewScale: number, audible: boolean) {
    const index = this.frameAt(frames, to);
    for (let i = index; i >= 0 && frames[i].t > from; i--)
      for (const encoded of frames[i].combat?.blasts ?? []) {
        const blast = decodeBlast(encoded);
        this.visuals.explode(blast);
        if (audible) this.onBlast?.(blast.point);
      }
    this.apply(frames[index], to);
    this.visuals.update(to - from, [], viewScale);
  }
  /** Rebuilds what a viewer would see at `time`: old scorch marks, then recent smoke. */
  private seek(frames: readonly TapeFrame[], time: number, viewScale: number) {
    this.visuals.clearEffects();
    const start = Math.max(frames[0].t, time - SETTLE);
    for (const frame of frames) {
      if (frame.t > start) break;
      for (const encoded of frame.combat?.blasts ?? []) {
        const blast = decodeBlast(encoded);
        if (blast.surface === "ground") this.visuals.scorch(blast);
      }
    }
    for (let t = start; t < time; t += STEP)
      this.advance(frames, t, Math.min(t + STEP, time), viewScale, false);
    this.advance(frames, time, time, viewScale, false);
  }
  pose(frames: readonly TapeFrame[], time: number, viewScale: number, audible = false, camera?: Camera) {
    if (!frames.length) return;
    const step = this.last === null ? Infinity : time - this.last;
    if (step >= 0 && step < LONGEST_STEP) this.advance(frames, this.last!, time, viewScale, audible);
    else this.seek(frames, time, viewScale);
    if (this.anchor && camera) {
      const index = this.frameAt(frames, time);
      const frame = frames[index], next = frames[index + 1];
      // Slow recordings can have gaps longer than a nominal sample. Bridge
      // consecutive lit frames, but leave single taps brief and old tapes dark.
      const continuous = next?.combat?.flash && next.t - frame.t < LONGEST_STEP;
      const pulse = continuous || time - frame.t < STEP + 1e-6 ? frame.combat?.flash ?? 0 : 0;
      this.poseFlash(camera, this.anchor, pulse, step);
    }
    this.last = time;
  }
  private poseFlash(camera: Camera, anchor: Object3D, seed: number, step: number) {
    if (!seed && !this.flash) return;
    const seek = !this.flash || step < 0 || step >= LONGEST_STEP;
    if (!this.flash) {
      this.flash = new CannonFlash();
      this.flash.reset(true);
      this.visuals.group.add(this.flash.group);
    } else if (seek) this.flash.reset(true);
    // A scrub starts a new trail. Never stretch smoke across a camera cut.
    this.velocity.copy(this.position);
    anchor.getWorldPosition(this.position);
    anchor.getWorldDirection(this.direction).negate();
    const dt = seek ? 1 / 60 : step;
    if (!seek && dt > 0) this.velocity.subVectors(this.position, this.velocity).divideScalar(dt);
    else this.velocity.setScalar(0);
    this.flash.step(dt, seed ? dt * 60 : 0, seed, this.position, this.direction, this.velocity, this.still);
    this.flash.render(camera, this.position, this.direction);
  }
  dispose() {
    this.flash?.group.removeFromParent();
    this.flash?.dispose();
    this.visuals.dispose();
  }
}

export function replayAircraftName(replay: { aircraft: AircraftId; mission: string; variant?: FinchVariant }) {
  return choiceName(aircraftChoice(replay.aircraft, replayVariant(replay)));
}
