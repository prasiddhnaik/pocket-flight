import * as T from "three";
import { JetMotion, enginePlume, type JetInput } from "../jet-effects";
import { GunSpool, GUN_FULL_SPEED } from "../f15c/gun-spool";
import { sweepTravel } from "./mechanisms";
import { TOMCAT_GEAR_SECONDS } from "./landing-gear";
import { TomcatGearRig } from "./gear-rig";
import type { WheelContact } from "../../flight/wheel-contact";
import type { FlightPhysics } from "../../flight/physics";
import { tomcatDetails } from "./tomcat-details";
import { groundHeight } from "../../world/terrain";

const { clamp, smoothstep, degToRad, radToDeg } = T.MathUtils;
const heightScale = [
  0, 100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500,
];

// The painted dial has unevenly spaced values at the high end.
function heightAngle(feet: number) {
  const i = heightScale.findIndex((mark) => mark > feet);
  if (i < 0) return 148;
  if (i === 0) return -148;
  const fraction =
    (feet - heightScale[i - 1]) / (heightScale[i] - heightScale[i - 1]);
  return -148 + (296 * (i - 1 + fraction)) / (heightScale.length - 1);
}

// Roll a number wheel just before the lower digit crosses zero.
function drumAngle(value: number, place: number, travel: number) {
  const digit = Math.floor(value / place);
  const carry = Math.max(0, 1 - ((digit + 1) * place - value) / travel);
  return degToRad(-36 * ((digit % 10) + carry));
}

const motion = () =>
  Object.assign(new JetMotion(true), {
    sweep: 0,
    hookAngle: 0,
    noseOffset: 0,
    noseWheelSpeed: 0,
    mainWheelSpeed: 0,
  });

// Integrate spin-up at tire contact, and coast to rest after liftoff.
function wheelRoll(
  dt: number,
  speed: number,
  runwaySpeed: number,
  loaded: boolean,
  gear: number,
) {
  const target = loaded ? runwaySpeed : 0;
  const rate = loaded ? 25 : gear < 0.85 ? 4.2 : 0.6;
  const decay = Math.exp(-rate * dt);
  return {
    speed: target + (speed - target) * decay,
    distance: target * dt + ((speed - target) * (1 - decay)) / rate,
  };
}

export class TomcatEffects {
  readonly motion = motion();
  readonly flashAnchor: T.Object3D;
  private readonly rotor: T.Object3D;
  private readonly spool = new GunSpool();
  private readonly gear: TomcatGearRig;
  private readonly nodes = new Map<string, T.Object3D>();
  private readonly plumes = [enginePlume(0), enginePlume(1)];
  private reduced = false;

