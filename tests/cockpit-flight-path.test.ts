import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as T from "three";
import { drawHud, F15C_HUD, hudFlightPath, hudScale } from "../src/aircraft/cockpit-avionics";
import { cockpitSpecs } from "../src/aircraft/cockpit-specs";
import type { CockpitState } from "../src/aircraft/cockpit-state";

const WIDTH = 640, HEIGHT = 610, MARGIN = 60;
const BORE = HEIGHT / 2 - (F15C_HUD.eyeAbove / F15C_HUD.height) * HEIGHT;
const cruise: CockpitState = {
  time: 100, mode: "flight", speed: 128.6, altitude: 1524, pitch: 0.05, roll: 0, heading: 0, verticalSpeed: 0,
  power: 0.5, fuel: 0.5, x: 0, z: 0, engineOut: false, stall: false, aoa: 4, gLoad: 1, gear: 0, flaps: 0,
  stick: { pitch: 0, roll: 0, yaw: 0 }, speedBrake: 0, night: false, grounded: false, slowingToLand: false,
  approachKnots: 120, target: null, contacts: [], stores: null,
};
const moving = (x: number, y: number, z: number, more: Partial<CockpitState> = {}): CockpitState => ({ ...cruise, ...more, bodyVelocity: { x, y, z } });
const path = (s: CockpitState) => hudFlightPath(WIDTH, HEIGHT, s);
function shown(s: CockpitState) {
  const marker = path(s);
  if (!marker) throw new Error("Expected a flight path marker");
  return marker;
}

describe("where the flight path marker sits", () => {
  test("flight straight along the nose sits on the waterline, whatever the angle of attack", () => {
    const marker = shown(moving(0, 0, -120, { aoa: 9 }));
    expect(marker.x).toBeCloseTo(WIDTH / 2, 6);
    expect(marker.y).toBeCloseTo(BORE, 6);
    expect(marker.limited).toBe(false);
  });
  test("drift moves it sideways and sink moves it down, by the angle outside", () => {
    const slope = Math.tan(T.MathUtils.degToRad(1));
    const right = shown(moving(100 * slope, 0, -100));
    expect(right.x - WIDTH / 2).toBeCloseTo(hudScale(HEIGHT), 6);
    expect(right.y).toBeCloseTo(BORE, 6);
    expect(shown(moving(-100 * slope, 0, -100)).x - WIDTH / 2).toBeCloseTo(-hudScale(HEIGHT), 6);
    expect(shown(moving(0, -100 * slope, -100)).y - BORE).toBeCloseTo(hudScale(HEIGHT), 6);
    expect(shown(moving(0, 100 * slope, -100)).y - BORE).toBeCloseTo(-hudScale(HEIGHT), 6);
  });
  test("level flight keeps it on the horizon line through heading, pitch and bank", () => {
    const pitch = 0.05;
    for (const roll of [-1.1, -0.4, 0, 0.6, 1.2]) {
      const attitude = new T.Quaternion().setFromEuler(new T.Euler(pitch, 0.8, roll, "YXZ"));
      const ground = new T.Vector3(0, 0, -120).applyAxisAngle(new T.Vector3(0, 1, 0), 0.8 + 0.02);
      const body = ground.applyQuaternion(attitude.invert());
      const marker = shown(moving(body.x, body.y, body.z, { pitch, roll }));
      // Undo the ladder's bank rotation; the horizon line then lies straight across at the pitch angle.
      const x = marker.x - WIDTH / 2, y = marker.y - BORE;
      const horizon = y * Math.cos(roll) - x * Math.sin(roll);
      expect(Math.abs(horizon - T.MathUtils.radToDeg(pitch) * hudScale(HEIGHT))).toBeLessThan(1);
    }
  });
  test("it covers the true direction seen through the F-15C's modelled glass", () => {
    const file = readFileSync("public/assets/cockpits/f15c.glb");
    const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8")) as {
      nodes: { name?: string; translation?: number[]; rotation?: number[] }[];
    };
    const node = json.nodes.find((each) => each.name === "Screen_HUD")!;
    const glass = new T.Matrix4().compose(
      new T.Vector3().fromArray(node.translation!),
      new T.Quaternion().fromArray(node.rotation!),
      new T.Vector3(1, 1, 1),
    );
    const eye = new T.Vector3(...cockpitSpecs.f15c!.eye).applyMatrix4(glass.clone().invert());
    for (const [x, y] of [[0, 0], [6, -4], [-7, -8], [4, 3], [-3, -9]]) {
      const ray = new T.Vector3(x, y, -120).transformDirection(glass.clone().invert());
      const hit = eye.clone().addScaledVector(ray, -eye.y / ray.y);
      const pixels = HEIGHT / F15C_HUD.height;
      const marker = shown(moving(x, y, -120));
      expect(marker.limited).toBe(false);
      // Within an eighth of a degree; the glass leans six degrees, which the flat scale leaves out.
      expect(Math.hypot(marker.x - (WIDTH / 2 + hit.x * pixels), marker.y - (HEIGHT / 2 + hit.z * pixels))).toBeLessThan(6);
    }
  });
});

