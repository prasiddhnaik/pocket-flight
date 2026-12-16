import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gearRotations, tomcatGearState } from "./landing-gear";

const up = new T.Vector3(0, 1, 0);
const origin = new T.Vector3();
type Part = (name: string) => T.Object3D;

// Both ends of a telescoping stay are anchored to pivots. The barrel stays
// at the fixed end and the polished ram slides through its collar.
function stay(
  parent: T.Object3D,
  radius: number,
  sleeveLength: number,
  fixed: T.Vector3,
  tip: T.Vector3,
  sleeve: T.Material,
  steel: T.Material,
) {
  const make = (r: number, length: number, material: T.Material) => {
    const collar = new T.CylinderGeometry(
      r * 1.21,
      r * 1.21,
      r * 0.95,
      16,
    ).translate(0, length - r * 0.48, 0);
    const cylinder = new T.CylinderGeometry(r, r, length, 16).translate(
      0,
      length / 2,
      0,
    );
    const tube = new T.Mesh(mergeGeometries([cylinder, collar]), material);
    cylinder.dispose();
    collar.dispose();
    tube.name = material === sleeve ? "Gear stay sleeve" : "Gear stay ram";
    parent.add(tube);
    tube.castShadow = true;
    return tube;
  };
  const barrel = make(radius, sleeveLength, sleeve),
    ram = make(radius * 0.61, 1, steel);
  barrel.position.copy(fixed);
  ram.position.copy(fixed);
  const axis = new T.Vector3();
  return (rotation: T.Quaternion, pivot = origin) => {
    axis.copy(tip).applyQuaternion(rotation).add(pivot).sub(fixed);
    const length = axis.length();
    barrel.quaternion.setFromUnitVectors(up, axis.normalize());
    ram.quaternion.copy(barrel.quaternion);
    ram.scale.y = length;
  };
}

// A pair of equal-length links folds at the knee as the piston rises.
// Solve in the hinge plane so neither end can drift off its mounting pin.
function torqueLink(leg: T.Object3D, side: number, enamel: T.Material) {
  const mount = side
    ? new T.Vector3(1.979 * side, -1.036, 1.741)
    : new T.Vector3(0, -1.227, -5.408);
  const foot = side
    ? new T.Vector3(2.045 * side, -1.345, 1.741)
    : new T.Vector3(0, -1.606, -5.318);
  mount.sub(leg.position);
  foot.sub(leg.position);
  const length = side ? 0.203 : 0.225;
  const axis = side ? new T.Vector3(0, 0, -side) : new T.Vector3(1, 0, 0);
  const link = (top: boolean) => {
    const pieces = [
      new T.BoxGeometry(0.036, length, 0.032).translate(0, length / 2, 0),
      new T.CylinderGeometry(0.029, 0.029, 0.088, 12).rotateZ(Math.PI / 2),
    ];
    if (top)
      pieces.push(
        new T.CylinderGeometry(0.024, 0.024, 0.072, 12)
          .rotateZ(Math.PI / 2)
          .translate(0, length, 0),
      );
    const arm = new T.Mesh(mergeGeometries(pieces), enamel);
    pieces.forEach((g) => g.dispose());
    arm.name = (top ? "Upper" : "Lower") + " torque link";
    arm.castShadow = true;
    leg.add(arm);
    return arm;
  };
  const upper = link(true),
    lower = link(false);
  upper.position.copy(mount);
  const delta = new T.Vector3(),
    elbow = new T.Vector3(),
    direction = new T.Vector3(),
    basis = new T.Matrix4();
  return (travel: number) => {
    lower.position.copy(foot).addScaledVector(up, travel);
    delta.subVectors(lower.position, mount);
    const height = Math.sqrt(
      Math.max(0, length * length - 0.25 * delta.lengthSq()),
    );
    elbow
      .crossVectors(axis, delta)
      .normalize()
      .multiplyScalar(height)
      .add(mount)
      .addScaledVector(delta, 0.5);
    for (const arm of [upper, lower]) {
      direction.subVectors(elbow, arm.position).normalize();
      arm.quaternion.setFromRotationMatrix(
        basis.makeBasis(axis, direction, delta.crossVectors(axis, direction)),
      );
    }
  };
}