  constructor(root: T.Object3D) {
    root.traverse((node) => {
      if (node.name) this.nodes.set(node.name, node);
      if (!(node instanceof T.Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      for (const m of Array.isArray(node.material)
        ? node.material
        : [node.material]) {
        if (m.transparent) {
          node.castShadow = m.depthWrite = false;
          m.side = T.DoubleSide;
          m.forceSinglePass = true;
          node.renderOrder = m.name === "Dial glass" ? 1 : 2;
        }
        if (m.map) m.map.anisotropy = 4;
      }
    });
    this.flashAnchor = this.part("TomcatCannon");
    this.rotor = this.part("TomcatRotor");
    this.gear = new TomcatGearRig((name) => this.part(name));
    root.add(tomcatDetails());
    const details = this.part("CabinDetails");
    details.visible = true;
    details.traverse((node) => {
      node.castShadow = false;
    });
    this.plumes.forEach((plume, i) => {
      plume.position.set(i ? 1.438 : -1.438, 1.871 - 2.3, 18.416 - 10.6);
      plume.visible = false;
      root.add(plume);
    });
  }

  private part(name: string) {
    const node = this.nodes.get(name);
    if (!node) throw new Error(`Missing Tomcat part: ${name}`);
    return node;
  }

  reset() {
    Object.assign(this.motion, motion());
    this.rotor.rotation.z = 0;
    this.part("Tailhook").rotation.x = 0;
    this.gear.setSuspension(0);
    this.gear.pose(1, 0, 0, 0);
  }

  setReducedMotion(value: boolean) {
    this.reduced = value;
  }

  setSuspension(value: number) {
    this.gear.setSuspension(value);
  }

  update(
    dt: number,
    input: JetInput,
    contacts?: readonly Pick<WheelContact, "index" | "load">[],
  ) {
    const s = this.motion;
    // Replays restore the complete numeric pose and call update with dt = 0.
    const distance = s.wheelDistance;
    const step = dt / TOMCAT_GEAR_SECONDS;
    const gearPosition =
      input.gearPosition ??
      s.gear + clamp(Number(input.gear) - s.gear, -step, step);
    s.update(dt, { ...input, gearPosition });
    if (dt > 0) {
      const previous = s.gunSpeed;
      this.spool.seek(previous);
      this.spool.step(dt, input.gunFiring === true);
      s.gunSpeed = this.spool.speed;
      // Record a readable visual phase. With six identical highlights, an
      // advance of 30 degrees per frame already looks like backwards motion.
      const fraction = (previous + s.gunSpeed) / (2 * GUN_FULL_SPEED);
      s.gunAngle += 9.6 * fraction * dt;
      const speed = input.groundSpeed ?? 0;
      const contact = (nose: boolean) =>
        contacts?.some(
          (c) => c.load > 0 && (nose ? c.index < 2 : c.index >= 2),
        ) ?? !!input.grounded;
      const mains = wheelRoll(
        dt,
        s.mainWheelSpeed,
        speed,
        contact(false),
        s.gear,
      );
      const nose = wheelRoll(
        dt,
        s.noseWheelSpeed,
        speed,
        contact(true),
        s.gear,
      );
      s.mainWheelSpeed = mains.speed;
      s.noseWheelSpeed = nose.speed;
      s.wheelDistance = distance + mains.distance;
      s.noseOffset += nose.distance - mains.distance;
    }
    this.part("Tailhook").rotation.x = s.hookAngle;
    this.rotor.rotation.z = -s.gunAngle;
    if (input.sweep !== undefined) {
      s.sweep = input.sweep;
      // Set the very first recorded pose even before the simulation advances.
      if (dt === 0) {
        s.gear = input.gearPosition ?? Number(input.gear);
        s.rpm = input.throttle;
        s.flaps = input.flaps;
        s.speed = input.speed;
      }
    }
    if (!input.controlsResolved)
      this.part("Throttle").position.z = -0.065 + 0.16 * s.rpm;
    const sweep = sweepTravel * s.sweep;
    // At full sweep the trailing edge overhangs the stabilators. Blend
    // into the available travel as the wing moves aft, including on replay.
    const overlap = smoothstep(s.sweep, 0.68, 0.82);
    this.gear.pose(
      s.gear,
      s.gearSteering,
      s.wheelDistance,
      s.wheelDistance + s.noseOffset,
    );
    this.part("Stick").rotation.set(-s.pitch * 0.19, 0, s.roll * 0.19);
    this.plumes.forEach((plume, i) => {
      const side = i ? -1 : 1; // The authoring frame looks along +Z.
      const suffix = i ? "Right" : "Left";
      this.part("Wing_" + suffix).rotation.y = side * sweep;
      this.part("Tail_" + suffix).rotation.x = clamp(
        s.pitch * 0.26 - side * s.roll * 0.14,
        -0.4 + 0.2 * overlap,
        0.4 - 0.31 * overlap,
      );
      const power = s.burner * (i ? 1 : 1 - s.damage);
      plume.visible = power > 0.01;
      plume.scale.set(0.51, 0.51, 1.8 + power * 2.8);
      plume.material.uniforms.time.value = this.reduced ? 0 : s.time;
      plume.material.uniforms.strength.value = power;
    });
  }

  cockpit(active: boolean, p: FlightPhysics, waypoint?: T.Vector3) {
    this.part("CabinDetails").visible = active;
    if (!active) return;
    const s = this.motion;
    this.part("Throttle").position.z = -0.065 + 0.16 * p.throttle;
    const knots = p.airspeed * 1.94384;
    const feet = Math.max(0, p.position.y * 3.28084);
    const agl =
      feet - Math.max(0, groundHeight(p.position.x, p.position.z)) * 3.28084;
    const course = waypoint
      ? Math.atan2(waypoint.x - p.position.x, p.position.z - waypoint.z)
      : Math.atan2(p.velocity.x, -p.velocity.z);
    const relative = course + p.yaw;
    const pitch = radToDeg(p.pitch);
    const fuel = p.fuelKg * 2.20462;
    const turn = (name: string, degrees: number) => {
      this.part(name).rotation.z = degToRad(degrees);
    };
    for (const pilot of [true, false]) {
      const station = pilot ? "Pilot_" : "Rear_";
      const altitude = station + (pilot ? "03_Altitude_" : "01_Altitude_");
      const compass = station + (pilot ? "06_Compass_" : "04_Compass_");
      const clock = station + (pilot ? "13_Clock_" : "06_Clock_");
      const center = pilot ? 2.795 : 3.072;
      const radius = pilot ? 0.093 : 0.058;
      turn(
        station + (pilot ? "01_Airspeed_Pointer" : "02_Airspeed_Pointer"),
        -144 + 0.36 * knots,
      );
      turn(altitude + "Pointer", feet * 0.36);
      turn(altitude + "Thousands", feet * 0.036);
      this.part(altitude + "Counter0").rotation.x = drumAngle(feet, 1000, 11.2);
      this.part(altitude + "Counter1").rotation.x = drumAngle(feet, 100, 11.2);
      this.part(compass + "Card").rotation.z = p.yaw;
      this.part(compass + "Pointer").rotation.z = relative;
      turn(clock + "Pointer", p.flightTime * 6);
      turn(clock + "Split", p.flightTime * 36);
      const globe = this.part(
        station + (pilot ? "05_Attitude_Globe" : "03_Attitude_Globe"),
      );
      globe.rotation.set(-p.pitch * 0.76, 0, p.roll, "ZXY");
      this.part(station + "Navigation_card").rotation.z = p.yaw;
      this.part(station + "Flight_ladder").rotation.z = p.roll;
      this.part(station + "Pitch_cue").position.y =
        center + radius * clamp(pitch * 0.032, -0.8, 0.8);
      this.part(station + "Speed_bug").position.y =
        center + radius * clamp((knots - 250) / 345, -0.8, 0.8);
      this.part(station + "Height_bug").position.y =
        center + radius * clamp((feet - 1240) / 2530, -0.8, 0.8);
    }
    turn("Pilot_02_G_Pointer", -76 + 21.5 * clamp(p.loadFactor, -4, 10));
    turn("Pilot_02_G_Index", -76 + 21.5 * clamp(p.peakLoad, 1, 10));
    turn("Pilot_04_Height_Pointer", heightAngle(agl));
    this.part("Pilot_07_Bearing_Pointer").rotation.z = relative;
    turn("Pilot_12_Oxygen_Pointer", 46 - Math.min(186, p.flightTime / 90));
    turn("Rear_05_Fuel_Pointer", -140 + fuel * 0.0175);
    this.part("Rear_Vertical_index").position.y =
      3.076 + clamp(p.verticalSpeed * 0.002, -0.04, 0.04);
    this.part("Pilot_IndexLeft").position.y =
      3.007 + clamp((p.aerodynamics?.alpha ?? p.pitch) * 0.105, -0.033, 0.033);
    this.part("Pilot_IndexRight").position.y =
      3.007 + clamp(p.verticalSpeed * 0.002, -0.033, 0.033);
    for (const left of [true, false]) {
      const power = s.rpm * (left ? 1 - s.damage : 1);
      const side = left ? "_L" : "_R";
      turn(
        left ? "Pilot_08_Oil_Pointer" : "Pilot_11_Oil_Pointer",
        -92 + 178 * power,
      );
      turn(
        left ? "Pilot_09_Pressure_Pointer" : "Pilot_14_Pressure_Pointer",
        -88 + 158 * Math.sqrt(power),
      );
      turn(
        left ? "Pilot_10_Temp_Pointer" : "Pilot_15_Temp_Pointer",
        -108 + 192 * power,
      );
      const tape = (name: string, value: number) => {
        this.part("Pilot_" + name + side).position.y =
          2.578 + 0.166 * (0.679 * value - 0.401);
      };
      tape("RPM", power);
      tape("EGT", 0.08 + 0.71 * power);
      tape("Flow", 0.64 * power + 0.3 * s.burner);
      this.part("Pilot_FuelTape" + side).position.y =
        2.571 + 0.179 * ((0.537 * fuel) / 16000 - 0.401);
    }
    for (let i = 0; i < 5; i++) {
      this.part("Pilot_Fuel_Counter_" + i).rotation.x = drumAngle(
        fuel,
        10 ** (4 - i),
        0.14,
      );
      if (i < 3)
        this.part("Pilot_Top_Readout_" + i).rotation.x = drumAngle(
          knots,
          10 ** (2 - i),
          0.18,
        );
    }
  }
}
