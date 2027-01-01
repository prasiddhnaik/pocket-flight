/** Bits stored on the shared model. A belt or collar can be sewn to several suits. */
export const suits = {
  valkyrie: 1,
  widow: 2,
  redline: 4,
  rose: 8,
  afterburner: 16,
  offDuty: 32,
  altitude: 64,
  nightflare: 2048, // Bits 7–10 are reserved for gear coverage and headgear.
  lifeline: 4096,
  kestrel: 8192,
  corsair: 16384,
  spectre: 32768,
} as const;
export type Suit = keyof typeof suits;
/** These tops use the subdivided neckline originally cut for Redline. */
export const sculptedTops = suits.lifeline | suits.kestrel | suits.corsair | suits.spectre;
export const dippedBelt = suits.redline | suits.nightflare | suits.lifeline | suits.corsair;
export const fittedLegs = suits.valkyrie | suits.widow | suits.redline | suits.afterburner | suits.altitude | suits.nightflare | sculptedTops;
/** The mesh builder and shader trace the same opening in bind-pose metres. */
export const redlineCut = { base: 1.236, widest: 1.392, collar: 1.523, width: 0.092, fold: 0.026, lace: 0.01 } as const;
export const trim = {
  fabric: 1,
  leather: 2,
  brass: 3,
  steel: 4,
  rubber: 5,
  scarf: 6,
  ivory: 7,
  light: 8,
  ribbing: 9,
  webbing: 10,
  inlay: 11,
  skin: 12,
  polymer: 13,
  gunmetal: 14,
  grip: 15,
  nylon: 16,
  facing: 17,
} as const;

/** Garment features underneath optional equipment. */
export const underVest = 128,
  underCollar = 256,
  underHarness = 512;
/** Fittings on the helmet itself, worn by both pilots in every outfit. */
export const headgear = 1024;

/** _OPTIC on each face of the visor. The lens and its fittings share a draw call. */
export const optic = { glass: 1, seal: 2, graphite: 3, titanium: 4, brass: 5 } as const;
export const visorHardware = [
  { id: optic.seal, name: "Rubber", color: "#191b20", rough: 0.59, metal: 0 },
  { id: optic.graphite, name: "Anodised housing", color: "#3a3f47", rough: 0.32, metal: 0.67 },
  { id: optic.titanium, name: "Titanium", color: "#a0a5ad", rough: 0.27, metal: 0.88 },
  { id: optic.brass, name: "Brass", color: "#c79b54", rough: 0.3, metal: 0.83 },
] as const;
