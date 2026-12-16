import { expect, test } from "bun:test";
import { Group, Mesh, PerspectiveCamera, Vector3 } from "three";
import { tomcatDetails } from "../src/aircraft/tomcat/tomcat-details";
import {
  combatAircraft,
  supportsCombat,
} from "../src/aircraft/weapons/combat-loadouts";
import { validateLoadout } from "../src/flight/combat/loadout";
import { CombatSimulation } from "../src/flight/combat/simulation";
import { captureCombat, ReplayCombat } from "../src/flight/combat/tape";
import { CombatVisuals } from "../src/flight/combat/visuals";
import { faces, Tree } from "../scripts/fit/geometry";

function fixture() {
  const root = new Group();
  const details = tomcatDetails();
  root.add(details);
  root.position.set(137, 85, -244);
  root.rotation.set(0.17, -1.22, 0.48);
  const config = combatAircraft("tomcat", root)!;
  return { root, details, config };
}

test("the Tomcat range uses the six game models, independent of aircraft pose", () => {
  expect(supportsCombat("tomcat")).toBe(true);
  expect(supportsCombat("heron")).toBe(false);
  expect(combatAircraft("tomcat", new Group())).toBeNull();
  const { root, config, details } = fixture();
  expect(config.gun).not.toBeNull();
  expect(validateLoadout(config.hardpoints, config.loadout)).toEqual([]);
  expect(config.hardpoints).toHaveLength(6);
  for (const point of config.hardpoints) {
    const model = details.getObjectByName(point.id)!;
    expect(model.userData.weaponStore).toBe(true);
    expect(
      model.position.distanceTo(new Vector3(...point.position)),
    ).toBeLessThan(1e-6);
  }
  details.remove(details.getObjectByName(config.hardpoints[0].id)!);
  expect(combatAircraft("tomcat", root)).toBeNull();
});

test("Tomcat sandbox and replay each display one copy and restore the menu artwork", () => {
  const { root, config, details } = fixture();
  const sim = new CombatSimulation(config.hardpoints, config.loadout, []);
  const art = details.children.filter((m) => m.userData.weaponStore);
  const visible = (v: CombatVisuals) =>
    v.mounted.children.filter((node) => node.visible);
  expect(sim.ammunition("rocket")).toBe(8);
  expect(sim.ammunition("missile")).toBe(4);
  const live = new CombatVisuals(sim, root);
  live.update(0, []);
  expect(visible(live)).toHaveLength(6);
  expect(art.every((m) => !m.visible)).toBe(true);
  const first = sim.stations.find((s) => s.store === "air-to-air")!;
  const original = details.getObjectByName(first.hardpoint.id) as Mesh;
  const copy = live.mounted.getObjectByName(
    "Combat_store_" + first.hardpoint.id,
  )!;
  expect((copy.children[0] as Mesh).geometry).toBe(original.geometry);
  let disposed = false;
  original.geometry.addEventListener("dispose", () => {
    disposed = true;
  });
  const frames = [{ t: 0, combat: captureCombat(sim, []) }];
  first.remaining = 0;
  live.update(0, []);
  expect(copy.visible).toBe(false);
  expect(visible(live)).toHaveLength(5);
  frames.push({ t: 1, combat: captureCombat(sim, []) });
  const saved = JSON.parse(JSON.stringify(frames));
  const replay = new ReplayCombat(
    "tomcat",
    root,
    () => 0,
    () => false,
  );
  live.show(false);
  replay.visuals.show(true);
  for (const [time, count] of [
    [0, 6],
    [1, 5],
    [0, 6],
  ]) {
    replay.pose(saved, time, 800);
    expect(visible(replay.visuals)).toHaveLength(count);
    expect(art.every((m) => !m.visible)).toBe(true);
  }
  replay.dispose();
  live.show(true);
  expect(copy.visible).toBe(false);
  sim.rearm();
  live.update(0, []);
  expect(copy.visible).toBe(true);
  live.dispose();
  expect(disposed).toBe(false);
  expect(art.every((m) => m.visible)).toBe(true);
  expect(root.children).toEqual([details]);
});

