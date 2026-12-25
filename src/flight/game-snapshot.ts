import * as T from "three";
import type { AircraftModel } from "../aircraft/aircraft";
import type { FlightAudio } from "../audio/audio";
import { nimitz, onDeck } from "../world/nimitz-layout";
import { groundAt, onPavement, runwayLocal, runways } from "../world/terrain";
import { ISLAND_FLIGHT_MODEL } from "./flight-envelope";
import type { FlightVfx } from "./flight-vfx";
import type { Stormwatch } from "./combat/stormwatch";
import type { InterceptFlight } from "./combat/stormwatch-flight";
import type { GameMode, ScopeContact, Snapshot, Sortie } from "./game-types";
import type { Mission } from "./missions";
import type { FlightPhysics } from "./physics";
import { glideKnots } from "./engine-out";
import { GLIDE, runwayAimPoint, wheelHeight } from "./runway-approach";

/** North is -Z. Report horizontal winds by their source, ground track by destination. */
export function navigationData({ wind, velocity }: Pick<FlightPhysics, "wind" | "velocity">) {
  const bearing = (east: number, north: number) =>
    (T.MathUtils.radToDeg(Math.atan2(east, north)) + 360) % 360;
  const windKnots = Math.hypot(wind.x, wind.z) * 1.94384;
  const groundSpeed = Math.hypot(velocity.x, velocity.z) * 1.94384;
  return {
    wind: windKnots,
    windFrom: windKnots < 0.5 ? null : bearing(-wind.x, wind.z),
    groundSpeed,
    track: groundSpeed < 1 ? null : bearing(velocity.x, -velocity.z),
  };
}

/** Project the direction of travel at infinity, independent of the camera's offset. */
export function flightPathMarker(velocity: T.Vector3, camera: T.PerspectiveCamera) {
  if (velocity.lengthSq() < 1) return null;
  const direction = velocity.clone().transformDirection(camera.matrixWorldInverse);
  if (direction.z >= 0) return null;
  const { x, y } = direction.applyMatrix4(camera.projectionMatrix);
  return Math.abs(x) < 0.9 && Math.abs(y) < 0.8 ? { x, y } : null;
}

/** The next checkpoint, else a point just past the destination runway threshold. */
export function routeTarget(mission: Mission, ringIndex: number): T.Vector3 | null {
  const ring = mission.rings[ringIndex];
  if (ring) return ring;
  const runway = mission.land && runways.find((r) => r.name === mission.land);
  return runway ? runwayAimPoint(runway) : null;
}

/** Four approach lights referenced to the wheels, with two white on a 3° descent. */
export function approachGuidance(p: FlightPhysics, mission: Mission, ringIndex: number): Snapshot["approach"] {
  if (!mission.land || ringIndex !== mission.rings.length || p.grounded || p.crashed || p.engineOut) return null;
  const runway = runways.find((r) => r.name === mission.land);
  if (!runway) return null;
  const { x, z } = runwayLocal(p.position.x, p.position.z, runway);
  const aim = runwayAimPoint(runway);
  const distance = z - runwayLocal(aim.x, aim.z, runway).z;
  const inbound = -p.velocity.x * Math.sin(runway.heading) - p.velocity.z * Math.cos(runway.heading);
  if (inbound < 5 || distance > 2600 || Math.abs(x) > runway.width / 2 + Math.max(0, distance) * 0.25) return null;
  const height = wheelHeight(p) - aim.y;
  const shortJet = runway.short && p.aircraftId === "f15c";
  const flare = height < (shortJet ? 7 : 4) && p.velocity.y < 0 && Math.abs(x) <= runway.width / 2 &&
    z <= runway.length / 2 + 40 && z > -runway.length / 2;
  if (!flare && distance <= 0) return null;
  const error = T.MathUtils.radToDeg(Math.atan2(height, distance) - GLIDE);
  const whiteLights = error < -0.5 ? 0 : error < -1 / 6 ? 1 : error <= 1 / 6 ? 2 : error <= 0.5 ? 3 : 4;
  const correction = Math.abs(x) <= 2 ? "CENTERED" : `FLY ${x > 0 ? "LEFT" : "RIGHT"} ${Math.round(Math.abs(x))} M`;
  const gearUp = p.jet && p.gearPosition < 0.98;
  // On the Eagle, waiting for wheel contact can use up the remaining runway.
  const brakeEarly = shortJet && !gearUp && !flare && whiteLights >= 2 && distance <= 220 &&
    p.airspeed > 1.15 * p.stallSpeed && !p.stall && Math.abs(x) <= runway.width / 2;
  return { whiteLights, correction, flare, gearUp, brakeEarly };
}

