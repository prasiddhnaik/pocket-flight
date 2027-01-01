import * as T from "three";
import rig from "./pilot-rig.json";
import { fittedLegs, headgear, optic, sculptedTops, suits, underVest, underCollar, underHarness, visorHardware, type Suit } from "./pilot-suits";
import { necklineNormals, suitMaterial } from "./pilot-suit-material";
import { weaveTextiles } from "./pilot-textiles";
import { poseMorphs } from "./pilot-skeleton";

/** What the pilot wears: read by every aircraft, edited in src/app/PilotPanel.tsx and kept in the browser. */
/** Two figures on one skeleton: every pose, seat and piece of gear fits both. */
export const figures = [
  { id: "man", name: "Man" },
  { id: "woman", name: "Woman" },
] as const;
/** Body sizes the player can change, -1 to 1 about the average of the chosen figure. */
export const builds = [
  { id: "shoulders", name: "Shoulders" },
  { id: "arms", name: "Arms" },
  { id: "bust", name: "Bust", only: "woman" },
  { id: "waist", name: "Waist" },
  { id: "hips", name: "Hips" },
  { id: "seat", name: "Seat" },
  { id: "legs", name: "Legs" },
] as const satisfies readonly { id: string; name: string; only?: FigureId }[];
export type Build = Record<(typeof builds)[number]["id"], number>;
/** The morph targets in the file, in order. Keep the pose indices stable. */
export const morphs = ["woman", ...builds.map(({ id }) => id), "valkyrie", ...poseMorphs, "harnessWithoutVest", "bareArms", "rolledSleeves", "fittedWebbing", "jacketLap", "nightflareWaist"] as const;
export const patterns = [
  { id: "solid", name: "Solid" },
  { id: "woodland", name: "Woodland" },
  { id: "digital", name: "Digital" },
  { id: "tiger", name: "Tiger stripe" },
  { id: "splinter", name: "Splinter" },
  { id: "fleck", name: "Fleck" },
  { id: "blend", name: "Blend" },
] as const;
export const palettes = [
  { name: "Night", colors: ["#2b2d31", "#1d1f22", "#3b3e44", "#121315"] },
  { name: "Woodland", colors: ["#5b6240", "#2f3a26", "#6b5238", "#17180f"] },
  { name: "Sage", colors: ["#6f7863", "#59614f", "#848c76", "#454c3d"] },
  { name: "Desert", colors: ["#b59f77", "#8d7250", "#cdbb96", "#6a543b"] },
  { name: "Navy", colors: ["#3c4a63", "#232d42", "#66738a", "#141a27"] },
  { name: "Arctic", colors: ["#d5dadd", "#a3adb4", "#eef1f2", "#6c7780"] },
  { name: "Aggressor", colors: ["#4f6f86", "#2c4356", "#8ea4b2", "#1c2a36"] },
  { name: "Autumn", colors: ["#7d5a33", "#4a3a22", "#a87a3e", "#26200f"] },
] as const;
export const visors = [
  { id: "smoke", name: "Smoke", color: "#0c0e12", metal: 0 },
  { id: "gold", name: "Gold", color: "#d99a35", metal: 0.92 },
  { id: "blue", name: "Blue", color: "#2f6fd6", metal: 0.85 },
  { id: "green", name: "Green", color: "#2f9a6b", metal: 0.85 },
  { id: "red", name: "Ember", color: "#c8452a", metal: 0.85 },
  { id: "silver", name: "Silver", color: "#c3cad1", metal: 0.95 },
] as const;
/** The shell's surface. Without a roughness it keeps the shine it was modelled with. */
export const finishes = [
  { id: "gloss", name: "Gloss", rough: -1, metal: 0 },
  { id: "satin", name: "Satin", rough: 0.5, metal: 0 },
  { id: "matte", name: "Matte", rough: 0.88, metal: 0 },
  { id: "metallic", name: "Metallic", rough: 0.27, metal: 0.8 },
] as const;
/** Painted on the shell in two colours. The shader's pilotShell draws them in this order. */
export const designs = [
  { id: "none", name: "Plain" },
  { id: "stripe", name: "Racing stripe" },
  { id: "twin", name: "Twin stripes" },
  { id: "split", name: "Two-tone" },
  { id: "flash", name: "Side flash" },
  { id: "chevrons", name: "Chevrons" },
  { id: "checker", name: "Checker band" },
  { id: "flames", name: "Flames" },
] as const;
export const patches = [
  { id: "none", name: "None" },
  { id: "wings", name: "Wings" },
  { id: "star", name: "Star" },
  { id: "bolt", name: "Bolt" },
  { id: "compass", name: "Compass" },
  { id: "spider", name: "Spider" },
  { id: "rose", name: "Rose" },
  { id: "chevrons", name: "Chevrons" },
] as const;
/** Gear that comes off, and the model parts it covers. Things carried `on` other gear come off with it. */
export const gear: readonly { id: GearId; name: string; note: string; parts: readonly string[]; on?: GearId }[] = [
  { id: "mask", name: "Oxygen mask", note: "With its hose and comms lead", parts: ["mask", "hose"] },
  { id: "vest", name: "Survival vest", note: "Armoured carrier over the suit", parts: ["vest", "vestZip"] },
  { id: "harness", name: "Parachute harness", note: "Clips into the ejection seat", parts: ["harness"] },
  { id: "collar", name: "Life preserver", note: "Inflatable collar for flights over water", parts: ["collar"] },
  { id: "goggles", name: "Night-vision goggles", note: "On the helmet mount", parts: ["goggles", "lens"] },
  { id: "kneeboard", name: "Kneeboard", note: "Flight plan strapped to the right thigh", parts: ["kneeboard", "paper"] },
  { id: "holster", name: "Thigh holster", note: "Sidearm strapped to the left leg", parts: ["holster", "pistol"] },
  { id: "radio", name: "Survival radio", note: "Clipped to the vest", parts: ["radio"], on: "vest" },
  { id: "flares", name: "Signal flares", note: "Three pen flares on the vest", parts: ["flares", "flareCaps"], on: "vest" },
  { id: "knife", name: "Rescue knife", note: "Line cutter on the right calf", parts: ["knife", "knifeGrip"] },
  { id: "watch", name: "Pilot's watch", note: "Over the left cuff, with a lit face", parts: ["watch", "dial"] },
  { id: "strobe", name: "Helmet strobe", note: "Rescue beacon on the crown", parts: ["strobe", "beacon"] },
];
export const tints = ["suit", "helmet", "mask", "vest", "harness", "collar", "gloves", "boots"] as const;

export type FigureId = (typeof figures)[number]["id"];
export type PatternId = (typeof patterns)[number]["id"];
export type VisorId = (typeof visors)[number]["id"];
export type PatchId = (typeof patches)[number]["id"];
export type FinishId = (typeof finishes)[number]["id"];
export type DesignId = (typeof designs)[number]["id"];
/** How the helmet is painted. Its own colour is `tints.helmet`; `colors` are the design's and the emblem's. */
export type Helmet = { open?: boolean; finish: FinishId; design: DesignId; colors: readonly [string, string]; trim: string; emblem: PatchId };
export type GearId = "mask" | "vest" | "harness" | "collar" | "goggles" | "kneeboard" | "holster" | "radio" | "flares" | "knife" | "watch" | "strobe";
export type TintId = Exclude<(typeof tints)[number], "suit">;
export type Camo = readonly [string, string, string, string];
/** "camo" wears the suit's own pattern. */
export type Tint = string;
export type Outfit = {
  figure: FigureId;
  build: Build;
  tailored?: boolean;
  suit?: Suit;
  pattern: PatternId;
  camo: Camo;
  /** Pattern size, 1 as authored. */
  scale: number;
  tints: Record<TintId, Tint>;
  gear: Record<GearId, boolean>;
  visor: VisorId;
  helmet: Helmet;
  patch: PatchId;
  callsign: string;
};
export const CALLSIGN_LENGTH = 10;
export const SCALE = { min: 0.5, max: 2 } as const;

