import { beforeAll, expect, test } from "bun:test";
import {
  Box3,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Ray,
  Vector3,
} from "three";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import {
  aircraftDesign,
  massProperties,
} from "../src/aircraft/aircraft-design";
import { applyJetReplay } from "../src/replay/replay-jet";
import { wheelPose } from "../src/flight/airframe-contact";
import { initialJetInput } from "../src/aircraft/jet-effects";
import { faces, Tree } from "../scripts/fit/geometry";
import {
  tomcatWheels,
  TOMCAT_GEAR_SECONDS,
} from "../src/aircraft/tomcat/landing-gear";
import {
  previewConfiguration,
  setPreviewRange,
  updateAircraftPreview,
} from "../src/viewers/aircraft-preview";
import { controlSurfaces } from "../src/aircraft/finch/control-surfaces";
import { propellerAnimation } from "../src/aircraft/finch/propeller";
import { missions } from "../src/flight/missions";
import { passedRing } from "../src/flight/mission-rings";
import { FlightPhysics } from "../src/flight/physics";
import { hookTip } from "../src/flight/carrier-recovery";
import { groundAt, runways } from "../src/world/terrain";
import { TomcatEffects } from "../src/aircraft/tomcat/effects";
import { CannonEffects } from "../src/flight/cannon-effects";
import { withPresentationDOM } from "./helpers/presentation-dom";

let model: Group;
beforeAll(async () => {
  // Parse the shipped mesh and pivots. Browser tests cover the embedded textures.
  const asset = new URL(
    "../public/assets/" + aircraftDesign("tomcat").fuel.asset,
    import.meta.url,
  );
  model = (await loadGeometryOnly(asset)).scene;
});

function setup() {
  const p = new FlightPhysics();
  p.aircraftId = "tomcat";
  p.reset();
  const root = model.clone();
  const effects = new TomcatEffects(root);
  const part = (name: string) => root.getObjectByName(name)!;
  return { p, root, effects, part };
}
const neutral = { roll: 0, pitch: 0, yaw: 0, throttle: 0, brake: false };

test("the Tomcat nose insert is visible in the recess and clears the cabin and moving gear", () => {
  const { root, part, effects } = setup();
  root.updateMatrixWorld(true);
  const mesh = (name: string) => faces(part(name)).faces;
  const insert = new Tree(mesh("TomcatCannon"));
  const panels = [...mesh("CannonRecess"), ...mesh("CannonFairing")];
  const shell = [...panels, ...mesh("Airframe")];
  expect(
    [...shell, ...mesh("Cabin"), ...mesh("CabinDetails")].find((face) =>
      insert.crossing(face),
    )?.part,
  ).toBeUndefined();

  // Looking into the opening should show the inset mesh. Looking across
  // the same area from the side should show the painted skin first.
  const front = new Ray(
    new Vector3(-0.622, -0.377, -8.42),
    new Vector3(0, 0, 1),
  );
  const side = new Ray(new Vector3(-1, -0.377, -7.63), new Vector3(1, 0, 0));
  const region = new Box3(
    new Vector3(-1, -0.6, -8.5),
    new Vector3(-0.39, -0.2, -6.6),
  );
  const skin = new Tree(shell.filter(({ box }) => region.intersectsBox(box)));
  const frontHit = insert.hit(front);
  expect(frontHit).toBeDefined();
  expect(skin.hit(front, frontHit!.distance)).toBeUndefined();
  const sideHit = insert.hit(side);
  expect(sideHit).toBeDefined();
  expect(new Tree(panels).hit(side, sideHit!.distance)).toBeDefined();

  // Check the compressed asset. Independent quantization can open a slit
  // between a detail and the airframe, or hide it from the normals pass.
  const covered = (y: number, z: number) => {
    side.origin.set(-1, y, z);
    const hit = skin.hit(side, 0.61);
    return hit && hit.face.triangle.getNormal(new Vector3()).x < 0;
  };
  for (const y of [-0.565, -0.377, -0.23498]) {
    for (let z = -8.19; z < -6.64; z += 0.01) expect(covered(y, z)).toBe(true);
  }
  for (const z of [-8.184, -7.79, -6.65495]) {
    for (let y = -0.57; y < -0.22; y += 0.01) expect(covered(y, z)).toBe(true);
  }

  for (const gear of [0, 0.22, 0.45, 0.66, 1]) {
    effects.motion.gear = gear;
    effects.update(0, initialJetInput());
    root.updateMatrixWorld(true);
    expect(
      mesh("LandingGear").find((face) => insert.crossing(face))?.part,
    ).toBeUndefined();
  }
});

