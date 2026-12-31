import * as T from "three";
import { flightProfiles } from "../../flight/flight-profiles";
import { aircraftSky } from "../aircraft-finish";
import {
  JetMotion,
  enginePlume,
  lightOffKick,
  type JetInput,
} from "../jet-effects";

import { ternWheels } from "./wheels";
import type { CockpitState } from "../cockpit-state";
import { fighterReadout } from "./readout";
import shots from "./shots.json";
import { TernCrew } from "./crew";
import { order, sequence, type TernCues } from "./cues";

const singleLeadIn = 24 / 30;
const flapTravel = T.MathUtils.degToRad(22); // The landing setting in the authored clips.
const flame = { radius: 0.57, length: 6.4, inset: 0.2 };
const ternMotion = () => new JetMotion(true, [0.88, 1]);

// The art file includes a staged flight on every take. Only mix the model and
// effects tracks here so the game retains control of the aircraft and camera.
export class TernEffects {
  readonly motion = ternMotion();
  readonly gear = new T.Group();
  // Kept beside the model root: the airshow clones the root and draws its own flame.
  readonly exhaust = new T.Group();
  readonly wheels: ReturnType<typeof ternWheels>;
  readonly wings: T.Object3D[];
  private readonly mixer: T.AnimationMixer;
  private readonly clips = new Map<string, T.AnimationAction>();
  private readonly gearAction: T.AnimationAction;
  private readonly lights: T.AnimationAction;
  private readonly canopy: T.AnimationAction;
  private display?: ReturnType<typeof fighterReadout>;
  private readonly nodes = new Map<string, T.Object3D>();
  private readonly hinges: ((pose: JetMotion) => void)[] = [];
  private readonly crew: TernCrew;
  private reduced = false;
  private readonly layers: T.Object3D[] = [];
  private readonly springs: ((distance: number) => void)[] = [];
  private cues: TernCues = [];

