import { aircraftDesign } from "./aircraft-design";
import type { CockpitState } from "./cockpit-state";

/** The single engine of a propeller aircraft, for cockpits with one power lever and fixed wheels. */
export type PropellerSpec = {
  aircraft: "finch" | "heron";
  kind: "turboprop" | "piston";
  /** The speeds the game spins the propeller between. */
  idleRpm: number;
  maxRpm: number;
  /** Limits marked on the speed tape, in knots. Without flaps there is no flap limit. */
  flapKnots?: number;
  neverExceedKnots: number;
};
export type EngineBar = { id: string; label: string; low: number; high: number; green: readonly [number, number]; digits?: number };

const LITRES_PER_GALLON = 3.785;
const PISTON_FUEL_KG_PER_LITRE = 0.72;

/** The engine column of the map display, top to bottom. */
export const ENGINE_BARS: Record<PropellerSpec["kind"], readonly EngineBar[]> = {
  turboprop: [
    { id: "torque", label: "TRQ %", low: 0, high: 120, green: [10, 100] },
    { id: "itt", label: "ITT C", low: 200, high: 1000, green: [400, 805] },
    { id: "gas_generator", label: "NG %", low: 0, high: 110, green: [60, 101] },
    { id: "prop_rpm", label: "PROP", low: 0, high: 2100, green: [600, 1900] },
    { id: "oil_pressure", label: "OIL PSI", low: 0, high: 140, green: [80, 110] },
    { id: "oil_temperature", label: "OIL C", low: 0, high: 110, green: [40, 100] },
    { id: "fuel_flow", label: "FF PPH", low: 0, high: 800, green: [0, 800] },
  ],
  piston: [
    { id: "prop_rpm", label: "RPM", low: 0, high: 2800, green: [800, 2500] },
    { id: "manifold", label: "MAN IN", low: 10, high: 32, green: [10, 29.5], digits: 1 },
    { id: "fuel_flow", label: "FF GPH", low: 0, high: 14, green: [0, 12], digits: 1 },
    { id: "oil_pressure", label: "OIL PSI", low: 0, high: 110, green: [50, 90] },
    { id: "oil_temperature", label: "OIL F", low: 75, high: 245, green: [100, 220] },
    { id: "exhaust", label: "EGT F", low: 1000, high: 1600, green: [1000, 1500] },
    { id: "cylinder", label: "CHT F", low: 100, high: 500, green: [200, 420] },
  ],
};

/** What the engine instruments read. Speed and fuel flow are the game's own; the rest is estimated from power. */
export function propellerReadings(s: CockpitState, engine: PropellerSpec): Record<string, number> {
  const out = s.engineOut;
  const power = Math.min(1, Math.max(0, s.power));
  const kgPerHour = out ? 0 : aircraftDesign(engine.aircraft).propulsion.fuelRate * 3600 * Math.max(0.08, power);
  // A stopped engine is turned by the air alone, as in the propeller's own animation.
  const prop_rpm = out ? Math.min(650, Math.max(0, s.speed - 5) * 12) : engine.idleRpm + power * (engine.maxRpm - engine.idleRpm);
  if (engine.kind === "turboprop")
    return {
      prop_rpm,
      torque: out ? 0 : power * 100,
      itt: out ? 200 : 520 + 240 * power,
      gas_generator: out ? Math.min(18, s.speed * 0.15) : 62 + 38 * power,
      oil_pressure: out ? 0 : 88 + 14 * power,
      oil_temperature: out ? 40 : 58 + 22 * power,
      fuel_flow: kgPerHour * 2.20462,
    };
  return {
    prop_rpm,
    manifold: out ? 29.9 : 11 + 18 * power,
    oil_pressure: out ? 0 : 56 + 24 * power,
    oil_temperature: out ? 120 : 165 + 35 * power,
    exhaust: out ? 200 : 1090 + 340 * power,
    cylinder: out ? 180 : 290 + 100 * power,
    fuel_flow: kgPerHour / PISTON_FUEL_KG_PER_LITRE / LITRES_PER_GALLON,
  };
}
