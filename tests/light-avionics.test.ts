import { describe, expect, test } from "bun:test";
import * as T from "three";
import { cockpitSpecs } from "../src/aircraft/cockpit-specs";
import { cockpitDriver, gaugeValues, type CockpitSpec, type CockpitState } from "../src/aircraft/cockpit-state";
import { advancePropeller } from "../src/aircraft/finch/propeller";
import { drawLightMfd, drawLightPfd, lightDeck } from "../src/aircraft/light-avionics";
import { fuelInstallation } from "../src/flight/fuel-loading";
import { flightProfiles } from "../src/flight/flight-profiles";
import { runways } from "../src/world/terrain";

const KNOTS = 1.943844;
const cruise: CockpitState = {
  time: 100, mode: "flight", speed: 60, altitude: 1000, pitch: 0.03, roll: 0, heading: Math.PI / 2, verticalSpeed: 2.54,
  power: 0.6, fuel: 0.5, x: 0, z: 0, engineOut: false, stall: false, aoa: 3, gLoad: 1, gear: 1, flaps: 0,
  stick: { pitch: 0, roll: 0, yaw: 0 }, speedBrake: 0, night: false, grounded: false, slowingToLand: false,
  approachKnots: 81, target: null, contacts: [], stores: null, wind: { x: 0, z: 5 },
};
const light = (["heron", "finch"] as const).flatMap((id) => (cockpitSpecs[id] ? [[id, cockpitSpecs[id] as CockpitSpec] as const] : []));

function recorder() {
  const texts: string[] = [];
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key) => (key === "fillText" ? (value: string) => texts.push(String(value)) : key in target ? target[key as string] : () => {}),
    set: (target, key, value) => ((target[key as string] = value), true),
  }) as unknown as CanvasRenderingContext2D;
  return { context, texts };
}

/** A bare cabin with just the named nodes; lamps get a printed key to light. */
function drive(spec: CockpitSpec, names: string[], s: CockpitState) {
  const cabin = new T.Group();
  const nodes = Object.fromEntries(names.map((name) => {
    const node = new T.Group();
    node.name = name;
    if (name.includes("Lamp_")) node.add(new T.Mesh(new T.BoxGeometry(), Object.assign(new T.MeshStandardMaterial({ map: new T.Texture() }), { name: "Cockpit atlas" })));
    cabin.add(node);
    return [name, node];
  }));
  const driver = cockpitDriver(spec, { screens: false });
  driver.bind(cabin);
  driver.update(s, 10);
  const lamp = (name: string) => (nodes[name].children[0] as T.Mesh).material as T.MeshStandardMaterial;
  return { nodes, lamp, update: (next: CockpitState) => driver.update(next, 10) };
}

describe("the light aircraft are fitted out", () => {
  test("the Heron has its own detail cockpit", () => {
    expect(cockpitSpecs.heron?.propeller?.kind).toBe("turboprop");
  });
  for (const [id, spec] of light) {
    test(`${id}: the fuel figures use the tanks the game burns from`, () => {
      expect(spec.fuelPounds).toBeCloseTo(fuelInstallation(id).usableFuelKg * 2.20462, -1);
    });
  }
});

describe("propeller engine readings", () => {
  for (const [id, spec] of light) {
    const read = (s: Partial<CockpitState>) => gaugeValues({ ...cruise, ...s }, spec.fuelPounds, spec.propeller);
    test(`${id}: every dial has a reading`, () => {
      const values = read({});
      for (const gauge of Object.keys(spec.gauges.gauges)) expect(Number.isFinite(values[gauge])).toBe(true);
    });
    test(`${id}: the propeller turns at the speed the game spins it`, () => {
      expect(read({ power: 0 }).prop_rpm).toBe(spec.propeller!.idleRpm);
      expect(read({ power: 1 }).prop_rpm).toBe(spec.propeller!.maxRpm);
    });
    test(`${id}: a dead engine makes no oil pressure or fuel flow`, () => {
      const dead = read({ engineOut: true });
      expect(dead.oil_pressure).toBe(0);
      expect(dead.fuel_flow).toBe(0);
      const spun = advancePropeller({ angle: 0, rpm: 0 }, { throttle: 0.6, airspeed: cruise.speed, damage: 0, engineOut: true, crashed: false }, 60);
      expect(dead.prop_rpm).toBeCloseTo(spun.rpm, 3);
    });
    test(`${id}: more power means more fuel flow`, () => {
      expect(read({ power: 1 }).fuel_flow).toBeGreaterThan(read({ power: 0.3 }).fuel_flow);
    });
  }
  test("the Heron's torque follows its power and the flap dial its flaps", () => {
    const spec = cockpitSpecs.heron!;
    const values = gaugeValues({ ...cruise, power: 0.75, flaps: 0.5 }, spec.fuelPounds, spec.propeller);
    expect(values.torque).toBeCloseTo(75, 5);
    expect(values.flaps).toBeCloseTo(50, 5);
  });
});