  constructor(
    readonly root: T.Group,
    readonly animations: T.AnimationClip[],
  ) {
    this.mixer = new T.AnimationMixer(root);
    const crew: T.Object3D[] = [];
    root.traverse((node) => {
      const key = node.userData.control;
      if (key) {
        this.nodes.set(key, node);
        if (key.includes(" / ")) this.layers.push(node);
      }
      if (node.name === "Crew_mesh") crew.push(node);
      if (!(node instanceof T.Mesh)) return;
      if (node instanceof T.SkinnedMesh) node.frustumCulled = false;
      const mat = node.material;
      if (
        mat.name.includes("Flight readout") &&
        typeof document !== "undefined"
      ) {
        this.display = fighterReadout();
        this.display.material.name = mat.name;
        node.material = this.display.material;
        node.renderOrder = 4;
        return;
      }
      node.castShadow = !mat.transparent && !mat.name.startsWith("FX ");
      if (mat.name.startsWith("Gear | ")) {
        mat.envMap = aircraftSky();
        mat.envMapIntensity = mat.metalness > 0.5 ? 1.05 : 0.28;
      }
      if (mat.name.includes("Smoke quartz")) {
        mat.opacity = 0.3;
        mat.roughness = 0.08;
      }
      // A transmissive visor makes three.js draw the whole scene twice; its tint and reflections stay.
      if (mat instanceof T.MeshPhysicalMaterial) mat.transmission = 0;
      if (mat.map) mat.map.anisotropy = 4;
      if (mat.transparent) {
        mat.depthWrite = node.castShadow = false;
        mat.forceSinglePass = true;
        node.renderOrder = 3;
      }
      if (mat.name.startsWith("FX ")) {
        mat.toneMapped = node.receiveShadow = false;
        node.renderOrder = 5;
        if (/Bloom|Glint/.test(mat.name)) {
          mat.blending = T.AdditiveBlending;
          mat.color.setRGB(2.65, 1.13, 0.57);
          node.renderOrder = 7;
        }
      }
    });
    const part = (key: string) => {
      const node = this.nodes.get(key);
      if (!node) throw new Error(`Missing Tern control ${key}`);
      return node;
    };
    const body = part("Airframe");
    this.crew = new TernCrew(root, crew);
    this.gear.name = "Tern gear";
    body.add(this.gear);
    for (const node of [...body.children]) {
      const key = node.userData.control;
      if (key?.startsWith("Door ") || / • (swing|rod|sleeve)$/.test(key))
        this.gear.add(node);
    }
    this.wings = [part("Aileron.L"), part("Aileron.R")];
    const bind = (name: string, include: (key: string) => boolean) => {
      const clip = T.AnimationClip.findByName(animations, name);
      if (!clip) throw new Error(`Missing Tern clip ${name}`);
      const names = new Set<string>();
      for (const [key, node] of this.nodes)
        if (include(key)) names.add(node.name);
      const tracks = clip.tracks.filter((t) => names.has(t.name.split(".")[0]));
      if (!tracks.length) throw new Error(`No matching tracks for ${name}`);
      const action = this.mixer.clipAction(
        new T.AnimationClip(name, clip.duration, tracks),
      );
      action.setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = action.paused = true;
      return action;
    };
    this.gearAction = bind("Gear retract", () => true).play();
    this.canopy = bind("Canopy", (key) => key === "Canopy").play();
    this.lights = bind("Flight controls", (key) =>
      key.startsWith("Pulse."),
    ).play();
    for (const id of order) {
      const model = [...this.nodes.values()].find(
        (n) => n.userData.asset_id === id,
      );
      if (!model) throw new Error(`Missing Tern model ${id}`);
      // The sandbox uses these same four pivots. The display clips remain
      // independent so the airshow can still fly its authored sequence.
      model.userData.weaponStore = true;
      model.userData.storeLoad = id.startsWith("SBL-") ? "sable" : "air-to-air";
      this.clips.set(
        id,
        bind("Fire " + id, (key) => key.includes(id)),
      );
    }
    this.clips.set(
      sequence,
      bind("Firing sequence", (key) => order.some((id) => key.includes(id))),
    );

    // Retain each Blender hinge's rest basis, including the mirrored hinges.
    const hinge = (key: string, angle: (m: JetMotion) => number) => {
      const node = part(key);
      const rest = node.quaternion.clone();
      this.hinges.push((m) => {
        node.quaternion.copy(rest);
        node.rotateZ(angle(m));
      });
    };
    for (const side of ["L", "R"]) {
      const sign = side === "L" ? 1 : -1;
      hinge("Flap." + side, (m) => sign * m.flaps * flapTravel);
      hinge("Aileron." + side, (m) => m.roll * 0.32);
      hinge("Tailplane." + side, (m) => -sign * m.pitch * 0.32);
      hinge("Rudder." + side, (m) => -m.yaw * 0.32);
    }
    for (const leg of ["Nose", "Main.L", "Main.R"]) {
      const spring = part(leg + " • spring");
      const z = spring.position.z;
      const upper = part(leg + " • upper link");
      const lower = part(leg + " • lower link");
      // Equal-length torque links share one moving knee. The asset stores
      // their pin spacing and arm length in the extended pose.
      const { span, reach } = upper.userData;
      const angle = (stroke: number) =>
        Math.acos((span - stroke) / (2 * reach));
      const rest = angle(0);
      // Suspension is vertical travel. The exported struts telescope along
      // their slanted rest axes, so the stroke must be slightly longer.
      const axis = new T.Vector3(0, 0, 1).applyQuaternion(
        spring.parent!.getWorldQuaternion(new T.Quaternion()),
      );
      this.springs.push((distance) => {
        const stroke = distance / axis.y;
        spring.position.z = z + stroke;
        const bend = angle(stroke) - rest;
        upper.rotation.x = bend;
        lower.rotation.x = -bend;
      });
    }
    this.wheels = ternWheels(this.nodes);
    const aperture = part("Exhaust • aperture");
    const plume = enginePlume(0, undefined, {
      flameStyle: "afterburner",
      flameBlending: "normal",
      flameEmission: 1,
      flameTint: [1, 1.25, 2.4],
    });
    // The far face sits inside the nozzle. Testing depth there cuts a ring
    // out of the flame wherever it passes in front of the metal lip.
    plume.material.side = T.FrontSide;
    const light = new T.PointLight("#ff792f", 0, 9, 2);
    light.position.z = flame.inset + 0.5;
    this.exhaust.name = "Tern exhaust";
    aperture.getWorldPosition(this.exhaust.position);
    this.exhaust.position.z -= flame.inset;
    this.exhaust.add(plume, light);
    this.hinges.push((m) => {
      const open = 1 + 0.136 * m.rpm;
      aperture.scale.set(open, open, 1);
      const power = m.burner * (1 - m.damage);
      const kick = this.reduced ? 0 : lightOffKick(m.lightOffAge) * power;
      const flicker = this.reduced ? 1 : 1 + 0.018 * Math.sin(m.time * 47);
      plume.visible = power > 0.01;
      const radius = flame.radius * open * flicker;
      const length =
        flame.length * (0.28 + 0.72 * power) * flicker * (1 + 0.22 * kick);
      // An unlit flame has no size, so it never counts in the model's bounds.
      if (plume.visible) plume.scale.set(radius, radius, length);
      else plume.scale.setScalar(0);
      const { time, strength, gain } = plume.material.uniforms;
      time.value = this.reduced ? 0 : m.time;
      strength.value = power;
      gain.value = 1 + 0.45 * kick;
      light.intensity = plume.visible ? 3 * power + 6 * kick : 0;
    });
    this.reset(true);
  }

  reset(airborne = false) {
    Object.assign(this.motion, ternMotion(), {
      gear: airborne ? 0 : 1,
      canopy: airborne ? 0 : 1,
    });
    this.restore([]);
    this.pose();
    this.setSuspension(0);
  }

  get pilotSkeleton() { return this.crew.pilotSkeleton; }
  get crewReady() { return this.crew.ready; }

