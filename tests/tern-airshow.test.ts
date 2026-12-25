import { expect, test } from "bun:test";
import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { environment } from "../scripts/tern-debut/display";
import { edit, runningTime } from "../scripts/tern-debut/timeline";
import { course } from "../src/flight/airshow/course";
import {
  Routine,
  type AirshowCue,
  angle,
  acts,
} from "../src/flight/airshow/routine";
import { frame } from "../src/flight/airshow/camera";
import { cloneAirshowJet } from "../src/flight/airshow/scene";
import { TernCrew } from "../src/aircraft/tern/crew";
import { loadGeometryOnly } from "../scripts/geometry-loader";

test("the airshow has one animated pilot outside and none in the cockpit after fitting an outfit", async () => {
  const [{ scene: root }, { scene: model }] = await Promise.all([
    loadGeometryOnly(new URL("../public/assets/tern-27.glb", import.meta.url)),
    loadGeometryOnly(new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url)),
  ]);
  const own = root.getObjectsByProperty("name", "Crew_mesh");
  expect(own.length).toBeGreaterThan(0);
  const crew = new TernCrew(root, own);
  try {
    crew.seat(model);
    const player = crew.pilotSkeleton!.root;
    const { jet, showCrew } = cloneAirshowJet(root, player);
    const pilots = jet.getObjectsByProperty("name", "Crew_mesh");
    expect(pilots.length).toBe(own.length);
    jet.traverse((node) => {
      if (node instanceof T.SkinnedMesh) expect(node.name).not.toMatch(/^Pilot_/);
    });
    for (const outside of [true, false, true]) {
      showCrew(outside);
      expect(pilots.every((node) => node.visible === outside)).toBeTrue();
    }
    expect(player.parent === root).toBeTrue();
    expect(root.getObjectById(player.id) === player).toBeTrue();
  } finally {
    crew.dispose();
  }
});

function fly(r: Routine, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 90); i++) r.step(1 / 90);
}

