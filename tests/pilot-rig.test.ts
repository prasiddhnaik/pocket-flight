import { expect, test } from "bun:test";
import * as T from "three";
import { bodies, checkPilotRig } from "../scripts/check-pilot-rig";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { averageBuild, builds, defaultOutfit, defaultWoman, gear, hiddenParts, parseOutfit, presetOutfit, presets, seated, setOutfit, shape, wardrobe, wears, wornOf } from "../src/aircraft/pilot-outfit";
import rig from "../src/aircraft/pilot-rig.json";
import { holds, joints, PilotSkeleton, poseMorphs, poses, shapes, standing } from "../src/aircraft/pilot-skeleton";
import { TernCrew } from "../src/aircraft/tern/crew";

const asset = (path: string) => loadGeometryOnly(new URL(`../public/assets/${path}`, import.meta.url));
async function figure() {
  const { scene } = await asset("pilot/fighter-pilot.glb");
  scene.updateMatrixWorld(true);
  return { scene, skeleton: new PilotSkeleton(scene) };
}
const degrees = T.MathUtils.radToDeg;

for (const [name, body] of Object.entries(bodies)) {
  test(`${name} stays in one piece in every named and strained pose`, async () => {
    expect((await checkPilotRig(undefined, body)).problems).toEqual([]);
  });
}

test("the fitted suit follows each side independently without moving the head, wrists or other side", async () => {
  const { scene, skeleton } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const weights = mesh.morphTargetInfluences!, index = mesh.morphTargetDictionary!, g = mesh.geometry;
  shape(mesh, bodies.valkyrie);
  const anchors = () => ["head", "hand_L", "hand_R", "hips"].map((id) => skeleton.position(skeleton.bone(id)));
  const rest = anchors();
  for (const key of poseMorphs) {
    skeleton.pose({ flex: { [key]: 2 } });
    expect(weights[index[key]]).toBe(1);
    expect(anchors()).toEqual(rest);
    const delta = g.morphAttributes.position[index[key]], sign = key.endsWith("_R") ? 1 : -1;
    const raised = new Set<string>();
    for (let i = 0; i < delta.count; i++) {
      if (delta.getY(i) < 0.008) continue;
      expect(g.getAttribute("position").getX(i) * sign).toBeGreaterThan(0);
      raised.add(rig.parts[g.getAttribute("_part").getX(i)]);
    }
    const parts = key.startsWith("bust") ? ["torso", "vest", "vestZip", "harness"] : ["legs", "harness"];
    for (const part of parts) expect(raised.has(part), key + " " + part).toBe(true);
  }
  skeleton.pose("wave");
  expect(weights[index.bustLift_R]).toBeGreaterThan(0.2);
  expect(weights[index.bustLift_L]).toBe(0);
  skeleton.pose({ joints: { thigh_L: { bend: 90 } } });
  expect(weights[index.seatLift_L]).toBeLessThan(-0.5);
  skeleton.reset();
  for (const key of poseMorphs) expect(weights[index[key]]).toBe(0);
  expect(weights[index.valkyrie]).toBe(1);
  shape(mesh, bodies.man);
  skeleton.pose("wave");
  for (const key of poseMorphs) expect(weights[index[key]]).toBe(0);
});

