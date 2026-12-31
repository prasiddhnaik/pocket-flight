import { flightProfiles } from "../flight/flight-profiles";
import { approachGuidance, flightPlan, trafficAdvisories, turnTo } from "./aurelia/pro-line";
import { attitude, boxed, ownship, plot, stroke, TerrainShade, text } from "./aurelia/pro-line-displays";
import type { CockpitSpec, CockpitState } from "./cockpit-state";
import { ENGINE_BARS, propellerReadings, type PropellerSpec } from "./propeller-engine";

const WHITE = "#f2f5ef", CYAN = "#58e6ff", MAGENTA = "#ff6ad5", GREEN = "#64ff90", AMBER = "#ffc24a", RED = "#ff5040", MUTED = "#93a3ad", INK = "#05080b", YELLOW = "#ffe267";
const KNOTS = 1.943844;
const FEET = 3.28084;
const DEG = 180 / Math.PI;
type Ctx = CanvasRenderingContext2D;
export type LightKind = "light-pfd" | "light-mfd";
export const isLightKind = (kind: string): kind is LightKind => kind === "light-pfd" || kind === "light-mfd";

const wrap360 = (degrees: number) => ((degrees % 360) + 360) % 360;
const three = (degrees: number) => String(Math.round(wrap360(degrees)) % 360).padStart(3, "0");
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const minutes = (seconds: number | null) => (seconds === null ? "--:--" : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`);

/** Everything the two light-aircraft pages share, worked out once from a single state. */
export function lightDeck(s: CockpitState, spec: Pick<CockpitSpec, "propeller" | "fuelPounds">) {
  const engine = spec.propeller as PropellerSpec;
  const profile = flightProfiles[engine.aircraft];
  return {
    engine,
    readings: propellerReadings(s, engine),
    fuelPounds: spec.fuelPounds,
    knots: s.speed * KNOTS,
    feet: s.altitude * FEET,
    approach: approachGuidance(s),
    plan: flightPlan(s),
    traffic: trafficAdvisories(s),
    stallKnots: profile.stallSpeed * KNOTS,
    vSpeeds: [["R", profile.rotationKnots], ["RF", s.approachKnots]] as [string, number][],
  };
}
type LightDeck = ReturnType<typeof lightDeck>;

function diamond(c: Ctx, x: number, y: number, size: number, colour: string) {
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(x, y - size);
  c.lineTo(x + size, y);
  c.lineTo(x, y + size);
  c.lineTo(x - size, y);
  c.closePath();
  c.fill();
}

/** Landscape flight display: attitude across the glass, tapes either side and a compass rose below. */
export function drawLightPfd(c: Ctx, w: number, h: number, s: CockpitState, f: LightDeck) {
  const top = 40, foot = 318, left = 112, right = w - 124, cx = (left + right) / 2, cy = 176, perDegree = 7;
  attitude(c, s, 0, top, w, h - top, cx, cy, perDegree, 20);

  // Bank scale with its pointer.
  for (const bank of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = bank / DEG, r = 112, long = bank % 30 === 0 ? 16 : 9;
    stroke(c, WHITE, 3, cx + Math.sin(a) * r, cy - Math.cos(a) * r, cx + Math.sin(a) * (r + long), cy - Math.cos(a) * (r + long));
  }
  c.save();
  c.translate(cx, cy);
  c.rotate(s.roll);
  c.fillStyle = WHITE;
  c.beginPath();
  c.moveTo(0, -110);
  c.lineTo(-10, -93);
  c.lineTo(10, -93);
  c.closePath();
  c.fill();
  c.restore();
  stroke(c, YELLOW, 7, cx - 96, cy, cx - 34, cy, cx - 34, cy + 12);
  stroke(c, YELLOW, 7, cx + 96, cy, cx + 34, cy, cx + 34, cy + 12);
  boxed(c, cx - 5, cy - 5, 10, 10, YELLOW);

  // Airspeed: flap range in white, normal in green, caution in amber, limits in red.
  boxed(c, 0, top, left, foot - top, "#05080bb8");
  const knotY = (knots: number) => cy - (knots - f.knots) * 2.8;
  const band = (from: number, to: number, x: number, colour: string) => boxed(c, x, knotY(to), 7, knotY(from) - knotY(to), colour);
  c.save();
  c.beginPath();
  c.rect(0, top, left + 46, foot - top);
  c.clip();
  const never = f.engine.neverExceedKnots, caution = never * 0.82;
  if (f.engine.flapKnots) band(f.stallKnots, f.engine.flapKnots, left - 14, WHITE);
  band(f.stallKnots, caution, left - 7, GREEN);
  band(caution, never, left - 7, AMBER);
  band(never, never + 200, left - 7, RED);
  band(-50, f.stallKnots, left - 7, RED);
  for (let mark = Math.floor(f.knots / 10) * 10 - 60; mark <= f.knots + 60; mark += 10) {
    if (mark < 0) continue;
    stroke(c, WHITE, 2, left - 26, knotY(mark), left - 14, knotY(mark));
    if (mark % 20 === 0) text(c, String(mark), left - 32, knotY(mark), 28, WHITE, "right");
  }
  for (const [name, knots] of f.vSpeeds) {
    stroke(c, CYAN, 4, left, knotY(knots), left + 10, knotY(knots));
    text(c, name, left + 13, knotY(knots), 22, CYAN);
  }
  c.restore();
  boxed(c, 4, cy - 27, left - 22, 54, "#000", WHITE);
  text(c, String(Math.round(f.knots)), left - 26, cy, 42, WHITE, "right");

  // Altitude, with the climb rate as a bar on its inner edge.
  boxed(c, right, top, w - right, foot - top, "#05080bb8");
  const footY = (feet: number) => cy - (feet - f.feet) * 0.3;
  c.save();
  c.beginPath();
  c.rect(right, top, w - right, foot - top);
  c.clip();
  for (let mark = Math.floor(f.feet / 100) * 100 - 500; mark <= f.feet + 600; mark += 100) {
    stroke(c, WHITE, 2, right, footY(mark), right + 12, footY(mark));
    if (mark % 200 === 0) text(c, String(mark), right + 20, footY(mark), 26);
  }
  c.restore();
  boxed(c, right + 14, cy - 27, w - right - 18, 54, "#000", WHITE);
  text(c, String(Math.round(f.feet / 10) * 10), w - 10, cy, 34, WHITE, "right");
  const climb = s.verticalSpeed * FEET * 60;
  const reach = clamp(climb / 2000, -1, 1) * (cy - top - 4);
  boxed(c, right - 9, Math.min(cy, cy - reach), 8, Math.abs(reach), GREEN);
  if (Math.abs(climb) >= 100) text(c, `${climb > 0 ? "+" : "-"}${Math.round(Math.abs(climb) / 100) * 100}`, right - 14, climb > 0 ? top + 20 : foot - 16, 22, GREEN, "right");

  // Compass rose, turned so the nose is up.
  const oy = 402, ring = 74;
  c.fillStyle = "#05080bd0";
  c.beginPath();
  c.arc(cx, oy, ring + 6, 0, Math.PI * 2);
  c.fill();
  const heading = s.heading * DEG;
  for (let mark = 0; mark < 360; mark += 10) {
    const a = turnTo(heading, mark) / DEG, long = mark % 30 === 0 ? 12 : 6;
    stroke(c, WHITE, 2, cx + Math.sin(a) * ring, oy - Math.cos(a) * ring, cx + Math.sin(a) * (ring - long), oy - Math.cos(a) * (ring - long));
    if (mark % 90 === 0) text(c, "NESW"[mark / 90], cx + Math.sin(a) * (ring - 25), oy - Math.cos(a) * (ring - 25), 22, WHITE, "center");
  }
  const course = turnTo(heading, f.approach?.courseDeg ?? f.plan.bearingDeg) / DEG;
  c.save();
  c.translate(cx, oy);
  c.rotate(course);
  const ink = f.approach ? GREEN : MAGENTA;
  stroke(c, ink, 5, 0, ring - 6, 0, 34);
  stroke(c, ink, 5, 0, -34, 0, 10 - ring, -8, 24 - ring, 8, 24 - ring, 0, 10 - ring);
  const aside = f.approach ? clamp(f.approach.locDeg * 14, -34, 34) : 0;
  stroke(c, ink, 5, aside, -28, aside, 28);
  c.restore();
  ownship(c, cx, oy + 2);
  boxed(c, cx - 38, oy - ring - 36, 76, 34, "#000", WHITE);
  text(c, three(heading), cx, oy - ring - 18, 30, WHITE, "center");
  // The glide path beside the altitude tape.
  if (f.approach) {
    for (const dot of [-2, -1, 1, 2]) boxed(c, right - 27, cy + dot * 34 - 3, 6, 6, WHITE);
    diamond(c, right - 24, cy + clamp(f.approach.gsDeg * 48, -72, 72), 10, GREEN);
  }

  // Where to, along the top; ground speed and wind in the corners.
  boxed(c, 0, 0, w, top, "#000");
  text(c, f.plan.name.slice(0, 15), 10, 21, 28, MAGENTA);
  text(c, three(f.plan.bearingDeg), w - 254, 21, 28, WHITE, "right");
  text(c, `${f.plan.distanceNm.toFixed(1)} NM`, w - 116, 21, 28, WHITE, "right");
  text(c, minutes(f.plan.eteSeconds), w - 10, 21, 28, CYAN, "right");
  boxed(c, 0, foot, 172, h - foot, "#05080bd0");
  text(c, "GS", 10, foot + 26, 22, MUTED);
  text(c, `${Math.round(f.plan.groundKnots)} KT`, 162, foot + 26, 28, WHITE, "right");
  const wind = s.wind ? Math.hypot(s.wind.x, s.wind.z) * KNOTS : 0;
  text(c, "WIND", 10, foot + 66, 22, MUTED);
  text(c, wind < 1 ? "CALM" : `${three(Math.atan2(-s.wind!.x, s.wind!.z) * DEG)}/${Math.round(wind)}`, 162, foot + 66, 26, CYAN, "right");
  const flaps = f.engine.flapKnots !== undefined;
  text(c, flaps ? "FLAPS" : "G", 10, foot + 106, 22, MUTED);
  text(c, !flaps ? s.gLoad.toFixed(1) : s.flaps < 0.02 ? "UP" : `${Math.round(s.flaps * 100)}%`, 162, foot + 106, 28, WHITE, "right");

  // Warnings in the other corner, the worst first.
  const threat = f.traffic.find((t) => t.level !== "OTHER");
  const warnings: [string, string][] = [];
  if (s.stall) warnings.push(["STALL", RED]);
  if (s.engineOut) warnings.push(["ENGINE OUT", RED]);
  if ((s.fuel ?? 1) < 0.1) warnings.push(["LOW FUEL", AMBER]);
  if (threat) warnings.push(["TRAFFIC", threat.level === "RA" ? RED : AMBER]);
  boxed(c, w - 178, foot, 178, h - foot, "#05080bd0");
  if (!warnings.length) text(c, "NO ALERTS", w - 12, foot + 26, 22, MUTED, "right");
  warnings.slice(0, 4).forEach(([warning, colour], i) => text(c, warning, w - 12, foot + 26 + i * 38, 28, colour, "right"));
}

/** Engine column beside a heading-up moving map. */
export function drawLightMfd(c: Ctx, w: number, h: number, s: CockpitState, f: LightDeck, terrain?: HTMLCanvasElement) {
  const split = 178, top = 40;
  // The map first: the column and header cover its edges.
  const ox = (split + w) / 2, oy = 330, ring = 250;
  const range = f.plan.distanceNm > 4 ? 10 : f.plan.distanceNm > 1.6 ? 5 : 2;
  plot(c, s, f, terrain, [split, top, w - split, h - top], ox, oy, ring, range);
  c.strokeStyle = "#789da8";
  c.lineWidth = 2;
  for (const r of [ring / 2, ring]) {
    c.beginPath();
    c.arc(ox, oy, r, 0, Math.PI * 2);
    c.stroke();
  }
  ownship(c, ox, oy);
  boxed(c, w - 88, h - 38, 88, 38, "#000000cc");
  text(c, `${range} NM`, w - 8, h - 18, 26, CYAN, "right");
  boxed(c, split, 0, w - split, top, "#000");
  text(c, `HDG ${three(s.heading * DEG)}`, split + 12, 21, 28);
  text(c, `${f.plan.distanceNm.toFixed(1)} NM`, w - 10, 21, 28, MAGENTA, "right");

  boxed(c, 0, 0, split, h, INK);
  ENGINE_BARS[f.engine.kind].forEach((bar, i) => {
    const y = 20 + i * 50, value = f.readings[bar.id];
    const normal = value >= bar.green[0] && value <= bar.green[1];
    const x = (v: number) => 10 + clamp((v - bar.low) / (bar.high - bar.low), 0, 1) * (split - 24);
    text(c, bar.label, 10, y, 20, MUTED);
    text(c, value.toFixed(bar.digits ?? 0), split - 12, y, 27, normal ? WHITE : AMBER, "right");
    boxed(c, 10, y + 18, split - 24, 7, "#39434b");
    boxed(c, x(bar.green[0]), y + 18, x(bar.green[1]) - x(bar.green[0]), 7, "#2f9d55");
    boxed(c, x(value) - 3, y + 14, 6, 15, normal ? WHITE : AMBER);
  });
  const fraction = s.fuel ?? 0, low = fraction < 0.1;
  stroke(c, MUTED, 2, 0, 368, split, 368);
  text(c, "FUEL LB", 10, 388, 20, MUTED);
  text(c, String(Math.round(fraction * f.fuelPounds)), split - 12, 388, 27, low ? AMBER : WHITE, "right");
  boxed(c, 10, 408, split - 24, 12, "#39434b");
  boxed(c, 10, 408, (split - 24) * fraction, 12, low ? AMBER : CYAN);
  const hours = f.readings.fuel_flow > 0 ? (fraction * f.fuelPounds) / (f.engine.kind === "piston" ? f.readings.fuel_flow * 6 : f.readings.fuel_flow) : 0;
  text(c, "RANGE", 10, 450, 20, MUTED);
  text(c, hours > 0 ? `${Math.floor(hours)}H${String(Math.floor((hours % 1) * 60)).padStart(2, "0")}` : "--", split - 12, 450, 27, WHITE, "right");
  stroke(c, MUTED, 2, split, 0, split, h);
}

/** Both pages of one light aircraft, sharing the terrain picture behind the map. */
export class LightSuite {
  private terrain = new TerrainShade();
  constructor(private spec: Pick<CockpitSpec, "propeller" | "fuelPounds">) {}
  draw(kind: LightKind, c: Ctx, w: number, h: number, s: CockpitState) {
    const deck = lightDeck(s, this.spec);
    if (kind === "light-pfd") drawLightPfd(c, w, h, s, deck);
    else drawLightMfd(c, w, h, s, deck, this.terrain.picture(s));
  }
  dispose() {
    this.terrain.dispose();
  }
}