const jetGear = { mask: true, vest: true, harness: true, collar: true, goggles: false, kneeboard: false, holster: true, radio: true, flares: true, knife: true, watch: true, strobe: false };
export const averageBuild: Build = { shoulders: 0, arms: 0, bust: 0, waist: 0, hips: 0, seat: 0, legs: 0 };
export const defaultOutfit: Outfit = {
  figure: "man", build: averageBuild, tailored: false,
  pattern: "solid", camo: palettes[0].colors, scale: 1,
  tints: { helmet: "#24262a", mask: "#34373c", vest: "#1f2124", harness: "#44474d", collar: "#2a2c30", gloves: "#1c1d20", boots: "#191a1c" },
  gear: jetGear, visor: "smoke", patch: "wings", callsign: "",
  helmet: { finish: "gloss", design: "none", colors: ["#c8452a", "#e6e8e6"], trim: "#1c1e21", emblem: "none" },
};
export const defaultWoman: Outfit = {
  ...defaultOutfit, figure: "woman", tailored: true, suit: "valkyrie",
  build: { ...averageBuild, bust: 0.95, waist: -0.8, hips: 0.65, seat: 0.95, legs: 0.7 },
  camo: ["#45544c", "#353c36", "#aa9165", "#d46231"],
  gear: { ...jetGear, mask: false, collar: false, radio: false, flares: false },
  tints: { ...defaultOutfit.tints, vest: "#7e916c", harness: "#514533", helmet: "#e5dfcb", gloves: "#302f29", boots: "#352f2a" },
  visor: "gold",
  helmet: { ...defaultOutfit.helmet, design: "stripe", colors: ["#cf541c", "#31352a"], emblem: "wings" },
};
/** Tactical uses the standard cut and the full survival rig. No extra suit mask is needed. */
export const tactical: Outfit = {
  ...defaultOutfit, figure: "woman", build: defaultWoman.build,
  pattern: "digital", camo: ["#526475", "#394656", "#687884", "#273443"], scale: 0.8,
  gear: { ...jetGear, collar: false, kneeboard: true, strobe: true },
  tints: { ...defaultOutfit.tints, vest: "#384550", harness: "#928775", helmet: "#273645", mask: "#48565d", gloves: "#302f2e" },
  visor: "blue", patch: "chevrons",
  helmet: { ...defaultOutfit.helmet, design: "flash", finish: "satin", colors: ["#dfe4df", "#ed6235"], emblem: "chevrons" },
};
export const presets: { name: string; outfit: Outfit; includesBuild?: boolean }[] = [
  { name: "Blackout", outfit: defaultOutfit },
  { name: "Tactical", includesBuild: true, outfit: tactical },
  { name: "Valkyrie", includesBuild: true, outfit: defaultWoman },
  { name: "Night ops", outfit: { ...defaultOutfit, pattern: "digital", gear: { ...jetGear, collar: false, goggles: true, strobe: true }, tints: { ...defaultOutfit.tints, vest: "camo", helmet: "#1b1c1f" }, visor: "smoke" } },
  { name: "Fleet", outfit: { ...defaultOutfit, pattern: "solid", camo: palettes[2].colors, scale: 1, tints: { helmet: "#e6e8e6", mask: "#3b3f3d", vest: "#4d543f", harness: "#2f3330", collar: "#3f463a", gloves: "#59604d", boots: "#1b1b1b" }, gear: jetGear, visor: "gold", patch: "wings", callsign: "" } },
  { name: "Jungle", outfit: { ...defaultOutfit, pattern: "tiger", camo: palettes[1].colors, scale: 1, tints: { helmet: "#3d4430", mask: "#2c2f28", vest: "#3a4029", harness: "#23261d", collar: "#4a4f36", gloves: "#33382a", boots: "#231f18" }, gear: jetGear, visor: "green", patch: "bolt", callsign: "" } },
  { name: "Desert", outfit: { ...defaultOutfit, pattern: "blend", camo: palettes[3].colors, scale: 1, tints: { helmet: "#cdbd9b", mask: "#4a4438", vest: "#8a7452", harness: "#5d4e38", collar: "#9c8762", gloves: "#a38c66", boots: "#7b6343" }, gear: { ...jetGear, collar: false, kneeboard: true }, visor: "gold", patch: "compass", callsign: "" } },
  { name: "Arctic", outfit: { ...defaultOutfit, pattern: "splinter", camo: palettes[5].colors, scale: 1, tints: { helmet: "#eceff0", mask: "#5b646b", vest: "#8d979e", harness: "#4d565d", collar: "#d2672f", gloves: "#59636b", boots: "#3a4147" }, gear: jetGear, visor: "blue", patch: "star", callsign: "" } },
  { name: "Island hopper", outfit: { ...defaultOutfit, pattern: "solid", camo: palettes[6].colors, scale: 1, tints: { helmet: "#eab34c", mask: "#34373c", vest: "#2c4356", harness: "#2f3a44", collar: "#e67862", gloves: "#7a5636", boots: "#5a3f28" }, gear: { ...jetGear, mask: false, vest: false, harness: false, kneeboard: true, holster: false }, visor: "silver", patch: "compass", callsign: "" } },
];

/** Complete looks for the locker. Accessories can still be changed individually. */
type Look = {
  suit: Suit;
  name: string;
  colors: Camo;
  shell: string;
  stripe: Helmet["colors"];
  leather: string;
  boots?: string;
  gloves?: string;
  emblem?: PatchId;
  visor?: VisorId;
  design?: DesignId;
  finish?: FinishId;
  pattern?: PatternId;
  patch?: PatchId;
  gear: Partial<Outfit["gear"]>;
};
const designsForWomen: Look[] = [
  { suit: "widow", name: "Black Widow", colors: ["#282830", "#101118", "#65656b", "#181822"],
    shell: "#16161b", stripe: ["#303039", "#17171b"], design: "twin", visor: "smoke", leather: "#33343b", patch: "spider", gear: { vest: false, knife: false, watch: false, holster: false } },
  { suit: "redline", name: "Redline", colors: ["#882536", "#24161b", "#d49a4b", "#421519"],
    shell: "#711f2c", stripe: ["#d6a455", "#492328"], design: "twin", leather: "#29191a", boots: "#522523", patch: "chevrons", gear: { vest: false, harness: false, knife: false, watch: false } },
  { suit: "rose", name: "Desert Rose", colors: ["#c49663", "#8e6947", "#b92f20", "#d8bc89"],
    shell: "#e5d0af", stripe: ["#a33c37", "#864e34"], leather: "#855032", boots: "#b38960", gloves: "#4b332a", patch: "rose", gear: { vest: false, knife: false, watch: false, holster: false } },
  { suit: "afterburner", name: "Afterburner", colors: ["#132851", "#f6f1e3", "#edb238", "#101a35"],
    shell: "#112240", stripe: ["#fff6df", "#e3a744"], leather: "#eeeada", boots: "#eeeada", gloves: "#19253e", patch: "chevrons", gear: { vest: false, harness: false, knife: false, watch: false, holster: false } },
  { suit: "offDuty", name: "Off Duty", colors: ["#656442", "#e9dfcc", "#b1a783", "#413e2f"],
    shell: "#eee3d0", stripe: ["#cd531f", "#433728"], leather: "#483126", gloves: "#503831", patch: "none", gear: { vest: false, harness: false, knife: false, watch: false, holster: false } },
  { suit: "altitude", name: "High Altitude", colors: ["#e8e6de", "#22252c", "#54e9ff", "#8997a2"],
    shell: "#f0ede6", stripe: ["#8997a2", "#282a31"], design: "twin", visor: "blue", leather: "#4c5257", boots: "#dededb", gloves: "#dededb", patch: "chevrons", gear: { vest: false, knife: false, watch: false, holster: false } },
  { suit: "nightflare", name: "Nightflare", colors: ["#980d2b", "#59091d", "#8e0f28", "#520d21"],
    shell: "#831426", stripe: ["#e5b574", "#431325"], design: "twin", leather: "#271c22", patch: "none", gear: { vest: false, harness: false, knife: false, watch: false, holster: false } },
  { suit: "lifeline", name: "Lifeline", colors: ["#cf4c20", "#303e3e", "#d4dccf", "#efae28"],
    shell: "#e8e5cf", stripe: ["#c44220", "#27352f"], design: "flash", finish: "satin", visor: "blue", leather: "#484934", emblem: "wings",
    patch: "compass", gear: { vest: false, harness: false, strobe: true, holster: false, kneeboard: true, watch: false } },
  { suit: "kestrel", name: "Kestrel", pattern: "digital", colors: ["#97815a", "#524f36", "#c2a16b", "#524030"],
    shell: "#756743", stripe: ["#ddd1ad", "#433b2d"], design: "twin", finish: "matte", leather: "#423522", gloves: "#493425", boots: "#513b2a",
    patch: "none", emblem: "star", gear: { vest: false, harness: false, knife: false } },
  { suit: "corsair", name: "Corsair", colors: ["#344b60", "#142332", "#798b95", "#da9e38"],
    shell: "#e5e6dc", stripe: ["#1b3048", "#d59429"], design: "chevrons", visor: "silver", leather: "#222930", gloves: "#1b2430", boots: "#161d24",
    patch: "none", emblem: "wings", gear: { vest: false, harness: false, knife: false, holster: false, kneeboard: true, watch: false } },
  { suit: "spectre", name: "Spectre", pattern: "fleck", colors: ["#39443d", "#1c2221", "#9eab86", "#5e6956"],
    shell: "#272e2a", stripe: ["#637058", "#181d1a"], design: "split", finish: "matte", visor: "green", leather: "#56583f", gloves: "#1d211e", boots: "#1e211d",
    patch: "none", emblem: "bolt", gear: { vest: false, goggles: true, watch: false } },
];
export const flightSuits = [
  presets.find(({ name }) => name === "Valkyrie")!,
  ...designsForWomen.map(({ suit, name, colors, shell, stripe, leather, boots, gloves, emblem, visor, design, finish, pattern, patch, gear }) => ({
    name, includesBuild: true,
    outfit: {
      ...defaultWoman, suit, pattern: pattern ?? defaultWoman.pattern, camo: colors, patch: patch ?? "wings", visor: visor ?? "gold",
      build: suit === "nightflare" ? { ...defaultWoman.build, bust: 0.77, shoulders: -0.48, hips: 0.84 } : defaultWoman.build,
      helmet: { ...defaultWoman.helmet, design: design ?? "stripe", finish: finish ?? defaultWoman.helmet.finish, colors: stripe, emblem: emblem ?? "none" as const },
      tints: { ...defaultWoman.tints, helmet: shell, vest: colors[0], harness: leather, gloves: gloves ?? "#241f20", boots: boots ?? "#251f20" },
      gear: { ...defaultWoman.gear, ...gear },
    },
  })),
];