test("each digit curls and spreads on its own, with every joint weighted to the glove", async () => {
  const { scene, skeleton } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  shape(mesh, bodies.valkyrie);
  const g = mesh.geometry, weighted = new Set<string>();
  for (let i = 0; i < g.getAttribute("position").count; i++) {
    if (rig.parts[g.getAttribute("_part").getX(i)] !== "gloves") continue;
    for (let k = 0; k < 4; k++) if (g.getAttribute("skinWeight").getComponent(i, k) > 0.05)
      weighted.add(mesh.skeleton.bones[g.getAttribute("skinIndex").getComponent(i, k)].name);
  }
  for (const side of ["L", "R"] as const) for (const finger of Object.keys(rig.fingers)) {
    const tip = skeleton.bone(`${finger}3_${side}`), wrist = skeleton.bone(`hand_${side}`);
    const before = skeleton.position(tip), anchor = skeleton.position(wrist);
    skeleton.pose({ hands: { [side]: { spread: { [finger]: 15 } } } });
    expect(skeleton.position(tip).distanceTo(before)).toBeGreaterThan(0.002);
    skeleton.reset();
    const joints = [1, 2, 3].map((i) => skeleton.bone(`${finger}${i}_${side}`));
    const rest = joints.map((bone) => bone.quaternion.clone());
    skeleton.pose({ hands: { [side]: { [finger]: [12, 24, 36] } } });
    joints.forEach((bone, i) => {
      expect(weighted.has(bone.name), bone.name).toBe(true);
      expect(degrees(rest[i].angleTo(bone.quaternion))).toBeCloseTo((i + 1) * 12, 3);
    });
    expect(skeleton.position(wrist)).toEqual(anchor);
    skeleton.reset();
  }
});

test("an elbow folds about its own hinge wherever the wrist is sent", async () => {
  const { skeleton } = await figure();
  for (const side of ["L", "R"] as const) {
    const out = side === "R" ? 1 : -1;
    for (const [x, y, z] of [[0.3, 1.6, -0.2], [0.1, 1.2, -0.4], [0.45, 1.75, -0.1], [0.35, 1.1, -0.3], [-0.05, 1.35, -0.35]])
      for (const pole of [[0.6, -0.7, 0.3], [1, -0.3, 0], [0.2, -1, 0.4]]) {
        skeleton.reset();
        const goal = new T.Vector3(x * out, y, z), rest = skeleton.rotation(skeleton.bone(`upperarm_${side}`)), hinge = skeleton.axes(`forearm_${side}`).bend;
        skeleton.reach("arm", side, goal, new T.Vector3(pole[0] * out, pole[1], pole[2]));
        const [shoulder, elbow, wrist] = ["upperarm", "forearm", "hand"].map((n) => skeleton.position(skeleton.bone(`${n}_${side}`)));
        expect(wrist.distanceTo(goal)).toBeLessThan(0.002);
        const bend = elbow.clone().sub(shoulder).cross(wrist.clone().sub(elbow)).normalize();
        hinge.applyQuaternion(skeleton.rotation(skeleton.bone(`upperarm_${side}`)).multiply(rest.invert()));
        expect(degrees(bend.angleTo(hinge)), `${side} ${goal.toArray()}`).toBeLessThan(6);
      }
  }
});

test("a wrist's turn is shared out along the forearm and a joint's bend by its helper", async () => {
  const { skeleton } = await figure();
  const turned = (name: string, pose: () => void) => {
    skeleton.reset();
    const before = skeleton.bone(name).quaternion.clone();
    pose();
    return degrees(before.angleTo(skeleton.bone(name).quaternion));
  };
  const wring = () => skeleton.pose({ joints: { hand_R: { twist: 80 } } });
  expect(turned("foreroll1_R", wring)).toBeGreaterThan(30);
  expect(turned("foreroll1_R", wring)).toBeLessThan(50);
  expect(turned("foreroll2_R", wring)).toBeGreaterThan(65);
  expect(turned("elbow_L", () => skeleton.pose({ joints: { forearm_L: { bend: 120 } } }))).toBeCloseTo(60, 0);
  expect(turned("shoulder_L", () => skeleton.pose({ joints: { clavicle_L: {}, upperarm_L: { spread: 80 } } }))).toBeCloseTo(40, 0);
});

test("joints stop at their limits and both sides mirror", async () => {
  const { skeleton } = await figure();
  const wrist = (side: "L" | "R", bend: number) => {
    skeleton.pose({ joints: { [`forearm_${side}`]: { bend } } });
    return skeleton.position(skeleton.bone(`hand_${side}`));
  };
  expect(wrist("R", 400).distanceTo(wrist("R", joints.forearm_R.limits.bend[1]))).toBeLessThan(1e-6);
  const left = wrist("L", 90), right = wrist("R", 90);
  expect(left.multiply(new T.Vector3(-1, 1, 1)).distanceTo(right)).toBeLessThan(0.003);
});