test("Tomcat rotor moves independently, coasts, rewinds and resets", () => {
  const { root, effects, part } = setup();
  const rotor = part("TomcatRotor"),
    housing = part("TomcatHousing");
  const input = initialJetInput();
  root.updateMatrixWorld(true);
  const fixed = housing.matrixWorld.clone();
  const center = rotor.getWorldPosition(new Vector3());
  const rest = rotor.quaternion.clone();
  const phases: number[] = [];
  for (const fps of [30, 60, 120]) {
    effects.reset();
    for (let i = 0; i < fps; i++)
      effects.update(1 / fps, { ...input, gunFiring: true });
    phases.push(effects.motion.gunAngle);
  }
  expect(phases[0]).toBeCloseTo(phases[2], 2);
  expect(rotor.quaternion.angleTo(rest)).toBeGreaterThan(0.1);
  const recorded = { ...effects.motion };
  effects.update(0, input);
  expect(effects.motion.gunAngle).toBe(recorded.gunAngle);
  effects.update(1 / 30, input);
  expect(effects.motion.gunAngle).toBeGreaterThan(recorded.gunAngle);
  expect(effects.motion.gunSpeed).toBeLessThan(recorded.gunSpeed);
  for (let i = 0; i < 65; i++) effects.update(1 / 60, input);
  expect(effects.motion.gunSpeed).toBe(0);
  applyJetReplay(effects.motion, recorded);
  effects.update(0, input);
  root.updateMatrixWorld(true);
  expect(rotor.rotation.z).toBeCloseTo(-recorded.gunAngle, 6);
  expect(rotor.getWorldPosition(new Vector3()).distanceTo(center)).toBeLessThan(
    1e-6,
  );
  expect(housing.matrixWorld.equals(fixed)).toBe(true);
  effects.reset();
  expect(rotor.rotation.z).toBe(0);
  expect(effects.motion.gunSpeed).toBe(0);
});

