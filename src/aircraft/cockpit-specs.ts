import type { AircraftId } from "./aircraft";
import type { CockpitSpec } from "./cockpit-state";
import { F15C_HUD } from "./cockpit-avionics";
import aureliaGauges from "./aurelia/cockpit-gauges.json";
import f15cGauges from "./f15c/cockpit-gauges.json";
import { F15C_PILOT_EYE } from "./f15c/design";
import finchGauges from "./finch/cockpit-gauges.json";
import heronGauges from "./heron/cockpit-gauges.json";
import peregrineGauges from "./peregrine/cockpit-gauges.json";
import stormbirdGauges from "./stormbird/cockpit-gauges.json";
import { STORMBIRD_PILOT_EYE } from "./stormbird/stormbird-config";

/** Aircraft with a detailed Blender cockpit. Built by scripts/build-cockpit.py. */
export const cockpitSpecs: Partial<Record<AircraftId, CockpitSpec>> = {
  f15c: {
    url: "/assets/cockpits/f15c.glb",
    eye: F15C_PILOT_EYE,
    lookDown: 0.26,
    replaces: ["Cockpit_fixed", "Cockpit_well"],
    gauges: f15cGauges,
    fuelPounds: 13455,
    throttle: { idle: -0.078, travel: 0.238 },
    // Full roll keeps the grip clear of the seated pilot's thighs, even with the stick pulled back.
    stick: { pitch: 0.2, roll: 0.15 },
    screens: [
      { node: "Screen_VSD", kind: "radar", width: 384, height: 384 },
      { node: "Screen_TEWS", kind: "threat", width: 384, height: 384 },
      { node: "Screen_MPCD", kind: "map", width: 512, height: 512 },
      { node: "Screen_UFC", kind: "readout", width: 512, height: 168 },
      { node: "Screen_HUD", kind: "hud", width: 640, height: 610 },
    ],
    hud: F15C_HUD,
    panelLight: "#ffd9a0",
  },
  peregrine: {
    url: "/assets/cockpits/peregrine.glb",
    eye: [0, 1.83, -6.6],
    lookDown: 0.26,
    readDown: 0.72,
    // Painted exterior arches would show through as pale bands so close to the eye.
    replaces: ["Canopy forward arch", "Windscreen rear arch", "Windscreen | Duct interiors | carbon"],
    carve: { min: [-0.98, 3.05, -10.95], max: [0.98, 5.3, -5.9], keep: /glaz|canopy|windscreen|arch/i },
    gauges: peregrineGauges,
    fuelPounds: 4111,
    throttle: { idle: -0.04, travel: 0.22 },
    stick: { pitch: 0.2, roll: 0.18 },
    screens: [
      { node: "Screen_MFD_L", kind: "map", width: 512, height: 512 },
      { node: "Screen_MFD_C", kind: "radar", width: 384, height: 384 },
      { node: "Screen_MFD_R", kind: "engines", width: 512, height: 512 },
      { node: "Screen_UFC", kind: "readout", width: 512, height: 124 },
      { node: "Screen_HUD", kind: "hud", width: 640, height: 571 },
    ],
    hud: { distance: 0.54, height: 0.2, eyeAbove: 0.03 },
    plan: [[0, -114], [10, -80], [18, -32], [26, -13], [79, 43], [79, 55], [19, 48], [16, 81], [38, 104], [38, 114], [0, 111]],
    panelLight: "#c4ffd8",
  },
  stormbird: {
    url: "/assets/cockpits/stormbird.glb",
    eye: STORMBIRD_PILOT_EYE,
    lookDown: 0.26,
    readDown: 0.66,
    replaces: [],
    // The old cockpit is baked into the airframe meshes, so it can only be cut out.
    carve: { min: [-0.59, 1.55, -6.25], max: [0.59, 2.96, -2.98], keep: /canopy|actuator/i },
    gauges: stormbirdGauges,
    fuelPounds: 6884,
    throttle: { idle: -0.04, travel: 0.22 },
    stick: { pitch: 0.16, roll: 0.18 },
    screens: [
      { node: "Screen_MFD_L", kind: "flight", width: 512, height: 512 },
      { node: "Screen_MFD_R", kind: "map", width: 512, height: 512 },
      { node: "Screen_UFC", kind: "readout", width: 512, height: 102 },
      { node: "Screen_HUD", kind: "hud", width: 640, height: 500 },
    ],
    hud: { distance: 0.67, height: 0.2, eyeAbove: 0.033 },
    plan: [[0, -117], [7, -91], [13, -38], [24, -32], [27, -8], [90, 42], [90, 55], [28, 68], [52, 86], [52, 102], [24, 113], [0, 115]],
    panelLight: "#ffd9a0",
  },
  aurelia: {
    url: "/assets/cockpits/aurelia.glb",
    // The left seat of the Phenom 300E-based airframe, at the height of its own pilot eye and 0.72 m from the panel.
    eye: [-0.32, 1.455, -5.92],
    lookDown: 0.26,
    readDown: 0.6,
    // The airframe's simple flight deck; its glareshield deck under the windshield stays.
    replaces: [
      "Cockpit_floor", "Pilot_seat_Left_mount", "Pilot_seat_Right_mount", "Yoke_Left_mount", "Yoke_Right_mount",
      "Centre_pedestal_mount", "Instrument_panel_mount", "Pedal_assembly_-1_-1_mount", "Pedal_assembly_-1_1_mount",
      "Pedal_assembly_1_-1_mount", "Pedal_assembly_1_1_mount", "Cockpit_partition",
    ],
    // Skin and forward liner touching the deck are cut; the new liner replaces them. Glass and seals stay.
    carve: {
      min: [-1.2, 1.62, -7.3],
      max: [1.2, 3.6, -5.15],
      keep: /(^|\/)(Cockpit|Flight_deck|Windshield_-?1_seal|Cockpit_side_window_-?1_seal)(\/|$)/,
      touching: true,
    },
    gauges: aureliaGauges,
    fuelPounds: 2136,
    // Stops short of the tilt panel, which reaches back over the front of the pedestal.
    throttle: { idle: -0.1, travel: 0.18 },
    stick: { pitch: 0.14, roll: 0.5 },
    // The Citation CJ4 specification's suite: 8 x 10 inch portrait displays, standby instrument and CDUs.
    screens: [
      { node: "Screen_PFD", kind: "pfd", width: 512, height: 640 },
      { node: "Screen_MFD_L", kind: "mfd-nav", width: 512, height: 640 },
      { node: "Screen_MFD_R", kind: "mfd-systems", width: 512, height: 640 },
      { node: "Screen_ESIS", kind: "esis", width: 256, height: 256 },
      { node: "Screen_CDU", kind: "cdu", width: 384, height: 240 },
    ],
    panelLight: "#ffe3b8",
  },
  finch: {
    url: "/assets/cockpits/finch.glb",
    eye: [-0.3, 1.01, 0],
    lookDown: 0.26,
    readDown: 0.63,
    // The airframe's simple cabin and the screens that hung on its panel. Its canopy, struts and fuel cell stay.
    replaces: [
      ...["brushed aluminium", "piston stainless", "rubber seals", "satin graphite"].map((finish) => `Cockpit • Cabin • ${finish}`), "Cockpit • Seats • charcoal upholstery",
      "ControlStick_Left", "ControlStick_Right", "DashboardHousing", "InstrumentPanel", "Mixture", "Throttle", "Power legends", "RearCabinBulkhead", "Seat_Left", "Seat_Right", "Cockpit_live_displays",
      ...["Left_-1", "Left_1", "Right_-1", "Right_1"].map((pedal) => `RudderPedal_${pedal}`),
    ],
    // The wing's centre section and loose mounting feet inside the cabin.
    carve: { min: [-0.62, -0.28, -1.3], max: [0.62, 0.62, 0.82], keep: /^(Fuselage|Canopy)/ },
    gauges: finchGauges,
    fuelPounds: 206,
    throttle: { idle: -0.02, travel: 0.17 },
    stick: { pitch: 0.2, roll: 0.15 },
    screens: [
      { node: "Screen_PFD", kind: "light-pfd", width: 640, height: 480 },
      { node: "Screen_MFD", kind: "light-mfd", width: 640, height: 480 },
    ],
    propeller: { aircraft: "finch", kind: "piston", idleRpm: 800, maxRpm: 2500, neverExceedKnots: 160 },
    panelLight: "#ffe3b8",
  },
  heron: {
    url: "/assets/cockpits/heron.glb",
    eye: [-0.4, 0.56, -1],
    lookDown: 0.26,
    readDown: 0.59,
    // The airframe's simple panel, yokes and front seats, with the screens that hung on them.
    replaces: [
      "Instrument_panel", "Display_bezel_-0.42", "Display_bezel_0", "Display_bezel_0.42", "Panel_support_-0.61", "Panel_support_0.61",
      "Throttle_pedestal", "Throttle_lever", "Throttle_handle", "Windshield_post", "Window_frames", "Cockpit_live_displays",
      ...["-0.4", "0.4"].flatMap((x) => [`Yoke_column_${x}`, `Yoke_crossbar_${x}`, `Yoke_grip_${x}_-1`, `Yoke_grip_${x}_1`]),
      ...["-1", "1"].flatMap((side) => [`Seat_cushion_0_${side}`, `Seat_back_0_${side}`, `Seat_pedestal_0_${side}`]),
    ],
    // The bare cabin wall ahead of the new frame behind the seats. Skin and glass stay whole.
    carve: {
      min: [-0.9, -0.62, -4.1],
      max: [0.9, 0.9, -0.49],
      keep: /^(Fuselage|Windshield|Crew_window_(Left|Right)|Cabin_window_(Left|Right)_1)$/,
      touching: true,
    },
    gauges: heronGauges,
    fuelPounds: 2312,
    throttle: { idle: -0.05, travel: 0.15 },
    stick: { pitch: 0.12, roll: 0.5 },
    screens: [
      { node: "Screen_PFD", kind: "light-pfd", width: 640, height: 480 },
      { node: "Screen_MFD", kind: "light-mfd", width: 640, height: 480 },
    ],
    propeller: { aircraft: "heron", kind: "turboprop", idleRpm: 600, maxRpm: 1900, flapKnots: 125, neverExceedKnots: 175 },
    panelLight: "#ffe3b8",
  },
};
