import { MathUtils } from "three";
import { poseMorphs, type PoseMorph } from "./pilot-skeleton";

/** Left and right bust, then left and right seat. Same order as the four pose targets. */
export type PilotOffsets = [number, number, number, number];
type Lift = Partial<Record<PoseMorph, number>>;
const zero = (): PilotOffsets => [0, 0, 0, 0];

/** Offsets are relative to the authored pose. The seat cushion limits downward travel. */
export function pilotFlex(offsets: PilotOffsets, base: Lift = {}) {
  return {
    bustLift_L: (base.bustLift_L ?? 0) + offsets[0],
    bustLift_R: (base.bustLift_R ?? 0) + offsets[1],
    seatLift_L: (base.seatLift_L ?? 0) + offsets[2],
    seatLift_R: (base.seatLift_R ?? 0) + offsets[3],
  };
}

/** Exact underdamped spring step for a constant load, in seconds and morph units.
 * The locker room uses display time. Flight always steps at the physics rate. */
export class PilotMotion {
  readonly offsets = zero();
  private readonly velocity = zero();
  harness = false;

  /** The webbing limits secondary motion without changing the authored pose. */
  private get travel() {
    return this.harness ? 0.35 : 1;
  }

  reset() {
    this.offsets.fill(0);
    this.velocity.fill(0);
  }

  private impulse(i: number, kick: number) {
    const limit = 22 * this.travel;
    this.velocity[i] = MathUtils.clamp(this.velocity[i] + this.travel * kick, -limit, limit);
  }

  /** Keep the previous contour for an instant when a limb changes pose. */
  changePose(before: Lift, after: Lift, rise: number) {
    const limit = 0.85 * this.travel;
    for (const [i, key] of poseMorphs.entries()) {
      const lag = (before[key] ?? 0) - (after[key] ?? 0);
      this.offsets[i] = MathUtils.clamp(this.offsets[i] + this.travel * lag, -limit, limit);
      this.impulse(i, -rise * (i < 2 ? 12 : 18));
    }
  }

  /** A turn loads the two sides in opposite directions. */
  turn(radians: number) {
    const kick = MathUtils.clamp(radians * 22, -10, 10);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      this.impulse(i, side * kick * (i < 2 ? 1 : -0.8));
    }
  }

  /** Signed up-axis load in g and roll acceleration in rad/s². Omit load when standing. */
  step(dt: number, load?: number, roll = 0) {
    if (!Number.isFinite(dt) || dt <= 0) return false;
    const seated = load !== undefined;
    const vertical = load !== undefined && Number.isFinite(load) ? 1 - load : 0;
    const lateral = Number.isFinite(roll) ? roll * 0.085 / 9.81 : 0;
    let moving = false;
    for (let i = 0; i < 4; i++) {
      const bust = i < 2, limit = this.travel * (seated ? (bust ? 0.58 : 0.10) : 0.9);
      const forcing = vertical + (i % 2 ? -lateral : lateral);
      const target = MathUtils.clamp(this.travel * forcing * (bust ? 0.28 : 0.055), -limit, limit);
      const decay = (bust ? 6.8 : seated ? 11 : 5.8) * (this.harness ? 1.7 : 1);
      const frequency = bust ? 21 : seated ? 26 : 17;
      const x = this.offsets[i] - target, v = this.velocity[i];
      const fade = Math.exp(-decay * dt), c = Math.cos(frequency * dt), s = Math.sin(frequency * dt) / frequency;
      const next = target + fade * (x * c + (v + decay * x) * s);
      const speed = fade * (v * c - (decay * v + (frequency ** 2 + decay ** 2) * x) * s);
      this.offsets[i] = MathUtils.clamp(next, -limit, limit);
      this.velocity[i] = Math.abs(next) > limit ? 0 : speed;
      if (Math.abs(this.offsets[i] - target) < 0.001 && Math.abs(this.velocity[i]) < 0.02) {
        this.offsets[i] = target;
        this.velocity[i] = 0;
      } else moving = true;
    }
    return moving;
  }
}

/** Interpolating recorded offsets makes paused frames and backwards seeks deterministic. */
export function samplePilotMotion(a: PilotOffsets | undefined, b: PilotOffsets | undefined, t: number) {
  const result = zero();
  for (let i = 0; i < 4; i++) result[i] = MathUtils.lerp(a?.[i] ?? 0, b?.[i] ?? 0, t);
  return pilotFlex(result);
}