/** Picking an outfit in the locker should never switch pilots. */
export function presetsFor(figure: FigureId) {
  const fits = (preset: (typeof presets)[number]) => !preset.includesBuild || preset.outfit.figure === figure;
  return { standard: presets.filter(fits), suits: flightSuits.filter(fits) };
}

/** Clothing presets keep the current pilot. A complete look supplies its own build. */
export function presetOutfit({ outfit, includesBuild }: (typeof presets)[number], current: Outfit): Outfit {
  const { figure, build } = includesBuild ? outfit : current;
  const gear = !includesBuild && figure === "woman" ? { ...outfit.gear, harness: true } : outfit.gear;
  return { ...outfit, figure, build, gear, callsign: current.callsign };
}

const HEX = /^#[0-9a-f]{6}$/i;
const oneOf = <T extends string>(list: readonly { id: T }[], value: unknown, fallback: T) => list.find((item) => item.id === value)?.id ?? fallback;
const fields = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
export const cleanCallsign = (text: string) => text.toUpperCase().replace(/[^A-Z0-9 .'-]/g, "").slice(0, CALLSIGN_LENGTH);

/** Reads a saved outfit, replacing anything missing or damaged with the default's. */
export function parseOutfit(value: unknown): Outfit {
  const raw = fields(value), build = fields(raw.build), tint = fields(raw.tints), worn = fields(raw.gear), shell = fields(raw.helmet), paints = Array.isArray(shell.colors) ? shell.colors : [], camo = Array.isArray(raw.camo) ? raw.camo : [];
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v) ? v : fallback);
  const step = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? T.MathUtils.clamp(v, -1, 1) : 0);
  const d = defaultOutfit;
  const selection = raw.suit ?? (raw.tailored === true ? "valkyrie" : undefined);
  const suit = raw.figure === "woman" && typeof selection === "string" && Object.hasOwn(suits, selection) ? selection as Suit : undefined;
  return {
    figure: oneOf(figures, raw.figure, d.figure),
    tailored: raw.tailored === true,
    ...(suit && { suit }),
    build: Object.fromEntries(builds.map(({ id }) => [id, step(build[id])])) as Build,
    pattern: oneOf(patterns, raw.pattern, d.pattern),
    camo: [hex(camo[0], d.camo[0]), hex(camo[1], d.camo[1]), hex(camo[2], d.camo[2]), hex(camo[3], d.camo[3])],
    scale: typeof raw.scale === "number" && Number.isFinite(raw.scale) ? T.MathUtils.clamp(raw.scale, SCALE.min, SCALE.max) : d.scale,
    tints: Object.fromEntries(Object.entries(d.tints).map(([id, fallback]) => [id, tint[id] === "camo" ? "camo" : hex(tint[id], fallback)])) as Outfit["tints"],
    gear: Object.fromEntries(Object.entries(d.gear).map(([id, on]) => [id, typeof worn[id] === "boolean" ? worn[id] : on])) as Outfit["gear"],
    visor: oneOf(visors, raw.visor, d.visor),
    helmet: {
      ...(raw.figure === "woman" && shell.open === true && { open: true }),
      finish: oneOf(finishes, shell.finish, d.helmet.finish),
      design: oneOf(designs, shell.design, d.helmet.design),
      colors: [hex(paints[0], d.helmet.colors[0]), hex(paints[1], d.helmet.colors[1])],
      trim: hex(shell.trim, d.helmet.trim),
      emblem: oneOf(patches, shell.emblem, d.helmet.emblem),
    },
    patch: oneOf(patches, raw.patch, d.patch),
    callsign: typeof raw.callsign === "string" ? cleanCallsign(raw.callsign) : "",
  };
}

