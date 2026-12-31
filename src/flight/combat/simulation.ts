import { Quaternion, Vector3 } from "three";
import { segmentSphere, type CannonHit } from "../cannon";
import {
  RIME_SEEKER,
  seekerOf,
  stores,
  validateLoadout,
  type Hardpoint,
  type Loadout,
  type Seeker,
  type Snap,
  type WeaponKind,
} from "./loadout";

export type TargetOrbit = {
  x: number;
  z: number;
  radius: number;
  altitude: number;
  speed: number;
  direction: number;
  phase: number;
};
export type CombatTarget = {
  id: string;
  kind: "air" | "ground";
  position: Vector3;
  radius: number;
  health: number;
  respawn: number;
  /** Dummy model name, ground point and heading; simple shapes stand in without them. */
  model?: string;
  base?: Vector3;
  heading?: number;
  maxHealth?: number;
  respawnTime?: number;
  /** Air dummies fly this circuit. */
  orbit?: TargetOrbit;
  velocity?: Vector3;
  bank?: number;
};
export type WeaponPose = {
  position: Vector3;
  quaternion: Quaternion;
  velocity: Vector3;
};
export type Ordnance = {
  id: number;
  kind: WeaponKind;
  position: Vector3;
  velocity: Vector3;
  age: number;
  target: string | null;
  damage: number;
  lifetime: number;
  store?: string;
  /** Motor out: no flame and no smoke. */
  coasting?: boolean;
  /** The target it left the rail with, and how long it has been without one. */
  assigned?: string | null;
  blind?: number;
  launchSpeed?: number;
  /** Signed strength of the current Jolt puff. */
  pulse?: number;
};
export type VisibleRound = Pick<Ordnance, "id" | "position" | "velocity" | "kind" | "store" | "coasting" | "pulse">;
export type Station = {
  hardpoint: Hardpoint;
  store: string;
  remaining: number;
};
export type CombatImpact = {
  point: Vector3;
  target: string | null;
  destroyed: boolean;
  /** Warheads explode; absent for gun hits. */
  warhead?: WeaponKind;
  store?: string;
  /** Blast damage to a neighbour of the main impact. */
  splash?: boolean;
};
const STEP = 1 / 120;
const FORWARD = new Vector3(0, 0, -1);
/** Time on target before the original Rime reports a lock. */
export const LOCK_TIME = RIME_SEEKER.lockTime;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
// Distance past the edge of its band before a selected missile is swapped.
const BAND_SLACK = 150;
const BLAST_RADIUS = 18;

/** Air target closest to the boresight; the one already tracked wins while it stays in the hold cone. */
export function lockCandidate(
  pose: WeaponPose,
  targets: readonly CombatTarget[],
  tracking: string | null = null,
  designated?: string,
  seeker: Seeker = RIME_SEEKER,
) {
  const forward = FORWARD.clone().applyQuaternion(pose.quaternion);
  let best: CombatTarget | null = null;
  let bestAim = Math.cos(radians(seeker.cone));
  const hold = Math.cos(radians(seeker.hold));
  for (const target of targets) {
    if (designated && target.id !== designated) continue;
    if (target.kind !== "air" || target.health <= 0) continue;
    const delta = target.position.clone().sub(pose.position);
    const range = delta.length();
    if (range < 30 || range >= seeker.range) continue;
    const aim = delta.normalize().dot(forward);
    if (target.id === tracking && aim >= hold) return target;
    if (aim >= bestAim) {
      best = target;
      bestAim = aim;
    }
  }
  return best;
}

export function moveOrbit(target: CombatTarget, time: number) {
  const { orbit } = target;
  if (!orbit) return;
  const angle = orbit.phase + (orbit.direction * orbit.speed * time) / orbit.radius;
  target.position.set(
    orbit.x + Math.sin(angle) * orbit.radius,
    orbit.altitude,
    orbit.z + Math.cos(angle) * orbit.radius,
  );
  (target.velocity ??= new Vector3()).set(
    Math.cos(angle) * orbit.speed * orbit.direction,
    0,
    -Math.sin(angle) * orbit.speed * orbit.direction,
  );
}

