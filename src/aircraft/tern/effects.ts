import * as T from "three";
import { JetMotion, type JetInput } from "../jet-effects";

import shots from "./shots.json";
import { order, sequence, type TernCues } from "./cues";

const singleLeadIn = 24 / 30;

// The art file includes a staged flight on every take. Only mix the model and
// effects tracks here so the game retains control of the aircraft and camera.
export class TernEffects {
  readonly motion = new JetMotion(true);
  readonly gear = new T.Group();
  readonly wings: T.Object3D[];
  private readonly mixer: T.AnimationMixer;
  private readonly clips = new Map<string, T.AnimationAction>();
  private readonly gearAction: T.AnimationAction;
  private readonly lights: T.AnimationAction;
  private readonly nodes = new Map<string, T.Object3D>();
  private readonly hinges: ((pose: JetMotion) => void)[] = [];
  private readonly crew: T.Object3D[] = [];
  private reduced = false;
  private readonly layers: T.Object3D[] = [];
  private readonly springs: ((distance: number) => void)[] = [];
  private cues: TernCues = [];

  constructor(root: T.Group, animations: T.AnimationClip[]) {
    this.mixer = new T.AnimationMixer(root);
    root.traverse((node) => {
      const key = node.userData.control;
      if (key) {
        this.nodes.set(key, node);
        if (key.includes(" / ")) this.layers.push(node);
      }
      if (node.name === "Crew_mesh") this.crew.push(node);
      if (!(node instanceof T.Mesh)) return;
      if (node instanceof T.SkinnedMesh) node.frustumCulled = false;
      const mat = node.material;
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
    this.lights = bind("Flight controls", (key) =>
      key.startsWith("Pulse."),
    ).play();
    for (const id of order) {
      const model = [...this.nodes.values()].find(
        (n) => n.userData.asset_id === id,
      );
      if (!model) throw new Error(`Missing Tern model ${id}`);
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
      hinge("Flap." + side, (m) => sign * m.flaps);
      hinge("Aileron." + side, (m) => m.roll * 0.32);
      hinge("Tailplane." + side, (m) => -sign * m.pitch * 0.32);
      hinge("Rudder." + side, (m) => m.yaw * 0.32);
    }
    for (const leg of ["Nose", "Main.L", "Main.R"]) {
      const spring = part(leg + " • spring");
      const z = spring.position.z;
      this.springs.push((distance) => {
        spring.position.z = z + distance;
      });
      const axle = part(leg + " • axle");
      const rest = axle.quaternion.clone();
      this.hinges.push((m) => {
        axle.quaternion.copy(rest);
        axle.rotateX(-m.wheelDistance / (leg === "Nose" ? 0.295 : 0.423));
      });
    }
    const aperture = part("Exhaust • aperture");
    this.hinges.push((m) =>
      aperture.scale.set(1 + 0.136 * m.rpm, 1 + 0.136 * m.rpm, 1),
    );
    this.reset(true);
  }

  reset(airborne = false) {
    Object.assign(this.motion, new JetMotion(true), { gear: airborne ? 0 : 1 });
    this.restore([]);
    this.pose();
  }

  cockpit(inside: boolean) {
    for (const node of this.crew) node.visible = !inside;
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
    this.motion.update(dt, input);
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
  ) {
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
    for (const layer of this.layers)
      layer.visible =
        layer.scale.y > 0.0001 &&
        !(this.reduced && layer.userData.control.endsWith(" / Bloom"));
    for (const hinge of this.hinges) hinge(this.motion);
  }
}
