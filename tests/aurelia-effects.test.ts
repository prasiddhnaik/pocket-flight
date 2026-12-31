import { beforeAll, expect, test } from "bun:test";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { AureliaEffects } from "../src/aircraft/aurelia/aurelia-effects";
import { initialJetInput } from "../src/aircraft/jet-effects";
let gltf: Pick<GLTF, "scene" | "animations">;
beforeAll(async () => {
  const loaded = await loadGeometryOnly(
    new URL("../public/assets/aurelia-flight.glb", import.meta.url),
    true,
  );
  gltf = loaded;
});
test("fan phase never reverses on shutdown and paused replay does not advance it", () => {
  const e = new AureliaEffects(gltf.scene, gltf.animations),
    i = initialJetInput();
  e.motion.rpm = 0.9;
  e.update(0.01, i);
  expect(e.motion.fanPhase).toBeGreaterThan(0);
  const phase = e.motion.fanPhase;
  e.update(0, i);
  expect(e.motion.fanPhase).toBe(phase);
  expect(e.motion.burner).toBe(0);
});

test("touchdown compression never translates Aurelia's fixed gear mounts", () => {
  const e = new AureliaEffects(gltf.scene, gltf.animations);
  const gear = gltf.scene.getObjectByName("LandingGear")!;
  const mounted = gear.position.clone();
  e.setSuspension(0.16);
  expect(gear.position.distanceTo(mounted)).toBeLessThan(0.00001);
  e.setSuspension(0);
});