test("Tomcat flash and smoke follow the art pivot during bank and suspension travel", () =>
  withPresentationDOM((container) => {
    const { root, effects, part } = setup();
    const fx = new CannonEffects(container);
    const camera = new PerspectiveCamera();
    const state = {
      position: new Vector3(81, 22, 152),
      quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.65),
      velocity: new Vector3(),
      angularVelocity: new Vector3(),
      wind: new Vector3(),
    };
    const drop = 0.12;
    root.quaternion.copy(state.quaternion);
    root.position
      .copy(state.position)
      .add(new Vector3(0, -drop, 0).applyQuaternion(state.quaternion));
    const legacy = part("Tomcat_flash").position;
    const art = effects.flashAnchor;
    fx.reset(state, false, art);
    fx.step(1 / 60, state, true, [], legacy, drop);
    fx.render(true, camera, root, false);
    const visible = fx.group.getObjectByName("Cannon_muzzle_flash")!;
    const expected = art.getWorldPosition(new Vector3());
    expect(visible.position.distanceTo(expected)).toBeLessThan(1e-6);
    expect(
      visible
        .getWorldDirection(new Vector3())
        .dot(art.getWorldDirection(new Vector3())),
    ).toBeCloseTo(-1);
    const smoke = fx.group.getObjectByName("Cannon_gun_smoke") as InstancedMesh;
    const m = new Matrix4();
    expect(smoke.count).toBeGreaterThan(0);
    smoke.getMatrixAt(0, m);
    const puff = new Vector3().setFromMatrixPosition(m).sub(expected);
    expect(puff.length()).toBeLessThan(0.15);
    expect(puff.dot(art.getWorldDirection(new Vector3()))).toBeLessThan(0);
    // A single tap can be followed by two idle ticks before a slow draw.
    for (let i = 0; i < 2; i++) fx.step(1 / 60, state, false, [], legacy, drop);
    fx.render(true, camera, root, false, false, true);
    expect(visible.visible).toBe(true);
    const light = fx.group.getObjectByProperty("type", "PointLight")!;
    const reflection = light.position.clone();
    camera.rotateY(1.2);
    fx.render(true, camera, root, false, false, true);
    expect(light.position.distanceTo(reflection)).toBeLessThan(1e-6);
    root.position.x += 17;
    fx.render(true, camera, root, false);
    expect(
      visible.position.distanceTo(art.getWorldPosition(new Vector3())),
    ).toBeLessThan(1e-6);
    expect(fx.takeFlash()).toBeGreaterThan(0);
    expect(fx.takeFlash()).toBe(0);
    fx.suspend();
    expect(visible.visible).toBe(false);
    fx.reset(state, false);
    expect(smoke.count).toBe(0);
    fx.dispose();
  }));

test("Tomcat tires agree with ground contacts on both runways", () => {
  const { p, root, part } = setup();
  for (const short of [false, true]) {
    p.reset(false, short);
    root.position.copy(p.position);
    root.quaternion.copy(p.quaternion);
    root.updateMatrixWorld();
    for (const name of ["NoseWheels", "Wheel_Left", "Wheel_Right"]) {
      const box = new Box3().setFromObject(part(name), true);
      const center = box.getCenter(new Vector3());
      expect(box.min.y).toBeCloseTo(groundAt(center.x, center.z).height, 4);
    }
    for (const { center, major, minor } of tomcatWheels) {
      expect(center.y - major - minor).toBeCloseTo(-2.3, 5);
    }
  }
});

test("speed sweeps both wings, gear returns and replay poses the controls", () => {
  const { effects, part } = setup();
  const input = initialJetInput();
  const span = () =>
    new Box3().setFromObject(part("Wing_Right"), true).max.x -
    new Box3().setFromObject(part("Wing_Left"), true).min.x;
  effects.update(0, input);
  expect(span()).toBeCloseTo(19.55, 2);
  const details = part("Tomcat exterior details");
  const staticBounds = new Box3().setFromObject(details, true);
  expect(staticBounds.min.y).toBeGreaterThan(-2.3);
  expect(staticBounds.max.x).toBeGreaterThan(3);
  const start = part("NoseWheels").getWorldPosition(new Vector3());
  Object.assign(effects.motion, {
    speed: 175,
    sweep: 1,
    gear: 0,
    pitch: 0.4,
    roll: -0.3,
    burner: 1,
  });
  const frame = { ...effects.motion };
  effects.reset();
  applyJetReplay(effects.motion, { ...effects.motion }, frame, 0.5);
  effects.update(0, input);
  expect(effects.motion.sweep).toBeCloseTo(0.5);
  expect(part("Wing_Right").rotation.y).toBeCloseTo((-24 * Math.PI) / 180);
  applyJetReplay(effects.motion, frame);
  effects.update(0, input);
  expect(effects.motion).toMatchObject(frame);
  expect(span()).toBeCloseTo(11.59, 1);
  expect(new Box3().setFromObject(details, true).equals(staticBounds)).toBe(
    true,
  );
  expect(part("Carriage").visible).toBe(false);
  expect(part("Stick").rotation.x).toBeLessThan(0);
  expect(part("Tail_Left").rotation.x).not.toEqual(
    part("Tail_Right").rotation.x,
  );
  effects.reset();
  effects.update(0, input);
  expect(part("Carriage").visible).toBe(true);
  expect(
    part("NoseWheels").getWorldPosition(new Vector3()).distanceTo(start),
  ).toBeLessThan(1e-5);
});

