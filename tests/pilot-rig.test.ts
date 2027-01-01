import { expect, test } from "bun:test";
import * as T from "three";
import { bodies, checkPilotRig, checkRestingHands } from "../scripts/check-pilot-rig";
import { loadGeometryOnly } from "../scripts/geometry-loader";
import { averageBuild, builds, defaultOutfit, defaultWoman, dress, flightSuits, gear, hiddenParts, parseOutfit, presetOutfit, presets, presetsFor, seated, setOutfit, shape, wardrobe, wears, wornOf } from "../src/aircraft/pilot-outfit";
import { fittedLegs, headgear, optic, suits, trim, underCollar, underHarness, underVest, visorHardware } from "../src/aircraft/pilot-suits";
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

test("a hand the locker room rests on the body touches it, and Tactical's lies flat on the harness strap", async () => {
  expect(await checkRestingHands()).toEqual([]);
});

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
    const delta = g.morphAttributes.position![index[key]], sign = key.endsWith("_R") ? 1 : -1;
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

test("both pilots wear the fitted visor, and all suits remember an open one", async () => {
  const { scene } = await figure();
  const visor = (scene.getObjectByName("Pilot_visor") as T.SkinnedMesh).geometry;
  const finish = visor.getAttribute("_optic");
  const fitted = visor.index!.array.slice();
  expect(new Set(fitted.map((i) => finish.getX(i)))).toEqual(new Set([optic.glass, ...visorHardware.map(({ id }) => id)]));
  const visible = (outfit: typeof defaultWoman) => wornOf(visor, hiddenParts(outfit), outfit.suit, outfit.figure).index!.array;
  for (const { outfit } of flightSuits) {
    expect(visible(parseOutfit(outfit))).toEqual(fitted);
    const open = parseOutfit(JSON.parse(JSON.stringify({ ...outfit, helmet: { ...outfit.helmet, open: true } })));
    expect(visible(open)).toHaveLength(0);
    const closed = parseOutfit({ ...open, helmet: { ...open.helmet, open: false } });
    expect(closed.visor).toBe(outfit.visor);
    expect(visible(closed)).toEqual(fitted);
  }
  // These two standard outfits have the same gear bits and no suit ID.
  expect(visible(parseOutfit({ figure: "woman", visor: "gold" }))).toEqual(fitted);
  expect(visible(parseOutfit({ ...defaultOutfit, helmet: { open: true } }))).toEqual(fitted);
  expect(visible(parseOutfit({ figure: "woman", visor: "gold" }))).toEqual(fitted);
});

test("the visor shades both eyes, clears the lips and returns to the original rim over the mask", async () => {
  const { scene } = await figure(), lens = scene.getObjectByName("Pilot_visor") as T.SkinnedMesh;
  dress(lens);
  const whole = lens.geometry;
  const masked = { ...defaultWoman, gear: { ...defaultWoman.gear, mask: true } };
  const covered = (x: number, y: number, z: number, side: number) =>
    new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(side, 0, -1).normalize()).intersectObject(lens).length > 0;
  const bareMan = { ...defaultOutfit, gear: { ...defaultOutfit.gear, mask: false } };
  for (const outfit of [defaultWoman, seated(defaultWoman), masked, seated(masked), bareMan, seated(bareMan), defaultOutfit, defaultWoman]) {
    lens.geometry = wornOf(whole, 0, outfit.suit, outfit.figure);
    shape(lens, outfit);
    if (outfit.gear?.mask) {
      expect(lens.morphTargetInfluences![lens.morphTargetDictionary!.woman]).toBe(0);
      continue;
    }
    // Look out from each lower lid and the corners of the mouth, head-on and at 30 degrees.
    for (const side of [-0.58, 0, 0.58]) for (const sign of [-1, 1]) {
      expect(covered(0.031 * sign, rig.eye[1] - 0.004, -0.079, side)).toBe(true);
      expect(covered(0.022 * sign, 1.612, -0.09, side)).toBe(false);
    }
  }
});