/** Exact line from here to where a steady target will be when a round at `speed` arrives. */
function intercept(from: Vector3, speed: number, target: CombatTarget) {
  const line = target.position.clone().sub(from);
  const { velocity } = target;
  if (!velocity) return line;
  const a = velocity.lengthSq() - speed * speed, b = line.dot(velocity), c = line.lengthSq();
  const root = b * b - a * c;
  if (a >= 0 || root < 0) return line;
  return line.addScaledVector(velocity, (-b - Math.sqrt(root)) / a);
}

function groundIntersection(
  from: Vector3,
  to: Vector3,
  height: (x: number, z: number) => number,
): number | null {
  if (from.y <= height(from.x, from.z)) return 0;
  const point = new Vector3();
  let lower = 0;
  // Small fixed steps plus quarter samples catch intervening crests.
  for (const upper of [0.25, 0.5, 0.75, 1]) {
    point.lerpVectors(from, to, upper);
    if (point.y <= height(point.x, point.z)) {
      let high = upper;
      for (let i = 0; i < 12; i++) {
        const middle = (lower + high) / 2;
        point.lerpVectors(from, to, middle);
        if (point.y <= height(point.x, point.z)) high = middle;
        else lower = middle;
      }
      return high;
    }
    lower = upper;
  }
  return null;
}

/** High ground between a blast and a target shelters the target. */
function sheltered(from: Vector3, to: Vector3, height: (x: number, z: number) => number) {
  const point = new Vector3();
  // A blast starts just above the surface it struck.
  const origin = from.clone().setY(from.y + 1);
  for (const along of [0.25, 0.5, 0.75]) {
    point.lerpVectors(origin, to, along);
    if (point.y < height(point.x, point.z)) return true;
  }
  return false;
}

/** Stopped this long on a runway or apron, the crew has the aircraft rearmed. */
export const REARM_TIME = 3;
// A bounce is not a sortie: the wheels must leave the ground for this long.
const SORTIE_TIME = 2;
const STOPPED_SPEED = 1.5;

/** Rearming takes a real sortie and a full stop: nothing else reloads the stores. */
export class RearmCrew {
  /** Seconds spent working on the aircraft; zero when it is not being rearmed. */
  progress = 0;
  private airborne = 0;
  private flown = false;
  /** Short hops do not qualify. Service ends as soon as the crew reloads. */
  get eligible() {
    return this.flown;
  }
  /** Returns true on the step the aircraft is rearmed. */
  step(dt: number, speed: number, grounded: boolean, pavement: boolean) {
    this.airborne = grounded ? 0 : this.airborne + dt;
    if (this.airborne >= SORTIE_TIME) this.flown = true;
    if (!this.flown || !grounded || !pavement || speed > STOPPED_SPEED) {
      this.progress = 0;
      return false;
    }
    this.progress += dt;
    if (this.progress < REARM_TIME) return false;
    this.flown = false;
    this.progress = 0;
    return true;
  }
}

