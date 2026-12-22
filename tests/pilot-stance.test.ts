import { expect, test } from "bun:test";
import { type SkinnedMesh, Vector3 } from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { defaultOutfit, defaultWoman, flightSuits, parseOutfit, presetOutfit, presetsFor, shape, tactical } from "../src/aircraft/pilot-outfit";
import rig from "../src/aircraft/pilot-rig.json";
import { PilotSkeleton } from "../src/aircraft/pilot-skeleton";
import { lockerEyes, lockerPose } from "../src/aircraft/pilot-stance";

const redline = flightSuits.find(({ outfit }) => outfit.suit === "redline")!.outfit;

test("Tactical is a women's standard preset with a full rig and the pilot's own callsign", () => {
  expect(presetsFor("man").standard.some(({ name }) => name === "Tactical")).toBe(false);
  const ready = presetsFor("woman").standard.find(({ name }) => name === "Tactical")!;
  const outfit = presetOutfit(ready, { ...defaultWoman, callsign: "RAVEN" });
  expect(parseOutfit(JSON.parse(JSON.stringify(outfit)))).toEqual({ ...tactical, callsign: "RAVEN" });
  expect(outfit.suit).toBeUndefined();
  expect(outfit.gear.harness && outfit.gear.vest && outfit.gear.mask).toBe(true);
  expect(lockerPose(outfit).arms?.R?.wrist[1]).toBeGreaterThan(1.25);
  for (const gear of [{ harness: false }, { vest: false }, { collar: true }]) {
    expect(lockerPose({ ...outfit, gear: { ...outfit.gear, ...gear } }).arms).toBeUndefined();
  }
  expect(lockerPose(defaultWoman).arms?.R?.wrist[1]).toBeLessThan(1.12);
  expect(lockerPose(redline).arms?.L?.wrist[0]).toBeLessThan(0);
  expect(lockerPose(defaultOutfit).arms).toBeUndefined();
});

test("idle motion leaves both soles planted, reaches each hand target and resets cleanly for flight", async () => {
  const { scene } = await loadGeometryOnly(new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url));
  scene.updateMatrixWorld(true);
  const skeleton = new PilotSkeleton(scene);
  const mesh = scene.getObjectByName("Pilot_body") as SkinnedMesh;
  const parts = mesh.geometry.getAttribute("_part"), pos = mesh.geometry.getAttribute("position");
  const soles: number[] = [];
  for (let i = 0; i < pos.count; i++) if (rig.parts[parts.getX(i)] === "boots" && pos.getY(i) < 0.006) soles.push(i);
  expect(soles.length).toBeGreaterThan(10);
  const joint = (name: string) => skeleton.position(skeleton.bone(name));
  const anchors = () => ["head", "hand_L", "hand_R", "hips"].map(joint);
  skeleton.pose("seated");
  const seated = anchors();
  for (const outfit of [defaultOutfit, tactical, ...flightSuits.map(({ outfit }) => outfit)]) {
    shape(mesh, outfit);
    const still = lockerPose(outfit);
    expect(lockerPose(outfit, NaN)).toEqual(still);
    skeleton.pose(still);
    scene.updateMatrixWorld(true);
    const head = joint("head");
    const boots = soles.map(i => mesh.getVertexPosition(i, new Vector3()));
    expect(Math.max(...boots.map(p => Math.abs(p.y)))).toBeLessThan(0.014);
    let excursion = 0;
    for (const time of [1, 3, 6, 9]) {
      const now = lockerPose(outfit, time);
      skeleton.pose(now);
      scene.updateMatrixWorld(true);
      excursion = Math.max(excursion, joint("head").distanceTo(head));
      for (const [side, arm] of Object.entries(now.arms ?? {})) {
        expect(joint("hand_" + side).distanceTo(new Vector3(...arm.wrist))).toBeLessThan(0.002);
      }
      const movement = soles.map((i, n) => mesh.getVertexPosition(i, new Vector3()).distanceTo(boots[n]));
      expect(Math.max(...movement)).toBeLessThan(0.0001);
    }
    expect(excursion).toBeWithin(0.003, 0.03);
    skeleton.pose("seated");
    expect(anchors()).toEqual(seated);
  }
});

test("the portrait blinks briefly, with the lids open in the still frame", () => {
  expect(lockerEyes(0)).toEqual({ blink: 0, glance: 0 });
  for (const t of [2.5, 7.3, 11.1, 15.5]) {
    expect(lockerEyes(t - 0.1).blink).toBe(0);
    expect(lockerEyes(t).blink).toBeCloseTo(1);
    expect(lockerEyes(t + 0.1).blink).toBeGreaterThan(0);
    expect(lockerEyes(t + 0.15).blink).toBe(0);
  }
});