test("the fitted visor has a closed edge and paintable faces, all rigid on the head", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_visor") as T.SkinnedMesh;
  const g = wornOf(mesh.geometry, 0, defaultWoman.suit, "woman");
  const { position, skinIndex, skinWeight, uv } = g.attributes, index = g.index!.array;
  const head = mesh.skeleton.bones.findIndex((bone) => bone.name === "head");
  // Coatings and UV seams have different vertex IDs at the same physical point.
  const vertices = new Map<string, number>(), edges = new Set<number>();
  const welded = new Map<number, number>();
  for (const i of new Set(index)) {
    if (skinIndex.getX(i) !== head || skinWeight.getX(i) !== 1) throw new Error("Detached visor fitting");
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((x) => Math.round(x * 1e6)).join("/");
    if (!vertices.has(key)) vertices.set(key, vertices.size);
    welded.set(i, vertices.get(key)!);
  }
  let smallest = Infinity;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const area = (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a))
      - (uv.getY(b) - uv.getY(a)) * (uv.getX(c) - uv.getX(a));
    smallest = Math.min(smallest, Math.abs(area));
    for (let k = 0; k < 3; k++) {
      const start = welded.get(index[i + k])!, end = welded.get(index[i + (k + 1) % 3])!;
      edges.add(start * vertices.size + end);
    }
  }
  expect(smallest).toBeGreaterThan(0);
  expect(edges.size).toBe(index.length);
  for (const edge of edges) {
    const a = Math.floor(edge / vertices.size), b = edge % vertices.size;
    if (!edges.has(b * vertices.size + a)) throw new Error("Open visor seam");
  }
});

test("the liner stays with her head and the shell fittings with both, including with an open visor and no suit preset", async () => {
  const { scene } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const g = body.geometry, { _kit, _part, skinIndex, skinWeight } = g.attributes;
  const liner = (i: number) => rig.parts[_part.getX(i)] === "tailoring" && _kit.getX(i) === 0;
  const fitting = (i: number) => _kit.getX(i) === headgear;
  const vertices = new Set(g.index!.array.filter(liner)), fittings = new Set(g.index!.array.filter(fitting));
  expect(vertices.size).toBeGreaterThan(0);
  expect(fittings.size).toBeGreaterThan(0);
  for (const i of [...vertices, ...fittings]) {
    if (body.skeleton.bones[skinIndex.getX(i)].name !== "head" || skinWeight.getX(i) !== 1)
      throw new Error("Helmet padding is bound to the suit");
  }
  for (const outfit of [parseOutfit({ figure: "woman" }), defaultOutfit, parseOutfit({ figure: "woman", helmet: { open: true } })]) {
    const worn = wornOf(g, hiddenParts(outfit), outfit.suit, outfit.figure);
    expect(new Set(worn.index!.array.filter(liner)).size).toBe(outfit.figure === "woman" ? vertices.size : 0);
    expect(new Set(worn.index!.array.filter(fitting)).size).toBe(fittings.size);
  }
});

test("the visor strap tucks under both keepers without twisting or pulling the rear band into the shell", async () => {
  const { scene } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const g = body.geometry, { _part, position, normal } = g.attributes, index = g.index!.array;
  const facing = new T.Vector3(), shade = new T.Vector3(), face = new T.Triangle();
  for (const outfit of [defaultOutfit, defaultWoman]) {
    shape(body, outfit);
    const sides = new Set<number>();
    for (let i = 0; i < index.length; i += 3) {
      const corners = [index[i], index[i + 1], index[i + 2]];
      if (rig.parts[_part.getX(corners[0])] !== "trim" || corners.some((c) => position.getY(c) < 1.61)) continue;
      const [a, b, c] = corners.map((corner) => body.getVertexPosition(corner, new T.Vector3()));
      face.set(a, b, c).getNormal(facing);
      shade.set(0, 0, 0);
      for (const corner of corners) shade.add(new T.Vector3().fromBufferAttribute(normal, corner));
      if (facing.dot(shade) < 0) throw new Error("Visor strap folded back on itself");
      for (const p of [a, b, c]) {
        // The outer faces of the two retainers are 113 mm from the helmet centre.
        if (Math.abs(p.z - 0.014) < 0.004) {
          expect(Math.abs(p.x + 0.00105)).toBeLessThan(0.113);
          sides.add(Math.sign(p.x));
        }
      }
    }
    expect(sides).toEqual(new Set([-1, 1]));
  }
});