test("damaged saved outfits fall back piece by piece", () => {
  for (const bad of [null, 7, "x", [], {}]) expect(parseOutfit(bad)).toEqual(defaultOutfit);
  const outfit = parseOutfit({ pattern: "tiger", camo: ["#112233", "red"], scale: 99, tints: { helmet: "camo", mask: 4 }, gear: { mask: false, vest: "no" }, callsign: "ma<ver>ick to the moon" });
  expect(outfit.pattern).toBe("tiger");
  // Outfits saved before there was a choice of figure.
  expect(outfit.figure).toBe("man");
  expect(outfit.build).toEqual(averageBuild);
  expect(parseOutfit({ figure: "woman", build: { bust: 9, hips: "wide" } })).toEqual({ ...defaultOutfit, figure: "woman", build: { ...averageBuild, bust: 1 } });
  expect(outfit.camo).toEqual(["#112233", defaultOutfit.camo[1], defaultOutfit.camo[2], defaultOutfit.camo[3]]);
  expect(outfit.scale).toBe(2);
  expect(outfit.tints.helmet).toBe("camo");
  expect(outfit.tints.mask).toBe(defaultOutfit.tints.mask);
  expect(outfit.gear).toEqual({ ...defaultOutfit.gear, mask: false });
  expect(outfit.callsign).toBe("MAVERICK T");
  // Outfits saved before the helmet could be painted keep the helmet they had.
  expect(outfit.helmet).toEqual(defaultOutfit.helmet);
  expect(parseOutfit({ helmet: { finish: "matte", design: "flames", colors: ["#ABCDEF", 3], trim: "black", emblem: "skull" } }).helmet)
    .toEqual({ ...defaultOutfit.helmet, finish: "matte", design: "flames", colors: ["#ABCDEF", defaultOutfit.helmet.colors[1]] });
  for (const { outfit: preset } of presets) expect(parseOutfit(JSON.parse(JSON.stringify(preset)))).toEqual(preset);
});

test("Valkyrie keeps its fitted cut when saved and seated, and only applies it to the woman", async () => {
  const pilot = presetOutfit(presets.find(({ name }) => name === "Valkyrie")!, { ...defaultOutfit, callsign: "ECHO" });
  expect(pilot).toEqual({ ...defaultWoman, callsign: "ECHO" });
  expect(pilot.build).toMatchObject({ bust: 0.95, waist: -0.8, hips: 0.65, seat: 0.95, legs: 0.7 });
  expect(pilot.figure).toBe("woman");
  expect(pilot.gear.vest).toBe(true);
  expect(pilot.gear.harness).toBe(true);
  expect(pilot.gear.collar).toBe(false);
  expect(pilot.build.bust).toBeGreaterThan(0);
  expect(pilot.build.seat).toBeGreaterThan(0);
  const saved = parseOutfit(JSON.parse(JSON.stringify(pilot)));
  expect(saved.tailored).toBe(true);
  const { scene } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const cut = body.morphTargetDictionary!.valkyrie;
  shape(body, seated(saved));
  expect(body.morphTargetInfluences![cut]).toBe(1);
  shape(body, { ...saved, figure: "man" });
  expect(body.morphTargetInfluences![cut]).toBe(0);
  for (const preset of presets) {
    const next = presetOutfit(preset, saved);
    expect(next).toMatchObject({ figure: "woman", build: pilot.build, callsign: "ECHO" });
    expect(next.tailored).toBe(preset.name === "Valkyrie");
    expect(next.gear.harness).toBe(true);
  }
});