test("live readings match flight units at both seats and pause without a demo clock", () => {
  const { effects, p, part } = setup();
  p.airspeed = 100 / 1.94384;
  p.position.y = 1500 / 3.28084;
  p.roll = -0.2;
  p.yaw = 0.5;
  p.flightTime = 5;
  effects.cockpit(true, p);
  for (const name of ["Pilot_01_Airspeed_Pointer", "Rear_02_Airspeed_Pointer"])
    expect(part(name).rotation.z).toBeCloseTo((-108 * Math.PI) / 180);
  expect(part("Pilot_03_Altitude_Pointer").rotation.z).toBeCloseTo(3 * Math.PI);
  expect(part("Pilot_05_Attitude_Globe").rotation.z).toBeCloseTo(p.roll);
  expect(part("Rear_04_Compass_Card").rotation.z).toBeCloseTo(p.yaw);
  expect(part("Pilot_13_Clock_Pointer").rotation.z).toBeCloseTo(Math.PI / 6);
  const idle = part("Pilot_RPM_L").position.y;
  const lever = part("Throttle").position.z;
  p.throttle = 1;
  effects.motion.rpm = 1;
  effects.cockpit(true, p);
  expect(part("Pilot_RPM_L").position.y).toBeGreaterThan(idle);
  expect(part("Throttle").position.z).toBeGreaterThan(lever);
  expect(part("Pilot_13_Clock_Pointer").rotation.z).toBeCloseTo(Math.PI / 6);
  effects.cockpit(false, p);
  expect(part("CabinDetails").visible).toBe(false);
});

test("gear contact points follow the actual GLB hinges, including halfway through retraction", () => {
  const { effects, part, root } = setup();
  for (const gear of [1, 0.75, 0.5, 0.31, 0.25, 0.18, 0]) {
    effects.motion.gear = gear;
    effects.update(0, initialJetInput());
    root.updateMatrixWorld(true);
    for (const [i, name] of [
      "NoseWheels",
      "NoseWheels",
      "Wheel_Left",
      "Wheel_Right",
    ].entries()) {
      const actual = part(name).localToWorld(
        new Vector3(i < 2 ? tomcatWheels[i].center.x : 0, 0, 0),
      );
      const axle = new Vector3(1, 0, 0).applyQuaternion(
        part(name).getWorldQuaternion(new Quaternion()),
      );
      const expected = wheelPose("tomcat", i, gear);
      expect(actual.distanceTo(expected.center)).toBeLessThan(1e-5);
      expect(axle.distanceTo(expected.axle)).toBeLessThan(1e-5);
    }
  }
});

test("Tomcat loading, air start, fuel instruments and manual configuration", () => {
  const { p, effects, part } = setup();
  const d = aircraftDesign("tomcat");
  expect(
    massProperties(d.massBudget, { fuel: 0, payload: 0 }).mass,
  ).toBeCloseTo(d.fuel.emptyMassIncludingResidual);
  const full = massProperties(d.massBudget, { fuel: 1, payload: 1 });
  expect(full.mass).toBeCloseTo(d.maxTakeoffMass);
  p.windOverride = new Vector3();
  p.reset(true);
  p.position.set(0, 1000, 700);
  p.beginnerAssist = false;
  const trim = p.initializeAirStart(d.trimSpeed);
  expect(trim.forceResidual).toBeLessThan(1e-4);
  const fuel = p.fuelKg;
  for (let i = 0; i < 300; i++) p.step(1 / 60, neutral);
  expect(p.fuelKg).toBeLessThan(fuel);
  expect(Math.abs(p.position.y - 1000)).toBeLessThan(1);
  expect(p.wingSweep).toBeGreaterThan(0.3);
  effects.cockpit(true, p);
  const tape = part("Pilot_FuelTape_L").position.y;
  p.fuelKg /= 2;
  effects.cockpit(true, p);
  expect(part("Pilot_FuelTape_L").position.y).toBeLessThan(tape);
  p.setAutomaticConfiguration(false);
  expect(p.toggleGear()).toBe(true);
  expect(p.cycleFlaps()).toBe(true);
  for (let i = 0; i < 240; i++) p.step(1 / 60, neutral);
  expect(p.wingSweep).toBeCloseTo(0);
  expect(p.gearPosition).toBeCloseTo(1);
  expect(p.flapPosition).toBeCloseTo(0.65);
});

