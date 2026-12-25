import { part } from "../mass-component";

// Game mass allocations in metres from the flight asset's origin (+Z aft).
// Trapped fuel is added separately by calibratedMassBudget.
export const tomcatMassBudget = [
  part("Fuselage and inlets", 6200, [0, 0, -1.5], [3, 1.5, 15]),
  part("Wing structure and pivots", 2900, [0, 0, 1.8], [15, 0.4, 4.4]),
  part("Twin engines", 4000, [0, -0.43, 3.2], [4.2, 1.3, 5.2]),
  part("Empennage", 850, [0, 0.9, 6.6], [8, 3, 3]),
  part("Landing gear", 1000, [0, -0.9, -0.6], [4, 1.9, 7]),
  part("Cockpit and avionics", 1650, [0, 0.5, -5.6], [1.1, 1.5, 4]),
  part("Flight systems", 1340, [0, 0, -1.2], [3, 1, 7]),
  part("Crew and equipment", 200, [0, 0.55, -4.8], [0.6, 1.2, 2.1], "payload"),
  part("Internal fuel", 7000, [0, 0, 0.1], [4.6, 0.8, 5], "fuel"),
];

export const tomcatGeometry = {
  span: 19.55,
  height: 4.98,
  length: 19.12,
  wingArea: 53,
  meanAerodynamicChord: 3.3,
  quarterChordZ: 0.1,
  incidence: 0,
};

// Preserve the original game's 90 kn rotation on the short island course.
// Scale the lift curve together so the stall angle and mesh dimensions stay intact.
const islandLift = 2.2;
export const tomcatAerodynamics = {
  cl0: 0.075 * islandLift,
  liftSlope: 4.55 * islandLift,
  clMax: 1.55 * islandLift,
  clMin: -1.05 * islandLift,
  cd0: 0.036,
  efficiency: 0.77,
  sideslipDrag: 0.48,
  sideForceSlope: -0.82,
  gearDrag: 0.032,
  flapLift: 0.85 * islandLift,
  flapDrag: 0.04,
};

export const tomcatPropulsion = {
  kind: "jet",
  shaftPower: 0,
  efficiency: 0,
  staticThrust: 0,
  dryThrust: 145000,
  afterburningThrust: 245000,
  fuelRate: 1.5,
  thrustCenter: [0, -0.43, 3.5],
} as const;