test("the harness defaults on, respects saved choices and tightens when the vest comes off", async () => {
  expect(parseOutfit({ figure: "woman" }).gear.harness).toBe(true);
  const suit = parseOutfit({ ...defaultWoman, gear: { vest: false, harness: true } });
  const removed = parseOutfit({ ...suit, gear: { vest: false, harness: false } });
  expect(removed.gear.harness).toBe(false);
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const fit = mesh.morphTargetDictionary!.harnessWithoutVest;
  const delta = mesh.geometry.morphAttributes.position[fit], parts = mesh.geometry.getAttribute("_part");
  let takeUp = 0;
  for (let i = 0; i < delta.count; i++) {
    const distance = Math.hypot(delta.getX(i), delta.getY(i), delta.getZ(i));
    if (!distance) continue;
    expect(rig.parts[parts.getX(i)]).toBe("harness");
    takeUp = Math.max(takeUp, distance);
  }
  expect(takeUp).toBeGreaterThan(0.02);
  for (const [body, expected] of [[suit, 1], [seated(suit), 1], [removed, 0], [defaultWoman, 0], [{ ...suit, figure: "man" }, 0]] as const) {
    shape(mesh, body);
    expect(mesh.morphTargetInfluences![fit]).toBe(expected);
  }
});

test("Valkyrie's thigh straps and seat loop stay within 26 mm of the flight suit", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  shape(mesh, defaultWoman);
  const parts = mesh.geometry.getAttribute("_part"), index = mesh.geometry.index!.array;
  const points = Array.from({ length: parts.count }, (_, i) => mesh.getVertexPosition(i, new T.Vector3()));
  const legs: T.Triangle[] = [], nearest = new T.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    if (rig.parts[parts.getX(index[i])] !== "legs") continue;
    const a = points[index[i]], b = points[index[i + 1]], c = points[index[i + 2]];
    if (Math.max(a.y, b.y, c.y) > 0.77 && Math.min(a.y, b.y, c.y) < 0.93) legs.push(new T.Triangle(a, b, c));
  }
  const straps = points.filter((p, i) => rig.parts[parts.getX(i)] === "harness" && p.y > 0.8 && p.y < 0.9);
  for (const side of [-1, 1]) {
    const band = straps.filter((p) => p.z * side > 0);
    expect(band.length).toBeGreaterThan(0);
    for (const p of band) expect(legs.some((face) => face.closestPointToPoint(p, nearest).distanceTo(p) < 0.026)).toBe(true);
  }
});

test("Valkyrie's clasp and rear webbing stay close to the suit through a turn", async () => {
  const { scene, skeleton } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  shape(mesh, bodies.valkyrie);
  const parts = mesh.geometry.getAttribute("_part"), p = new T.Vector3();
  for (const lift of [-0.9, 0, 0.9]) {
    skeleton.flex({ bustLift_L: lift, bustLift_R: -lift, seatLift_L: -lift, seatLift_R: lift });
    // Compare the outermost surfaces in the clasp and rear strap bands, in metres.
    let clasp = 0, zip = 0, strap = 0, seat = 0;
    for (let i = 0; i < parts.count; i++) {
      const part = rig.parts[parts.getX(i)];
      if (part !== "harness" && part !== "vestZip" && part !== "legs") continue;
      mesh.getVertexPosition(i, p);
      const x = Math.abs(p.x);
      if (x < 0.023 && p.y >= 1.29 && p.y < 1.34) {
        if (part === "harness") clasp = Math.max(clasp, -p.z);
        if (part === "vestZip") zip = Math.max(zip, -p.z);
      }
      if (x > 0.068 && x < 0.134 && p.y > 0.86 && p.y < 0.936) {
        if (part === "harness") strap = Math.max(strap, p.z);
        if (part === "legs") seat = Math.max(seat, p.z);
      }
    }
    for (const gap of [clasp - zip, strap - seat]) {
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(0.02);
    }
  }
});

test("each piece of gear comes off on its own, and what hangs on the vest goes with it", async () => {
  const { scene } = await figure();
  const whole = (scene.getObjectByName("Pilot_body") as T.SkinnedMesh).geometry, all = parseOutfit({ gear: Object.fromEntries(gear.map((g) => [g.id, true])) });
  const drawn = (geometry: T.BufferGeometry) => {
    const parts = geometry.getAttribute("_part"), names = new Set<string>();
    for (const i of geometry.index!.array) names.add(rig.parts[Math.round(parts.getX(i))]);
    return names;
  };
  const full = drawn(wornOf(whole, hiddenParts(all)));
  for (const item of gear) {
    const outfit = { ...all, gear: { ...all.gear, [item.id]: false } }, left = drawn(wornOf(whole, hiddenParts(outfit)));
    const gone = gear.filter((g) => g.id === item.id || g.on === item.id);
    expect([...full].filter((name) => !left.has(name)).sort(), item.id).toEqual(gone.flatMap((g) => [...g.parts]).sort());
    for (const g of gone) expect(wears(outfit, g.id)).toBe(false);
  }
});

