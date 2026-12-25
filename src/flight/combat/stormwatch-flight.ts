import { MathUtils, Vector3 } from "three";
import { poseWingProbes, targetSweep } from "../../aircraft/tomcat/mechanisms";
import { rangeLayout } from "../../world/range-island";
import { airframeProbes } from "../airframe-contact";
import { sweepAirframe } from "../collision";
import type { CollisionObstacles } from "../obstacle-index";
import type { Controls, FlightPhysics } from "../physics";

const { clamp, damp } = MathUtils;
const centre = rangeLayout.centre;
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** An assisted arcade control law only for Stormwatch. The player's normal
 * trim, assists and the full flight model are left alone in other missions. */
export class InterceptFlight {
  private probes;
  returning = false;
  pursuing = false;
  constructor(p: FlightPhysics) {
    this.probes = airframeProbes(p.aircraftId);
    p.position.set(centre.x, 435, centre.z + 1750);
    p.pitch = p.roll = p.yaw = 0;
    p.updateQuaternion();
    p.airspeed = 148;
    p.velocity.set(0, 0, -p.airspeed);
    p.enginePower = p.throttle = 0.7;
  }
  step(
    p: FlightPhysics,
    dt: number,
    stick: Controls,
    pursuit: Vector3 | undefined,
    obstacles: CollisionObstacles,
  ) {
    p.events.length = 0;
    p.simulationTick++;
    p.flightTime += dt;
    p.airborneTime += dt;
    if (p.crashed) return;
    const start = p.position.clone(),
      attitude = p.quaternion.clone();
    const dx = centre.x - start.x,
      dz = centre.z - start.z;
    const distance = Math.hypot(dx, dz);
    this.returning = distance > (this.returning ? 3800 : 4900);
    const guide = this.returning
      ? new Vector3(centre.x, 480, centre.z)
      : pursuit;
    this.pursuing = !!pursuit && !this.returning;
    const delta = guide?.clone().sub(start);
    const bearing = delta ? wrap(Math.atan2(-delta.x, -delta.z) - p.yaw) : 0;
    const elevation = delta
      ? Math.atan2(delta.y, Math.hypot(delta.x, delta.z))
      : 0;
    const bank =
      this.returning || (delta && !stick.roll)
        ? clamp(bearing * 1.85, -1, 1)
        : -stick.roll;
    const pitch =
      this.returning || (delta && !stick.pitch)
        ? elevation
        : stick.pitch * 0.86;
    const braking = stick.brake;
    const power =
      braking || stick.throttle < 0 ? 0.24 : stick.throttle > 0 ? 1 : 0.7;
    p.throttle = power;
    p.enginePower = damp(
      p.enginePower,
      power,
      p.profile.engineResponse * 2,
      dt,
    );
    p.airbrakePosition = damp(p.airbrakePosition, braking ? 1 : 0, 5, dt);
    const targetSpeed =
      58 + 134 * power + (power === 1 ? 42 : 0) - Math.abs(bank) * 15;
    p.airspeed = damp(p.airspeed, targetSpeed, braking ? 1.4 : 0.75, dt);
    const oldRoll = p.roll,
      oldPitch = p.pitch;
    p.roll = damp(p.roll, bank * 1.27, p.profile.rollRate * 2.9, dt);
    p.pitch = damp(p.pitch, clamp(pitch, -0.97, 0.97), 2.4, dt);
    if (p.position.y > 1450)
      p.pitch = Math.min(p.pitch, (1550 - p.position.y) / 220);
    // Pull harder at lower speeds. Pursuit relaxes the bank before overshooting.
    const rate =
      (braking ? 1.4 : 1) *
      p.profile.pitchRate *
      clamp(150 / p.airspeed, 0.65, 1.35);
    const turn =
      delta && (!stick.roll || this.returning)
        ? clamp(bearing * 2.6, -rate, rate)
        : Math.sin(p.roll) * rate - stick.yaw * 0.2;
    p.yaw = wrap(p.yaw + turn * dt);
    p.angularVelocity.set(
      (p.pitch - oldPitch) / dt,
      turn,
      (p.roll - oldRoll) / dt,
    );
    p.surfaces = {
      roll: -bank,
      pitch: clamp(p.angularVelocity.x, -1, 1),
      yaw: stick.yaw,
    };
    p.loadFactor = Math.hypot(1, (turn * p.airspeed) / 9.81);
    p.peakLoad = Math.max(p.peakLoad, p.loadFactor);
    if (p.aircraftId === "tomcat") {
      p.wingSweep = damp(p.wingSweep, targetSweep(p.airspeed, 0), 1, dt);
      poseWingProbes(this.probes, p.wingSweep);
    }
    p.updateQuaternion();
    p.velocity.set(0, 0, -p.airspeed).applyQuaternion(p.quaternion);
    p.verticalSpeed = p.velocity.y;
    p.position.addScaledVector(p.velocity, dt);
    p.distance += p.airspeed * dt;
    const hit = sweepAirframe(
      start,
      attitude,
      p.position,
      p.quaternion,
      this.probes,
      obstacles,
    );
    if (hit) {
      p.position.lerpVectors(start, p.position, hit.fraction);
      p.impact(1, "wing", {
        part: hit.probe.part,
        point: hit.point.toArray(),
        normal: hit.normal.toArray(),
      });
    }
  }
}