// The sockets stay with the fuselage while the legs rotate below them.
// Batch the static ribs and liners by finish.
function wheelWells(gear: T.Object3D, enamel: T.Material) {
  const lining: T.BufferGeometry[] = [],
    ribs: T.BufferGeometry[] = [];
  function box(
    list: T.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    list.push(new T.BoxGeometry(w, h, d).translate(x, y, z));
  }
  box(lining, 0, -0.112, -5.88, 0.676, 0.024, 2.38);
  for (const z of [-7.055, -4.705])
    box(lining, 0, -0.414, z, 0.654, 0.576, 0.022);
  for (const side of [-1, 1]) {
    box(lining, side * 0.34, -0.41, -5.88, 0.02, 0.58, 2.36);
    for (const z of [-6.91, -6.55, -6.18, -5.81, -5.44, -5.07, -4.82])
      box(ribs, side * 0.323, -0.422, z, 0.021, 0.558, 0.031);
    // The outer edge of the glove curves inward ahead of the hinge and
    // aft of the wheel. Taper the liners so their corners stay under the skin.
    for (const front of [true, false]) {
      const roof = new T.BoxGeometry(1, 0.018, front ? 1.34 : 1.38, 1, 1, 5);
      const p = roof.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i) + (front ? -0.14 : 1.22);
        const outer = front
          ? Math.min(3.026, 3.006 + 0.35 * (z + 0.18))
          : Math.min(2.88, 2.86 - 0.48 * (z - 1.32));
        const x = side * p.getX(i) < 0 ? (front ? 2.12 : 2.2) : outer;
        p.setXYZ(i, side * x, p.getY(i) + (front ? 0.36 : 0.273), z);
      }

      roof.computeVertexNormals();
      lining.push(roof);
    }
    // Recess the two fixed stay ends in the bay roof.
    box(ribs, side * 2.48, 0.235, 0.94, 0.15, 0.073, 0.142);
    box(ribs, side * 2.765, 0.241, 0.815, 0.077, 0.065, 0.081);
    box(lining, side * 2.126, 0.225, -0.14, 0.024, 0.256, 1.34);
    box(lining, side * 2.218, 0.18, 0.893, 0.022, 0.184, 0.726);
    box(lining, side * 1.77, -0.48, 1.14, 0.026, 0.75, 1.88);
    for (const z of [0.33, 0.78, 1.17, 1.61, 1.99])
      box(ribs, side * 1.798, -0.475, z, 0.04, 0.711, 0.048);
    for (const z of [-0.47, -0.07, 0.33, 0.77, 1.17, 1.57]) {
      const front = z < 0.53;
      box(
        ribs,
        side * (front ? 2.54 : 2.516),
        front ? 0.347 : 0.269,
        z,
        front ? 0.748 : 0.45,
        0.018,
        0.035,
      );
    }
  }
  function add(name: string, list: T.BufferGeometry[], material: T.Material) {
    const mesh = new T.Mesh(mergeGeometries(list), material);
    mesh.name = name;
    gear.add(mesh);
    mesh.receiveShadow = true;
    list.forEach((g) => g.dispose());
  }
  add(
    "Wheel well liners",
    lining,
    new T.MeshStandardMaterial({ color: 0x383c3b, roughness: 0.86 }),
  );
  add("Wheel well ribs", ribs, enamel);
}

export class TomcatGearRig {
  private readonly applyGear: Array<
    (
      state: ReturnType<typeof tomcatGearState>,
      steering: number,
      main: number,
      nose: number,
    ) => void
  > = [];
  private readonly compress: Array<
    (stroke: number, noseShortening: number) => void
  > = [];
  private stroke = 0;
  private state = tomcatGearState(1);
  private readonly carriage: T.Object3D;