test("Nightflare keeps the bomber and halter independent of lift while the sleeves follow both arms", async () => {
  const outfit = flightSuits.find(({ name }) => name === "Nightflare")!.outfit;
  expect(outfit).toMatchObject({ figure: "woman", suit: "nightflare", visor: "gold", helmet: { design: "twin" } });
  expect(Object.values(outfit.gear).some(Boolean)).toBe(false);
  const { scene, skeleton } = await figure();
  const mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const whole = mesh.geometry, kit = whole.getAttribute("_kit");
  const worn = wornOf(whole, hiddenParts(outfit), outfit.suit, outfit.figure);
  const own = [...new Set(worn.index!.array)].filter(i => kit.getX(i) === suits.nightflare);
  const finishes = new Set(own.map(i => kit.getY(i)));
  for (const id of [trim.fabric, trim.nylon, trim.ribbing, trim.steel, trim.facing]) expect(finishes.has(id)).toBe(true);
  for (const name of poseMorphs) {
    const delta = whole.morphAttributes.position![mesh.morphTargetDictionary![name]];
    expect(own.some(i => delta.getX(i) || delta.getY(i) || delta.getZ(i)), name).toBe(false);
  }
  shape(mesh, outfit);
  const position = (i: number) => mesh.getVertexPosition(i, new T.Vector3());
  const cuffs = own.filter(i => kit.getY(i) === trim.ribbing && Math.abs(position(i).x) > 0.38);
  const rest = cuffs.map(position);
  skeleton.pose({ joints: { upperarm_L: { spread: 105 }, upperarm_R: { spread: 105 } } });
  scene.updateMatrixWorld(true);
  for (const side of [-1, 1]) {
    expect(rest.some((p, j) => p.x * side > 0 && position(cuffs[j]).y > p.y + 0.35)).toBe(true);
  }
});

test("Nightflare zips up under a vest or harness and reopens when both come off", async () => {
  const outfit = flightSuits.find(({ outfit }) => outfit.suit === "nightflare")!.outfit;
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const kit = mesh.geometry.getAttribute("_kit"), part = mesh.geometry.getAttribute("_part");
  for (const [vest, harness] of [[true, false], [false, true], [true, true], [false, false]]) {
    const next = { ...outfit, gear: { ...outfit.gear, vest, harness } };
    const worn = wornOf(mesh.geometry, hiddenParts(next), next.suit, next.figure);
    const drawn = [...new Set(worn.index!.array)], open = !vest && !harness;
    const tunic = drawn.filter(i => part.getX(i) === rig.parts.indexOf("torso"));
    expect(new Set(tunic.map(i => kit.getX(i)))).toEqual(new Set([open ? suits.nightflare : 0]));
    expect(drawn.some(i => kit.getX(i) === suits.nightflare && kit.getY(i) === trim.nylon)).toBe(open);
    expect(drawn.some(i => kit.getY(i) === trim.skin)).toBe(open);
    shape(mesh, seated(next));
    expect(mesh.morphTargetInfluences![mesh.morphTargetDictionary!.nightflareWaist]).toBe(Number(open));
  }
});

const sharedTunic = suits.redline | suits.lifeline | suits.kestrel | suits.corsair | suits.spectre;