/** Where the target marker sits on screen, clamped to the HUD safe area. */
export function screenTarget(
  point: T.Vector3 | null,
  camera: T.PerspectiveCamera,
  from: T.Vector3,
): Snapshot["target"] {
  if (!point) return null;
  const local = point.clone().applyMatrix4(camera.matrixWorldInverse);
  // Perspective division reverses directions behind the eye and is undefined
  // at the eye plane. Keep the correct side there and point back to the route.
  const behind = local.z >= 0;
  const across = behind ? Math.sign(local.x || 1) * Math.hypot(local.x, local.z) : local.x;
  const x = across * camera.projectionMatrix.elements[0];
  const y = local.y * camera.projectionMatrix.elements[5];
  const edge = Math.max(Math.abs(x) / 0.86, Math.abs(y) / 0.63);
  const scale = Math.max(0.0001, -local.z, edge);
  return {
    x: x / scale,
    y: y / scale,
    distance: from.distanceTo(point),
    visible: !behind && edge <= -local.z,
    angle: T.MathUtils.radToDeg(Math.atan2(x * camera.aspect, y)),
  };
}

export function sortieSnapshot(
  op: Stormwatch,
  flight: InterceptFlight,
  p: FlightPhysics,
  camera: T.PerspectiveCamera,
): Sortie {
  const contacts: ScopeContact[] = [];
  for (const { id, health, position } of op.sim.targets) {
    if (health > 0) contacts.push({ kind: "drone", id, x: position.x, z: position.z });
  }
  if (op.incoming) {
    const point = op.incoming.position;
    contacts.push({ kind: "missile", id: "missile", x: point.x, z: point.z, distance: point.distanceTo(p.position) });
  }
  const selected = op.selected;
  return {
    wave: op.wave, seconds: op.remaining, load: p.loadFactor,
    score: op.score, destroyed: op.sim.destroyed, cooldown: op.cooldown,
    hull: op.hull, radio: op.radio, flash: op.flash,
    selected: selected?.id, pursuing: flight.pursuing, returning: flight.returning,
    arrow: screenTarget(selected?.position ?? null, camera, p.position),
    contacts,
  };
}

export type ObjectiveInput = {
  mode: GameMode;
  mission: Mission;
  ringIndex: number;
  airborne: boolean;
  physics: FlightPhysics;
  hasGun: boolean;
  canRearm?: boolean;
  landedAt?: string;
};

export function objectiveText(o: ObjectiveInput) {
  const { mission, physics: p } = o;
  if (o.mode === "menu") return "A little escape awaits.";
  if (p.aircraftId === "tomcat" && !p.carrierLaunch && !p.crashed) {
    const hook = p.recovery;
    if (hook.caught) return hook.stopped
      ? `Wire ${hook.wire!.index + 1} · Stopped · H to release`
      : `Wire ${hook.wire!.index + 1} caught · Slowing down`;
    const taxi = p.carrierTaxi;
    if (taxi) {
      if (taxi.ahead < 0) return "Catapult behind you · A/D to turn";
      if (p.throttle < 0.02) return "Hold Shift to taxi to the catapult";
      return taxi.liningUp ? "Lining up with the shuttle · B to brake" : "Taxi to the bow · A/D steer · B brake";
    }
    if (hook.missed) return "Missed the wires · Go around";
    if (p.grounded && onDeck(p.position.x, p.position.z))
      return hook.wire ? "Wire returning" : "On deck · USS Nimitz";
    const approach = p.position.z - nimitz.z;
    if (approach > 90 && approach < 1000 && Math.abs(p.position.x - nimitz.x) < 220 && p.velocity.z < -5 && p.position.y < 140) {
      if (!hook.down) return "Carrier approach · H to lower hook";
      if (p.gearPosition < 0.98) {
        if (p.gearCommand) return "Gear lowering";
        return p.automaticConfiguration ? "Slow down for gear" : "Press G to lower gear";
      }
      return "Line up with the angled deck";
    }
  }
  if (mission.id === "free") return "The islands are yours. Go explore.";
  if (p.awaitingThrottleRelease) return "Catapult connected · Release Shift";
  if (p.carrierLaunch === "held")
    return p.throttle < .98 ? "Hold Shift to launch at full power" : p.enginePower < .9
      ? "Engines spooling up…" : "Release brakes to launch";
  if (p.carrierLaunch === "stroke") return "Catapult launch · Wings level";
  if (p.carrierLaunch === "climb") return "Gently raise the nose · ↓ or S";
  const onRange = mission.id === "combat" && p.grounded;
  if (onRange && o.canRearm && p.throttle < 0.5)
    return onPavement(p.position.x, p.position.z)
      ? "Hold B to stop and rearm"
      : "Return to the runway to rearm";
  if (!o.airborne || onRange)
    return p.airspeed * 1.943844 < p.profile.rotationKnots
      ? `Throttle up. Pull back at ${p.profile.rotationKnots} knots.`
      : "Gently pull back to lift off.";
  if (mission.id === "combat")
    return `${o.hasGun ? "J gun · " : ""}K rocket · L missile after lock`;
  if (o.ringIndex < mission.rings.length)
    return `Fly through checkpoint ${o.ringIndex + 1} of ${mission.rings.length}`;
  if (mission.land) {
    if (!p.grounded) return `Land at ${mission.land}`;
    if (o.landedAt !== mission.land || groundAt(p.position.x, p.position.z).runway?.name !== mission.land)
      return `Off runway · R to retry ${mission.land}`;
    return p.throttle > 0.01 && !p.engineOut ? "Ctrl to idle · Hold B to brake" : "Hold B to brake to a stop";
  }
  return "Route complete";
}