describe("the light aircraft's controls", () => {
  const heron = cockpitSpecs.heron!;
  test("one power lever moves forward with power", () => {
    const { nodes, update } = drive(heron, ["Throttle_power"], { ...cruise, power: 0 });
    const idle = nodes.Throttle_power.position.z;
    update({ ...cruise, power: 1 });
    expect(nodes.Throttle_power.position.z).toBeCloseTo(idle - heron.throttle.travel, 5);
  });
  test("the flap handle goes down with the flaps", () => {
    const { nodes, update } = drive(heron, ["Flap_handle"], cruise);
    const up = new T.Vector3(0, 0, 1).applyQuaternion(nodes.Flap_handle.quaternion).y;
    update({ ...cruise, flaps: 1 });
    expect(new T.Vector3(0, 0, 1).applyQuaternion(nodes.Flap_handle.quaternion).y).toBeLessThan(up - 0.3);
  });
  test("the wet compass card stays put while the aircraft turns round it", () => {
    const { nodes, update } = drive(heron, ["Compass_card"], { ...cruise, heading: 0 });
    update({ ...cruise, heading: 0.5 });
    // Seen from above, the aircraft has turned right by half a radian and the card left by the same.
    const card = new T.Vector3(0, 0, -1).applyQuaternion(nodes.Compass_card.quaternion);
    expect(Math.atan2(card.x, -card.z)).toBeCloseTo(-0.5, 5);
  });
  test("warning keys light for what they say, and their lettering stays readable", () => {
    const names = ["Lamp_master", "Lamp_master_warning", "Lamp_oil", "Lamp_generator", "Lamp_fuel_low", "Lamp_stall"];
    const { lamp, update } = drive(heron, names, cruise);
    const lit = () => names.filter((name) => lamp(name).emissiveIntensity > 0);
    expect(lit()).toEqual([]);
    update({ ...cruise, engineOut: true });
    expect(lit()).toEqual(["Lamp_master", "Lamp_master_warning", "Lamp_oil", "Lamp_generator"]);
    update({ ...cruise, fuel: 0.05 });
    expect(lit()).toEqual(["Lamp_master", "Lamp_fuel_low"]);
    update({ ...cruise, stall: true });
    expect(lit()).toEqual(["Lamp_master", "Lamp_master_warning", "Lamp_stall"]);
    for (const name of names) expect(lamp(name).emissiveMap).toBe(lamp(name).map);
    expect(lamp("Lamp_master_warning").emissive.r).toBeGreaterThan(lamp("Lamp_master_warning").emissive.g * 4);
  });
});

describe("the light aircraft's screens", () => {
  for (const [id, spec] of light) {
    const draw = (page: typeof drawLightPfd, s: Partial<CockpitState>) => {
      const { context, texts } = recorder();
      const state = { ...cruise, ...s };
      page(context, 640, 480, state, lightDeck(state, spec), undefined);
      return texts;
    };
    test(`${id}: flight display shows speed, altitude, heading and the way ahead`, () => {
      const target = { x: 1852 * 3, z: 0, name: "Palm Bay" };
      const texts = draw(drawLightPfd, { target });
      expect(texts).toContain(String(Math.round(60 * KNOTS)));
      expect(texts).toContain("3280");
      expect(texts).toContain("090");
      expect(texts).toContain("PALM BAY");
      expect(texts).toContain("3.0 NM");
    });
    test(`${id}: speed tape marks its own rotation and approach speeds`, () => {
      const deck = lightDeck(cruise, spec);
      expect(deck.vSpeeds).toEqual([["R", flightProfiles[id].rotationKnots], ["RF", cruise.approachKnots]]);
      expect(deck.stallKnots).toBeCloseTo(flightProfiles[id].stallSpeed * KNOTS, 5);
    });
    test(`${id}: flight display warns of a stall, a dead engine and low fuel`, () => {
      expect(draw(drawLightPfd, { stall: true })).toContain("STALL");
      expect(draw(drawLightPfd, { engineOut: true })).toContain("ENGINE OUT");
      expect(draw(drawLightPfd, { fuel: 0.05 })).toContain("LOW FUEL");
      expect(draw(drawLightPfd, {})).not.toContain("STALL");
    });
    test(`${id}: map page shows the engine, the fuel and the runways`, () => {
      const texts = draw(drawLightMfd, { x: runways[0].x, z: runways[0].z });
      const values = gaugeValues(cruise, spec.fuelPounds, spec.propeller);
      expect(texts).toContain(String(Math.round(values.fuel)));
      expect(texts).toContain(runways[0].code);
      expect(texts).toContain(id === "heron" ? "TRQ %" : "RPM");
    });
  }
});
