import { TernEffects } from "../aircraft/tern/effects";
import * as T from "three";
import type { AircraftModel } from "../aircraft/aircraft";
import { STORMBIRD_PILOT_EYE } from "../aircraft/stormbird/stormbird-config";
import { aureliaPilotEye } from "../aircraft/aurelia/flight-model";
import { pilotSeats } from "../aircraft/pilot";
import { groundHeight } from "../world/terrain";
import type { FlightPhysics } from "./physics";
import type { CameraMode } from "./game-types";

const X = new T.Vector3(1, 0, 0);
const Y = new T.Vector3(0, 1, 0);

/** The menu camera drifts over the bay; the aircraft floats in the frame. */
export function poseMenuCamera(
  camera: T.PerspectiveCamera,
  aircraft: AircraftModel,
  time: number,
  dt: number,
) {
  const model = aircraft.group;
  camera.fov = T.MathUtils.damp(camera.fov, 48, 2, dt);
  const pos = new T.Vector3(-740 + Math.sin(time * 0.023) * 75, 480, 1100);
  camera.position.lerp(pos, 1 - Math.exp(-dt * 2));
  camera.lookAt(-20, 50, -120);
  const forward = camera.getWorldDirection(new T.Vector3());
  const right = new T.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new T.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const portrait = camera.aspect < 1;
  const fighter = aircraft.id === "tomcat" || aircraft.id === "tern";
  model.position
    .copy(camera.position)
    .addScaledVector(forward, 82)
    .addScaledVector(right, portrait ? 4 : fighter ? 13 * camera.aspect : 21)
    .addScaledVector(up, portrait ? -11 : fighter ? 11 : 1);
  model.scale.setScalar((portrait ? 1.65 : fighter ? Math.min(3.45, 2.1 * camera.aspect) : 3.8) / aircraft.cameraScale);
  model.rotation.set(
    0.065 + Math.sin(time * 0.6) * 0.015,
    aircraft.id === "tern" ? 1.29 : fighter ? 1.63 : -0.32,
    (fighter ? -0.61 : -0.12) + Math.sin(time * 0.45) * 0.035,
  );
  model.visible = true;
}

export function cockpitEye(aircraft: AircraftModel, jet: boolean) {
  if (aircraft.id === "tern") return new T.Vector3(0, 1.055, -3.48);
  if (aircraft.id === "tomcat") return new T.Vector3(...pilotSeats.tomcat.eye);
  if (aircraft.cockpit) return new T.Vector3(...aircraft.cockpit.eye);
  if (aircraft.id === "stormbird") return new T.Vector3().fromArray(STORMBIRD_PILOT_EYE);
  if (aircraft.id === "heron") return new T.Vector3(...pilotSeats.heron.eye);
  if (aircraft.id === "aurelia") return new T.Vector3().fromArray(aureliaPilotEye);
  return jet ? new T.Vector3(0, 1.855, -6.68) : new T.Vector3(...pilotSeats.finch.eye);
}

export type FlightCameraInput = {
  camera: T.PerspectiveCamera;
  aircraft: AircraftModel;
  physics: FlightPhysics;
  mode: CameraMode;
  playing: boolean;
  /** Interpolated aircraft pose for this frame. */
  position: T.Vector3;
  quaternion: T.Quaternion;
  orbit: { x: number; y: number };
  dragging: boolean;
  reducedMotion?: boolean;
  zoom: boolean;
  intercept?: boolean;
  time: number;
  dt: number;
};

