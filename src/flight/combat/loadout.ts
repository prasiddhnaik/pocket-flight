export type Hardpoint = {
  id: string;
  /** Aircraft frame, metres: X right, Y up, -Z forward. */
  position: [number, number, number];
  loads: string[];
};
export type Loadout = { hardpoint: string; store: string }[];
export type WeaponKind = "rocket" | "missile";
/** Angles in degrees. */
export type Seeker = {
  range: number;
  /** Half-angle it can find a target in, and the wider one it can keep it in. */
  cone: number;
  hold: number;
  lockTime: number;
  turn: number;
  /** Furthest off its nose the seeker can look in flight. */
  gimbal: number;
  /** Seconds to find its own target again after losing it, if it can. */
  reacquire?: number;
  /** Proximity fuze reach beyond the target's own radius. */
  fuze?: number;
  /** Target distances this round is chosen for when several kinds are aboard. */
  band?: [near: number, far: number];
};
/** Metres and seconds. Without a motor a round keeps its launch speed. */
export type Motor = { burn: number; thrust: number; drag: number; cruise: number };
/** Timing of Jolt's drop, speed ramp and alternating kicks. */
export type Snap = {
  drop: number;
  ramp: number;
  beat: number;
  topSpeed: number;
};
export type Store = {
  kind: WeaponKind;
  rounds: number;
  massKg: number;
  dragArea: number;
  speed: number;
  lifetime: number;
  damage: number;
  /** Name on the HUD. */
  label?: string;
  call?: string;
  seeker?: Seeker;
  motor?: Motor;
  snap?: Snap;
  /** Only fired when picked by hand or when nothing else is left. */
  reserve?: boolean;
};
// Shared training rocket. The Tern carries individual rounds on open rails.
const rocket: Store = {
  kind: "rocket",
  rounds: 4,
  massKg: 60,
  dragArea: 0.035,
  speed: 350,
  lifetime: 8,
  damage: 3,
};
export const stores: Readonly<Record<string, Store>> = {
  rocket,
  sable: { ...rocket, rounds: 1 },
  "rocket-pod-7": {
    kind: "rocket",
    rounds: 7,
    massKg: 85,
    dragArea: 0.045,
    speed: 350,
    lifetime: 8,
    damage: 3,
  },
  "air-to-air": {
    kind: "missile",
    rounds: 1,
    massKg: 85,
    dragArea: 0.015,
    speed: 520,
    lifetime: 12,
    damage: 3,
  },
  // Close in: a wide-angle imaging seeker, and exhaust vanes for hard turns.
  "rime-2": {
    kind: "missile",
    rounds: 1,
    massKg: 88,
    dragArea: 0.013,
    speed: 170,
    lifetime: 11,
    damage: 3,
    label: "RIME II",
    call: "FOX TWO",
    seeker: { range: 2500, cone: 20, hold: 30, lockTime: 0.7, turn: 115, gimbal: 90, fuze: 5, band: [0, 1200] },
    motor: { burn: 2.4, thrust: 290, drag: 0.1, cruise: 620 },
  },
  // Far out: slower to settle and turn, but it keeps thrusting the whole way
  // and finds its target again after a decoy.
  halcyon: {
    kind: "missile",
    rounds: 1,
    massKg: 185,
    dragArea: 0.022,
    speed: 190,
    lifetime: 16,
    damage: 3,
    label: "HALCYON",
    call: "FOX THREE",
    seeker: { range: 5000, cone: 12, hold: 20, lockTime: 1.3, turn: 55, gimbal: 70, reacquire: 0.6, fuze: 8, band: [1200, Infinity] },
    motor: { burn: 14, thrust: 210, drag: 0.2, cruise: 800 },
  },
  // Science fiction. Fastest thing in the sky, sees almost everywhere, ignores
  // decoys, and corners instantly.
  jolt: {
    kind: "missile",
    rounds: 1,
    massKg: 120,
    dragArea: 0.012,
    speed: 6,
    lifetime: 7,
    damage: 6,
    label: "JOLT",
    call: "JOLT AWAY",
    seeker: { range: 8000, cone: 35, hold: 60, lockTime: 0.35, turn: 360, gimbal: 180, reacquire: 0.05, fuze: 10 },
    snap: { drop: 0.3, ramp: 0.85, beat: 0.36, topSpeed: 1900 },
    reserve: true,
  },
};
/** The original Rime, and any missile without a seeker of its own. */
export const RIME_SEEKER: Seeker = { range: 2500, cone: 12, hold: 16, lockTime: 1, turn: 70, gimbal: 75 };
export const seekerOf = (store: string | undefined) =>
  (store && stores[store]?.seeker) || RIME_SEEKER;
export const STORE_PHYSICS_ENABLED = false;

export function validateLoadout(
  hardpoints: readonly Hardpoint[],
  loadout: readonly Loadout[number][],
): string[] {
  const errors: string[] = [];
  const stations = new Set<string>();
  for (const point of hardpoints) {
    if (!point.id || stations.has(point.id))
      errors.push(`Duplicate or empty hardpoint: ${point.id}`);
    if (point.position.length !== 3 || !point.position.every(Number.isFinite))
      errors.push(`Invalid position: ${point.id}`);
    stations.add(point.id);
  }
  const seen = new Set<string>();
  for (const load of loadout) {
    const station = hardpoints.find((point) => point.id === load.hardpoint);
    if (seen.has(load.hardpoint))
      errors.push(`Duplicate station: ${load.hardpoint}`);
    seen.add(load.hardpoint);
    if (
      !station ||
      !station.loads.includes(load.store) ||
      !Object.hasOwn(stores, load.store)
    )
      errors.push(`Invalid store: ${load.hardpoint}/${load.store}`);
  }
  return errors;
}

/** Metadata only. The game never applies this to aircraft mass or aerodynamics. */
export function storePhysicsDelta(
  loadout: readonly Loadout[number][],
  enabled = STORE_PHYSICS_ENABLED,
) {
  return loadout.reduce(
    (sum, load) => {
      const store = stores[load.store];
      if (enabled && Object.hasOwn(stores, load.store)) {
        sum.massKg += store.massKg;
        sum.dragArea += store.dragArea;
      }
      return sum;
    },
    { massKg: 0, dragArea: 0 },
  );
}