test("the flight suits keep their cut, gear and callsign in the locker and cockpit", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const whole = mesh.geometry, kit = whole.getAttribute("_kit"), part = whole.getAttribute("_part");
  const targets = mesh.morphTargetDictionary!, weights = mesh.morphTargetInfluences!;
  const wear = wardrobe(scene, seated);
  wear();
  const display = mesh.geometry;
  expect(Object.keys(suits)).toEqual(flightSuits.map(({ outfit }) => outfit.suit!));
  expect(parseOutfit({ ...defaultWoman, suit: undefined })).toEqual(defaultWoman);
  expect(parseOutfit({ ...defaultWoman, suit: "constructor" }).suit).toBeUndefined();
  expect(parseOutfit({ ...defaultOutfit, suit: "rose" })).toEqual(defaultOutfit);
  try {
    for (const preset of flightSuits) {
      const next = presetOutfit(preset, { ...defaultOutfit, callsign: "ECHO" });
      const saved = parseOutfit(JSON.parse(JSON.stringify(next)));
      expect(saved).toEqual({ ...preset.outfit, callsign: "ECHO" });
      setOutfit(saved);
      wear();
      const suit = saved.suit!, indices = new Set(mesh.geometry.index!.array);
      expect(mesh.geometry.uuid).toBe(display.uuid);
      expect(mesh.geometry.index === wornOf(whole, hiddenParts(saved), suit).index).toBe(true);
      expect(mesh.geometry.morphAttributes.position === whole.morphAttributes.position).toBe(true);
      expect(weights[targets.bareArms]).toBe(Number(["offDuty", "kestrel", "corsair", "spectre"].includes(suit)));
      expect(weights[targets.rolledSleeves]).toBe(Number(suit === "rose" || suit === "lifeline"));
      expect(weights[targets.valkyrie]).toBe(1);
      expect(weights[targets.jacketLap]).toBe(Number(suit === "offDuty"));
      expect(weights[targets.nightflareWaist]).toBe(Number(["nightflare", "lifeline", "corsair"].includes(suit)));
      expect(weights[targets.fittedWebbing]).toBe(Number(!!(suits[suit] & fittedLegs)));
      const finishes = new Set<number>(), tunic = new Set<number>(), trousers = new Set<number>();
      for (const i of indices) {
        const mask = kit.getX(i);
        if (mask && mask !== headgear && !(mask & suits[suit])) throw new Error("Wrong garment for " + preset.name);
        if (part.getX(i) === rig.parts.indexOf("torso")) tunic.add(mask);
        if (part.getX(i) === rig.parts.indexOf("legs")) trousers.add(mask);
        if (mask && mask !== headgear) finishes.add(kit.getY(i));
      }
      expect(tunic).toEqual(new Set([suits[suit] & sharedTunic ? sharedTunic : suit === "nightflare" ? suits.nightflare : 0]));
      expect(trousers).toEqual(new Set([suits[suit] & fittedLegs ? fittedLegs : 0]));
      shape(mesh, saved);
      expect(weights[targets.jacketLap]).toBe(0);
      expect(finishes.size).toBeGreaterThan(1);
      expect(finishes.has(trim.scarf)).toBe(suit === "rose" || suit === "kestrel");
      expect(finishes.has(trim.light)).toBe(suit === "altitude");
      expect(finishes.has(trim.steel)).toBe(["widow", "offDuty", "altitude", "nightflare", "lifeline", "corsair", "spectre"].includes(suit));
    }
    setOutfit(defaultOutfit);
    wear();
    expect(Array.from(mesh.geometry.index!.array).some(i => kit.getX(i) !== 0 && kit.getX(i) !== headgear)).toBe(false);
    expect(weights.every(w => w === 0)).toBe(true);
  } finally { setOutfit(null); }
});

test("flight gear covers the new jacket hem, pockets and suspenders without removing sleeves or knee pads", async () => {
  const { scene } = await figure();
  const whole = (scene.getObjectByName("Pilot_body") as T.SkinnedMesh).geometry;
  const kit = whole.getAttribute("_kit");
  for (const [suit, front, permanent] of [
    ["lifeline", trim.ribbing, trim.fabric],
    ["kestrel", trim.fabric, trim.webbing],
    ["corsair", trim.steel, trim.fabric],
    ["spectre", null, trim.ivory],
  ] as const) {
    const outfit = flightSuits.find(preset => preset.outfit.suit === suit)!.outfit;
    for (const harness of [false, true]) for (const vest of [false, true]) {
      const hidden = hiddenParts({ ...outfit, gear: { ...outfit.gear, harness, vest } });
      const drawn = new Set(wornOf(whole, hidden, suit).index!.array);
      const pieces = [...drawn].filter(i => kit.getX(i) & suits[suit]);
      expect(pieces.some(i => kit.getY(i) === permanent), suit).toBe(true);
      if (front !== null) {
        const onChest = pieces.filter(i => kit.getX(i) === (suits[suit] | underVest | underHarness) && kit.getY(i) === front);
        expect(onChest.length > 0, suit).toBe(!harness && !vest);
      }
      if (suit === "corsair") {
        const strap = suits.corsair | underHarness | underVest | underCollar;
        expect(pieces.some(i => kit.getX(i) === strap && kit.getY(i) === trim.webbing)).toBe(!harness && !vest);
      }
    }
  }
});

