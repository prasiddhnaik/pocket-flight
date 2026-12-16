import { ternWheels, ternProbes } from "../aircraft/tern/contact";
import { tomcatWheelPose } from "../aircraft/tomcat/landing-gear";
import { tomcatProbes } from "../aircraft/tomcat/mechanisms";
import { Quaternion, Vector3 } from "three";
import type { AircraftId } from "../aircraft/aircraft";
import collisionGeometry from "../aircraft/airframe-collision.json";
import f15cCollision from "../aircraft/f15c/collision.json";
import { f15cTires, f15cWheelPose } from "../aircraft/f15c/landing-gear";
import heronCollision from "../aircraft/heron/collision.json";
import {
  aureliaWheels,
  legacyAureliaWheels,
  finchWheels,
  tomcatWheels,
  f15cWheels,
  heronWheels,
  peregrineWheels,
  stormbirdWheels,
} from "../aircraft/landing-gear";
import geometry from "../aircraft/stormbird/stormbird-geometry.json";
import { gearEase, gearPhase } from "../aircraft/stormbird/stormbird-kinematics";
import { AURELIA_MAIN_GEAR, aureliaGearFold } from "../aircraft/aurelia/aurelia-motion";
import {
  aureliaReferenceWheelPose,
  aureliaTires,
} from "../aircraft/aurelia/flight-model";

export type ContactPart =
  "gear" | "body" | "leftWing" | "rightWing" | "tail" | "engine" | "propeller";
export type ContactProbe = {
  center: Vector3;
  radius: number;
  part: ContactPart;
  terrain?: boolean;
};
export const aircraftWheels = {
  tomcat: tomcatWheels,
  tern: ternWheels,
  f15c: f15cWheels,
  heron: heronWheels,
  aurelia: aureliaWheels,
  finch: finchWheels,
  peregrine: peregrineWheels,
  stormbird: stormbirdWheels,
};

/** Longitudinal location of the forward axle with landing gear down. */
export function noseWheelZ(id: AircraftId) {
  return aircraftWheels[id].reduce((z, wheel) => Math.min(z, wheel.center.z), Infinity);
}

// Compound collision spheres and skin samples measured offline from the saved
// meshes. Asset hashes and the authoring transforms travel with the data.
export function airframeProbes(id: AircraftId): ContactProbe[] {
  if (id === "tern") return ternProbes();
  if (id === "tomcat") return tomcatProbes();
  const measured = id === "f15c" ? f15cCollision : id === "heron" ? heronCollision : collisionGeometry.models[id];
  return measured.probes.map((p) => ({
    center: new Vector3().fromArray(p.center),
    radius: p.radius,
    part: p.part as ContactPart,
  }));
}

// Aurelia and Stormbird tire contacts follow their authored retraction paths.
export function wheelPose(id: AircraftId, index: number, extension: number) {
  if (id === "tomcat") return tomcatWheelPose(index, extension);
  if (id === "f15c") return f15cWheelPose(index, extension);
  const wheel = aircraftWheels[id][index];
  const center = wheel.center.clone(),
    axle = new Vector3(1, 0, 0);
  if (id === "stormbird") {
    const authored = geometry.wheels[index];
    const leg = geometry.legs.find((item) => item.name === authored.leg)!;
    center.fromArray(authored.center);
    const phase = gearPhase(extension);
    if (leg.swivel) {
      const turn = leg.swivel;
      const q = new Quaternion().setFromAxisAngle(
        new Vector3().fromArray(turn.axis).normalize(),
        ((turn.angle * Math.PI) / 180) * gearEase(0.3, 0.75, phase),
      );
      const pivot = new Vector3().fromArray(turn.point);
      center.sub(pivot).applyQuaternion(q).add(pivot);
      axle.applyQuaternion(q);
    }
    const q = new Quaternion().setFromAxisAngle(
      new Vector3().fromArray(leg.axis).normalize(),
      ((leg.angle * Math.PI) / 180) * gearEase(leg.start, leg.end, phase),
    );
    const pivot = new Vector3().fromArray(leg.point);
    center.sub(pivot).applyQuaternion(q).add(pivot);
    center.y -= geometry.centerOffsetY;
    axle.applyQuaternion(q);
  } else if (id === "aurelia") {
    return aureliaReferenceWheelPose(index, extension);
  } else if (id !== "finch" && id !== "heron") {
    center.y += (1 - extension) * 1.6;
  }
  return { center, axle, radius: wheel.major + wheel.minor };
}

/** Lowest point of the rigid rendered tire in a world-space support direction. */
export function wheelSupportPoint(
  id: AircraftId,
  index: number,
  extension: number,
  position: Vector3,
  rotation: Quaternion,
  normal = new Vector3(0, 1, 0),
) {
  const pose = wheelPose(id, index, extension);
  const center = pose.center.applyQuaternion(rotation).add(position);
  const axle = pose.axle.applyQuaternion(rotation),
    axial = axle.dot(normal);
  const radialDirection = normal.clone().addScaledVector(axle, -axial);
  const radial = radialDirection.length();
  if (radial > 1e-10) radialDirection.divideScalar(radial);
  if (id === "f15c") {
    const tire = f15cTires[index];
    return center
      .addScaledVector(radialDirection, -tire.radius)
      .addScaledVector(axle, -Math.sign(axial) * tire.halfWidth);
  }
  if (id === "stormbird") {
    // The CAD tire has sidewalls: its full measured profile is needed when
    // banked. A zero-width disk underestimated the support height.
    let best = -Infinity,
      axialOffset = 0,
      radialOffset = 0;
    for (const [a, r] of geometry.wheels[index].profile) {
      const support = a * Math.abs(axial) + r * radial;
      if (support > best) {
        best = support;
        axialOffset = a;
        radialOffset = r;
      }
    }
    return center
      .addScaledVector(radialDirection, -radialOffset)
      .addScaledVector(axle, -Math.sign(axial) * axialOffset);
  }
  const wheel = aircraftWheels[id][index];
  if (id === "aurelia") {
    const halfWidth = aureliaTires[index].halfWidth;
    const minorSupport = Math.hypot(wheel.minor * radial, halfWidth * axial);
    if (minorSupport > 1e-10)
      return center
        .addScaledVector(
          radialDirection,
          -wheel.major - (wheel.minor ** 2 * radial) / minorSupport,
        )
        .addScaledVector(axle, (-(halfWidth ** 2) * axial) / minorSupport);
  }
  return center
    .addScaledVector(radialDirection, -wheel.major)
    .addScaledVector(normal, -wheel.minor);
}

/** Contact path retained for offline validation of the legacy S32 authoring export. */
export function legacyAureliaWheelPose(index: number, extension: number) {
  const wheel = legacyAureliaWheels[index];
  const center = wheel.center.clone(),
    axle = new Vector3(1, 0, 0);
  const nose = index < 2;
  const pivot = new Vector3(
    center.x,
    ((nose ? 2.35 : AURELIA_MAIN_GEAR.pivotY) - 2.3) * 0.55,
    (nose ? -10.65 : 1.1) * 0.55,
  );
  const q = new Quaternion().setFromAxisAngle(
    new Vector3(nose ? 1 : 0, 0, nose ? 0 : 1),
    aureliaGearFold(extension, nose) * (nose ? 1 : Math.sign(center.x)),
  );
  center.sub(pivot).applyQuaternion(q).add(pivot);
  axle.applyQuaternion(q);

  return { center, axle, radius: wheel.major + wheel.minor };
}
