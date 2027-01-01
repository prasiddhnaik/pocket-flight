import type { Outfit } from "./pilot-outfit";
import { poses, type HandPose, type PilotPose } from "./pilot-skeleton";

// A loose glove closes progressively from index to little finger.
const loose: HandPose = {
  index: [8, 13, 7], middle: [14, 21, 10], ring: [19, 26, 15], little: [24, 30, 17],
  thumb: [5, 7, 5], spread: { index: -3, little: 5 },
};

/** Fingers laid along the harness strap, close to flat, with the thumb out of the way under the palm's edge. */
const strapHand: HandPose = {
  index: [16, 2, 1], middle: [18, 5, 1], ring: [21, 7, 1], little: [25, 8, 1], thumb: [-16, 6, 8], spread: { thumb: 15 },
};

/** A quick close, slower release and a small sideways glance in millimetres. */
export function lockerEyes(seconds: number) {
  const t = seconds % 13;
  const dt = t - (t < 5 ? 2.5 : t < 9 ? 7.3 : 11.1);
  const blink = Math.max(0, 1 - Math.abs(dt) / (dt < 0 ? 0.075 : 0.14));
  return { blink: blink * blink * (3 - 2 * blink), glance: 1.1 * Math.sin(seconds * 0.9) ** 3 };
}

/** Standing only. Keep the soles planted while the weight shifts through the spine.
 * The inhale lifts the collarbones, then the head follows the shoulders a little later.
 * The same clock drives these angles for the live locker, stills and animation samples. */