test("the dressed pilot fits the Tern's own skeleton", async () => {
  const [{ scene: tern }, { scene: pilot }] = await Promise.all([asset("tern-27.glb"), asset("pilot/fighter-pilot.glb")]);
  const own: T.Object3D[] = [];
  tern.traverse((node) => { if (node instanceof T.SkinnedMesh && node.skeleton.bones.some((b) => /^Crew[_ ]/.test(b.name))) own.push(node); });
  expect(own.length).toBeGreaterThan(0);
  tern.updateMatrixWorld(true);
  const span = (meshes: T.Object3D[]) => {
    const box = new T.Box3();
    for (const mesh of meshes) if (mesh instanceof T.SkinnedMesh) {
      mesh.skeleton.update();
      for (const i of new Set(mesh.geometry.index!.array)) box.expandByPoint(mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
    }
    return box;
  };
  const before = span(own), crew = new TernCrew(tern, own);
  crew.seat(pilot);
  tern.updateMatrixWorld(true);
  const dressed: T.Object3D[] = [];
  tern.traverse((node) => { if (node instanceof T.SkinnedMesh && /^Pilot_/.test(node.name) && !own.includes(node)) dressed.push(node); });
  expect(dressed.length).toBe(3);
  const after = span(dressed);
  // The same figure in the same seat: goggles, holster and the rest add a little.
  expect(after.min.distanceTo(before.min)).toBeLessThan(0.12);
  expect(after.max.distanceTo(before.max)).toBeLessThan(0.12);
  crew.dispose();
  expect(dressed.every((node) => { let top: T.Object3D = node; while (top.parent) top = top.parent; return top !== tern; })).toBe(true);
});

test("the rig guide lists every joint with its real limits, and every shape, pose and piece of gear", async () => {
  const guide = await Bun.file(new URL("../docs/aircraft/PILOT_RIG.md", import.meta.url)).text();
  for (const [name, { limits }] of Object.entries(joints)) {
    const row = guide.split("\n").find((line) => line.startsWith(`| \`${name.replace(/_[LR]$/, "")}\` |`)) ?? "";
    const cells = row.split("|").map((cell) => cell.trim()), range = (r?: readonly number[]) => (r ? `${r[0]} to ${r[1]}` : "");
    expect([cells[3], cells[5], cells[7]], name).toEqual([range(limits.bend), range(limits.spread), range(limits.twist)]);
  }
  for (const name of [...Object.keys(poses), ...Object.keys(shapes), ...Object.keys(holds), ...gear.map((item) => item.id)]) expect(guide).toContain(`\`${name}\``);
});

test("a raised arm lifts its shoulder but still points where it was told", async () => {
  const { skeleton } = await figure();
  const arm = (clavicle: boolean, spread: number) => {
    skeleton.pose({ joints: { ...(clavicle ? { clavicle_R: {} } : {}), upperarm_R: { spread } } });
    const [shoulder, elbow] = ["upperarm_R", "forearm_R"].map((name) => skeleton.position(skeleton.bone(name)));
    return { shoulder, along: elbow.sub(shoulder).normalize() };
  };
  const [still, lifted] = [arm(true, 100), arm(false, 100)];
  expect(lifted.shoulder.y - still.shoulder.y).toBeGreaterThan(0.03);
  expect(degrees(lifted.along.angleTo(still.along))).toBeLessThan(0.5);
  expect(arm(false, -30).shoulder.distanceTo(arm(true, -30).shoulder)).toBeLessThan(1e-6);
});

test("the black mannequin face follows the head and only the woman target changes its profile", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const g = mesh.geometry, parts = g.getAttribute("_part"), rest = g.getAttribute("position");
  const deltas = g.morphAttributes.position, woman = mesh.morphTargetDictionary!.woman;
  let cheeks = 0, lips = 0, other = 0;
  for (let i = 0; i < parts.count; i++) {
    if (rig.parts[parts.getX(i)] !== "head") continue;
    const x = Math.abs(rest.getX(i)), y = rest.getY(i);
    if (rest.getZ(i) > -0.06) continue;
    if (x > 0.035 && Math.abs(y - 1.6) < 0.015 && Math.abs(deltas[woman].getX(i)) > 0.002) cheeks++;
    if (x < 0.016 && Math.abs(y - 1.612) < 0.008 && Math.abs(deltas[woman].getZ(i)) > 0.002) lips++;
    if (deltas.some((d, j) => j !== woman && (d.getX(i) || d.getY(i) || d.getZ(i)))) other++;
    expect(mesh.skeleton.bones[g.getAttribute("skinIndex").getX(i)].name).toBe("head");
  }
  expect(cheeks).toBeGreaterThan(0);
  expect(lips).toBeGreaterThan(0);
  expect(other).toBe(0);
});

