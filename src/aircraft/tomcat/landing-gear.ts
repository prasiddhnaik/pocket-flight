import { MathUtils, Quaternion, Vector3 } from "three";

export const TOMCAT_GEAR_SECONDS = 3.5;
const { clamp, smoothstep } = MathUtils;
export const tomcatWheels = [
  ...[-0.179, 0.179].map((x) => ({
    center: new Vector3(x, 0.271 - 2.3, 5.44 - 10.6),
    major: 0.271 - 0.069,
    minor: 0.069,
  })),
  ...[-2.465, 2.465].map((x) => ({
    center: new Vector3(x, 0.458 - 2.3, 12.517 - 10.6),
    major: 0.458 - 0.138,
    minor: 0.138,
  })),
];

// One reversible phase shared by the hangar, recorded poses and the contact solver.
// The wheel covers open first and close again after the legs clear their wells.
export function tomcatGearState(extension: number) {
  const t = clamp(extension, 0, 1);
  const noseDoor = smoothstep(t, 0, 0.15);
  const mainDoor = smoothstep(t, 0.035, 0.205);
  return {
    noseDoor,
    mainDoor,
    noseCover: noseDoor * (1 - smoothstep(t, 0.79, 0.96)),
    mainCover: mainDoor * (1 - smoothstep(t, 0.84, 1)),
    noseFold: 1 - smoothstep(t, 0.16, 0.78),
    mainFold: 1 - smoothstep(t, 0.215, 0.835),
    noseShortening: 0.105 * (1 - smoothstep(t, 0.3, 0.68)),
    twist: 1 - smoothstep(t, 0.25, 0.635),
    // Final trunnion travel pulls the folded leg into the shallow recess.
    tuck: 0.25 * (1 - smoothstep(t, 0.222, 0.405)),
    downLock: smoothstep(t, 0.82, 1),
  };
}

const cant = 0.204;
const across = new Vector3(1, 0, 0),
  up = new Vector3(0, 1, 0);
type GearState = ReturnType<typeof tomcatGearState>;

// The twin nose tires swing forward. Each main truck turns about its axle
// carrier while the canted hinge carries it forward and out into the glove.
export function gearRotations(state: GearState, side: number, steering = 0) {
  if (!side)
    return {
      leg: new Quaternion().setFromAxisAngle(across, 1.82 * state.noseFold),
      axle: new Quaternion().setFromAxisAngle(
        up,
        0.4 * steering * state.downLock,
      ),
    };
  const axis = new Vector3(Math.cos(cant), 0, side * Math.sin(cant));
  const fold = 1.748;
  const leg = new Quaternion().setFromAxisAngle(axis, fold * state.mainFold);
  const axle = new Quaternion().setFromAxisAngle(
    up,
    side * (Math.PI / 2 - cant) * state.twist,
  );
  // Cancel the last few degrees of leg travel to lay the tire flat in the bay.
  axle.multiply(
    new Quaternion().setFromAxisAngle(
      new Vector3(0, 0, 1),
      side * (Math.PI / 2 - fold) * state.twist,
    ),
  );
  return { leg, axle };
}

export function tomcatWheelPose(index: number, extension: number) {
  const wheel = tomcatWheels[index],
    nose = index < 2;
  const side = Math.sign(wheel.center.x);
  const pivot = nose
    ? new Vector3(0, -0.606, -5.331)
    : new Vector3(side * 1.93, -0.066, 1.467);
  const joint = nose
    ? new Vector3(0, -2.029, -5.16)
    : new Vector3(side * 2.15, -1.842, 1.917);
  const state = tomcatGearState(extension);
  const offset = nose ? state.noseShortening : 0;
  const { leg, axle } = gearRotations(state, nose ? 0 : side);
  return {
    center: wheel.center
      .clone()
      .sub(joint)
      .addScaledVector(across, nose ? 0 : -side * state.tuck)
      .applyQuaternion(axle)
      .add(joint)
      .addScaledVector(up, offset)
      .sub(pivot)
      .applyQuaternion(leg)
      .add(pivot)
      .addScaledVector(up, nose ? 0 : state.tuck),
    axle: across.clone().applyQuaternion(axle).applyQuaternion(leg),
    radius: wheel.major + wheel.minor,
  };
}

// The rigid tire solver already keeps the tires on the pavement. This damped
// stroke is rendered by lowering the sprung mass and sliding the piston upward.
export class TomcatSuspension {
  travel = 0;
  private velocity = 0;

  reset() {
    this.travel = this.velocity = 0;
  }

  step(dt: number, weightFraction: number, touchdownSpeed: number) {
    const target = 0.066 * clamp(weightFraction, 0, 1.8);
    this.velocity += clamp(touchdownSpeed, 0, 3.5) * 0.78;
    this.velocity += (360 * (target - this.travel) - 26 * this.velocity) * dt;
    this.travel = clamp(this.travel + this.velocity * dt, 0, 0.155);
    if (this.travel === 0 || this.travel === 0.155) this.velocity = 0;
    return this.travel;
  }
}