describe("when the marker cannot show the true direction", () => {
  test("off the glass it stops at the edge, still pointing the right way, and is flagged", () => {
    for (const [x, y] of [[90, -20], [-90, -20], [5, -90], [-5, 90], [120, 0]]) {
      const marker = shown(moving(x, y, -100));
      expect(marker.limited).toBe(true);
      expect(marker.x).toBeGreaterThanOrEqual(MARGIN - 1e-6);
      expect(marker.x).toBeLessThanOrEqual(WIDTH - MARGIN + 1e-6);
      expect(marker.y).toBeGreaterThanOrEqual(MARGIN - 1e-6);
      expect(marker.y).toBeLessThanOrEqual(HEIGHT - MARGIN + 1e-6);
      expect(Math.atan2(BORE - marker.y, marker.x - WIDTH / 2)).toBeCloseTo(Math.atan2(y, x), 6);
    }
  });
  test("motion almost square to the nose stays finite", () => {
    const marker = shown(moving(80, 0, -Number.MIN_VALUE));
    expect(marker).toEqual({ x: WIDTH - MARGIN, y: BORE, limited: true });
  });
  test("it hides when moving backward or sideways, almost stopped, or on the ground", () => {
    expect(path(moving(0, -5, 60))).toBeNull();
    expect(path(moving(60, 0, 0))).toBeNull();
    expect(path(moving(0, 0, 0))).toBeNull();
    expect(path(moving(0.2, 0, -0.5))).toBeNull();
    expect(path(moving(2, 0, -60, { grounded: true }))).toBeNull();
  });
  test("without a velocity it keeps the centred angle-of-attack estimate", () => {
    for (const grounded of [false, true])
      expect(path({ ...cruise, aoa: 4, grounded })).toEqual({ x: WIDTH / 2, y: BORE + 4 * hudScale(HEIGHT), limited: false });
    expect(shown({ ...cruise, aoa: 40 })).toEqual({ x: WIDTH / 2, y: HEIGHT - MARGIN, limited: false });
    expect(shown({ ...cruise, aoa: -40 })).toEqual({ x: WIDTH / 2, y: MARGIN, limited: false });
  });
});

function draw(s: CockpitState) {
  const circles: { x: number; y: number }[] = [];
  const texts = new Map<string, { x: number; y: number }>();
  let strokes = 0;
  const context = new Proxy({} as Record<string, unknown>, {
    get(target, key) {
      if (key === "arc") return (x: number, y: number) => circles.push({ x, y });
      if (key === "fillText") return (text: string, x: number, y: number) => texts.set(text, { x, y });
      if (key === "stroke") return () => strokes++;
      return key in target ? target[key as string] : () => {};
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  drawHud(context, WIDTH, HEIGHT, s);
  return { circles, texts, strokes };
}

describe("the marker on the drawn glass", () => {
  test("a crosswind shifts the drawn marker and leaves every reading alone", () => {
    const s = moving(6, -4, -120);
    const drift = draw(s), estimate = draw(cruise);
    const { x, y } = shown(s);
    expect(drift.circles).toEqual([{ x, y }]);
    expect(x).toBeGreaterThan(WIDTH / 2 + 100);
    expect([...drift.texts]).toEqual([...estimate.texts]);
    expect(drift.strokes).toBe(estimate.strokes);
  });
  test("a marker held at the edge is crossed out", () => {
    expect(draw(moving(90, 0, -100)).strokes).toBe(draw(moving(0, 0, -100)).strokes + 2);
  });
  test("warnings follow the marker, and stay up when it is hidden", () => {
    const alarm = { stall: true, time: 0, stores: { gun: 1, rockets: 1, missiles: 1, locked: true } };
    const flying = moving(4, -6, -120, alarm);
    const y = shown(flying).y;
    expect(draw(flying).texts.get("STALL")).toEqual({ x: WIDTH / 2, y: y - 72 });
    expect(draw(flying).texts.get("LOCK")).toEqual({ x: WIDTH / 2, y: y + 66 });
    const sliding = draw(moving(0, 0, 30, alarm)), before = draw({ ...cruise, ...alarm });
    expect(sliding.circles).toEqual([]);
    for (const cue of ["STALL", "LOCK"]) {
      expect(before.texts.has(cue)).toBe(true);
      expect(sliding.texts.get(cue)).toEqual(before.texts.get(cue));
    }
  });
});
