/** Aircraft-owned definitions included in offline report source fingerprints. */
export const aircraftDefinitionSources = [
  "src/aircraft/mass-component.ts",
  "src/aircraft/estimated-tank.ts",
  "src/aircraft/tern/contact.ts",
  "src/aircraft/tern/effects.ts",
  "src/aircraft/tern/cues.ts",
  "src/aircraft/tern/shots.json",
  "src/aircraft/tomcat/fuel.ts",
  "src/aircraft/tomcat/mechanisms.ts",
  "src/aircraft/tomcat/effects.ts",
  "src/aircraft/tomcat/gear-rig.ts",
  "src/aircraft/heron/fuel.ts",
  "src/aircraft/heron/fuel-geometry.json",
  "src/aircraft/heron/aerodynamics.json",
  "src/aircraft/heron/geometry.json",
  "src/aircraft/heron/collision.json",
  "src/aircraft/f15c/fuel.ts",
  "src/aircraft/f15c/mechanisms.ts",
  "src/aircraft/f15c/geometry.json",
  "src/aircraft/f15c/collision.json",
  "src/aircraft/f15c/effects.ts",
  "src/aircraft/aurelia/flight-model.ts",
  ...["finch", "peregrine", "aurelia", "stormbird", "heron", "f15c", "tomcat"].flatMap((id) =>
    ["design.ts", "landing-gear.ts", "systems.ts"].map(
      (file) => `src/aircraft/${id}/${file}`,
    ),
  ),
];