test("the woman has her own figure under any gear, smaller hands and boots, and the same helmet and mask", async () => {
  const { scene } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh, wear = wardrobe(scene);
  /** Width and depth of the suit across a height, sleeves left out, and every point of some parts. */
  const measure = () => {
    const parts = body.geometry.getAttribute("_part"), kept: number[][] = [], size = (part: string) => {
      const points = [...new Set(body.geometry.index!.array)].filter((i) => rig.parts[Math.round(parts.getX(i))] === part).map((i) => body.getVertexPosition(i, new T.Vector3())).filter((p) => p.x > 0);
      const box = new T.Box3().setFromPoints(points), middle = points.reduce((sum, p) => sum.add(p), new T.Vector3()).divideScalar(points.length);
      return { ...box.getSize(new T.Vector3()), floor: box.min.y, spread: points.reduce((sum, p) => sum + p.distanceTo(middle), 0) / points.length };
    }, slice = (y: number) => {
      const box = new T.Box3();
      for (const i of new Set(body.geometry.index!.array)) {
        const p = body.getVertexPosition(i, new T.Vector3());
        if (["torso", "legs"].includes(rig.parts[Math.round(parts.getX(i))]) && Math.abs(p.y - y) < 0.02 && Math.abs(p.x) < 0.23) box.expandByPoint(p);
      }
      return { ...box.getSize(new T.Vector3()), front: -box.min.z };
    };
    for (const i of new Set(body.geometry.index!.array)) if (["helmet", "mask"].includes(rig.parts[Math.round(parts.getX(i))])) kept.push(body.getVertexPosition(i, new T.Vector3()).toArray());
    return { bust: slice(1.3), waist: slice(1.15), hips: slice(0.93), hand: size("gloves"), boot: size("boots"), kept };
  };
  try {
    const gearless = { ...defaultOutfit, gear: { ...defaultOutfit.gear, vest: false, harness: false, collar: false } };
    setOutfit(gearless);
    wear();
    const man = measure();
    setOutfit({ ...gearless, figure: "woman" });
    wear();
    const woman = measure();
    expect(woman.kept).toEqual(man.kept);
    expect(woman.hand.spread / man.hand.spread).toBeLessThan(0.97);
    expect(woman.boot.x / man.boot.x).toBeLessThan(0.92);
    expect(woman.boot.z / man.boot.z).toBeLessThan(0.95);
    expect(woman.boot.floor).toBeCloseTo(man.boot.floor, 5);
    expect(woman.bust.front - man.bust.front).toBeGreaterThan(0.02);
    expect(woman.waist.x / man.waist.x).toBeLessThan(0.95);
    expect(woman.hips.x / man.hips.x).toBeGreaterThan(1.05);
    setOutfit({ ...gearless, figure: "woman", build: { ...averageBuild, bust: 1, hips: -1 } });
    wear();
    const other = measure();
    expect(other.bust.front - woman.bust.front).toBeGreaterThan(0.02);
    expect(other.hips.x).toBeLessThan(woman.hips.x - 0.01);
    // Each size moves something on both figures, but the bust is hers alone.
    for (const who of ["man", "woman"] as const) for (const { id } of builds) {
      const spots = () => { wear(); return Array.from({ length: body.geometry.getAttribute("position").count }, (_, i) => body.getVertexPosition(i, new T.Vector3())); };
      setOutfit({ ...gearless, figure: who });
      const before = spots();
      setOutfit({ ...gearless, figure: who, build: { ...averageBuild, [id]: 1 } });
      const moved = Math.max(...spots().map((p, i) => p.distanceTo(before[i])));
      if (who === "man" && id === "bust") expect(moved).toBe(0);
      else expect(moved, `${who} ${id}`).toBeWithin(0.004, 0.05);
    }
  } finally {
    setOutfit(null);
  }
});

