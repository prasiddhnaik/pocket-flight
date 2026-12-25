import { MathUtils, Quaternion, Vector3 } from "three";
import type {
  CombatSimulation,
  CombatTarget,
  WeaponPose,
  VisibleRound,
} from "./simulation";
import { stores } from "./loadout";

const { clamp, damp } = MathUtils;
const names = ["KITE", "WISP", "SHRIKE", "ROOK", "JACKAL", "OSPREY"];
const attacks = [[0], [-55, 38], [112, -95, 12]];
export const MANUAL_BONUS = 400;
export const SORTIE_SECONDS = 180;
export const TOTAL_BANDITS = names.length;
export const FLARE_COOLDOWN = 8;

/** Fixed slots keep replay IDs stable even between waves. */
export function interceptors(): CombatTarget[] {
  return names.map((id) => ({
    id,
    kind: "air",
    model: "interceptor",
    position: new Vector3(),
    velocity: new Vector3(),
    radius: 12,
    health: 0,
    maxHealth: 3,
    respawn: Infinity,
    respawnTime: Infinity,
  }));
}

type Threat = { position: Vector3; velocity: Vector3; age: number };
export type InterceptOutcome = "clear" | "lost" | "timeout";
export type InterceptReport = {
  destroyed: number;
  dodged: number;
  manualWaves: number;
  outcome: InterceptOutcome;
};

export class Stormwatch {
  wave = 0;
  time = 0;
  score = 0;
  hull = 100;
  dodged = 0;
  manualWaves = 0;
  private assisted = false;
  private ospreyFlared = false;
  reload = 0;
  cooldown = 0;
  radio = "";
  flash = 0;
  incoming: Threat | null = null;
  outcome: InterceptOutcome | null = null;
  private nextWave = 0;
  private nextAttack = 0;
  private nextShooter = 0;
  private lastKills = 0;
  private streak = 0;
  private lastKill = -Infinity;
  private breakUntil = new Map<string, number>();
  private radioUntil = 0;
  private heading = new Map<string, number>();
  private decoys: (VisibleRound & { expires: number })[] = [];