test("Tomcat departs Palm Bay, retracts the gear, sweeps the wings and banks", () => {
  for (const hz of [30, 60, 120]) {
    const p = new FlightPhysics();
    p.aircraftId = "tomcat";
    p.reset();
    let departed = false,
      checkpoint = false;
    const previous = new Vector3();
    for (let tick = 0; tick < hz * 28; tick++) {
      const pitch =
        p.airspeed * 1.94384 >= p.profile.rotationKnots &&
        p.pitch < 0.37 &&
        !checkpoint
          ? 1
          : 0;
      previous.copy(p.position);
      p.step(1 / hz, { ...neutral, throttle: 1, pitch });
      checkpoint ||= passedRing(previous, p.position, missions[0].rings[0]);
      if (p.events.some((e) => e.type === "takeoff")) {
        departed = true;
        expect(Math.abs(p.position.z - runways[0].z)).toBeLessThan(
          runways[0].length / 2,
        );
      }
    }
    expect(departed).toBe(true);
    expect(checkpoint).toBe(true);
    expect(p.grounded).toBe(false);
    expect(p.health).toBe(100);
    expect(p.gearPosition).toBeCloseTo(0);
    expect(p.wingSweep).toBeGreaterThan(0.5);
    for (let i = 0; i < hz; i++) p.step(1 / hz, { ...neutral, roll: 1 });
    expect(p.roll).toBeLessThan(-0.15);
    p.reset();
    expect(p.wingSweep).toBe(0);
    expect(p.peakLoad).toBe(1);
  }
});

test("Tomcat hangar sweep is independent of the throttle and symmetric", () => {
  const { effects, part } = setup();
  const aircraft = {
    id: "tomcat" as const,
    effects,
    surfaces: controlSurfaces(new Map()),
    propellerMotion: propellerAnimation(),
    setConfiguration() {},
  };
  const state = previewConfiguration("tomcat", "clean");
  updateAircraftPreview(aircraft, state, 0);
  expect(effects.motion.sweep).toBe(1);
  setPreviewRange(state, "tomcat", "sweep", 0.5);
  setPreviewRange(state, "tomcat", "power", 1);
  updateAircraftPreview(aircraft, state, 1 / 60);
  expect(part("Wing_Left").rotation.y).toBeCloseTo((24 * Math.PI) / 180);
  expect(part("Wing_Right").rotation.y).toBeCloseTo((-24 * Math.PI) / 180);
  expect(effects.motion.rpm).toBe(1);
  state.firing = true;
  for (let i = 0; i < 15; i++) updateAircraftPreview(aircraft, state, 1 / 60);
  expect(part("TomcatRotor").rotation.z).toBeLessThan(0);
});

