import * as T from "three";
import { makeAircraft, type AircraftId } from "../../src/aircraft/aircraft";
import type { CockpitState } from "../../src/aircraft/cockpit-state";
import { batchAircraft } from "../../src/aircraft/draw-batches";
import { flightSuits, presets, setOutfit } from "../../src/aircraft/pilot-outfit";
import { TernEffects } from "../../src/aircraft/tern/effects";
import { cockpitEye, poseFlightCamera } from "../../src/flight/game-camera";
import { FlightPhysics } from "../../src/flight/physics";

export const views = ["seat", "panel", "left", "right", "down", "side", "section", "front", "below", "canopy", "up"] as const;
export type CockpitView = (typeof views)[number];
export type CockpitShot = { id: AircraftId; attack: boolean; view: CockpitView; night: boolean; suit: string; state: Partial<CockpitState> };
declare global {
  interface Window { shoot(shot: CockpitShot, width: number, height: number): Promise<string> }
}

const cruise: CockpitState = {
  time: 100, mode: "flight", speed: 62, altitude: 460, pitch: 0.03, roll: 0.06, heading: 0.6, verticalSpeed: 1.6, power: 0.7, fuel: 0.62,
  x: -300, z: 900, engineOut: false, stall: false, aoa: 3, gLoad: 1, gear: 0, flaps: 0, stick: { pitch: 0, roll: 0, yaw: 0 }, speedBrake: 0,
  night: false, grounded: false, slowingToLand: false, approachKnots: 81, target: { x: 0, z: -1200, name: "Palm Bay" }, contacts: [], stores: null,
  groundSpeed: 62, wind: { x: 2, z: 4 }, bodyVelocity: { x: 0, y: -3, z: -62 },
};
// The daylight and moonlight of src/world/world.ts, without the island.
const renderer = new T.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, preserveDrawingBuffer: true });
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
const planes = new Map<string, Promise<ReturnType<typeof makeAircraft>>>();

function board(id: AircraftId, attack: boolean) {
  const key = `${id}${attack}`;
  let ready = planes.get(key);
  if (!ready) {
    const aircraft = makeAircraft(0, id, attack ? "attack" : "trainer");
    ready = aircraft.ready.then(async () => {
      await aircraft.pilot?.ready;
      batchAircraft(aircraft);
      return aircraft;
    });
    planes.set(key, ready);
  }
  return ready;
}

window.shoot = async (shot, width, height) => {
  const suit = [...presets, ...flightSuits].find(({ name }) => name === shot.suit);
  if (shot.suit && !suit) throw new Error(`No suit is called ${shot.suit}`);
  setOutfit(suit?.outfit ?? null);
  const aircraft = await board(shot.id, shot.attack);
  const s: CockpitState = { ...cruise, night: shot.night, ...shot.state };
  const cut = { side: 0.34, section: 0.1 }[shot.view as "side"];
  const outside = cut !== undefined || ["front", "below", "canopy"].includes(shot.view);
  const scene = new T.Scene();
  scene.background = new T.Color(shot.night ? "#0b1524" : "#a9cbe6");
  const sun = new T.DirectionalLight("#fff0d0", shot.night ? 0.35 : 2.7);
  sun.position.set(-4, 7, 5);
  scene.add(new T.HemisphereLight("#d0dce4", "#625b48", shot.night ? 0.3 : 1.55), sun, aircraft.group);
  aircraft.interior?.setActive(!outside);
  await aircraft.interior?.loaded;
  if (aircraft.effects instanceof TernEffects) aircraft.effects.cockpit(!outside, outside ? undefined : s);
  aircraft.pilot?.setFirstPerson(!outside);
  aircraft.pilot?.update({ ...s.stick, power: s.power });
  // Each tick redraws one of the slower screens.
  for (let tick = 0; tick < 12; tick++) aircraft.interior?.update({ ...s, time: s.time + tick / 10 }, 0.2);
  const camera = new T.PerspectiveCamera(68, width / height, 0.025, 4000);
  renderer.clippingPlanes = [];
  const physics = new FlightPhysics();
  physics.aircraftId = shot.id;
  const eye = cockpitEye(aircraft, physics.jet);
  if (outside) {
    const seat = eye.clone().add(new T.Vector3(0, -0.42, -0.15));
    camera.fov = 36;
    const from: Partial<Record<CockpitView, [number, number, number]>> = { below: [-1.1, -2.6, -2], canopy: [-3.4, 1.7, -3.6] };
    camera.position.copy(seat).add(new T.Vector3(...(cut ? [-3, 0.25, 0] as const : from[shot.view] ?? [-1.5, 0.9, -2.6] as const)));
    camera.lookAt(seat);
    // Cut the near wall away, level with the pilot's left shoulder, or carry on into the left thigh.
    if (cut) renderer.clippingPlanes = [new T.Plane(new T.Vector3(1, 0, 0), cut - eye.x)];
  } else {
    const turn = { seat: 0, panel: 0, down: 0, up: 0, left: 0.95, right: -0.95 }[shot.view as "seat"];
    // Twice: the zoom aims by the field of view it has already reached.
    for (let pass = 0; pass < 2; pass++) poseFlightCamera({ camera, aircraft, physics, mode: "cockpit", playing: true, position: new T.Vector3(), quaternion: new T.Quaternion(), orbit: { x: turn, y: { down: 0.55, up: -0.6 }[shot.view as "up"] ?? 0 }, dragging: true, zoom: shot.view === "panel", time: 0, dt: 10 });
  }
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  // Twice: far models and textures settle on the first pass.
  for (let pass = 0; pass < 2; pass++) renderer.render(scene, camera);
  const picture = renderer.domElement.toDataURL("image/jpeg", 0.9);
  scene.remove(aircraft.group);
  return picture;
};