/** Cockpit, chase, landing and cinematic views during live flight. */
export function poseFlightCamera(o: FlightCameraInput) {
  const { camera, aircraft, physics: p, position, quaternion, orbit, dt } = o;
  if (o.intercept && o.mode === "chase") {
    // Keep the flight path above the aircraft. A shallow horizon roll communicates
    // the bank while the pilot can still judge the ground during a tight turn.
    camera.rotation.set(p.pitch - 0.055, p.yaw, o.reducedMotion ? 0 : p.roll * 0.26, "YXZ");
    camera.position.set(0, 7.3, 30).multiplyScalar(aircraft.cameraScale)
      .applyQuaternion(camera.quaternion).add(position);
    camera.position.y = Math.max(camera.position.y, groundHeight(camera.position.x,camera.position.z) + 3);
    camera.fov = T.MathUtils.damp(camera.fov, o.zoom ? 35 : 60 + (o.reducedMotion ? 0 : (p.airspeed - 120) * 0.11), 6, dt);
    return;
  }
  if (o.mode === "wing" && aircraft.effects instanceof TernEffects) {
    const target = aircraft.effects.wingView(camera, position, quaternion, p.grounded);
    const eye = camera.position;
    eye.y = Math.max(eye.y, Math.max(0, groundHeight(eye.x, eye.z)) + 1.25);
    camera.up.copy(Y).applyQuaternion(quaternion);
    camera.lookAt(target);
    camera.up.copy(Y);
    return;
  }
  const shot = o.reducedMotion ? undefined : p.deckMotion;
  const jolt = o.reducedMotion ? 0 : p.recovery.jolt;
  const pull = shot && shot.stroke > 0
    ? T.MathUtils.smoothstep(shot.stroke, 0, .36) * (1 - T.MathUtils.smoothstep(shot.recovery, 0, .86))
    : 0;
  if (o.mode === "cockpit") {
    const tomcat = aircraft.id === "tomcat";
    const tern = aircraft.id === "tern";
    if ((tomcat || tern) && !o.dragging) {
      orbit.x = T.MathUtils.damp(orbit.x, 0, 2, dt);
      orbit.y = T.MathUtils.damp(orbit.y, 0, 2, dt);
    }
    camera.position.copy(position).add(cockpitEye(aircraft, p.jet).applyQuaternion(quaternion));
    camera.quaternion.copy(quaternion);
    camera.rotateY(orbit.x);
    // Detailed cockpits rest the view a little low so the panel stays in frame.
    // Ease onto the centre of the instruments as Z zooms in.
    const { lookDown: rest = 0, readDown = rest } = aircraft.cockpit ?? {};
    const lookDown = tern
      ? T.MathUtils.lerp(0.16, Math.atan2(0.183, 0.567), T.MathUtils.smoothstep(82 - camera.fov, 0, 52))
      : tomcat ? 0.16 : T.MathUtils.lerp(rest, readDown, T.MathUtils.smoothstep(68 - camera.fov, 0, 38));
    camera.rotateX(-orbit.y - lookDown);
    if (tomcat && !o.reducedMotion) {
      const alpha = p.aerodynamics?.alpha ?? 0;
      const buffet = p.grounded ? 0 : T.MathUtils.smoothstep(Math.abs(alpha), 0.2, 0.34);
      camera.rotateX(0.004 * buffet * Math.sin(p.flightTime * 53));
      camera.rotateZ(0.006 * buffet * Math.sin(p.flightTime * 41));
      const rise = T.MathUtils.smoothstep(alpha, 0.05, 0.17) * 0.055;
      camera.translateY(rise - T.MathUtils.clamp((p.loadFactor - 1) * 0.006, -0.018, 0.028));
    }
    if (pull && shot) {
      camera.translateZ(.083 * pull);
      camera.translateY(.009 * pull * Math.sin(shot.stroke * 65));
      camera.rotateX(.011 * pull + .002 * Math.sin(shot.stroke * 44) * pull);
    }
    if (jolt) {
      camera.translateZ(-.075 * jolt);
      camera.rotateX(-.018 * jolt);
    }
    // Hold Z to lean in and read the instruments.
    camera.fov = T.MathUtils.damp(camera.fov, o.zoom ? 30 : tomcat || tern ? 82 : 68, 9, dt);
    return;
  }
  const offset = new T.Vector3(0, 4.5, 22 + Math.min(6, p.airspeed * 0.075));
  const gearView = aircraft.id === "tomcat" && o.mode === "landing";
  const hookView = gearView ? T.MathUtils.smoothstep(p.recovery.extension, 0, 1) : 0;
  if (gearView) {
    offset.set(13, -2.9, -5.2);
    if (hookView) offset.lerp(new T.Vector3(5.8, -1.05, 8.1), hookView);
  }
  else if (o.mode === "landing") offset.set(17, 5, 20);
  if (o.mode === "cinematic")
    offset.set(Math.sin(o.time * 0.14) * 23, aircraft.id === "tomcat" ? -3.5 + Math.cos(o.time * 0.28) * 5 : 9, Math.cos(o.time * 0.14) * 25);
  offset
    .multiplyScalar(aircraft.cameraScale)
    .applyAxisAngle(X, orbit.y)
    .applyAxisAngle(Y, p.yaw + orbit.x);
  // Start abreast of the bow so the pilot can see the deck and island.
  // Swing aft during spool-up, settling into chase before the shuttle moves.
  // Keep the trailing view continuous when taxiing back onto the shuttle.
  const initialLaunch = shot && shot.setup >= p.flightTime - dt;
  const reveal = initialLaunch && p.carrierLaunch === "held" && o.mode === "chase"
    ? 1 - T.MathUtils.smoothstep(p.enginePower, .02, .85) : 0;
  if (reveal) {
    offset.applyAxisAngle(Y, -2.45 * reveal);
    offset.y += 1.2 * reveal;
  }
  if (o.mode === "chase") {
    // Rise with the deflector so it never hides the jet after a second hookup.
    if (shot && !initialLaunch) {
      const lift = T.MathUtils.smoothstep(shot.setup, 0, 1.72);
      offset.y += 5 * lift * (1 - T.MathUtils.smoothstep(shot.stroke, 0, 1.5));
    }
    offset.y += pull * 1.6;
    offset.z += pull * 2.2 - jolt * 1.4;
  }
  const goal = position.clone().add(offset);
  goal.y = Math.max(goal.y, Math.max(0, groundHeight(goal.x, goal.z)) + (gearView ? 1.25 : 3));
  if (gearView || ((p.carrierLaunch || aircraft.id === "tomcat" || aircraft.id === "tern") && o.mode === "chase")) {
    // Stay with the fast-moving airframe. Lagging the world position puts the
    // camera tens of metres behind it and sweeps through the cockpit on exit.
    camera.position.copy(goal);
  } else {
    camera.position.lerp(goal, 1 - Math.exp(-dt * (o.playing ? (p.jet ? 9 : 4) : 2)));
  }
  // Follow position smoothly, but keep the aircraft centred while banking
  // or catching up after a turn. Looking ahead made it drift off-screen.
  if (hookView) {
    const aim = new T.Vector3(0, -1.32, 5.45).multiplyScalar(hookView);
    camera.lookAt(aim.applyQuaternion(quaternion).add(position));
  } else camera.lookAt(aircraft.group.position);
  if (reveal) camera.rotateX(.118 * reveal);
  camera.fov = T.MathUtils.damp(camera.fov, 50 + Math.min(8, p.airspeed * 0.065) + pull * 6, 2, dt);
  if (!o.dragging) {
    orbit.x = T.MathUtils.damp(orbit.x, 0, 2, dt);
    orbit.y = T.MathUtils.damp(orbit.y, 0, 2, dt);
  }
  camera.rotateZ(Math.sin(o.time * 12) * p.lastImpact * 0.008);
}

/** The replay camera circles the aircraft slowly, staying above the ground. */
export function poseReplayCamera(
  camera: T.PerspectiveCamera,
  aircraft: AircraftModel,
  clock: number,
  snap: boolean,
) {
  const model = aircraft.group;
  const angle = clock * 0.1;
  const heading = new T.Euler().setFromQuaternion(model.quaternion, "YXZ").y;
  const offset = new T.Vector3(Math.sin(angle) * 26 + 17, 8, Math.cos(angle) * 29)
    .applyAxisAngle(Y, heading)
    .multiplyScalar(aircraft.cameraScale);
  const goal = model.position.clone().add(offset);
  goal.y = Math.max(goal.y, groundHeight(goal.x, goal.z) + 3);
  if (snap) camera.position.copy(goal);
  else camera.position.lerp(goal, 0.12);
  camera.fov = 50;
  camera.lookAt(model.position);
}