  constructor(part: Part) {
    const gear = part("LandingGear");
    this.carriage = part("Carriage");
    const enamel = new T.MeshStandardMaterial({
      color: 0xdedbcb,
      roughness: 0.51,
      metalness: 0.17,
    });
    const steel = new T.MeshStandardMaterial({
      color: 0x9ba6aa,
      roughness: 0.25,
      metalness: 0.73,
    });
    wheelWells(gear, enamel);
    part("Doors").traverse((node) => {
      if (node instanceof T.Mesh) {
        node.material = node.material.clone();
        node.material.side = T.DoubleSide;
      }
    });
    for (const side of [-1, 1]) {
      const suffix = side < 0 ? "Left" : "Right";
      const shutter = part("InboardDoor_" + suffix);
      // Slide inside the curved housing before rotating clear of the leg.
      this.applyGear.push((state) => {
        shutter.position.y =
          -0.48 + 0.29 * Math.sin((state.mainDoor * Math.PI) / 2);
        shutter.rotation.z = -side * 1.589 * state.mainDoor;
        shutter.position.x = side * (1.41 + 0.095 * state.mainDoor);
      });
      for (const front of [true, false]) {
        const prefix = front ? "Nose" : "Main";
        const cover = part(prefix + "ForwardDoor_" + suffix);
        const aft = part(prefix + "AftDoor_" + suffix);
        const anchor = front
          ? new T.Vector3(side * 0.175, -0.5, -5.34)
          : new T.Vector3(side * 2.765, 0.224, 0.815);
        const lug = front
          ? new T.Vector3(-side * 0.196, -0.019, -0.1275)
          : new T.Vector3(-side * 0.42, 0.035, 0.12);
        // A shallow pad on the inside of the door keeps the ram end
        // seated without its collar breaking through the outer paint.
        const pad = new T.Mesh(
          new T.CylinderGeometry(
            front ? 0.023 : 0.035,
            front ? 0.037 : 0.061,
            front ? 0.026 : 0.038,
            12,
          ),
          enamel,
        );
        pad.name = "Door stay pad";
        pad.position.copy(lug);
        pad.position.y -= front ? 0.011 : 0.016;
        aft.add(pad);
        const arm = stay(
          gear,
          front ? 0.016 : 0.025,
          front ? 0.23 : 0.48,
          anchor,
          lug,
          enamel,
          steel,
        );
        const closedY = cover.position.y;
        this.applyGear.push((state) => {
          // Drop the outer hinge under the sweep slot as the cover opens.
          if (!front) cover.position.y = closedY - 0.225 * state.mainCover;
          cover.rotation.z =
            side *
            (front ? 1.83 : 1.52) *
            (front ? state.noseCover : state.mainCover);
          aft.rotation.z =
            side *
            (front ? 1.81 : 1.745) *
            (front ? state.noseDoor : state.mainDoor);
          arm(aft.quaternion, aft.position);
        });
      }
    }
    for (const side of [-1, 0, 1]) {
      const suffix = side < 0 ? "Left" : "Right";
      const leg = part(side ? "Leg_" + suffix : "NoseLeg");
      const axle = part(side ? "Axle_" + suffix : "NoseAxle");
      const wheel = part(side ? "Wheel_" + suffix : "NoseWheels");
      const slider = part(side ? "Slider_" + suffix : "NoseSlider");
      const links = torqueLink(leg, side, enamel);
      this.compress.push((stroke, shortening) => {
        slider.position.y = stroke + (side ? 0 : shortening);
        links(slider.position.y);
      });
      const brace = stay(
        gear,
        side ? 0.052 : 0.036,
        side ? 0.395 : 0.67,
        side
          ? new T.Vector3(side * 2.48, 0.206, 0.94)
          : new T.Vector3(0, -0.525, -4.775),
        side
          ? new T.Vector3(0.137 * side, -1.012, 0.266)
          : new T.Vector3(0, -0.54, 0.048),
        enamel,
        steel,
      );
      const hinge = leg.position.clone();
      const halfShaft = side ? part("Shaft_" + suffix) : null;
      const hubOffset = wheel.position.x;
      this.applyGear.push((state, steering, main, nose) => {
        const rotation = gearRotations(state, side, steering);
        if (side && halfShaft) {
          leg.position.y = hinge.y + state.tuck;
          wheel.position.x = hubOffset - side * state.tuck;
          halfShaft.scale.x = wheel.position.x / hubOffset;
        }
        leg.quaternion.copy(rotation.leg);
        axle.quaternion.copy(rotation.axle);
        wheel.rotation.x = side ? -main / 0.458 : -nose / 0.271;
        brace(leg.quaternion, leg.position);
      });
    }
    this.pose(1, 0, 0, 0);
  }

  setSuspension(stroke: number) {
    this.stroke = stroke;
    const { downLock, noseShortening } = this.state;
    for (const compress of this.compress)
      compress(stroke * downLock, noseShortening);
  }
  pose(extension: number, steering: number, main: number, nose: number) {
    this.state = tomcatGearState(extension);
    this.setSuspension(this.stroke);
    this.carriage.visible = extension > 0;
    for (const apply of this.applyGear) apply(this.state, steering, main, nose);
  }
}
