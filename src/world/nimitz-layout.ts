import { rangeWorld } from "./range-island";

// Metres in ship space, +x starboard, -z forward. The deck sits over deep
// water on Anvil Key's west side, with open sea beyond the bow.
export const nimitz = {
  name: "USS Nimitz",
  ...rangeWorld(-1080, 890),
  y: 19.2,
  heading: 0,
  length: 332.8,
  width: 76.8,
  code: "68",
  departureDirection: 1,
  short: false,
};

// CVN-68 overall dimensions from the Nimitz-class particulars. Shoulders,
// sponsons and landing area are estimates from overhead photographs.
// https://en.wikipedia.org/wiki/Nimitz-class_aircraft_carrier
// https://commons.wikimedia.org/wiki/File:Flugdeck_USS_Nimitz.jpg
// https://www.boneyardsafari.com/single-post/uss-nimitz-cvn-68
export const deckOutline: [number, number][] = [
  [-13.1, -166.4],
  [12.8, -166.4],
  [13.9, -163.5],
  [18.8, -85],
  [36.2, -59],
  [36.2, 118],
  [33, 118],
  [30.5, 140],
  [19, 151],
  [17.8, 164.5],
  [15.8, 166.4],
  [-15.8, 166.4],
  [-17.2, 164],
  [-20, 129],
  [-36.4, 124],
  [-36.4, 30],
  [-38.4, 13],
  [-40.6, -20],
  [-40.6, -54.5],
  [-19.1, -84.5],
  [-14.1, -163.5],
];
export const elevators = [
  [1, -9],
  [1, 31],
  [1, 103],
  [-1, 104],
] as const;
export const bridge = { x: 29, z: 68 };
export const catapult = { x: -8.6, z: -44, stroke: 104 };

/** The three elapsed times come from the fixed simulation, including during replay. */
export type DeckMotion = {
  axleZ: number;
  power: number;
  setup: number;
  stroke: number;
  recovery: number;
};

export function onDeck(x: number, z: number) {
  x -= nimitz.x;
  z -= nimitz.z;
  if (Math.abs(z) > nimitz.length / 2 || Math.abs(x) > 41) return false;
  let inside = false;
  for (let i = 0, j = deckOutline.length - 1; i < deckOutline.length; j = i++) {
    const [ax, az] = deckOutline[i],
      [bx, bz] = deckOutline[j];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
  }
  return inside;
}

// Match the oblique centreline and the four pairs of painted tick marks.
// Wires are numbered in the order a returning aircraft crosses them.
export const landingAngle = (8.25 * Math.PI) / 180;
export const landingSin = Math.sin(landingAngle);
export const landingCos = Math.cos(landingAngle);
export function landingPoint(distance: number, across = 0) {
  return {
    x: 3 - distance * landingSin + across * landingCos,
    z: 167 - distance * landingCos - across * landingSin,
  };
}
export const deckWires = [44, 55, 66, 77].map((distance) => ({
  center: landingPoint(distance),
  left: landingPoint(distance, -11.5),
  right: landingPoint(distance, 11.5),
}));
export const wireHeight = 0.075;
export type WirePose = { index: number; x: number; y: number; z: number };