export function flightHint(p: FlightPhysics) {
  if (p.engineOut && !p.grounded) {
    if (p.stall) return "STALL · Engine out · Lower the nose";
    if (p.position.y - runways[0].y < 35)
      return p.jet && !p.gearCommand ? "Engine out · G for gear" : "Engine out · Ease back for touchdown";
    return `Engine out · Glide at ${glideKnots(p)} knots`;
  }
  if (p.stall) return "STALL · Lower the nose and add power";
  return p.grounded
    ? "SHIFT throttle · ↓ pull back · B brake"
    : "Arrow keys to fly · Shift / Ctrl throttle";
}

export type DiagnosticsInput = {
  mode: GameMode;
  aircraft: AircraftModel;
  audio: FlightAudio;
  physics: FlightPhysics;
  ringIndex: number;
  mission: Mission;
  fps: number;
  renderer: T.WebGLRenderer;
  vfx: FlightVfx;
};

/** Full simulation state for browser checks and benchmarks. */
export function diagnostics(o: DiagnosticsInput) {
  const p = o.physics;
  const aero = p.aerodynamics;
  return {
    mode: o.mode,
    aircraft: o.aircraft.id,
    cockpitDisplays: o.aircraft.displays?.diagnostics(),
    music: o.audio.music?.getState() ?? null,
    position: p.position.toArray(),
    velocity: p.velocity.toArray(),
    speed: p.airspeed,
    grounded: p.grounded,
    carrierLaunch: p.carrierLaunch,
    carrierTaxi: p.carrierTaxi,
    awaitingThrottleRelease: p.awaitingThrottleRelease,
    hookAngle: p.recovery.angle,
    caughtWire: p.recovery.caught ? p.recovery.wire!.index + 1 : null,
    crashed: p.crashed,
    health: p.health,
    ring: o.ringIndex,
    mission: o.mission.id,
    throttle: p.throttle,
    pitch: p.pitch,
    roll: p.roll,
    fps: Math.round(o.fps),
    drawCalls: o.renderer.info.render.calls,
    vfx: o.vfx.stats,
    triangles: o.renderer.info.render.triangles,
    enginePower: p.enginePower,
    beginnerAssist: p.beginnerAssist,
    elevatorTrim: p.elevatorTrim,
    flightModel: ISLAND_FLIGHT_MODEL,
    automaticConfiguration: p.automaticConfiguration,
    gearPosition: p.gearPosition,
    gearTarget: p.gearTarget,
    flapPosition: p.flapPosition,
    flapTarget: p.flapCommand,
    wingDamage: { ...p.wingDamage },
    detachedWings: { ...p.detachedWings },
    simulationTick: p.simulationTick,
    speedProtection: p.speedProtectionActive,
    wheelContacts: p.wheelContacts.map((c) => ({
      index: c.index,
      loadNewtons: c.load,
      compression: c.compression,
      closingSpeed: c.closingSpeed,
      locked: c.locked,
      runway: c.runway,
    })),
    aerodynamics: aero
      ? {
          alpha: aero.alpha,
          beta: aero.beta,
          density: aero.density,
          dynamicPressure: aero.dynamicPressure,
          liftNewtons: aero.lift,
          dragNewtons: aero.drag,
          massKg: p.loadedMass,
          cgMetres: p.massProperties.cg.toArray(),
          inertiaKgM2: p.massProperties.inertia.toArray(),
          angularVelocity: p.angularVelocity.toArray(),
          momentsNewtonMetres: aero.moment.toArray(),
          staticMargin: aero.staticMargin,
          mach: aero.mach,
          stallSpeedMetresPerSecond: p.stallSpeed,
          fuelKg: p.fuelKg,
          stalled: p.stall,
        }
      : null,
  };
}