export function lockerPose(outfit: Outfit, seconds = 0): PilotPose {
  const { figure, suit, build, gear } = outfit;
  const man = figure === "man", leftHip = suit === "redline" || suit === "lifeline";
  const tactical = !man && !suit, onStrap = gear.harness && gear.vest && !gear.collar;
  const t = Number.isFinite(seconds) ? seconds : 0;
  const phase = 2 * Math.PI * t / (man ? 4.6 : tactical ? 3.8 : leftHip ? 5.1 : 4.25);
  const breath = Math.sin(phase) + 0.13 * Math.sin(phase * 2);
  const sway = Math.sin(phase * 0.42) * (leftHip ? 1.8 : tactical ? 0.6 : 1.15);
  const gaze = Math.sin(phase * 0.6) ** 3 * (leftHip ? 6 : tactical ? 8 : 4);
  const rise = 0.95 * breath;
  const clearance = 2.5 * Math.max(0, build.arms, build.hips) - 2 * build.shoulders;

  if (man) return {
    joints: {
      thigh_L: { bend: 5, twist: 8 }, shin_L: { bend: 5 }, foot_L: { bend: 0.25 },
      thigh_R: { spread: 3, twist: 5 }, foot_R: { spread: -3 },
      spine: { bend: -2, spread: 2.5 + sway, twist: -5 },
      chest: { bend: -1.5 - 0.8 * breath, spread: -3 - sway * 0.6, twist: -4 },
      neck: { bend: 3, spread: -1 }, head: { bend: -2 + 0.6 * breath, twist: 16 + gaze },
      clavicle_L: { bend: -4, spread: -2 + rise }, clavicle_R: { bend: -3, spread: rise },
      upperarm_L: { spread: -30 + clearance, bend: -3 }, forearm_L: { bend: 21 + breath, twist: 10 },
      upperarm_R: { spread: -34 + clearance, bend: -1 }, forearm_R: { bend: 13, twist: -9 },
      hand_L: { spread: 4 }, hand_R: { bend: -3 },
    },
    hands: { R: loose, L: "relaxed" },
  };

  if (tactical) return {
    joints: {
      thigh_R: { bend: 6, twist: 6 }, shin_R: { bend: 7 }, foot_R: { bend: -0.75 },
      thigh_L: { spread: 2, twist: 5 }, foot_L: { spread: -2 },
      spine: { spread: -1 + sway, twist: 4 }, chest: { bend: -2 - breath * 0.65, spread: 1, twist: 3 },
      head: { bend: 4 + 0.45 * breath, twist: -16 + gaze },
      clavicle_R: { bend: 6, spread: 1 + rise }, clavicle_L: { spread: -1 + rise },
      upperarm_L: { spread: -31 + clearance, bend: -2 }, forearm_L: { bend: 19, twist: -5 },
      upperarm_R: { spread: -29 + clearance, bend: -3 }, forearm_R: { bend: 16 + breath },
    },
    // One gloved hand lies flat on the vest with its fingers over the shoulder strap. Lower it if the rig is removed.
    arms: onStrap ? {
      R: { wrist: [0.129, 1.316, -0.125 - build.bust * 0.0135], elbow: [0.81, -0.97, -0.1],
        fingers: [-0.67, 0.62, -0.09], palm: [-0.68, -0.2, 1] },
    } : undefined,
    hands: { R: onStrap ? strapHand : "relaxed", L: loose },
  };

  // The left glove rests against the dipped belt, shoulders turned away
  // from the weight-bearing hip. Keep her standing foot placement intact.
  if (suit === "nightflare" || suit === "corsair") return {
    joints: {
      ...poses.herStand.joints,
      spine: { bend: -5, spread: 6 + sway, twist: -6 },
      chest: { bend: -1.8 - 0.85 * breath, spread: 1.2 - sway * 0.65, twist: -6 },
      neck: { bend: 3, spread: -4, twist: 7 },
      head: { bend: 4 + 0.65 * breath, spread: -5, twist: 21 + gaze },
      clavicle_L: { bend: -3, spread: 1 + rise }, clavicle_R: { bend: 1, spread: -4 + rise },
      upperarm_R: { spread: -31, bend: -4 }, forearm_R: { bend: 13 + breath, twist: -8 },
    },
    arms: { L: { ...poses.herStand.arms.L, wrist: [-0.204 - build.waist * 0.016 - (gear.vest ? 0.036 : 0), 1.083, -0.044],
      fingers: [0.66, -0.62, -0.56] } },
    hands: { L: poses.herStand.hands.L, R: loose },
  };
  if (leftHip) return {
    joints: {
      ...poses.herStand.joints,
      spine: { bend: -4, spread: 7 + sway, twist: -5 },
      chest: { bend: 1 - 0.85 * breath, spread: 3 - sway * 0.65, twist: -7 },
      neck: { bend: 1, spread: -1.5, twist: 7 },
      head: { bend: 3 + 0.65 * breath, spread: -10, twist: 16 + gaze },
      clavicle_L: { bend: -3, spread: 1 + rise }, clavicle_R: { bend: 1, spread: -4 + rise },
      upperarm_R: { spread: -30 + clearance, bend: -5 }, forearm_R: { bend: 16 + breath, twist: -8 },
    },
    arms: { L: { ...poses.herStand.arms.L, wrist: [-0.195 - build.waist * 0.016 - (gear.vest ? 0.036 : 0), 1.075, suit === "lifeline" ? -0.053 : -0.067] } },
    hands: { L: poses.herStand.hands.L, R: loose },
  };

  // The jacket tied at the waist projects beyond the belt, even without a vest.
  const reach = (suit === "offDuty" ? 0.245 : 0.21) + 0.018 * Math.max(0, build.waist);
  return {
    joints: {
      ...poses.herSalute.joints,
      spine: { bend: -1.5, spread: 3 + sway, twist: 6 },
      chest: { bend: -2.5 - 0.8 * breath, spread: -3 - sway * 0.5, twist: 5 },
      neck: { bend: 3, spread: 1 }, head: { bend: -4 + 0.55 * breath, spread: 2, twist: -15 + gaze },
      clavicle_R: { bend: -3, spread: 2 + rise }, clavicle_L: { bend: -4, spread: -1 + rise },
      upperarm_L: { spread: -30 + clearance, bend: -4 }, forearm_L: { bend: 17 + breath, twist: 8 },
    },
    arms: { R: { wrist: [reach, 1.088, -0.038], elbow: [1, 0, 0.48], fingers: [-0.74, -0.45, -0.54], palm: [-0.67, -0.3, 0.67] } },
    hands: { R: poses.herStand.hands.L, L: loose },
  };
}
