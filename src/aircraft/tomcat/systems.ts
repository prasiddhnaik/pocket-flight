// Concept allowances for the simulator's electrical and hydraulic loads.
export const tomcatSystems = {
  model: "Tomcat-205",
  architecture:
    "Twin jets, variable-sweep wings, hydraulic controls and retractable gear",
  busVolts: 28,
  batteryVolts: 24,
  batteryCount: 1,
  batteryAh: 40,
  generatorCount: 2,
  generatorWatts: 30000,
  essentialWatts: 4200,
  peakWatts: 21000,
  avionicsModules: 9,
  hydraulicCircuits: 2,
  accumulatorCount: 2,
  pressureMPa: 20.7,
  pumpLitresPerMinute: 22,
  pumpEfficiency: 0.82,
  fuelPumpsPerWing: 1,
};