test("her salute reaches the helmet rim and her thumbs-up clears the fist", async () => {
  const { scene, skeleton } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  shape(mesh, bodies.valkyrie);
  const joint = (name: string) => skeleton.position(skeleton.bone(name + "_R"));
  skeleton.pose(standing("salute", "woman"));
  scene.updateMatrixWorld(true);
  const wrist = joint("hand");
  const forearm = wrist.clone().sub(joint("forearm"));
  expect(degrees(forearm.angleTo(joint("middle3").sub(wrist)))).toBeLessThan(12);
  const parts = mesh.geometry.getAttribute("_part"), glove: T.Vector3[] = [], rim: T.Vector3[] = [];
  for (let i = 0; i < parts.count; i++) {
    const part = rig.parts[parts.getX(i)];
    if (part === "gloves" || part === "helmet" || part === "trim" || part === "visor") {
      const p = mesh.getVertexPosition(i, new T.Vector3());
      if (p.x > 0 && p.y > 1.6) (part === "gloves" ? glove : rim).push(p);
    }
  }
  let gap = Infinity;
  for (const a of glove) for (const b of rim) gap = Math.min(gap, a.distanceTo(b));
  expect(gap).toBeWithin(0.002, 0.012);

  skeleton.pose(standing("thumbsUp", "woman"));
  const tip = joint("thumb3");
  expect(tip.clone().sub(joint("thumb1")).normalize().y).toBeGreaterThan(0.98);
  for (const finger of ["index", "middle", "ring", "little"])
    expect(tip.y - joint(finger + "3").y).toBeGreaterThan(0.025);
});

test("the woman stands her own way, with both boots flat on the floor and clear of each other", async () => {
  const { scene, skeleton } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const parts = body.geometry.getAttribute("_part"), at = body.geometry.getAttribute("position");
  const soles = Array.from({ length: at.count }, (_, i) => i).filter((i) => rig.parts[Math.round(parts.getX(i))] === "boots" && at.getY(i) < 0.006);
  for (const pose of ["stand", "salute", "thumbsUp", "wave"] as const) {
    expect(standing(pose, "man")).toBe(poses[pose]);
    skeleton.pose(standing(pose, "woman"));
    scene.updateMatrixWorld(true);
    for (const i of soles) expect(Math.abs(body.getVertexPosition(i, new T.Vector3()).y), pose).toBeLessThan(0.014);
    // Compared in 2 cm squares, seen from the side: the left boot's inner face against the right's.
    const inner = { L: new Map<string, number>(), R: new Map<string, number>() };
    for (let i = 0; i < at.count; i++) if (rig.parts[Math.round(parts.getX(i))] === "boots") {
      const p = body.getVertexPosition(i, new T.Vector3()), side = at.getX(i) > 0 ? "R" : "L", spot = `${Math.round(p.y / 0.02)},${Math.round(p.z / 0.02)}`, x = side === "R" ? p.x : -p.x;
      inner[side].set(spot, Math.min(inner[side].get(spot) ?? Infinity, x));
    }
    for (const [spot, x] of inner.R) expect(x + (inner.L.get(spot) ?? Infinity), `${pose} ${spot}`).toBeGreaterThan(0.01);
  }
});