test("Redline's zip stays on the jacket and clears the harness and survival vest", async () => {
  const { scene, skeleton } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const whole = mesh.geometry, kit = whole.getAttribute("_kit"), parts = whole.getAttribute("_part");
  const outfit = flightSuits.find(preset => preset.outfit.suit === "redline")!.outfit;
  const pull = (i: number) => kit.getX(i) === (suits.redline | underVest | underHarness) && kit.getY(i) === trim.brass;
  const torso = (i: number) => rig.parts[parts.getX(i)] === "torso";
  for (const vest of [false, true]) for (const harness of [false, true]) {
    const hidden = hiddenParts({ ...outfit, gear: { ...outfit.gear, vest, harness } });
    const drawn = [...new Set(wornOf(whole, hidden, outfit.suit).index!.array)];
    expect(drawn.some(pull)).toBe(!vest && !harness);
    expect(new Set(drawn.filter(torso).map(i => kit.getX(i)))).toEqual(new Set([vest ? 0 : sharedTunic]));
  }
  const index = wornOf(whole, hiddenParts(outfit), outfit.suit).index!.array;
  const hardware = [...new Set(index)].filter(pull);
  const point = (i: number) => mesh.getVertexPosition(i, new T.Vector3());
  for (const build of [bodies.smallestValkyrie.build, outfit.build, bodies.largestValkyrie.build]) {
    for (const pose of ["herStand", "herSalute", "seated"] as const) {
      const body = { ...outfit, build };
      shape(mesh, pose === "seated" ? seated(body) : body);
      skeleton.pose(pose);
      scene.updateMatrixWorld(true);
      const zip = hardware.map(point), centre = new T.Box3().setFromPoints(zip).getCenter(new T.Vector3());
      const face = new T.Triangle(), nearest = new T.Vector3();
      let contact = Infinity;
      for (let i = 0; i < index.length; i += 3) {
        if (!torso(index[i])) continue;
        const a = point(index[i]);
        if (a.distanceTo(centre) > 0.08) continue;
        face.set(a, point(index[i+1]), point(index[i+2]));
        contact = Math.min(contact, face.closestPointToPoint(centre, nearest).distanceTo(centre));
      }
      expect(contact, pose).toBeLessThan(0.012);
    }
  }
});

test("the harness clip stays against the right hip when fitted trousers replace the cargo pocket", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const whole = mesh.geometry, parts = whole.getAttribute("_part");
  const outfit = flightSuits.find(preset => preset.outfit.suit === "altitude")!.outfit;
  const worn = wornOf(whole, hiddenParts(outfit), outfit.suit);
  const index = worn.index!.array, nearest = new T.Vector3();
  for (const build of [bodies.smallestValkyrie.build, outfit.build, bodies.largestValkyrie.build]) {
    shape(mesh, { ...outfit, build });
    const point = (i: number) => mesh.getVertexPosition(i, new T.Vector3());
    const clip: T.Vector3[] = [], cloth: T.Triangle[] = [];
    for (const i of new Set(index)) {
      if (rig.parts[parts.getX(i)] !== "harness") continue;
      const p = point(i);
      if (p.x > 0.12 && p.y > 0.98 && p.y < 1.052 && Math.abs(p.z) < 0.025) clip.push(p);
    }
    for (let i = 0; i < index.length; i += 3) {
      if (rig.parts[parts.getX(index[i])] !== "legs") continue;
      const p = point(index[i]);
      if (p.x > 0.085 && p.y > 0.9) cloth.push(new T.Triangle(p, point(index[i + 1]), point(index[i + 2])));
    }
    expect(clip.length).toBeGreaterThan(0);
    const gap = clip.map(p => Math.min(...cloth.map(face => face.closestPointToPoint(p, nearest).distanceTo(p))));
    expect(Math.max(...gap)).toBeLessThan(0.008);
  }
});

test("a life preserver covers the scarf and a harness replaces the knotted sleeves and dog tags", async () => {
  const { scene } = await figure(), whole = (scene.getObjectByName("Pilot_body") as T.SkinnedMesh).geometry;
  const kit = whole.getAttribute("_kit");
  for (const { outfit } of flightSuits) {
    if (outfit.suit !== "rose" && outfit.suit !== "kestrel" && outfit.suit !== "offDuty") continue;
    const hidden = hiddenParts({ ...outfit, gear: { ...outfit.gear, collar: true, harness: true } });
    const worn = wornOf(whole, hidden, outfit.suit);
    expect(Array.from(worn.index!.array).some(i => kit.getY(i) === trim.scarf || kit.getX(i) & suits.offDuty)).toBe(false);
  }
});

