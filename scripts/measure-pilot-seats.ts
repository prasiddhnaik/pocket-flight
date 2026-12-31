// Measures where the pilot's eye, hands and feet go in each aircraft: bun scripts/measure-pilot-seats.ts [--check]
// Reads the detail cockpits and the Tomcat model; writes src/aircraft/pilot-seats.json in aircraft-group metres.
import * as T from "three";
import { loadGeometryOnly } from "./geometry-loader";
import { sceneY } from "./fit/load";
import { cockpitSpecs } from "../src/aircraft/cockpit-specs";
import type { pilotSeats } from "../src/aircraft/pilot";

type V = [number, number, number];
type Q = [number, number, number, number];
export type MeasuredGrip =
  | { kind: "stick"; pivot: V; rest: Q; grip: V }
  | { kind: "yoke"; base: V; rest: Q; wheel: V; wheelRest: Q; grip: V }
  | { kind: "throttle"; at: V }
  | { kind: "fixed"; at: V }
  | { kind: "thigh" };
export type MeasuredSeat = { eye: V; right: MeasuredGrip; left: MeasuredGrip; pedals: [V, V]; pedalsMove: boolean };

const asset = (file: string) => new URL(`../public/assets/${file}`, import.meta.url);
const round = (values: ArrayLike<number>) => Array.from(values, (v) => Math.round(v * 10000) / 10000);
const v = (p: T.Vector3) => round(p.toArray()) as V;
const q = (r: T.Quaternion) => round(r.toArray()) as Q;
// Palm centres in each control's own frame, from scripts/cockpit/kit.py (game axes: y up, z aft).
const STICK_PALM = new T.Vector3(0, 0.56, 0.03);
const SIDE_STICK_PALM = new T.Vector3(0, 0.14, -0.015);
const THROTTLE_PALM = new T.Vector3(0, 0.12, -0.01);
const POWER_LEVER_PALM = new T.Vector3(0, 0.1, 0);
const YOKE_PALM = new T.Vector3(-0.112, 0.045, 0.008);
const PEDAL_BALL = new T.Vector3(0, 0.12, -0.02);

async function cockpit(id: "f15c" | "peregrine" | "stormbird" | "aurelia" | "heron" | "finch"): Promise<MeasuredSeat> {
  const { scene } = await loadGeometryOnly(asset(`cockpits/${id}.glb`));
  // The cockpit root undoes the flight model's scale; in the aircraft group everything is in metres.
  scene.getObjectByName(`${id}_cockpit`)!.scale.setScalar(1);
  scene.position.y = sceneY[id];
  scene.updateMatrixWorld(true);
  const node = (name: string) => {
    const found = scene.getObjectByName(name);
    if (!found) throw new Error(`${id} cockpit is missing ${name}`);
    return found;
  };
  const at = (name: string, local = new T.Vector3()) => node(name).localToWorld(local.clone());
  const throttle = cockpitSpecs[id]!.propeller
    ? at("Throttle_power", POWER_LEVER_PALM)
    : at("Throttle_left", THROTTLE_PALM).add(at("Throttle_right", THROTTLE_PALM)).multiplyScalar(0.5);
  const pedals: [V, V] = [v(at("Pedal_left", PEDAL_BALL)), v(at("Pedal_right", PEDAL_BALL))];
  const eye = cockpitSpecs[id]!.eye.slice() as V;
  if (id === "aurelia" || id === "heron") {
    const base = node("Yoke_left"), wheel = node("Yoke_left_wheel");
    return {
      eye, pedals, pedalsMove: true,
      left: { kind: "yoke", base: v(base.getWorldPosition(new T.Vector3())), rest: q(base.getWorldQuaternion(new T.Quaternion())), wheel: v(wheel.position), wheelRest: q(wheel.quaternion), grip: v(YOKE_PALM) },
      right: { kind: "throttle", at: v(throttle) },
    };
  }
  const stick = node("Stick");
  return {
    eye, pedals, pedalsMove: true,
    right: { kind: "stick", pivot: v(stick.getWorldPosition(new T.Vector3())), rest: q(stick.getWorldQuaternion(new T.Quaternion())), grip: v(id === "stormbird" ? SIDE_STICK_PALM : STICK_PALM) },
    left: { kind: "throttle", at: v(throttle) },
  };
}

// Tomcat's baked controls live in the airframe, with a half-turn about Y.
// Report the grip offsets in the same game axes as the rest of the fleet.
async function tomcat(): Promise<MeasuredSeat> {
  const { scene } = await loadGeometryOnly(asset("tomcat-205.glb"));
  scene.updateMatrixWorld(true);
  const stick = scene.getObjectByName("Stick")!;
  const pivot = stick.getWorldPosition(new T.Vector3());
  const grip = new T.Box3().setFromObject(stick, true);
  const throttle = new T.Box3().setFromObject(scene.getObjectByName("Throttle")!, true);
  const palm = throttle.getCenter(new T.Vector3());
  palm.y = throttle.max.y - 0.045;
  return {
    eye: [0, 1, -5.55],
    right: { kind: "stick", pivot: v(pivot), rest: [0, 0, 0, 1], grip: v(new T.Vector3(0, grip.max.y - pivot.y - 0.045, 0.055)) },
    left: { kind: "throttle", at: v(palm) },
    pedals: [[-0.15, -0.12, -6.24], [0.15, -0.12, -6.24]],
    pedalsMove: false,
  };
}

export async function measurePilotSeats() {
  return {
    finch: await cockpit("finch"),
    heron: await cockpit("heron"),
    f15c: await cockpit("f15c"),
    peregrine: await cockpit("peregrine"),
    stormbird: await cockpit("stormbird"),
    aurelia: await cockpit("aurelia"),
    tomcat: await tomcat(),
  } satisfies Record<keyof typeof pilotSeats, MeasuredSeat>;
}

if (import.meta.main) {
  const out = new URL("../src/aircraft/pilot-seats.json", import.meta.url);
  const text = JSON.stringify(await measurePilotSeats(), null, 1) + "\n";
  if (process.argv.includes("--check")) {
    if ((await Bun.file(out).text()) !== text) throw new Error("pilot-seats.json is stale: run bun scripts/measure-pilot-seats.ts");
    console.log("pilot-seats.json is current");
  } else {
    await Bun.write(out, text);
    console.log(text);
  }
}