test("Tomcat doors lead the legs, close after stowage and retrace on reversal", () => {
  const { effects, part } = setup();
  const input = initialJetInput();
  const pose = (gear: number) => {
    effects.motion.gear = gear;
    effects.update(0, input);
    return [
      "MainForwardDoor_Right",
      "MainAftDoor_Left",
      "InboardDoor_Left",
      "NoseForwardDoor_Left",
      "NoseAftDoor_Right",
      "Leg_Right",
      "NoseLeg",
      "Axle_Left",
    ].map((n) => part(n).quaternion.angleTo(new Quaternion()));
  };
  const up = pose(0);
  expect(up.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
  const opening = pose(0.12);
  expect(opening.slice(5)).toEqual(up.slice(5));
  expect(opening.slice(0, 5).every((v) => v > 0)).toBe(true);
  const midway = pose(0.48);
  expect(midway.slice(0, 5).every((v) => v > 1.5)).toBe(true);
  const down = pose(1);
  expect(down.slice(5)).toEqual([0, 0, 0]);
  expect(down[0] + down[3]).toBe(0);
  expect(down[1]).toBeGreaterThan(1.5);
  expect(pose(0.48)).toEqual(midway);
  for (const hz of [30, 60, 120]) {
    effects.reset();
    const step = (gear: boolean) => effects.update(1 / hz, { ...input, gear });
    for (let n = 0; n < hz; n++) step(false);
    expect(effects.motion.gear).toBeCloseTo(1 - 1 / TOMCAT_GEAR_SECONDS, 6);
    for (let n = 0; n < hz; n++) step(true);
    expect(effects.motion.gear).toBeCloseTo(1, 6);
  }
});

test("both Tomcat intake ducts are open at the lip and closed at depth", () => {
  const { root, part } = setup();
  root.updateMatrixWorld(true);
  const ducts = new Tree(faces(part("Intakes")).faces);
  const skin = new Tree(
    faces(part("Airframe")).faces.filter(
      ({ box }) => box.max.z >= -4.9 && box.min.z < -1.9,
    ),
  );
  for (const side of [-1, 1]) {
    for (const x of [1.03, 1.3, 1.54]) {
      for (const y of [-0.52, -0.32, -0.1]) {
        const ray = new Ray(
          new Vector3(side * x, y, -4.9),
          new Vector3(0, 0, 1),
        );
        const hit = ducts.hit(ray);
        expect(hit).toBeDefined();
        expect(skin.hit(ray, hit!.distance)).toBeUndefined();
        if (x === 1.3 && y === -0.52) {
          expect(hit!.distance).toBeGreaterThan(2.45);
          expect(hit!.distance).toBeLessThan(3);
        }
      }
    }
  }
});

test("Tomcat fairings meet the fixed skin and each visible store on both sides", () => {
  const { root, part } = setup();
  root.updateMatrixWorld(true);
  const skin = new Tree(faces(part("Airframe")).faces);
  const panels = faces(part("Tomcat fairings")).faces;
  const fairings = new Tree(panels);
  for (const side of [-1, 1]) {
    for (const shoulder of [true, false]) {
      const joined = panels.some((face) => {
        const x = face.triangle.a.x * side;
        return x > 0 && x > 2 === shoulder && skin.crossing(face);
      });
      expect(joined).toBe(true);
    }
  }
  const stores = part("Tomcat exterior details").children.filter(
    (n) => n.userData.weaponStore,
  );
  expect(stores).toHaveLength(6);
  for (const store of stores) {
    // The two outer meshes have visual offsets from their replay pivots.
    const surface = faces(store).faces;
    expect(
      surface.some((f) => fairings.crossing(f)),
      store.name,
    ).toBe(true);
    expect(
      surface.some((f) => skin.crossing(f)),
      store.name,
    ).toBe(false);
  }
});

test("swept Tomcat wings clear both stabilators at intermediate and full deflection", () => {
  const { root, effects, part } = setup();
  for (const sweep of [0.75, 0.8, 0.85, 0.9, 0.96, 1]) {
    for (const pitch of [-1, -0.65, 0, 0.65, 1]) {
      for (const side of ["Left", "Right"]) {
        Object.assign(effects.motion, {
          sweep,
          pitch,
          roll: side === "Right" ? pitch : -pitch,
        });
        effects.update(0, initialJetInput());
        root.updateMatrixWorld(true);
        const tail = new Tree(faces(part("Tail_" + side)).faces);
        const hit = faces(part("Wing_" + side)).faces.find((f) =>
          tail.crossing(f),
        );
        expect(
          hit?.part,
          side + " at sweep " + sweep + " pitch " + pitch,
        ).toBeUndefined();
      }
    }
  }
});

test("Tomcat tires, doors and bays clear the moving wings throughout gear travel", () => {
  const { effects, root, part } = setup();
  root.updateMatrixWorld(true);
  const region = new Box3(
    new Vector3(-4.5, -2.5, -7.6),
    new Vector3(4.5, 0.78, 2.5),
  );
  const mesh = (name: string) => faces(part(name)).faces;
  // Compare every gear pose with the union of the sampled wing positions.
  // The two animations can run independently in the hangar and in replay.
  const wings = new Tree(
    Array.from({ length: 13 }, (_, i) => {
      effects.motion.sweep = i / 12;
      effects.update(0, initialJetInput());
      root.updateMatrixWorld(true);
      return ["Wing_Left", "Wing_Right"]
        .flatMap(mesh)
        .filter((f) => region.intersectsBox(f.box));
    }).flat(),
  );
  const details = new Tree(mesh("Tomcat exterior details"));
  for (const name of [
    "Wheel well liners",
    "Wheel well ribs",
    "Tomcat exterior details",
  ]) {
    expect(
      mesh(name).find((f) => wings.crossing(f))?.part,
      name,
    ).toBeUndefined();
  }
  const fixed = new Tree(
    [
      "Airframe",
      "Tomcat exterior details",
      "Wheel well liners",
      "Wheel well ribs",
    ]
      .flatMap(mesh)
      .filter((f) => region.intersectsBox(f.box)),
  );
  const sleeves = root.getObjectsByProperty("name", "Gear stay sleeve");
  const rams = root.getObjectsByProperty("name", "Gear stay ram");
  const stays = sleeves.map((sleeve) => {
    const ram = rams.find((node) => node.position.equals(sleeve.position))!;
    const geometry = (sleeve as Mesh).geometry;
    geometry.computeBoundingBox();
    return { ram, length: geometry.boundingBox!.max.y };
  });
  expect(stays).toHaveLength(7);
  for (let i = 0; i <= 40; i++) {
    effects.motion.gear = i / 40;
    effects.update(0, initialJetInput());
    root.updateMatrixWorld(true);
    for (const { ram, length } of stays) {
      expect(length, "Sleeve overhang at " + i / 40).toBeLessThan(ram.scale.y);
    }
    const hardware = [
      "Upper torque link",
      "Lower torque link",
      "Gear stay ram",
      "Gear stay sleeve",
    ]
      .flatMap((name) => root.getObjectsByProperty("name", name))
      .flatMap((link) => faces(link).faces);
    const movingParts = [...mesh("Doors"), ...hardware];
    const interference = movingParts.find(
      (f) => wings.crossing(f) || details.crossing(f),
    );
    expect(interference?.part, "Gear at " + i / 40).toBeUndefined();
    const moving = new Tree(movingParts);
    for (const name of ["NoseWheels", "Wheel_Left", "Wheel_Right"]) {
      const hit = mesh(name).find(
        (face) =>
          fixed.crossing(face) || moving.crossing(face) || wings.crossing(face),
      );
      expect(hit?.part, name + " at " + i / 40).toBeUndefined();
    }
  }
}, 30000);

test("Tomcat touchdown spins the mains first and the struts absorb and release the impact", () => {
  const { p, effects, part, root } = setup();
  p.windOverride = new Vector3();
  p.position.y += 0.44;
  p.velocity.set(0, -1.45, -48).applyQuaternion(p.quaternion);
  p.grounded = false;
  p.airborneTime = 2;
  p.pitch = 0.04;
  p.updateQuaternion();
  const input = { ...initialJetInput(), gearPosition: 1, groundSpeed: 48 };
  let peak = 0,
    landed = false;
  for (let i = 0; i < 120; i++) {
    p.step(1 / 60, neutral);
    effects.setSuspension(p.suspension);
    effects.update(1 / 60, { ...input, grounded: p.grounded }, p.wheelContacts);
    if (p.events.some((e) => e.type === "landing")) {
      landed = true;
      expect(effects.motion.mainWheelSpeed).toBeGreaterThan(0);
      expect(effects.motion.noseWheelSpeed).toBe(0);
    }
    peak = Math.max(p.suspension, peak);
    root.position.y = -p.suspension;
    expect(part("Wheel_Right").getWorldPosition(new Vector3()).y).toBeCloseTo(
      -1.842,
      5,
    );
  }
  expect(landed).toBe(true);
  expect(p.health).toBe(100);
  expect(p.suspension).toBeGreaterThan(0);
  expect(peak).toBeGreaterThan(p.suspension + 0.015);
  expect(effects.motion.noseWheelSpeed).toBeGreaterThan(40);
  const frame = { ...effects.motion };
  effects.update(0.1, { ...input, gearSteering: 1 }, []);
  expect(part("NoseAxle").rotation.y).toBeCloseTo(0.4);
  expect(effects.motion.mainWheelSpeed).toBeLessThan(frame.mainWheelSpeed);
  expect(effects.motion.wheelDistance).toBeGreaterThan(frame.wheelDistance);
  effects.update(1 / 60, { ...input, gearPosition: 0.6, gearSteering: 1 }, []);
  expect(part("NoseAxle").rotation.y).toBeCloseTo(0);
  applyJetReplay(effects.motion, frame);
  effects.update(0, initialJetInput());
  expect(part("NoseWheels").rotation.x).toBeCloseTo(
    -(frame.wheelDistance + frame.noseOffset) / 0.271,
  );
  applyJetReplay(effects.motion, { wheelDistance: 10, gear: 1 });
  effects.update(0, initialJetInput());
  expect(part("NoseWheels").rotation.x).toBeCloseTo(-10 / 0.271);
  expect(effects.motion.mainWheelSpeed).toBe(0);
  expect(effects.motion.noseWheelSpeed).toBe(0);
});

test("Tomcat torque links keep both ends pinned under load and during the fold", () => {
  const { root, effects, part } = setup();
  for (const name of ["Leg_Left", "Leg_Right", "NoseLeg"]) {
    const leg = part(name);
    const upper = leg.getObjectByName("Upper torque link")!;
    const lower = leg.getObjectByName("Lower torque link")!;
    effects.reset();
    const start = upper.quaternion.clone();
    for (const gear of [1, 0.5, 0]) {
      effects.motion.gear = gear;
      effects.update(0, initialJetInput());
      for (const travel of [0, 0.06, 0.155]) {
        effects.setSuspension(travel);
        root.updateMatrixWorld(true);
        const end = new Vector3(0, name === "NoseLeg" ? 0.225 : 0.203, 0);
        const gap = upper
          .localToWorld(end.clone())
          .distanceTo(lower.localToWorld(end));
        expect(gap).toBeLessThan(1e-5);
        if (gear === 1 && travel > 0)
          expect(start.angleTo(upper.quaternion)).toBeGreaterThan(0.05);
      }
    }
  }
});

test("the animated Tomcat shoe follows the collision tip and older replay frames stow it", () => {
  const { effects, root, part } = setup();
  const hook = part("Tailhook");
  const input = initialJetInput();
  const home = { ...effects.motion };
  const down = { ...home, hookAngle: 0.74 };
  for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
    applyJetReplay(effects.motion, home, down, mix);
    effects.update(0, input);
    root.updateMatrixWorld(true);
    const tip = hookTip(root.position, root.quaternion, mix * 0.74);
    const bounds = new Box3().setFromObject(hook, true);
    expect(Math.abs(bounds.min.y - tip.y)).toBeLessThan(0.025);
    expect(Math.abs(hook.rotation.x - mix * 0.74)).toBeLessThan(1e-5);
  }
  applyJetReplay(effects.motion, { gear: 1 });
  effects.update(0, input);
  expect(hook.rotation.x).toBe(0);
});