test("the locker only offers Valkyrie to women and never switches pilots through an outfit", () => {
  const man = presetsFor("man"), woman = presetsFor("woman");
  expect(man.standard.map(p => p.name)).toEqual(["Blackout", "Night ops", "Fleet", "Jungle", "Desert", "Arctic", "Island hopper"]);
  expect(man.suits).toHaveLength(0);
  expect(woman.suits).toEqual(flightSuits);
  expect(woman.standard).toEqual(presets);
  for (const pilot of [defaultOutfit, defaultWoman]) {
    const { standard, suits } = presetsFor(pilot.figure);
    for (const preset of [...standard, ...suits]) expect(presetOutfit(preset, pilot).figure).toBe(pilot.figure);
  }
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
  const delta = mesh.geometry.morphAttributes.position![fit], parts = mesh.geometry.getAttribute("_part");
  let takeUp = 0;
  for (let i = 0; i < delta.count; i++) {
    const distance = Math.hypot(delta.getX(i), delta.getY(i), delta.getZ(i));
    if (!distance) continue;
    expect(rig.parts[parts.getX(i)]).toBe("harness");
    takeUp = Math.max(takeUp, distance);
  }
  expect(takeUp).toBeGreaterThan(0.02);
  const spectre = flightSuits.find(({ outfit }) => outfit.suit === "spectre")!.outfit;
  for (const body of [spectre, seated(spectre)]) {
    shape(mesh, body);
    expect(mesh.morphTargetInfluences![fit]).toBeCloseTo(0.76);
    shape(mesh, { ...body, gear: { ...spectre.gear, vest: true } });
    expect(mesh.morphTargetInfluences![fit]).toBe(0);
  }
  for (const [body, expected] of [[suit, 1], [seated(suit), 1], [removed, 0], [defaultWoman, 0], [{ ...suit, figure: "man" }, 0]] as const) {
    shape(mesh, body);
    expect(mesh.morphTargetInfluences![fit]).toBe(expected);
  }
});