test("Tomcat pods stay connected and restore their individual fills on replay seek and rearm", () => {
  const { root, config, details } = fixture();
  const sim = new CombatSimulation(config.hardpoints, config.loadout, []);
  const art = new CombatVisuals(sim, root);
  art.update(0, []);
  root.updateMatrixWorld(true);
  const fairing = new Tree(
    faces(details.getObjectByName("Tomcat fairings")!).faces,
  );
  const pods = art.mounted.getObjectsByProperty(
    "name",
    "Tomcat rocket pod",
  ) as Mesh[];
  expect(pods).toHaveLength(2);
  expect(pods[0].geometry).toBe(pods[1].geometry);
  for (const pod of pods)
    expect(faces(pod).faces.some((f) => fairing.crossing(f))).toBe(true);
  const counts = (v: CombatVisuals) =>
    v.mounted
      .getObjectsByProperty("name", "Tomcat rocket pod")
      .map(
        (m) =>
          m.parent!.children.filter((n) => n.name === "Pod fill" && n.visible)
            .length,
      );
  const stations = sim.stations.filter((s) => s.store === "rocket");
  const frames = [{ t: 0, combat: captureCombat(sim, []) }];
  expect(counts(art)).toEqual([4, 4]);
  stations[0].remaining = 0;
  stations[1].remaining = 2;
  art.update(0, []);
  expect(counts(art)).toEqual([0, 2]);
  expect(pods.every((p) => p.parent!.parent!.visible)).toBe(true);
  frames.push({ t: 1, combat: captureCombat(sim, []) });
  const replay = new ReplayCombat(
    "tomcat",
    root,
    () => 0,
    () => false,
  );
  replay.pose(frames, 1, 800);
  expect(counts(replay.visuals)).toEqual([0, 2]);
  replay.pose(frames, 0, 800);
  expect(counts(replay.visuals)).toEqual([4, 4]);
  expect(counts(art)).toEqual([0, 2]);
  replay.dispose();
  sim.rearm();
  art.update(0, []);
  expect(counts(art)).toEqual([4, 4]);
  art.dispose();
  expect(
    details
      .getObjectsByProperty("name", "Tomcat rocket pod")
      .every((m) => !m.parent!.visible),
  ).toBe(true);
});

test("recorded Tomcat flashes follow the display, clear on rewind and stay absent in old recordings", () => {
  const { root, config } = fixture();
  const anchor = new Group();
  anchor.name = "TomcatCannon";
  anchor.position.set(0.1, 0.2, 0.3);
  root.add(anchor);
  const camera = new PerspectiveCamera();
  const sim = new CombatSimulation(config.hardpoints, config.loadout, []);
  const idle = captureCombat(sim, []);
  const frames = [
    { t: 0, combat: idle },
    { t: 0.1, combat: { ...idle, flash: 2 } },
    { t: 0.2, combat: { ...idle, flash: 3 } },
    { t: 0.3, combat: idle },
  ];
  const replay = new ReplayCombat(
    "tomcat",
    root,
    () => 0,
    () => false,
  );
  const show = (time: number) => replay.pose(frames, time, 800, false, camera);
  const flash = () =>
    replay.visuals.group.getObjectByName("Cannon_muzzle_flash");
  show(0);
  expect(flash()).toBeUndefined();
  show(0.1);
  expect(flash()?.visible).toBe(true);
  expect(
    flash()!.position.distanceTo(anchor.getWorldPosition(new Vector3())),
  ).toBeLessThan(1e-6);
  show(0.19);
  expect(flash()?.visible).toBe(true);
  show(0.3);
  expect(flash()?.visible).toBe(false);
  show(0.1);
  expect(flash()?.visible).toBe(true);
  show(0);
  expect(flash()?.visible).toBe(false);
  replay.dispose();
});