export class CombatSimulation {
  readonly stations: Station[];
  projectiles: Ordnance[] = [];
  // Incoming missiles and decoys share trail rendering and tape encoding.
  extras: VisibleRound[] = [];
  get visibleRounds(): readonly VisibleRound[] {
    return this.extras.length ? [...this.projectiles, ...this.extras] : this.projectiles;
  }
  hits = 0;
  destroyed = 0;
  lock: string | null = null;
  designated?: string;
  lockTime = 0;
  /** Missile the next launch will use. */
  armed?: string;
  /** Kind the pilot asked for; automatic when unset or used up. */
  preferred?: string;
  private time = 0;
  private sequence = 0;
  private accumulator = 0;
  private held = { rocket: false, missile: false };
  private nextStation = { rocket: 0, missile: 0 };
  constructor(
    hardpoints: readonly Hardpoint[],
    loadout: readonly Loadout[number][],
    readonly targets: CombatTarget[],
  ) {
    const errors = validateLoadout(hardpoints, loadout);
    if (errors.length) throw new Error(errors.join("; "));
    this.stations = loadout.map((load) => ({
      hardpoint: hardpoints.find((point) => point.id === load.hardpoint)!,
      store: load.store,
      remaining: stores[load.store].rounds,
    }));
    for (const target of targets) moveOrbit(target, 0);
  }
  get clock() {
    return this.time;
  }
  get locked() {
    return this.lock !== null && this.lockTime >= this.seeker.lockTime;
  }
  get seeker() {
    return seekerOf(this.armed);
  }
  /** Missile kinds still aboard, in station order. */
  private loaded() {
    return [...new Set(this.stations
      .filter((station) => station.remaining > 0 && stores[station.store].kind === "missile")
      .map((station) => station.store))];
  }
  get kinds() {
    return this.loaded().length;
  }
  /** Steps through automatic choice, then each kind aboard. Returns the new choice. */
  cycleMissile() {
    const kinds = this.loaded();
    if (kinds.length < 2) return (this.preferred = undefined);
    return (this.preferred = [undefined, ...kinds][(kinds.indexOf(this.preferred!) + 2) % (kinds.length + 1)]);
  }
  /** Picks the target and, with mixed missiles aboard, the one suited to its distance. */
  private acquire(pose: WeaponPose) {
    const carried = this.stations.filter((station) => stores[station.store].kind === "missile");
    const aboard = this.loaded();
    const ordinary = aboard.filter((store) => !stores[store].reserve);
    const loaded = aboard.includes(this.preferred!) ? [this.preferred!] : ordinary.length ? ordinary : aboard;
    const options = (loaded.length ? loaded : [carried[0]?.store]).flatMap((store) => {
      const target = lockCandidate(pose, this.targets, this.lock, this.designated, seekerOf(store));
      return target ? [{ store, target, range: target.position.distanceTo(pose.position) }] : [];
    });
    if (!options.length) {
      if (!loaded.includes(this.armed!)) this.armed = loaded[0];
      return null;
    }
    const target = (options.find((option) => option.target.id === this.lock)
      ?? options.reduce((near, option) => (option.range < near.range ? option : near))).target;
    const suited = options.filter((option) => option.target === target);
    const inBand = ({ store, range }: (typeof options)[number]) => {
      const [near, far] = seekerOf(store).band ?? [0, Infinity];
      const slack = store === this.armed ? BAND_SLACK : 0;
      return range >= near - slack && range < far + slack;
    };
    this.armed = (suited.find((option) => option.store === this.armed && inBand(option)) ?? suited.find(inBand) ?? suited[0]).store;
    return target.id;
  }
  rearm() {
    for (const station of this.stations)
      station.remaining = stores[station.store].rounds;
    this.nextStation = { rocket: 0, missile: 0 };
  }
  ammunition(kind: WeaponKind) {
    return this.stations.reduce(
      (sum, station) =>
        sum + (stores[station.store].kind === kind ? station.remaining : 0),
      0,
    );
  }
  suspend() {
    this.held = { rocket: false, missile: false };
    this.accumulator = 0;
    this.lock = null;
    this.lockTime = 0;
  }
  /** Edge-triggered release: a held key cannot dump the whole loadout. */
  trigger(kind: WeaponKind, pressed: boolean, pose: WeaponPose) {
    const rising = pressed && !this.held[kind];
    this.held[kind] = pressed;
    if (!rising || (kind === "missile" && !this.locked))
      return false;
    const candidates = this.stations.filter(
      (station) => stores[station.store].kind === kind && station.remaining > 0 &&
        (kind === "rocket" || station.store === this.armed),
    );
    if (!candidates.length) return false;
    const station = candidates[this.nextStation[kind]++ % candidates.length];
    station.remaining--;
    const store = stores[station.store];
    const direction = FORWARD.clone().applyQuaternion(pose.quaternion);
    const position = new Vector3(...station.hardpoint.position)
      .applyQuaternion(pose.quaternion)
      .add(pose.position);
    this.projectiles.push({
      id: ++this.sequence,
      kind,
      position,
      velocity: direction.multiplyScalar(store.speed).add(pose.velocity),
      age: 0,
      target: kind === "missile" ? this.lock : null,
      damage: store.damage,
      lifetime: store.lifetime,
      store: station.store,
      ...(store.snap && { coasting: true }),
      assigned: kind === "missile" ? this.lock : null,
    });
    return true;
  }
  damage(id: string, amount: number, point: Vector3): CombatImpact | null {
    const target = this.targets.find(
      (target) => target.id === id && target.health > 0,
    );
    if (!target) return null;
    this.hits++;
    target.health = Math.max(0, target.health - amount);
    if (!target.health) {
      this.destroyed++;
      target.respawn = target.respawnTime ?? 5;
    }
    return { point: point.clone(), target: id, destroyed: target.health === 0 };
  }
  /** A warhead's blast hurts everything close by, less with distance. */
  private blast(point: Vector3, damage: number, hit: string | null, height: (x: number, z: number) => number) {
    const impacts: CombatImpact[] = [];
    for (const target of this.targets) {
      if (target.health <= 0 || target.id === hit) continue;
      const distance = target.position.distanceTo(point) - target.radius;
      if (distance >= BLAST_RADIUS || sheltered(point, target.position, height)) continue;
      const amount = Math.ceil(damage * (1 - Math.max(0, distance) / BLAST_RADIUS));
      const impact = this.damage(target.id, amount, target.position);
      if (impact) impacts.push({ ...impact, splash: true });
    }
    return impacts;
  }
  gunHits(hits: readonly CannonHit[]) {
    return hits.flatMap((hit) => {
      const impact = this.damage(hit.target, 1, hit.point);
      return impact ? [impact] : [];
    });
  }
  private dash(round: Ordnance, snap: Snap, target: CombatTarget | undefined) {
    const elapsed = round.age - snap.drop;
    round.coasting = elapsed < -1e-9;
    if (round.coasting) {
      round.velocity.y -= 14 * STEP;
      return;
    }
    const start = round.launchSpeed ??= round.velocity.length();
    const t = Math.min(1, (elapsed + STEP) / snap.ramp);
    const speed = start + (snap.topSpeed - start) * t * t * (3 - 2 * t);
    round.pulse = 0;
    if (target) {
      const line = intercept(round.position, snap.topSpeed, target);
      // Ease each little kick in and out, leaving a quiet finish.
      const beat = Math.max(0, elapsed) / snap.beat;
      const phase = (beat % 1) * 2.5;
      const wave = phase < 1 ? Math.sin(Math.PI * phase) : 0;
      const fade = Math.max(0, Math.min(1, (line.length() - 400) / 800));
      round.pulse = (Math.floor(beat) % 2 ? -1 : 1) * wave ** 2 * fade;
      const side = line.clone().cross(new Vector3(0, 1, 0)).normalize();
      const desired = line.normalize().addScaledVector(side, 0.12 * round.pulse).normalize();
      const turn = new Quaternion().setFromUnitVectors(round.velocity.clone().normalize(), desired);
      const rotation = new Quaternion();
      const arc = Math.min(rotation.angleTo(turn) * 12, radians(seekerOf(round.store).turn));
      round.velocity.applyQuaternion(rotation.rotateTowards(turn, arc * STEP));
    }
    round.velocity.setLength(speed);
  }
  step(
    dt: number,
    pose: WeaponPose,
    height: (x: number, z: number) => number,
  ): CombatImpact[] {
    const impacts: CombatImpact[] = [];
    if (!Number.isFinite(dt) || dt <= 0) return impacts;
    this.accumulator += Math.min(dt, 0.25);
    while (this.accumulator + 1e-10 >= STEP) {
      this.accumulator -= STEP;
      this.time += STEP;
      for (const target of this.targets) {
        moveOrbit(target, this.time);
        if (target.health > 0) continue;
        target.respawn = Math.max(0, target.respawn - STEP);
        if (target.respawn === 0) target.health = target.maxHealth ?? 3;
      }
      const candidate = this.acquire(pose);
      this.lockTime =
        candidate && candidate === this.lock
          ? Math.min(this.seeker.lockTime, this.lockTime + STEP)
          : 0;
      this.lock = candidate;
      this.projectiles = this.projectiles.filter((round) => {
        const { motor } = stores[round.store ?? ""] ?? {};
        const seeker = seekerOf(round.store);
        if (motor) {
          const speed = round.velocity.length();
          round.coasting = round.age >= motor.burn;
          round.velocity.setLength(speed + ((round.coasting ? 0 : motor.thrust) - motor.drag * speed) * STEP);
        }
        if (round.kind === "missile") {
          if (round.target) round.blind = 0;
          else if (seeker.reacquire && round.assigned) {
            round.blind = (round.blind ?? 0) + STEP;
            if (round.blind >= seeker.reacquire) round.target = round.assigned;
          }
          const target = this.targets.find(
            (target) => target.id === round.target && target.health > 0,
          );
          const { snap } = stores[round.store ?? ""] ?? {};
          if (snap) this.dash(round, snap, target);
          else if (target) {
            const direction = round.velocity.clone().normalize();
            // Lead the target by the time of flight still to go.
            const toGo = target.position.distanceTo(round.position) /
              Math.max(round.velocity.length(), motor && !round.coasting ? motor.cruise : 0);
            const desired = target.position
              .clone()
              .addScaledVector(target.velocity ?? new Vector3(), toGo)
              .sub(round.position)
              .normalize();
            if (desired.dot(direction) < Math.cos(radians(seeker.gimbal))) round.target = null;
            else
              round.velocity.applyQuaternion(
                new Quaternion().rotateTowards(
                  new Quaternion().setFromUnitVectors(direction, desired),
                  radians(seeker.turn) * STEP,
                ),
              );
          }
        }
        const acceleration = round.kind === "rocket" ? -9.81 : 0;
        const end = round.position
          .clone()
          .addScaledVector(round.velocity, STEP);
        end.y += acceleration * 0.5 * STEP * STEP;
        const ground = groundIntersection(round.position, end, height);
        let nearest: { target: CombatTarget; fraction: number } | null = null;
        for (const target of this.targets) {
          if (
            target.health <= 0 ||
            (round.kind === "missile" && target.kind !== "air")
          )
            continue;
          const fraction = segmentSphere(
            round.position,
            end,
            target.position,
            target.radius + (target.id === round.target ? seeker.fuze ?? 0 : 0),
          );
          if (fraction !== null && (!nearest || fraction < nearest.fraction))
            nearest = { target, fraction };
        }
        if (ground !== null && (!nearest || ground <= nearest.fraction)) {
          const point = round.position.clone().lerp(end, ground);
          impacts.push({ point, target: null, destroyed: false, warhead: round.kind, store: round.store });
          impacts.push(...this.blast(point, round.damage, null, height));
          return false;
        }
        if (nearest) {
          const point = round.position.clone().lerp(end, nearest.fraction);
          const impact = this.damage(nearest.target.id, round.damage, point);
          if (impact) impacts.push({ ...impact, warhead: round.kind, store: round.store });
          impacts.push(...this.blast(point, round.damage, nearest.target.id, height));
          return false;
        }
        round.position.copy(end);
        round.velocity.y += acceleration * STEP;
        round.age += STEP;
        return round.age < round.lifetime;
      });
    }
    return impacts;
  }
}