const KEY = "pocket-flight-pilot";
function load(): Outfit | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? parseOutfit(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}
let saved = load();
const listeners = new Set<() => void>();
export const currentOutfit = () => saved ?? defaultOutfit;
/** False until the player chooses an outfit: the Tern keeps its own pilot until then. */
export const outfitChosen = () => saved !== null;
export function setOutfit(next: Outfit | null) {
  saved = next && parseOutfit(next);
  try {
    if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
    else localStorage.removeItem(KEY);
  } catch {
    /* The outfit still applies for this visit with browser storage disabled. */
  }
  paint();
  for (const listener of listeners) listener();
}
export function onOutfit(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// ---- Which parts are drawn ------------------------------------------------
const partIndex = new Map(rig.parts.map((name, i) => [name, i]));
/** Whether a piece of gear shows: it is chosen, and so is whatever carries it. */
export function wears(outfit: Outfit, id: GearId): boolean {
  const on = gear.find((item) => item.id === id)?.on;
  return outfit.gear[id] && (!on || wears(outfit, on));
}
/** One bit per model part that comes off with gear the pilot is not wearing. */
export function hiddenParts(outfit = currentOutfit()) {
  let bits = outfit.figure === "woman" && outfit.helmet.open ? 1 << partIndex.get("visor")! : 0;
  for (const item of gear) if (!wears(outfit, item.id)) for (const part of item.parts) bits |= 1 << partIndex.get(part)!;
  return bits;
}
// The exporter groups triangles by garment. Find the runs once, then copy
// whole runs when dressing the pilot instead of visiting every triangle.
type OutfitRun = { start: number; end: number; part: number; mask: number };
const wornGeometry = new WeakMap<T.BufferGeometry, { runs: OutfitRun[]; outfits: Map<number, T.BufferGeometry> }>();
/** The mesh without the gear left off: an extra index over the same vertices, kept for each combination. */
export function wornOf(whole: T.BufferGeometry, hidden = hiddenParts(), suit = currentOutfit().suit, figure = currentOutfit().figure) {
  const parts = whole.getAttribute("_part"), index = whole.index;
  const kit = whole.getAttribute("_kit");
  if ((!hidden && !kit) || !parts || !index) return whole;
  const style = suit ? suits[suit] : 0;
  // Standard outfits have no suit ID. Her helmet padding still differs.
  const fitted = figure === "woman";
  const key = hidden + (style * 2 + Number(fitted)) * 2 ** 32;
  let kept = wornGeometry.get(whole);
  if (!kept) {
    const runs: OutfitRun[] = [];
    let run: OutfitRun | undefined;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), part = Math.round(parts.getX(a)), mask = kit?.getX(a) ?? 0;
      if (!run || part !== run.part || mask !== run.mask) {
        run = { start: i, end: i + 3, part, mask };
        runs.push(run);
      } else run.end = i + 3;
    }
    kept = { runs, outfits: new Map() };
    wornGeometry.set(whole, kept);
  }
  const cached = kept.outfits.get(key);
  if (cached) return cached;
  const torso = partIndex.get("torso")!, legs = partIndex.get("legs")!, tailoring = partIndex.get("tailoring")!;
  const covered = (hidden & (1 << partIndex.get("vest")!) ? 0 : underVest)
    | (hidden & (1 << partIndex.get("collar")!) ? 0 : underCollar)
    | (hidden & (1 << partIndex.get("harness")!) ? 0 : underHarness);
  // Both jackets use the standard fitted torso under the vest. The harness
  // also needs a close fit across the back of Nightflare's loose bomber.
  const closedBomber = style === suits.nightflare && !!(covered & (underVest | underHarness));
  const openJacket = (style === suits.redline && !(covered & underVest)) || (style === suits.nightflare && !closedBomber);
  const useTunic = openJacket || !!(style & sculptedTops);
  const visible: OutfitRun[] = [];
  let count = 0;
  for (const run of kept.runs) {
    const { part, mask } = run;
    if (hidden & (1 << part)) continue;
    if (kit && part === torso) {
      if (useTunic ? !(mask & style) : mask !== 0) continue;
    } else if (mask && mask !== headgear) {
      if (!(mask & style) || mask & covered) continue;
      if (closedBomber && (mask === suits.nightflare || mask & underCollar)) continue;
    } else if (part === tailoring && !mask && !fitted) {
      continue; // Zero-mask fittings stay on her helmet in every outfit.
    } else if (kit && part === legs && style & fittedLegs) {
      continue; // The fitted trousers already cover this surface.
    }
    visible.push(run);
    count += run.end - run.start;
  }
  const triangles = index.array instanceof Uint32Array ? new Uint32Array(count) : new Uint16Array(count);
  let offset = 0;
  for (const { start, end } of visible) {
    triangles.set(index.array.subarray(start, end), offset);
    offset += end - start;
  }
  const drawn = partOf(whole, new T.BufferAttribute(triangles, 1));
  kept.outfits.set(key, drawn);
  return drawn;
}
/** Some triangles of a mesh over its own vertices, both figures included. */
export function partOf(whole: T.BufferGeometry, triangles: number[] | T.BufferAttribute | null) {
  const drawn = new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(whole.attributes)) drawn.setAttribute(name, attribute);
  Object.assign(drawn.morphAttributes, whole.morphAttributes);
  drawn.morphTargetsRelative = whole.morphTargetsRelative;
  drawn.setIndex(triangles);
  return drawn;
}
const pilotSources = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
/** Three caches the morph texture by geometry. Give each live mesh one stable
 * view, so changing its index never repacks the shapes or mutates the source.
 * Return the full model for outfit filtering, including after a cockpit switch. */
export function isolatePilotIndex(mesh: T.Mesh) {
  const whole = mesh.geometry;
  mesh.geometry = partOf(whole, whole.index);
  pilotSources.set(mesh.geometry, whole);
  return whole;
}
/** Release this figure's morph texture and vertex bindings. Three would
 * otherwise delete the shared vertex and index buffers along with them. */
export function disposePilotViews(figure: T.Object3D) {
  figure.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return;
    const view: T.BufferGeometry = mesh.geometry;
    const whole = pilotSources.get(view);
    if (!whole) return;
    mesh.geometry = whole;
    view.setIndex(null);
    view.attributes = {};
    view.dispose();
  });
}
export type PilotBody = Pick<Outfit, "figure" | "build" | "tailored" | "suit"> & { inSeat?: boolean; gear?: Pick<Outfit["gear"], "vest" | "harness" | "mask"> };
/** The body in a cockpit. The cushion presses the seat and the backs of the thighs flat, as deep as the average man's,
 * so everyone sits at the same height, with the eyes and hands where the controls expect them. */
export function seated({ figure, build, tailored, gear, suit }: PilotBody = currentOutfit()) {
  return { figure, tailored, gear, suit, inSeat: true, build: { ...build, seat: (figure === "woman" ? -1.4 : 0) - Math.max(0, build.legs) * 0.7 } };
}
/** Metres a slimmer body or lighter kit sits lower and further back than the man in full kit, whom the seats are set for.
 * Outside views only: from the seat the eyes stay where the controls expect them. */
export function settled({ figure, tailored, gear, suit }: Outfit = currentOutfit()) {
  if (figure === "man") return gear.vest ? { down: 0, back: 0 } : gear.harness ? { down: 0.002, back: 0.012 } : { down: 0.005, back: 0.025 };
  const bomber = suit === "nightflare" && !gear.vest && !gear.harness;
  return { down: 0.024, back: gear.vest || bomber ? (tailored ? 0.027 : 0.015) : tailored ? 0.057 : 0.038 };
}
export function shape(mesh: T.Mesh, { figure, build, tailored, gear, suit, inSeat }: PilotBody = currentOutfit()) {
  if (!mesh.morphTargetInfluences) return;
  const amounts = [figure === "woman" ? 1 : 0, ...builds.map((size) => ("only" in size && size.only !== figure ? 0 : build[size.id])), figure === "woman" && tailored ? 1 : 0];
  amounts.forEach((amount, i) => (mesh.morphTargetInfluences![i] = amount));
  if (figure === "man") mesh.morphTargetInfluences.fill(0, amounts.length);
  const apply = (id: (typeof morphs)[number], on: boolean, weight = 1) => {
    const index = mesh.morphTargetDictionary?.[id];
    if (index !== undefined) mesh.morphTargetInfluences![index] = figure === "woman" && on ? weight : 0;
  };
  // The visor rim is cut to fit the top of the oxygen mask. Without one, either pilot lowers it over the eyes.
  const lowered = mesh.morphTargetDictionary?.woman;
  if (mesh.name === "Pilot_visor" && lowered !== undefined) mesh.morphTargetInfluences[lowered] = gear?.mask ? 0 : 1;
  apply("bareArms", suit === "offDuty" || suit === "kestrel" || suit === "corsair" || suit === "spectre");
  apply("nightflareWaist", (suit === "nightflare" || suit === "lifeline" || suit === "corsair") && !gear?.vest && !gear?.harness);
  apply("rolledSleeves", suit === "rose" || suit === "lifeline");
  // Full take-up buries the waist strap in Spectre's exposed flank.
  apply("harnessWithoutVest", !!gear?.harness && !gear.vest, suit === "spectre" ? 0.76 : 1);
  apply("fittedWebbing", !!suit && !!(suits[suit] & fittedLegs));
  apply("jacketLap", !!inSeat && suit === "offDuty");
}