  cockpit(inside: boolean, data?: CockpitState) {
    this.crew.show(inside);
    if (inside && data) this.display?.update(data);
  }

  dispose() {
    this.crew.dispose();
  }

  setReducedMotion(value: boolean) {
    this.reduced = value;
    this.lights.enabled = !value;
  }

  setSuspension(distance: number) {
    for (const spring of this.springs) spring(distance * this.motion.gear);
  }

  get status() {
    const busy = this.cues.some(
      ({ take, start }) =>
        this.motion.time - start < this.clips.get(take)!.getClip().duration,
    );
    const combined = this.cues[0]?.take === sequence;
    const frame = combined
      ? 1 + (this.motion.time - this.cues[0].start) * 30
      : 0;
    const remaining = combined
      ? shots.cues.filter((c) => c.frame > frame).length
      : order.length - this.cues.length;
    const next = combined ? undefined : order[this.cues.length];
    return { remaining, next, busy, combined };
  }

  play(all: boolean) {
    const { next, busy } = this.status;
    if (all) {
      if (busy) return;
      this.restore([{ take: sequence, start: this.motion.time }]);
    } else if (next) {
      this.restore([
        ...this.cues,
        { take: next, start: this.motion.time - singleLeadIn },
      ]);
    } else if (!busy) {
      this.restore([]);
    }
    this.pose();
  }

  // Cues are immutable. Replays can share them and scrub in either direction.
  snapshot() {
    return this.cues;
  }

  restore(next: TernCues) {
    if (
      next.length === this.cues.length &&
      next.every(
        (cue, i) =>
          cue.take === this.cues[i].take && cue.start === this.cues[i].start,
      )
    )
      return;
    for (const { take } of this.cues) this.clips.get(take)!.stop();
    this.cues = next;
    for (const { take } of next) {
      const action = this.clips.get(take)!;
      action.paused = true;
      action.play();
    }
  }

  update(dt: number, input: JetInput) {
    // Standalone throttle commands use the same spool rate as flight.
    // In flight the engine power is already resolved by physics.
    this.motion.update(dt, input, flightProfiles.tern.engineResponse);
    // Menus and replay seeks have no elapsed timestep.
    if (dt === 0 && input.gearPosition !== undefined)
      this.motion.gear = T.MathUtils.clamp(input.gearPosition, 0, 1);
    this.pose();
  }

  // Reuse the four Blender camera cuts in aircraft space. The player's
  // attitude and position stay under the flight simulation throughout.
  wingView(
    camera: T.PerspectiveCamera,
    position: T.Vector3,
    rotation: T.Quaternion,
    grounded = false,
  ) {
    // Leave room for the whole airframe on the runway and between cuts.
    // The animation cameras are very close to the wing and below the wheels.
    if (grounded || !this.status.busy || this.reduced) {
      const target = new T.Vector3(0, 0.2, -0.25)
        .applyQuaternion(rotation)
        .add(position);
      const offset = new T.Vector3(-19, grounded ? 3.2 : 3.8, -11);
      const halfHeight = Math.max(6, 11.4 / camera.aspect);
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan(halfHeight / offset.length()),
      );
      camera.position.copy(offset.applyQuaternion(rotation)).add(target);
      return target;
    }
    const last = this.cues.at(-1);
    const frame = last ? 1 + (this.motion.time - last.start) * 30 : 1;
    const shot =
      last?.take === sequence
        ? (shots.shots.filter((row) => row[0] <= frame).at(-1) ??
          shots.shots[0])
        : shots.shots[0];
    const [, x, y, z, tx, ty, tz, lens] = shot;
    const side = last?.take.endsWith("02") ? -1 : 1;
    const target = new T.Vector3(-side * tx, ty - 0.8, -tz)
      .applyQuaternion(rotation)
      .add(position);
    camera.position
      .set(-side * x, y - 0.8, -z)
      .applyQuaternion(rotation)
      .add(position);
    if (camera.aspect < 1.5)
      camera.position
        .sub(target)
        .multiplyScalar(1.5 / camera.aspect)
        .add(target);
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(11.25 / lens));
    return target;
  }

  private pose() {
    this.gearAction.time =
      (1 - this.motion.gear) * this.gearAction.getClip().duration;
    // The latter half of the baked clip runs from open to latched.
    this.canopy.time =
      (1 - 0.5 * this.motion.canopy) * this.canopy.getClip().duration;
    this.lights.time = this.motion.time % this.lights.getClip().duration;
    for (const { take, start } of this.cues) {
      const action = this.clips.get(take)!;
      action.time = T.MathUtils.clamp(
        this.motion.time - start,
        0,
        action.getClip().duration,
      );
    }
    this.mixer.update(0);
    this.crew.update();
    for (const layer of this.layers)
      layer.visible =
        layer.scale.y > 0.0001 &&
        !(this.reduced && layer.userData.control.endsWith(" / Bloom"));
    for (const hinge of this.hinges) hinge(this.motion);
    this.wheels.pose(this.motion.gear, this.motion.wheelDistance, this.motion.gearSteering);
  }
}