  constructor(
    readonly sim: CombatSimulation,
    player: WeaponPose,
  ) {
    this.launchWave(player);
  }
  get selected() {
    return this.sim.targets.find(
      (t) => t.health > 0 && t.id === this.sim.designated,
    );
  }
  get remaining() {
    return Math.max(0, SORTIE_SECONDS - this.time);
  }
  private say(message: string, seconds = 3) {
    this.radio = message;
    this.radioUntil = this.time + seconds;
  }
  private select(target?: CombatTarget) {
    this.sim.designated = target?.id;
    this.sim.lock = null;
    this.sim.lockTime = 0;
  }
  cycle() {
    const live = this.sim.targets.filter((t) => t.health > 0);
    if (live.length > 1)
      this.select(
        live[
          (live.findIndex((t) => t.id === this.sim.designated) + 1) %
            live.length
        ],
      );
  }
  private launchWave(player: WeaponPose) {
    const forward = new Vector3(0, 0, -1).applyQuaternion(player.quaternion);
    const yaw = Math.atan2(-forward.x, -forward.z);
    const slots = attacks[this.wave++];
    this.assisted = false;
    this.nextAttack = this.time + (this.wave === 1 ? 5 : 3.2);
    this.nextWave = 0;
    this.sim.rearm();
    this.reload = 0;
    for (const [index, angle] of slots.entries()) {
      const t = this.sim.targets[this.sim.destroyed + index];
      const azimuth = yaw + MathUtils.degToRad(angle);
      const range = 1250 + index * 210;
      t.health = 3;
      t.position.set(
        player.position.x - Math.sin(azimuth) * range,
        clamp(player.position.y + (index - 0.5) * 68, 330, 980),
        player.position.z - Math.cos(azimuth) * range,
      );
      const heading = this.wave === 1 ? yaw + 0.36 : azimuth + Math.PI;
      this.heading.set(t.id, heading);
      t.velocity!.set(-Math.sin(heading), 0, -Math.cos(heading)).multiplyScalar(
        115,
      );
    }
    this.select(this.sim.targets[this.sim.destroyed]);
    this.say(
      [
        "One contact ahead. Hold Space to pursue. Fire L at lock.",
        "Two more inbound. T switches targets. V releases flares.",
        "Three contacts. Osprey carries flares. Close in before firing.",
      ][this.wave - 1],
      5,
    );
  }
  // Osprey has one defensive burst. A shot from close range beats its reaction time.
  private breakLock(target: CombatTarget, heading: number) {
    if (target.id !== "OSPREY" || this.ospreyFlared) return;
    const tracking = this.sim.projectiles.find(
      (r) => r.target === target.id && r.age >= 0.25,
    );
    if (!tracking) return;
    const distance = tracking.position.distanceTo(target.position);
    if (distance > 740 || distance < 190) return;
    this.ospreyFlared = true;
    this.breakUntil.set(target.id, this.time + 2.2);
    this.releaseDecoys(
      {
        position: target.position,
        velocity: target.velocity!,
        quaternion: new Quaternion().setFromAxisAngle(
          new Vector3(0, 1, 0),
          heading,
        ),
      },
      -6,
    );
    // The missile continues on its current path and can still hit.
    tracking.target = null;
    if (this.sim.lock === target.id) this.select(target);
    this.say("Osprey dropped flares. Reacquire or use the cannon.");
  }
  private flyOpponents(dt: number, player: WeaponPose) {
    for (const [i, t] of this.sim.targets.entries()) {
      if (!t.health) continue;
      const delta = player.position.clone().sub(t.position);
      const range = delta.length();
      const side = i % 2 === 0 ? 1 : -1;
      const heading = this.heading.get(t.id)!;
      this.breakLock(t, heading);
      // A close pass triggers an extending turn before the next attack.
      if (range < 360 && !this.breakUntil.has(t.id))
        this.breakUntil.set(t.id, this.time + 4);
      const breaking = this.time < (this.breakUntil.get(t.id) ?? 0);
      if (!breaking && range > 560) this.breakUntil.delete(t.id);
      const lead = delta.addScaledVector(
        player.velocity,
        Math.min(2.2, range / 360),
      );
      const wanted =
        Math.atan2(-lead.x, -lead.z) + side * (breaking ? 2.7 : 0.09);
      const error = Math.atan2(
        Math.sin(wanted - heading),
        Math.cos(wanted - heading),
      );
      const rate =
        this.wave === 1 && this.time < 5 ? 0 : clamp(error * 1.2, -0.48, 0.48);
      const yaw = heading + rate * dt;
      this.heading.set(t.id, yaw);
      t.bank = damp(t.bank ?? 0, rate * 2, 4, dt);
      const speed = 88 + this.wave * 10 + (breaking ? 32 : 0);
      const height = clamp(
        player.position.y + 95 * Math.sin(this.time * 0.47 + i * 2),
        310,
        1100,
      );
      t.velocity!.set(
        -Math.sin(yaw) * speed,
        clamp((height - t.position.y) * 0.4, -40, 40),
        -Math.cos(yaw) * speed,
      );
      t.position.addScaledVector(t.velocity!, dt);
    }
  }
  private defend(dt: number, player: WeaponPose) {
    if (this.incoming) {
      const missile = this.incoming;
      missile.age += dt;
      const delta = player.position.clone().sub(missile.position);
      if (delta.length() < 23) {
        this.incoming = null;
        this.hull = Math.max(0, this.hull - 25);
        this.flash = 0.55;
        this.say("Hit! Break away or use V on the next warning.");
        if (!this.hull) this.outcome = "lost";
      } else if (missile.age > 8 || missile.velocity.dot(delta) < 0) {
        this.evade(false);
      } else {
        const direction = missile.velocity.normalize();
        const aim = delta.normalize();
        const turn = Math.min(
          1,
          (dt * 0.46) / Math.max(0.001, direction.angleTo(aim)),
        );
        missile.velocity.lerp(aim, turn).normalize().multiplyScalar(325);
        missile.position.addScaledVector(missile.velocity, dt);
      }
    } else if (this.time >= this.nextAttack) {
      const candidates = this.sim.targets.filter((t) => {
        const distance = t.position.distanceTo(player.position);
        return t.health && distance > 730 && distance < 2350;
      });
      if (!candidates.length) return;
      const shooter = candidates[this.nextShooter++ % candidates.length];
      this.incoming = {
        position: shooter.position.clone(),
        age: 0,
        velocity: player.position
          .clone()
          .sub(shooter.position)
          .normalize()
          .multiplyScalar(325),
      };
      this.nextAttack = this.time + 12 - this.wave * 1.5;
    }
  }
  private evade(flared: boolean) {
    this.incoming = null;
    this.dodged++;
    this.score += 100;
    this.say(
      flared
        ? "Decoy away. Missile defeated. +100"
        : "Clean break. Missile evaded. +100",
      2,
    );
  }
  flare(player: WeaponPose) {
    if (!this.incoming || this.cooldown > 0 || this.outcome) return false;
    this.cooldown = FLARE_COOLDOWN;
    this.evade(true);
    this.releaseDecoys(player, -2);
    return true;
  }
  private releaseDecoys(player: WeaponPose, firstId: number) {
    for (const [i, side] of [-1, 1, -0.56, 0.56].entries())
      this.decoys.push({
        id: firstId - i,
        expires: this.time + 1.25,
        kind: "rocket",
        position: player.position.clone(),
        velocity: new Vector3(46 * side, i < 2 ? -12 : 14, 17)
          .applyQuaternion(player.quaternion)
          .addScaledVector(player.velocity, 0.89),
      });
  }
  step(dt: number, player: WeaponPose, pursuit = false) {
    if (this.outcome) return;
    this.time += dt;
    if (pursuit && !this.nextWave) this.assisted = true;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.flash = Math.max(0, this.flash - dt);
    if (this.time > this.radioUntil) this.radio = "";
    if (this.sim.destroyed > this.lastKills) {
      const count = this.sim.destroyed - this.lastKills;
      this.streak = this.time - this.lastKill < 10 ? this.streak + 1 : 1;
      const points = count * (500 + this.wave * 100 + (this.streak - 1) * 150);
      this.score += points;
      this.lastKill = this.time;
      this.lastKills = this.sim.destroyed;
      this.say(
        `Splash! +${points}${this.streak > 1 ? "  ·  Chain ×" + this.streak : ""}`,
        2,
      );
      if (!this.selected) this.select(this.sim.targets.find((t) => t.health));
      if (!this.selected) {
        this.incoming = null;
        if (!this.assisted) {
          this.manualWaves++;
          this.score += MANUAL_BONUS;
        }
        if (this.wave === attacks.length) {
          this.score += Math.ceil(this.remaining) * 10 + this.hull * 5;
          this.sim.extras = [];
          this.outcome = "clear";
          return;
        }
        this.nextWave = this.time + 3.5;
        this.say(
          `Wave clear. +${points}${this.assisted ? "" : "  ·  Manual +" + MANUAL_BONUS}  ·  Resupplying for wave ${this.wave + 1}.`,
          3.5,
        );
      }
    }
    if (this.remaining <= 0) {
      this.outcome = "timeout";
      return;
    }
    if (this.nextWave && this.time >= this.nextWave) this.launchWave(player);
    if (!this.sim.ammunition("missile")) {
      if (this.reload <= 0) this.reload = 6;
      this.reload = Math.max(0, this.reload - dt);
      if (!this.reload)
        for (const s of this.sim.stations) {
          if (stores[s.store].kind === "missile")
            s.remaining = stores[s.store].rounds;
        }
    }
    this.flyOpponents(dt, player);
    this.defend(dt, player);
    if (this.decoys.length)
      this.decoys = this.decoys.filter((d) => d.expires > this.time);
    for (const decoy of this.decoys) {
      decoy.velocity.y -= dt * 20;
      decoy.position.addScaledVector(decoy.velocity, dt);
    }
    this.sim.extras = this.incoming
      ? [{ ...this.incoming, id: -1, kind: "missile" }, ...this.decoys]
      : this.decoys;
  }
}