// ---- Colour ---------------------------------------------------------------
// One set of uniforms and materials for every pilot on screen, so a change shows everywhere at once.
export const pilotGaze = new T.Vector2();
const uniforms = {
  pilotGaze: { value: pilotGaze },
  pilotCamo: { value: [0, 1, 2, 3].map(() => new T.Color()) },
  pilotPattern: { value: 0 },
  pilotScale: { value: 1 },
  pilotCut: { value: 0 },
  pilotStyle: { value: 0 },
  pilotRigged: { value: false },
  /** rgb, and in w: 1 where the part wears the suit's pattern, below 0 how strongly it glows. */
  pilotTint: { value: rig.parts.map(() => new T.Vector4()) },
};
// The emblem on the sides of the helmet, which the shader lays on the shell.
const emblemCanvas = typeof document === "undefined" ? null : document.createElement("canvas");
const emblemTexture = emblemCanvas && new T.CanvasTexture(emblemCanvas);
if (emblemCanvas && emblemTexture) {
  emblemCanvas.width = emblemCanvas.height = 256;
  emblemTexture.colorSpace = T.SRGBColorSpace;
  emblemTexture.anisotropy = 8;
}
const helmetUniforms = {
  pilotShellPaint: { value: [new T.Color(), new T.Color()] },
  pilotShellDesign: { value: 0 },
  /** Roughness, below 0 as modelled, and metalness. */
  pilotShellFinish: { value: new T.Vector2(-1, 0) },
  /** Whether a callsign needs a plain strip across the back, and whether there is an emblem. */
  pilotShellMarks: { value: new T.Vector2() },
  pilotShellEmblem: { value: emblemTexture },
};
const FIXED: Record<string, string> = { head: "#141517", kneeboard: "#23262a", paper: "#e9e6da", goggles: "#1d2022", lens: "#1f5b45", holster: "#1b1c1e", pistol: "#2c2e31", radio: "#30342c", flares: "#3a3d38", flareCaps: "#c4431f", knife: "#1d1e20", knifeGrip: "#d06a1e", watch: "#17181a", dial: "#5fd0a4", strobe: "#26282b", beacon: "#dfe9ee", vestZip: "#8d9196" };
/** Parts that shine by their own light, and how strongly. */
const GLOW: Record<string, number> = { dial: 0.55, lens: 0.25, beacon: 0.35 };
const CAMO_PARTS = ["torso", "legs"];
const visorGlass = new T.MeshStandardMaterial({ name: "Pilot_visor", side: T.DoubleSide });
// One skinned draw. Keep the fasteners and elastomer independent of the selected lens coating.
visorGlass.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute float _optic;\nvarying float vOptic;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvOptic = _optic;");
  const hardware = visorHardware.map(({ id, color, rough, metal }) => `
    else if (finish == ${id}) {
      diffuseColor.rgb = vec3(${new T.Color(color).toArray().join(",")});
      metalnessFactor = ${metal.toFixed(2)};
      roughnessFactor = ${rough};
    }`).join("");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vOptic;")
    .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
      int finish = int(vOptic + 0.5);
      if (finish == ${optic.glass}) roughnessFactor *= 0.83;
      ${hardware}`);
};
const markCanvas = typeof document === "undefined" ? null : document.createElement("canvas");
const markTexture = markCanvas && new T.CanvasTexture(markCanvas);
const markMaterial = new T.MeshStandardMaterial({ name: "Pilot_marks", map: markTexture, alphaTest: 0.5, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
if (markCanvas && markTexture) {
  markCanvas.width = 512;
  markCanvas.height = 256;
  markTexture.flipY = false;
  markTexture.colorSpace = T.SRGBColorSpace;
  markTexture.anisotropy = 8;
}
const ink = (hex: string) => {
  const c = new T.Color(hex);
  // Marks are stitched in a light or dark thread, whichever reads on the cloth under them.
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.18 ? "#17191c" : "#d9dcdf";
};

const emblems: Record<Exclude<PatchId, "none">, (c: CanvasRenderingContext2D) => void> = {
  wings(c) {
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo(s * 12, -16 + i * 14);
        c.lineTo(s * (82 - i * 18), -34 + i * 18);
        c.lineTo(s * (66 - i * 16), -18 + i * 18);
        c.lineTo(s * 12, -6 + i * 14);
        c.fill();
      }
    c.beginPath();
    c.arc(0, 2, 19, 0, Math.PI * 2);
    c.fill();
  },
  star(c) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 28 : 72, a = (i * Math.PI) / 5 - Math.PI / 2;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r + 5);
    }
    c.fill();
  },
  bolt(c) {
    c.beginPath();
    for (const [x, y] of [[16, -76], [-42, 12], [-6, 12], [-18, 76], [42, -18], [6, -18]]) c.lineTo(x, y);
    c.fill();
  },
  chevrons(c) {
    for (const y of [-43, -13, 17]) {
      c.beginPath();
      for (const [x, dy] of [[-62,0],[0,26],[62,0],[62,15],[0,43],[-62,15]]) c.lineTo(x,y+dy);
      c.fill();
    }
  },
  spider(c) {
    for (const s of [-1,1]) for (const [y,bend,tip] of [[-16,-42,-72],[-8,-19,-38],[5,13,35],[12,39,72]]) {
      c.beginPath();
      c.moveTo(0,y);
      c.lineTo(s*43,bend);
      c.lineTo(s*(Math.abs(tip)>50 ? 30 : 65),tip);
      c.stroke();
    }
    for (const [y,r] of [[-15,13],[14,22]]) {
      c.beginPath();
      c.ellipse(0,y,r,r*1.28,0,0,2*Math.PI);
      c.fill();
    }
  },
  rose(c) {
    c.save();
    c.strokeStyle = "#eb4938";
    for (let i=0;i<5;i++) {
      c.beginPath();
      c.moveTo(-10,0);
      c.bezierCurveTo(-96,-39,4,-97,49,-24);
      c.quadraticCurveTo(62,40,0,21);
      c.stroke();
      c.rotate(2*Math.PI/5);
    }
    c.restore();
  },
  compass(c) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, long = i % 2 ? 42 : 76;
      c.beginPath();
      c.moveTo(Math.cos(a) * long, Math.sin(a) * long);
      c.lineTo(Math.cos(a + 0.4) * 17, Math.sin(a + 0.4) * 17);
      c.lineTo(Math.cos(a - 0.4) * 17, Math.sin(a - 0.4) * 17);
      c.fill();
    }
  },
};
/** Draws a patch in a 200 px box about the origin, for the model and the panel's buttons. */
export function drawPatch(c: CanvasRenderingContext2D, id: Exclude<PatchId, "none">, cloth: string, thread: string) {
  c.fillStyle = cloth;
  c.beginPath();
  c.arc(0, 0, 100, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = c.fillStyle = thread;
  c.lineWidth = 7;
  c.beginPath();
  c.arc(0, 0, 92, 0, Math.PI * 2);
  c.stroke();
  emblems[id](c);
}
function drawMarks(outfit: Outfit) {
  const c = markCanvas?.getContext("2d");
  if (!c || !markTexture) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 512, 256);
  if (outfit.patch !== "none") {
    c.setTransform(1.2, 0, 0, 1.2, 128, 128);
    const cloth = outfit.tints.vest === "camo" ? outfit.camo[1] : outfit.tints.vest;
    const embroidered = outfit.patch === "rose" || outfit.patch === "chevrons";
    drawPatch(c, outfit.patch, embroidered ? "#212027" : cloth, embroidered ? "#e3ad58" : ink(cloth));
  }
  if (outfit.callsign) {
    // The strip on the helmet is four times as wide as it is tall; its half of the canvas is only twice.
    c.setTransform(0.5, 0, 0, 1, 384, 192);
    c.fillStyle = ink(outfit.tints.helmet === "camo" ? outfit.camo[0] : outfit.tints.helmet);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "700 104px 'DM Sans', system-ui, sans-serif";
    c.fillText(outfit.callsign, 0, 6, 490);
  }
  markTexture.needsUpdate = true;
}

function drawEmblem({ emblem, colors }: Helmet) {
  const c = emblemCanvas?.getContext("2d");
  if (!c || !emblemTexture) return;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 256, 256);
  if (emblem !== "none") {
    c.setTransform(1.2, 0, 0, 1.2, 128, 128);
    drawPatch(c, emblem, colors[0], colors[1]);
  }
  emblemTexture.needsUpdate = true;
}

function paint(outfit = currentOutfit()) {
  outfit.camo.forEach((hex, i) => uniforms.pilotCamo.value[i].set(hex));
  uniforms.pilotPattern.value = patterns.findIndex((p) => p.id === outfit.pattern);
  uniforms.pilotScale.value = outfit.scale;
  uniforms.pilotStyle.value = outfit.suit ? suits[outfit.suit] : 0;
  uniforms.pilotRigged.value = outfit.gear.vest || outfit.gear.harness;
  uniforms.pilotCut.value = outfit.figure === "man" ? 0 : outfit.tailored ? 2 : 1;
  const tint = (part: string): Tint =>
    CAMO_PARTS.includes(part) ? "camo" : (FIXED[part] ?? (part === "trim" ? outfit.helmet.trim : part === "hose" ? "#202225" : (outfit.tints as Record<string, Tint | undefined>)[part]) ?? "#808080");
  rig.parts.forEach((part, i) => {
    const value = tint(part), color = new T.Color(value === "camo" ? "#000000" : value);
    uniforms.pilotTint.value[i].set(color.r, color.g, color.b, value === "camo" ? 1 : -(GLOW[part] ?? 0));
  });
  const glass = visors.find((v) => v.id === outfit.visor)!;
  const mirrored = outfit.suit === "widow" && glass.id === "smoke";
  visorGlass.color.set(mirrored ? "#77767a" : glass.color);
  visorGlass.metalness = mirrored ? 0.9 : glass.metal;
  visorGlass.roughness = glass.metal ? 0.14 : 0.07;
  const { finish, design, colors, emblem } = outfit.helmet, surface = finishes.find((f) => f.id === finish)!;
  colors.forEach((hex, i) => helmetUniforms.pilotShellPaint.value[i].set(hex));
  helmetUniforms.pilotShellDesign.value = designs.findIndex((d) => d.id === design);
  helmetUniforms.pilotShellFinish.value.set(surface.rough, surface.metal);
  helmetUniforms.pilotShellMarks.value.set(outfit.callsign ? 1 : 0, emblem === "none" ? 0 : 1);
  drawEmblem(outfit.helmet);
  drawMarks(outfit);
}

const CAMO = /* glsl */ `
uniform vec3 pilotCamo[4];
uniform int pilotPattern;
uniform float pilotScale;
uniform int pilotCut;
uniform vec4 pilotTint[${rig.parts.length}];
varying float vPilotPart;
varying vec3 vPilotRest;
varying vec3 vPilotFacing;
float pilotHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float pilotNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(pilotHash(i), pilotHash(i + vec3(1, 0, 0)), f.x), mix(pilotHash(i + vec3(0, 1, 0)), pilotHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(pilotHash(i + vec3(0, 0, 1)), pilotHash(i + vec3(1, 0, 1)), f.x), mix(pilotHash(i + vec3(0, 1, 1)), pilotHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float pilotCloud(vec3 p) { return pilotNoise(p) * 0.68 + pilotNoise(p * 2.7 + 9.1) * 0.32; }
// A printed edge: sharp up close, softened to a pixel far away.
float pilotEdge(float value, float limit) {
  float w = max(fwidth(value), 0.004);
  return smoothstep(limit - w, limit + w, value);
}
vec3 pilotBlotches(vec3 p) {
  vec3 c = pilotCamo[0];
  c = mix(c, pilotCamo[1], pilotEdge(pilotCloud(p), 0.53));
  c = mix(c, pilotCamo[2], pilotEdge(pilotCloud(p * 1.15 + 17.3), 0.60));
  return mix(c, pilotCamo[3], pilotEdge(pilotCloud(p * 1.7 + 41.7), 0.68));
}
vec3 pilotCloth() {
  vec3 p = vPilotRest / pilotScale;
  if (pilotPattern == 1) return pilotBlotches(p * vec3(11.0, 14.0, 11.0));
  if (pilotPattern == 2) {
    // Pixels are squares on whichever way the cloth faces.
    vec3 a = abs(vPilotFacing), cell = vec3(0.0085);
    if (a.x > a.y && a.x > a.z) cell.x = 0.09; else if (a.y > a.z) cell.y = 0.09; else cell.z = 0.09;
    vec3 q = (floor(p / cell) + 0.5) * cell;
    float grain = (pilotHash(floor(p / cell) + 7.0) - 0.5) * 0.16;
    vec3 s = q * vec3(15.0, 20.0, 15.0);
    vec3 c = pilotCamo[0];
    if (pilotCloud(s) + grain > 0.53) c = pilotCamo[1];
    if (pilotCloud(s * 1.2 + 17.3) + grain > 0.61) c = pilotCamo[2];
    if (pilotCloud(s * 1.6 + 41.7) + grain > 0.70) c = pilotCamo[3];
    return c;
  }
  if (pilotPattern == 3) {
    float bend = pilotNoise(p * vec3(9.0, 5.0, 9.0)) * 5.0 + pilotNoise(p * vec3(22.0, 12.0, 22.0)) * 1.4;
    float band = sin(p.y * 78.0 + bend * 2.2) * 0.5 + 0.5;
    float gap = pilotNoise(p * vec3(14.0, 26.0, 14.0) + 5.0);
    vec3 c = mix(pilotCamo[0], pilotCamo[2], pilotEdge(pilotCloud(p * 9.0 + 3.0), 0.56));
    c = mix(c, pilotCamo[1], pilotEdge(band + gap * 0.5, 0.98));
    return mix(c, pilotCamo[3], pilotEdge(band * 0.75 + gap * 0.6, 1.0));
  }
  if (pilotPattern == 4) {
    vec3 s = p * vec3(13.0, 7.5, 13.0) + p.yzx * vec3(5.0, 0.0, -4.0), i = floor(s), f = fract(s);
    float near = 9.0, next = 9.0, shade = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(x, y, z), h = i + g;
      vec3 d = g + vec3(pilotHash(h), pilotHash(h + 19.0), pilotHash(h + 47.0)) - f;
      float r = abs(d.x) + abs(d.y) + abs(d.z);
      if (r < near) { next = near; near = r; shade = pilotHash(h + 71.0); } else next = min(next, r);
    }
    return shade < 0.38 ? pilotCamo[0] : shade < 0.66 ? pilotCamo[1] : shade < 0.86 ? pilotCamo[2] : pilotCamo[3];
  }
  if (pilotPattern == 5) {
    vec3 c = pilotCamo[0];
    float drift = pilotNoise(p * 10.0) * 0.22;
    c = mix(c, pilotCamo[2], pilotEdge(pilotNoise(p * 62.0) + drift, 0.76));
    c = mix(c, pilotCamo[1], pilotEdge(pilotNoise(p * 55.0 + 13.0) + pilotNoise(p * 10.0 + 31.0) * 0.22, 0.76));
    return mix(c, pilotCamo[3], pilotEdge(pilotNoise(p * 70.0 + 29.0) + pilotNoise(p * 12.0 + 57.0) * 0.2, 0.84));
  }
  if (pilotPattern == 6) {
    vec3 c = mix(pilotCamo[0], pilotCamo[1], smoothstep(0.36, 0.66, pilotCloud(p * vec3(7.0, 9.0, 7.0))));
    c = mix(c, pilotCamo[2], 0.85 * smoothstep(0.56, 0.62, pilotCloud(p * vec3(15.0, 30.0, 15.0) + 23.0)));
    return mix(c, pilotCamo[3], pilotEdge(pilotCloud(p * vec3(20.0, 46.0, 20.0) + 61.0), 0.72));
  }
  return pilotCamo[0];
}
uniform vec3 pilotShellPaint[2];
uniform int pilotShellDesign;
uniform vec2 pilotShellFinish;
uniform vec2 pilotShellMarks;
uniform sampler2D pilotShellEmblem;
// Paint is masked, so its edge is a pixel wide at any distance.
float pilotWithin(float value, float limit) {
  float w = max(fwidth(value), 1e-5) * 0.7;
  return 1.0 - smoothstep(limit - w, limit + w, value);
}
// Bound edges, topstitching and contact shadows in rest metres, so the seams follow the cloth.
float pilotBinding(float edge) {
  float binding = pilotWithin(abs(edge), 0.0035);
  float stitch = pilotWithin(abs(edge + 0.0075), 0.0009);
  return 1.0 - 0.5 * binding + 0.28 * stitch;
}
// Valkyrie has brass piping along the side inserts, waistband and hip yoke.
vec3 pilotBraid(int part, vec3 dye) {
  vec3 p = vPilotRest;
  float x = abs(p.x);
  vec3 brass = vec3(0.76, 0.43, 0.135);
  if (part == ${rig.parts.indexOf("vestZip")}) return brass;
  if (part == ${rig.parts.indexOf("harness")} && p.z < -0.04) {
    // Bound edges on the two shoulder straps, with a matching keeper at the Y.
    float strap = x - 0.78 * (p.y - 1.35);
    float hem = pilotWithin(abs(abs(strap) - 0.010), 0.0013)
      * smoothstep(1.37, 1.39, p.y) * (1.0 - smoothstep(1.45, 1.48, p.y));
    float keeper = pilotWithin(abs(p.y - 1.344), 0.0035) * pilotWithin(x, 0.013);
    return mix(dye, brass, max(0.66 * hem, keeper));
  }
  if (part == ${rig.parts.indexOf("gloves")}) {
    float cuff = dot(vec3(x, p.yz) - vec3(0.5401, 0.984, -0.0136), vec3(0.6126, -0.7658, -0.1956));
    return mix(dye, brass, pilotWithin(abs(cuff + 0.015), 0.002));
  }
  if (part == ${rig.parts.indexOf("vest")}) {
    float edge = x - 0.061 - 0.081 * smoothstep(1.12, 1.31, p.y);
    float insert = 1.0 - smoothstep(1.275, 1.385, p.y);
    float belt = p.y - 1.12;
    dye *= 1.0 - 0.66 * insert * smoothstep(-0.004, 0.004, edge);
    dye *= 1.0 - 0.7 * pilotWithin(belt, 0.018);
    float piping = pilotWithin(abs(edge), 0.0024) * insert * smoothstep(0.018, 0.025, belt);
    float braid = max(piping, pilotWithin(abs(belt - 0.014), 0.0025));
    if (p.z < 0.0) {
      // Split wings flank the zipper. The lower row ends short of the shoulder straps.
      float wing = p.y - 1.428 - 0.17 * x;
      float bars = max(pilotWithin(abs(wing), 0.0035) * pilotWithin(x, 0.094),
                       pilotWithin(abs(wing + 0.011), 0.0025) * pilotWithin(x, 0.065));
      braid = max(braid, bars * smoothstep(0.017, 0.023, x));
      float band = p.y - 1.205 - 3.6 * (x - 0.072) * (x - 0.072);
      float span = smoothstep(0.012, 0.025, x) * (1.0 - smoothstep(-0.014, -0.001, edge));
      dye *= 1.0 - 0.55 * pilotWithin(abs(band), 0.009) * span;
      braid = max(braid, pilotWithin(abs(band + 0.006), 0.0017) * span);
    } else {
      float yoke = p.y - 1.373 - 0.36 * x;
      float panel = 1.0 - smoothstep(0.108, 0.137, x);
      dye *= 1.0 - 0.32 * smoothstep(-0.003, 0.003, yoke) * panel;
      braid = max(braid, 0.72 * pilotWithin(abs(yoke), 0.0022) * panel);
    }
    return mix(dye, brass, braid);
  }
  if (part == ${rig.parts.indexOf("legs")}) {
    float yoke = p.y - 1.006 - 0.04 * smoothstep(0.0, 0.156, x);
    dye *= 1.0 - 0.52 * smoothstep(0.0, 0.007, yoke);
    // A dark outer leg insert meets the yoke, then narrows towards the knee.
    float edge = x - 0.154 + 0.027 * smoothstep(0.69, 1.055, p.y);
    float span = smoothstep(0.675, 0.808, p.y) * (1.0 - smoothstep(0.007, 0.011, yoke));
    dye *= 1.0 - 0.51 * smoothstep(-0.004, 0.004, edge) * span;
    float seam = pilotWithin(abs(edge), 0.0022) * span;
    dye *= 1.0 - 0.43 * pilotWithin(abs(edge), 0.006) * span;
    return mix(dye, brass, max(0.78 * seam, pilotWithin(abs(yoke - 0.008), 0.0025)));
  }
  return dye;
}
float pilotPanels(int part) {
  vec3 p = vPilotRest;
  float x = abs(p.x);
  if (part == ${rig.parts.indexOf("vest")} && p.z < 0.0) {
    // Rounded lower corners run into the diagonal edges of the shoulder straps.
    float rise = smoothstep(1.29, 1.416, p.y);
    float side = x - 0.146 + 0.051 * rise;
    float hem = 1.218 + 2.8 * (x - 0.075) * (x - 0.075) - p.y;
    float edge = length(max(vec2(side, hem) + 0.057, 0.0)) - 0.057;
    edge = max(edge, max(p.y - 1.415 + 0.13 * x, 0.012 - x));
    float panel = 1.0 - smoothstep(-0.006, 0.004, edge);
    float zip = smoothstep(0.003, 0.039, x);
    float light = smoothstep(1.219, 1.329, p.y);
    float cloth = mix(0.49, 0.58 + 0.66 * light, panel) * mix(0.32, 1.0, zip);
    cloth *= pilotBinding(edge) * mix(1.0, pilotBinding(0.009 + edge), smoothstep(0.045, 0.11, x));
    return mix(1.0, cloth, smoothstep(0.02, 0.065, -p.z));
  }
  if (part == ${rig.parts.indexOf("legs")} && p.z > 0.0) {
    float yoke = 1.006 + 0.04 * smoothstep(0.0, 0.156, x);
    float seam = min(x * 1.75, abs(p.y - yoke));
    float inset = smoothstep(0.0, 0.035, x);
    float cloth = mix(0.59, 1.0, inset) * mix(0.6, 1.2, smoothstep(0.824, 0.96, p.y));
    cloth *= mix(1.0, pilotBinding(seam), 0.58) * mix(1.0, 0.68, smoothstep(yoke, yoke + 0.009, p.y));
    return mix(1.0, cloth, smoothstep(0.06, 0.13, p.z) * smoothstep(0.78, 0.87, p.y));
  }
  return 1.0;
}
/** The helmet's paint. Metres from the middle of the shell: x right, y up, z aft. */
vec3 pilotShell(vec3 shell) {
  vec3 p = vPilotRest - vec3(0.0, 1.70, 0.005), c = shell;
  float side = abs(p.x), first = 0.0, second = 0.0;
  if (pilotShellDesign == 1) {
    first = pilotWithin(side, 0.019);
    second = pilotWithin(abs(side - 0.0255), 0.0025);
  } else if (pilotShellDesign == 2) {
    first = pilotWithin(abs(side - 0.019), 0.0095);
    second = pilotWithin(abs(side - 0.0345), 0.0022);
  } else if (pilotShellDesign == 3) {
    float line = p.y - 0.040 - p.z * 0.28;
    first = pilotWithin(line, 0.0);
    second = pilotWithin(abs(line - 0.003), 0.003);
  } else if (pilotShellDesign == 4) {
    // A bolt along each side: broad at the brow, stepped above the ear, to a point at the back.
    float along = clamp((p.z + 0.115) / 0.225, 0.0, 1.0), thick = 0.019 * (1.0 - along);
    float off = abs(p.y - 0.066 - p.z * 0.16 + mix(-0.006, 0.016, smoothstep(-0.012, 0.010, p.z)));
    second = pilotWithin(off, thick + 0.0045) * step(along, 0.985);
    first = pilotWithin(off, thick);
    second *= 1.0 - first;
  } else if (pilotShellDesign == 5) {
    float run = (atan(p.z, p.y) + 3.2) * 0.12 + side * 0.85, wave = fract(run / 0.046);
    float on = pilotWithin(side, 0.062) * pilotWithin(abs(wave - 0.3), 0.21);
    first = on * step(0.5, fract(floor(run / 0.046) * 0.5));
    second = on - first;
  } else if (pilotShellDesign == 6) {
    float row = (p.y - 0.044) / 0.0125, turn = atan(p.x, p.z) / 6.2831853 * 44.0;
    float on = step(0.0, row) * step(row, 3.0), odd = step(0.5, fract((floor(row) + floor(turn)) * 0.5));
    first = on * odd;
    second = on - first;
  } else if (pilotShellDesign == 7) {
    // Tongues that start at the brow and lick aft, each of its own length.
    float over = atan(p.x, p.y + 0.03) * 0.13 + sin(p.z * 60.0) * 0.0035;
    float cell = floor(over / 0.030), from = abs(fract(over / 0.030) - 0.5) * 2.0;
    float reach = 0.045 + 0.075 * pilotHash(vec3(cell, 3.0, 11.0)), t = (p.z + 0.075) / reach;
    first = pilotWithin(t + pow(from, 1.5) * 0.95, 0.95);
    second = pilotWithin(t * 1.55 + pow(from, 1.2) * 1.15, 0.80);
    // Nothing burns behind the longest tongue.
    second *= step(p.z, 0.05);
    first *= step(p.z, 0.05) * (1.0 - second);
  }
  float clear = pilotShellMarks.x * step(0.085, p.z) * pilotWithin(side, 0.068) * pilotWithin(abs(p.y - 0.0225), 0.022);
  c = mix(c, pilotShellPaint[1], second * (1.0 - clear));
  c = mix(c, pilotShellPaint[0], first * (1.0 - clear));
  // Read before any branch, so its size on screen is known everywhere.
  vec2 spot = vec2(-sign(p.x) * (p.z - 0.052), p.y - 0.036) / 0.052 + 0.5;
  vec4 badge = texture2D(pilotShellEmblem, spot);
  return mix(c, badge.rgb / max(badge.a, 0.001), badge.a * pilotShellMarks.y * step(0.055, side));
}
`;
const HELMET = rig.parts.indexOf("helmet");
const dressed = new WeakSet<T.Material>();
/** Colours the model's neutral cloth by part. Its bare metal keeps its own colour. */
function dressCloth(material: T.MeshStandardMaterial) {
  if (dressed.has(material) || !material.map || !material.metalnessMap) return;
  dressed.add(material);
  // The file is tinted dark for viewers without this shader.
  material.color.set("#ffffff");
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, helmetUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float _part;\nattribute vec2 _kit;\nuniform int pilotCut;\nuniform int pilotStyle;\nvarying float vPilotTrim;\nvarying float vPilotPart;\nvarying vec3 vPilotRest;\nvarying vec3 vPilotFacing;")
      .replace("#include <skinnormal_vertex>", `${necklineNormals}\n#include <skinnormal_vertex>`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPilotPart = _part; vPilotTrim = _kit.y;\nvPilotRest = position;\nvPilotFacing = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${CAMO}\n${suitMaterial}`)
      .replace("#include <map_fragment>", /* glsl */ `#include <map_fragment>
        vec4 pilotPart = pilotTint[int(vPilotPart + 0.5)];
        vec3 pilotDye = pilotPart.a > 0.5 ? pilotCloth() : pilotPart.rgb;
        bool pilotOnShell = int(vPilotPart + 0.5) == ${HELMET};
        if (pilotOnShell) pilotDye = pilotShell(pilotDye);
        if (pilotCut > 0) pilotDye *= pilotPanels(int(vPilotPart + 0.5));
        int pilotId = int(vPilotPart + 0.5);
        float suitRough = -1.0, suitMetal = 0.0;
        vec3 suitGlow = vec3(0.0);
        if (pilotCut == 2 && pilotStyle <= 1) pilotDye = pilotBraid(pilotId, pilotDye);
        bool pilotFaceVisible = pilotCut > 0 && pilotId == ${rig.parts.indexOf("head")};
        bool thighRig = pilotId == ${rig.parts.indexOf("holster")} || pilotId == ${rig.parts.indexOf("pistol")};
        if (pilotFaceVisible) pilotDye = pilotPortrait(vPilotRest, suitRough);
        else if (thighRig) pilotDye = pilotHolster(vPilotRest, suitRough, suitMetal, suitGlow);
        else if (pilotId == ${rig.parts.indexOf("tailoring")} || pilotStyle > 1)
          pilotDye = pilotSuit(pilotId, pilotDye, suitRough, suitMetal, suitGlow);
        else if (pilotId == ${rig.parts.indexOf("head")}) pilotDye = pilotHood(vPilotRest, pilotDye, suitRough);
        if (pilotStyle > 1 && pilotStyle != tank && pilotStyle != nightflare && (pilotStyle & ${sculptedTops}) == 0 && pilotId == ${rig.parts.indexOf("torso")}) pilotDye = pilotArmhole(pilotDye);
        float pilotWeave = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${rig.neutral.toFixed(4)};
        float pilotMetal = smoothstep(0.35, 0.75, texture2D(metalnessMap, vMetalnessMapUv).b);
        diffuseColor.rgb = mix(pilotDye * pilotWeave, diffuseColor.rgb, pilotMetal);
        if (pilotFaceVisible || thighRig || pilotId == ${rig.parts.indexOf("tailoring")}) diffuseColor.rgb = pilotDye;
        bool bareSkin = exposedPanel || (pilotId == ${rig.parts.indexOf("torso")} && (
          (pilotStyle == nightflare && !pilotRigged) ||
          ((pilotStyle == tank || rolledSleeves()) && suitRough == 0.51) ||
          (pilotStyle == redline && abs(vPilotRest.x) < 0.135 && vPilotRest.y > 1.18 && vPilotRest.z < 0.067)
        ));
        bool tailoredLeg = pilotId == ${rig.parts.indexOf("legs")} && (pilotStyle & ${fittedLegs}) != 0;
        if (suitRough >= 0.0 && pilotId < 4) {
          diffuseColor.rgb = bareSkin ? pilotDye : pilotDye * mix(1.0, pilotWeave, tailoredLeg ? 0.09 : 0.58);
        }
        bool pilotClasp = pilotCut == 2 && !steelBuckle() && int(vPilotPart + 0.5) == ${rig.parts.indexOf("harness")}
          && vPilotRest.z < -0.114 && abs(vPilotRest.x) < 0.024 && abs(vPilotRest.y - 1.292) < 0.027;
        if (pilotClasp) diffuseColor.rgb = vec3(0.68, 0.35, 0.095) * pilotWeave;`)
      .replace("#include <metalnessmap_fragment>", /* glsl */ `#include <metalnessmap_fragment>
        if (suitRough >= 0.0) { roughnessFactor = suitRough; metalnessFactor = suitMetal; }
        if (pilotClasp) { roughnessFactor = 0.34; metalnessFactor = 0.72; }
        if (pilotOnShell && pilotShellFinish.x >= 0.0) {
          roughnessFactor = mix(pilotShellFinish.x, roughnessFactor, pilotMetal);
          metalnessFactor = mix(pilotShellFinish.y, metalnessFactor, pilotMetal);
        }`)
      .replace("#include <normal_fragment_maps>", `vec3 smoothPilotNormal = normal;
        #include <normal_fragment_maps>
        if (bareSkin || tailoredLeg || pilotFaceVisible || pilotOnShell || thighRig || pilotId == ${rig.parts.indexOf("tailoring")}) normal = smoothPilotNormal;
        // The two sides of a collapsed cargo flap share the new outward normal.
        if (tailoredLeg && !gl_FrontFacing) normal = -normal;`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += suitGlow + pilotDye * max(-pilotPart.a, 0.0);");
    shader.fragmentShader = weaveTextiles(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => "pilot-outfit";
}

/** Puts the outfit's shared materials on a loaded pilot. */
export function dress(figure: T.Object3D) {
  figure.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    if (node.name === "Pilot_visor") node.material = visorGlass;
    else if (node.name === "Pilot_marks") node.material = markMaterial;
    else if (node.material instanceof T.MeshStandardMaterial) dressCloth(node.material);
  });
}
/** Keeps one pilot's figure and drawn gear in step with the outfit: call the result after each change. */
export function wardrobe(figure: T.Object3D, body: () => PilotBody = currentOutfit) {
  const meshes: { mesh: T.Mesh; whole: T.BufferGeometry }[] = [];
  figure.traverse((node) => {
    if (node instanceof T.Mesh) meshes.push({ mesh: node, whole: isolatePilotIndex(node) });
  });
  return () => {
    for (const { mesh, whole } of meshes) {
      mesh.geometry.setIndex(wornOf(whole).index);
      shape(mesh, body());
      if (mesh.name === "Pilot_marks") mesh.visible = marksShown();
    }
  };
}
export const marksShown = (outfit = currentOutfit()) => outfit.patch !== "none" || outfit.callsign !== "";
paint();
// The callsign's typeface arrives after the first drawing.
if (typeof document !== "undefined" && "fonts" in document) void document.fonts.ready.then(() => drawMarks(currentOutfit()));