test("player actions can complete all six acts at different frame rates", () => {
  for (const hz of [30, 60, 90, 120]) {
    const r = new Routine(),
      seen = new Set<number>();
    for (let i = 0; i < 110 * hz && r.state === "flying"; i++) {
      seen.add(r.act);
      if (r.ready && !r.assist) r.command("Space");
      r.step(1 / hz);
    }
    expect(seen.size).toBe(acts.length);
    expect(r.state).toBe("finished");
    expect(r.score).toBe(1900);
    expect(r.cleared).toBeTrue();
    expect(r.awards.has("Spray")).toBeTrue();
    expect(r.awards.has("Split")).toBeTrue();
    r.begin(0, true);
    expect(r.score).toBe(0);
    expect(r.smoke).toBeFalse();
    expect(r.gear).toBe(1);
  }
});
test("canopy, takeoff, landing gear and smoke respond to individual controls", () => {
  const r = new Routine();
  r.command("Space");
  r.command("Space");
  r.command("KeyG");
  fly(r, 2);
  expect(r.canopy).toBe(1);
  expect(r.speed).toBe(0);
  expect(r.gearDown).toBeTrue();
  r.keys.add("ShiftLeft");
  fly(r, 5);
  r.keys.clear();
  expect(r.speed).toBeGreaterThan(52);
  r.command("KeyS");
  r.command("KeyG");
  fly(r, 0.8);
  expect(r.gear).toBeCloseTo(0.75);
  expect(r.y).toBeGreaterThan(5);
  r.command("KeyG");
  fly(r, 5);
  expect(r.act).toBe(0);
  expect(r.action).toBe("Gear up");
  r.command("KeyG");
  fly(r, 3.3);
  expect(r.act).toBe(1);
  r.command("KeyT");
  expect(r.smoke).toBeTrue();
});
test("manual bank and climb enter the inverted hold and recover without assists", () => {
  const r = new Routine();
  r.begin(1, true);
  r.keys.add("KeyD");
  fly(r, 2.55);
  r.keys.clear();
  expect(r.awards.has("Cloud roll")).toBeTrue();
  r.begin(3, true);
  r.keys.add("KeyS");
  r.keys.add("KeyA");
  fly(r, 1.28);
  r.keys.clear();
  fly(r, 0.45);
  expect(r.phase).toBe(1);
  expect(Math.abs(angle(r.bank))).toBeGreaterThan(170);
  r.keys.add("KeyD");
  fly(r, 1.28);
  expect(r.phase).toBe(2);
  expect(r.score).toBe(200);
});
test("manual input breaks line assist, a water contact ends the run and retry restores the checkpoint", () => {
  const r = new Routine();
  r.begin(1, true);
  r.command("Space");
  fly(r, 5.25);
  const prior = r.score;
  r.command("Space");
  fly(r, 4.4);
  expect(r.gatesHit).toBe(1);
  r.stick.pitch = -1;
  fly(r, 2);
  expect(r.assist).toBeFalse();
  expect(r.reason).toBe("Touched the water");
  expect(r.state).toBe("missed");
  r.command("KeyR");
  expect(r.state).toBe("flying");
  expect(r.score).toBe(prior);
  expect(r.stick.pitch).toBe(0);
  r.z = 672;
  r.gate = 4;
  r.y = 45;
  fly(r, 0.1);
  expect(r.reason).toBe("Missed the arch");
});
test("swept contacts detect the coastal meshes and leave the assisted path clear", () => {
  const r = new Routine(),
    scene = new T.Scene(),
    q = new T.Quaternion();
  const coast = course(scene);
  r.begin(2, true);
  r.command("Space");
  while (r.act === 2 && r.state === "flying" && r.time < 35) {
    fly(r, 1 / 30);
    q.setFromEuler(
      new T.Euler(
        -T.MathUtils.degToRad(r.pitch),
        T.MathUtils.degToRad(r.heading),
        T.MathUtils.degToRad(r.bank),
        "YXZ",
      ),
    );
    coast.draw(r, q, 0);
  }
  expect(r.act).toBe(3);
  expect(r.score).toBe(900);
  r.begin(2, true);
  r.x = -63;
  for (r.z = -240; r.z < -170; r.z += 5) coast.draw(r, q, 0);
  expect(r.reason).toBe("Clipped the rocks");
  coast.dispose();
});
test("drone passes wait for the pilot, freeze on pause and count each group once", () => {
  const events: AirshowCue[] = [];
  const r = new Routine((c) => events.push(c));
  r.begin(4, true);
  fly(r, 8);
  expect(r.hits).toBe(0);
  r.command("KeyL");
  fly(r, 1.4);
  const t = r.passTime;
  r.keys.add("KeyS");
  r.pause();
  fly(r, 20);
  expect(r.passTime).toBe(t);
  expect(r.keys.size).toBe(0);
  r.resume();
  fly(r, 1.35);
  expect(r.hits).toBeGreaterThan(0);
  expect(r.hits).toBeLessThan(8);
  fly(r, 9);
  expect(r.hits).toBe(8);
  expect(r.wave).toBe(1);
  expect(r.passTime).toBeNull();
  r.command("KeyV");
  r.command("KeyV");
  fly(r, 15);
  expect(r.wave).toBe(4);
  expect(r.hits).toBe(32);
  expect(events.filter((x) => x === "impact")).toHaveLength(4);
  expect(events.filter((x) => x === "pass")).toHaveLength(4);
  r.retry();
  expect(r.hits).toBe(0);
  expect(r.score).toBe(0);
});
test("follow cuts and cockpit horizon hand back to the player", () => {
  const r = new Routine(),
    plane = new T.Group(),
    camera = new T.PerspectiveCamera(),
    look = new T.Vector3();
  r.begin(4, true);
  r.command("KeyC");
  r.command("KeyL");
  fly(r, 1.5);
  expect(frame(r, camera, look, plane).hide).toBeTrue();
  fly(r, 3.1);
  plane.rotateZ(Math.PI);
  const view = frame(r, camera, look, plane);
  expect(view.cockpit).toBeTrue();
  expect(view.hide).toBeFalse();
  expect(camera.up.y).toBeCloseTo(-1);
  expect(look.z).toBeGreaterThan(camera.position.z);
  const horizon = look.y;
  r.command("KeyZ");
  frame(r, camera, look, plane);
  expect(look.y).toBeGreaterThan(horizon);
  r.command("KeyC");
  expect(r.instruments).toBeFalse();
});
test("film markers and both runtime sky probes are valid", async () => {
  expect(runningTime).toBe(100);
  expect(edit(21.5).scene?.name).toBe("Cloud break");
  expect(edit(35).scene?.name).toBe("Through the arch");
  expect(edit(95).scene?.name).toBe("Sunburst");
  for (const name of ["day", "dusk"]) {
    const bytes = await Bun.file(
      "public/assets/tern-sky-" + name + ".hdr",
    ).arrayBuffer();
    const m = new HDRLoader().parse(bytes)!;
    const tex = new T.DataTexture(
      m.data,
      m.width,
      m.height,
      T.RGBAFormat,
      T.HalfFloatType,
    );
    expect(m.width).toBe(768);
    expect(m.height).toBe(384);
    const env = environment(tex);
    expect(env.light).toBeGreaterThan(0);
    expect(Number.isFinite(env.light)).toBeTrue();
    tex.dispose();
  }
});