test("the holster stays on the left thigh, follows fitted trousers and comes off with the sidearm", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const g = mesh.geometry, part = g.getAttribute("_part"), kit = g.getAttribute("_kit");
  const label = (i: number) => rig.parts[part.getX(i)];
  const equipped = (i: number) => label(i) === "holster" || label(i) === "pistol";
  const visible = (o: typeof defaultWoman) => wornOf(g, hiddenParts(o), o.suit, o.figure).index!.array;
  for (const outfit of [defaultOutfit, defaultWoman]) {
    const gear = { ...outfit.gear, holster: false };
    expect(Array.from(visible({ ...outfit, gear })).some(equipped)).toBe(false);
    const mounted = [...new Set(visible(outfit))].filter(equipped);
    const pistol = mounted.filter(i => label(i) === "pistol");
    expect(pistol.some(i => kit.getY(i) === trim.grip)).toBe(true);
    expect(pistol.some(i => kit.getY(i) === trim.gunmetal)).toBe(true);
    expect(mounted.some(i => label(i) === "holster" && kit.getY(i) === trim.brass)).toBe(true);
    const joint = mesh.skeleton.bones.findIndex(bone => bone.name === "thigh_L");
    const skin = g.getAttribute("skinIndex"), weights = g.getAttribute("skinWeight");
    expect(mounted.every(i => skin.getX(i) === joint && weights.getX(i) === 1)).toBe(true);
  }
  // Measure against the visible trousers. The concealed cargo pockets would give false contact.
  const index = visible(defaultWoman);
  const webbing = [...new Set(index)].filter(i => label(i) === "holster" && kit.getY(i) === trim.webbing);
  for (const build of [bodies.smallestValkyrie.build, defaultWoman.build, bodies.largestValkyrie.build]) {
    shape(mesh, { ...defaultWoman, build });
    const point = (i: number) => mesh.getVertexPosition(i, new T.Vector3());
    const cloth: T.Triangle[] = [], near = new T.Vector3();
    for (let j = 0; j < index.length; j += 3) {
      if (label(index[j]) !== "legs") continue;
      const a = point(index[j]);
      if (a.x < 0 && a.y > 0.54 && a.y < 0.76) cloth.push(new T.Triangle(a, point(index[j + 1]), point(index[j + 2])));
    }
    for (const y of [0.612, 0.69]) {
      const band = webbing.map(point).filter(p => Math.abs(p.y - y) < 0.016);
      expect(band.length).toBeGreaterThan(0);
      expect(band.every(p => cloth.some(f => f.closestPointToPoint(p, near).distanceTo(p) < 0.011))).toBe(true);
    }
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
      for (const i of new Set<number>(mesh.geometry.index!.array)) box.expandByPoint(mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld));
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

test("the sculpted face follows the head and only the woman target changes its profile", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const g = mesh.geometry, parts = g.getAttribute("_part"), rest = g.getAttribute("position");
  const deltas = g.morphAttributes.position!, woman = mesh.morphTargetDictionary!.woman;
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

test("the brow stands above the eye socket and the strap meets under the chin", async () => {
  const { scene } = await figure(), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const part = mesh.geometry.getAttribute("_part");
  shape(mesh, defaultWoman);
  const head: T.Vector3[] = [];
  let gap = Infinity;
  for (let i = 0; i < part.count; i++) {
    const label = rig.parts[part.getX(i)];
    if (label !== "head" && label !== "trim") continue;
    const p = mesh.getVertexPosition(i, new T.Vector3());
    if (label === "head" && p.z < 0) head.push(p);
    if (label === "trim" && p.y < 1.6) gap = Math.min(gap, Math.abs(p.x));
  }
  function depth(x: number, y: number) {
    const distance = (p: T.Vector3) => Math.hypot(p.x - x, p.y - y);
    const closest = head.reduce((a, b) => distance(a) < distance(b) ? a : b);
    expect(distance(closest)).toBeLessThan(0.003);
    return -closest.z;
  }
  for (const x of [-0.031, 0.031]) {
    expect(depth(x, 1.689) - depth(x, rig.eye[1])).toBeGreaterThan(0.001);
  }
  expect(depth(0, 1.584) - depth(0, 1.567)).toBeGreaterThan(0.025);
  expect(gap).toBeLessThan(0.001);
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

test("her fitted collar stays round the neck, clear of the chin, when she looks round", async () => {
  const { scene, skeleton } = await figure(), body = scene.getObjectByName("Pilot_body") as T.SkinnedMesh;
  const { outfit } = flightSuits.find(({ outfit }) => outfit.suit === "widow")!;
  const { _kit } = body.geometry.attributes, at = (i: number) => body.getVertexPosition(i, new T.Vector3());
  const edge = Array.from({ length: _kit.count }, (_, i) => i).filter((i) => _kit.getX(i) === (suits.valkyrie | suits.widow | underCollar) && _kit.getY(i) === trim.rubber);
  expect(edge.length).toBeGreaterThan(0);
  shape(body, outfit);
  for (const twist of [-25, 0, 25]) {
    skeleton.pose({ joints: { neck: { twist }, head: { twist, bend: 8 } } });
    scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromPoints(edge.map(at));
    expect(box.max.y).toBeWithin(1.55, 1.585);
    expect(box.max.x - box.min.x).toBeWithin(0.13, 0.19);
  }
});

test("solving both arms before easing preserves every helper and caller-owned transform", async () => {
  const { skeleton } = await figure();
  const wrist = new T.Vector3(0.25, 0.95, -0.3);
  const elbow = new T.Vector3(0.6, -0.7, 0.3);
  const pose = (immediate: boolean) => {
    skeleton.reset();
    for (const side of ["L", "R"] as const) {
      skeleton.reach("arm", side, wrist, elbow, immediate);
      skeleton.hold(side, "stick", immediate);
    }
    if (!immediate) skeleton.ease();
    return [...skeleton.bones.values()].map((bone) => skeleton.toRoot(bone));
  };
  const original = pose(true);
  expect(pose(false)).toEqual(original);
  skeleton.reset();
  expect(skeleton.toRoot(skeleton.bone("hand_R"))).not.toEqual(original[[...skeleton.bones.keys()].indexOf("hand_R")]);
});
