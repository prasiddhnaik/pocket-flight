import { MathUtils, Quaternion, Vector3 } from "three";
import {
  deckWires,
  landingCos,
  landingSin,
  nimitz,
  onDeck,
  wireHeight,
  type WirePose,
} from "../world/nimitz-layout";
import { groundHeight } from "../world/terrain";
import type { FlightPhysics } from "./physics";

// Measured on the Tomcat mesh. +Z is aft, +X rotation swings the shoe down.
const pin = new Vector3(0, -0.641, 4.725);
const shoe = new Vector3(0, -1, 7.29).sub(pin);
const hinge = new Vector3(1, 0, 0);
const fullTravel = 0.74;
const { clamp, lerp, smoothstep } = MathUtils;

export function hookTip(
  position: Vector3,
  orientation: Quaternion,
  angle: number,
  compression = 0,
  out = new Vector3(),
) {
  out.copy(shoe).applyAxisAngle(hinge, angle).add(pin);
  out.y -= clamp(compression, 0, 0.155);
  return out.applyQuaternion(orientation).add(position);
}

// Sweep the shoe across the actual segments, testing height at the crossing
// instead of relying on a particular frame to coincide with a narrow wire.
export function crossedWire(a: Vector3, b: Vector3) {
  const advance = (a.x - b.x) * landingSin + (a.z - b.z) * landingCos;
  if (advance <= 0) return -1;
  return deckWires.findIndex(({ center }) => {
    const dx = a.x - nimitz.x - center.x,
      dz = a.z - nimitz.z - center.z;
    const t = (dx * landingSin + dz * landingCos) / advance;
    if (t < 0 || t > 1) return false;
    const across = (dx + (b.x - a.x) * t) * landingCos - (dz + (b.z - a.z) * t) * landingSin;
    const h = lerp(a.y, b.y, t) - nimitz.y;
    return Math.abs(across) <= 11.5 && h >= -0.06 && h <= wireHeight + 0.065;
  });
}

export class CarrierRecovery {
  down = false;
  extension = 0;
  angle = 0;
  wire?: WirePose;
  private returnTime?: number;
  private payoutTime = 0;
  private liftFrom = fullTravel;
  get jolt() {
    if (!this.caught) return 0;
    return smoothstep(this.payoutTime, 0, 0.13) * (1 - smoothstep(this.payoutTime, 0.16, 0.76));
  }
  private deceleration = 0;
  private previous = new Vector3();
  private tip = new Vector3();
  stopped = false;
  missed = false;

  get caught() {
    return this.wire !== undefined && this.returnTime === undefined;
  }

  toggle() {
    if (this.caught && !this.stopped) return false;
    if (this.caught) {
      this.returnTime = 0;
      this.stopped = false;
    }
    // Start the retraction from the compressed angle, so the shoe lifts
    // clear of the cable before the two spans run back to their guides.
    if (this.down) this.liftFrom = this.extension === 1 ? this.angle : fullTravel;
    this.down = !this.down;
    return true;
  }

  private pose(p: FlightPhysics, out: Vector3) {
    const at = (angle: number) => hookTip(p.position, p.quaternion, angle, p.suspension, out);
    this.angle = (this.down ? fullTravel : this.liftFrom) * smoothstep(this.extension, 0, 1);
    at(this.angle);
    if (!this.angle || out.y > p.position.y) return;
    const floor = groundHeight(out.x, out.z) + 0.012;
    if (out.y >= floor) return;
    // Let the spring-loaded arm ride up over the deck as the struts compress.
    let low = 0,
      high = this.angle;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2;
      if (at(mid).y < floor) high = mid;
      else low = mid;
    }
    this.angle = low;
    at(low);
  }

  beforeStep(p: FlightPhysics, dt: number) {
    if (this.returnTime !== undefined) {
      this.returnTime += dt;
      if (this.returnTime >= 1.55) {
        this.returnTime = undefined;
        this.wire = undefined;
      }
    }
    this.pose(p, this.previous);
    this.extension = clamp(this.extension + (this.down ? dt / 1.1 : -dt / 1.45), 0, 1);
  }

  afterStep(p: FlightPhysics, dt: number) {
    this.pose(p, this.tip);
    const tip = this.tip;
    if (p.crashed || (this.caught && !onDeck(tip.x, tip.z))) {
      this.wire = undefined;
      this.returnTime = undefined;
      this.stopped = false;
      return;
    }
    if (this.caught) {
      this.payoutTime += dt;
      const v = p.velocity;
      const speed = Math.hypot(v.x, v.z);
      // Progressively load the cable and dissipate forward motion without
      // reversing travel. Vertical contact still belongs to the wheel solver.
      const drag = this.deceleration * smoothstep(this.payoutTime, 0, 0.28);
      const next = Math.max(0, speed - drag * dt);
      const scale = this.stopped || speed === 0 ? 0 : next / speed;
      v.x *= scale;
      v.z *= scale;
      if (!p.grounded) v.y -= dt * 7 * smoothstep(this.payoutTime, 0, 0.25);
      if (next === 0 && p.grounded) this.stopped = true;
      this.setBend(this.wire!, tip);
      return;
    }
    const x = tip.x - nimitz.x,
      z = tip.z - nimitz.z;
    if (z > 150 || z < -100 || Math.abs(x) > 40 || tip.y > nimitz.y + 12) this.missed = false;
    if (this.wire || p.carrierLaunch || z < 79 || z > 129 || Math.abs(x) > 24 || p.velocity.z >= -9) return;
    const index =
      this.down && this.extension > 0.9 && p.gearPosition > 0.98 && p.velocity.z < -Math.abs(p.velocity.x)
        ? crossedWire(this.previous, tip)
        : -1;
    if (index >= 0) {
      this.wire = { index, x, y: wireHeight, z };
      this.setBend(this.wire, tip);
      this.missed = false;
      this.payoutTime = 0;
      this.deceleration = Math.max(13, (p.velocity.x ** 2 + p.velocity.z ** 2) / 160);
      p.throttle = 0;
    } else if (z < 86 && tip.y < nimitz.y + 5 && onDeck(tip.x, tip.z)) {
      this.missed = true;
    }
  }

  private setBend(wire: WirePose, point: Vector3) {
    wire.x = point.x - nimitz.x;
    wire.z = point.z - nimitz.z;
    wire.y = Math.max(wireHeight, point.y - nimitz.y + 0.06);
  }

  // Rendering interpolates the airframe one tick behind the simulation.
  // Replays save the bend alongside the pose and never rerun the catch.
  cable(position?: Vector3, orientation?: Quaternion): WirePose | undefined {
    if (!this.wire) return;
    const bend = { ...this.wire };
    if (this.returnTime !== undefined) {
      const home = deckWires[bend.index].center;
      const t = smoothstep(this.returnTime, 0.25, 1.55);
      bend.x = lerp(bend.x, home.x, t);
      bend.z = lerp(bend.z, home.z, t);
      bend.y = lerp(bend.y, wireHeight, t);
    } else if (position && orientation) {
      this.setBend(bend, hookTip(position, orientation, this.angle));
    }
    return bend;
  }
}
