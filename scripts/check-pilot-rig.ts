// Checks that the pilot, man and woman, can be posed safely: bun run pilot:check [other.glb]
// Fails when the model and src/aircraft/pilot-rig.json disagree, a joint turns the wrong way, or a pose tears the mesh.
import * as T from "three";
import rig from "../src/aircraft/pilot-rig.json";
import { averageBuild, flightSuits, hiddenParts, morphs, seated, shape, tactical, wornOf, type Build, type Outfit, type PilotBody } from "../src/aircraft/pilot-outfit";
import { joints, PilotSkeleton, poses, type JointName, type PilotPose } from "../src/aircraft/pilot-skeleton";
import { lockerPose } from "../src/aircraft/pilot-stance";
import { Tree, type Face } from "./fit/geometry";
import { loadGeometryOnly } from "./geometry-loader";

/** Hard positions the named poses do not reach. */
const strains: Record<string, PilotPose> = {
  armsUp: { joints: { upperarm_L: { spread: 105 }, upperarm_R: { spread: 105 } } },
  armsForward: { joints: { upperarm_L: { spread: -30, bend: 90 }, upperarm_R: { spread: -30, bend: 90 } } },
  // The usual stress test for a new rig: arm level, elbow at 110°, hip at 90°, knee at 120°.
  bentLevel: { joints: { upperarm_L: { spread: 45 }, upperarm_R: { spread: 45 }, forearm_L: { bend: 110 }, forearm_R: { bend: 110 }, thigh_L: { bend: 90 }, thigh_R: { bend: 90 }, shin_L: { bend: 120 }, shin_R: { bend: 120 } } },
  elbows: { joints: { forearm_L: { bend: 140 }, forearm_R: { bend: 140 } } },
  crouch: { joints: { thigh_L: { bend: 115 }, thigh_R: { bend: 115 }, shin_L: { bend: 135 }, shin_R: { bend: 135 }, spine: { bend: 30 } } },
  // The whole trunk wound as far as it goes, which shears the vest and everything sewn to it.
  twistLeft: { joints: { spine: { twist: -25 }, chest: { twist: -25 } } },
  twistRight: { joints: { spine: { twist: 25 }, chest: { twist: 25 } } },
  lookLeft: { joints: { neck: { twist: -25 }, head: { twist: -45, bend: 10 } } },
};
/** A joint turned 30°, the bone that shows it, and where that bone goes (right side; x right, y up, z aft). */
const turns: [JointName, "bend" | "spread", string, "x" | "y" | "z", 1 | -1][] = [
  ["spine", "bend", "head", "z", -1], ["spine", "spread", "head", "x", 1], ["head", "bend", "", "z", -1],
  ["clavicle_R", "bend", "hand_R", "z", -1], ["clavicle_R", "spread", "hand_R", "y", 1],
  ["upperarm_R", "bend", "hand_R", "z", -1], ["upperarm_R", "spread", "hand_R", "y", 1], ["forearm_R", "bend", "hand_R", "z", -1],
  ["thigh_R", "bend", "shin_R", "z", -1], ["thigh_R", "spread", "shin_R", "x", 1], ["shin_R", "bend", "foot_R", "z", 1],
];
/** An edge that more than doubles and grows by this many millimetres is a spike. The most honest cloth does is about 50, under an arm held straight up. */
const SPIKE = 55;
/** Along the upper arm, clear of both joints, cloth must keep this much of its distance from the bone. */
const CAVE = 0.6;
/** Millimetres a strap may shift over the cloth it lies on. Loose webbing gives a little; a strap left behind by the arm shifts 40 or more. */
const SLIP = 20;
/** Metres a band round a leg may stand off the nearest cloth point on the inside, behind the board and holster. 17 to 24 when tight: the cloth has a point every few centimetres. */
const LOOSE = 0.025;

/** Joints bent hard, the bones that give the limb's direction there, the part that covers it, and the share of its distance from the joint that cloth must keep.
 * A tenth of the points may keep less. Each limit sits a little under what the model does now. The hip has no helper bone, so it flattens more; the cockpit seats are cut to that shape. */
const bends: [name: string, joint: "forearm" | "hand" | "thigh" | "shin" | "foot", degrees: number, from: string, to: string, part: string, keep: number][] = [
  ["elbow", "forearm", 140, "upperarm", "hand", "torso", 0.9],
  ["wrist", "hand", 75, "forearm", "hand", "gloves", 0.8],
  ["hip", "thigh", 90, "thigh", "shin", "legs", 0.7],
  ["knee", "shin", 135, "thigh", "foot", "legs", 0.85],
  ["ankle", "foot", 45, "shin", "foot", "boots", 0.85],
];
/** Millimetres. A resting hand must touch, and may press this far into the cloth. A hand laid flat keeps half its palm this close. */
const TOUCH = 10, PRESS = 5, FLAT = 20;

const every = (size: number) => Object.fromEntries(Object.keys(averageBuild).map((id) => [id, size])) as Build;
/** Both figures with the sliders centred and at either end, plus every flight suit and the folded jacket in the seat. */
export const bodies: Record<string, PilotBody> = {
  man: { figure: "man", build: averageBuild },
  smallestMan: { figure: "man", build: every(-1) },
  largestMan: { figure: "man", build: every(1) },
  woman: { figure: "woman", build: averageBuild },
  smallestWoman: { figure: "woman", build: every(-1) },
  largestWoman: { figure: "woman", build: every(1) },
  ...Object.fromEntries(flightSuits.map(({ outfit }) => [outfit.suit!, outfit])),
  seatedOffDuty: seated(flightSuits.find(({ outfit }) => outfit.suit === "offDuty")!.outfit),
  smallestValkyrie: { figure: "woman", build: every(-1), tailored: true },
  largestValkyrie: { figure: "woman", build: every(1), tailored: true },
};

type Worst = { mm: number; at: number[]; edges: number };
export async function checkPilotRig(file = new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url), body: PilotBody = bodies.man) {
  const { scene } = await loadGeometryOnly(file);
  scene.updateMatrixWorld(true);
  const problems: string[] = [], skeleton = new PilotSkeleton(scene), meshes: T.SkinnedMesh[] = [];
  scene.traverse((node) => { if (node instanceof T.SkinnedMesh) meshes.push(node); });
  for (const mesh of meshes) {
    if (Object.keys(mesh.morphTargetDictionary ?? {}).join() !== morphs.join()) problems.push(`${mesh.name} lacks the woman's figure: run bun run pilot:woman`);
    shape(mesh, body);
  }

  const expected = Object.keys(rig.joints).sort().join(), found = [...skeleton.bones.keys()].sort().join();
  if (expected !== found) problems.push(`bones differ from pilot-rig.json: ${found}`);
  for (const [name, at] of Object.entries(rig.joints) as [string, number[]][]) {
    const bone = skeleton.bones.get(name);
    if (!bone) continue;
    if (skeleton.position(bone).distanceTo(new T.Vector3(...at)) > 1e-3) problems.push(`${name} is not where pilot-rig.json puts it`);
    const parent = (rig.parents as Record<string, string | null>)[name];
    if ((bone.parent instanceof T.Bone ? bone.parent.name : null) !== parent) problems.push(`${name} should hang from ${parent}`);
    const twin = name.endsWith("_L") && (rig.joints as Record<string, number[]>)[name.replace(/_L$/, "_R")];
    if (twin && Math.hypot(twin[0] + at[0], twin[1] - at[1], twin[2] - at[2]) > 2e-3) problems.push(`${name} and its right twin are not mirrored`);
  }

  let triangles = 0;
  for (const { name, geometry } of meshes) {
    triangles += geometry.index!.count / 3;
    const weights = geometry.getAttribute("skinWeight");
    if (geometry.getAttribute("skinIndex_1") || geometry.getAttribute("joints_1")) problems.push(`${name} has vertices on more than four bones`);
    let loose = 0;
    for (let i = 0; i < weights.count; i++) if (Math.abs(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i) - 1) > 0.01) loose++;
    if (loose) problems.push(`${name} has ${loose} vertices whose weights do not add up to 1`);
  }
  if (triangles > rig.triangleBudget) problems.push(`${triangles} triangles exceed the ${rig.triangleBudget} pilot budget`);
  if (triangles !== rig.triangles) problems.push(`${triangles} triangles, pilot-rig.json says ${rig.triangles}`);

  for (const [name, key, watched, axis, sign] of turns) {
    skeleton.reset();
    const probe = () => watched ? skeleton.position(skeleton.bone(watched)) : new T.Vector3(0, 0.1, 0).applyQuaternion(skeleton.rotation(skeleton.bone(name)).multiply(rest.clone().invert()));
    const rest = skeleton.rotation(skeleton.bone(name)), before = probe();
    skeleton.joint(name, { [key]: Math.min(20, joints[name].limits[key]![1]) });
    if ((probe()[axis] - before[axis]) * sign < 0.005) problems.push(`${name} ${key} does not do what it says`);
  }

  for (const [name, pose] of Object.entries<PilotPose>(poses)) {
    for (const [joint, turn] of Object.entries(pose.joints ?? {}) as [JointName, Record<string, number>][])
      for (const [key, value] of Object.entries(turn)) {
        const range = joints[joint].limits[key as "bend"];
        if (!range || value < range[0] || value > range[1]) problems.push(`${name}: ${joint} ${key} ${value} is outside its range`);
      }
    skeleton.pose(pose);
    for (const side of ["L", "R"] as const) {
      const arm = pose.arms?.[side];
      if (arm && skeleton.position(skeleton.bone(`hand_${side}`)).distanceTo(new T.Vector3(...arm.wrist)) > 0.005) problems.push(`${name}: the ${side} wrist does not reach its goal`);
    }
  }

  const rest = meshes.map(({ geometry }) => {
    const { array } = geometry.index!, seen = new Set<number>(), edges: number[] = [], count = geometry.getAttribute("position").count;
    for (let i = 0; i < array.length; i += 3)
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const p = Math.min(array[i + a], array[i + b]), q = Math.max(array[i + a], array[i + b]);
        if (!seen.has(p * count + q)) { seen.add(p * count + q); edges.push(p, q); }
      }
    return edges;
  });
  const points = () => { scene.updateMatrixWorld(true); return meshes.map((mesh) => { mesh.skeleton.update(); return Array.from({ length: mesh.geometry.getAttribute("position").count }, (_, i) => mesh.getVertexPosition(i, new T.Vector3())); }); };
  skeleton.reset();
  const still = points();
  const sides = ["L", "R"] as const, partOf = meshes.map(({ geometry }) => geometry.getAttribute("_part") as T.BufferAttribute);
  const upperArm = (side: "L" | "R") => new T.Line3(skeleton.position(skeleton.bone(`upperarm_${side}`)), skeleton.position(skeleton.bone(`forearm_${side}`)));
  const offAxis = (p: T.Vector3, line: T.Line3) => p.distanceTo(line.closestPointToPoint(p, false, new T.Vector3()));
  // Cloth on each sleeve between the armpit, which does fold, and the elbow, and each strap point with the cloth point under it.
  const cloth: { m: number; i: number; side: "L" | "R"; far: number }[] = [], straps: { m: number; i: number; under: number; gap: number; part: string }[] = [];
  still.forEach((mesh, m) => {
    const normals = meshes[m].geometry.getAttribute("normal");
    const name = (i: number) => rig.parts[Math.round(partOf[m].getX(i))], sleeve: number[] = [];
    for (const side of sides) {
      const line = upperArm(side);
      mesh.forEach((p, i) => {
        const t = line.closestPointToPointParameter(p, false), far = offAxis(p, line);
        // The flank and the armhole face the arm; the sleeve faces away from it.
        const away = p.clone().sub(line.closestPointToPoint(p, false, new T.Vector3()));
        if (name(i) !== "torso" || far > 0.12 || t < 0 || t > 1 || away.dot(new T.Vector3().fromBufferAttribute(normals, i)) <= 0) return;
        sleeve.push(i);
        if (t > 0.48 && t < 0.8 && far > 0.03) cloth.push({ m, i, side, far });
      });
    }
    mesh.forEach((p, i) => {
      if (name(i) !== "collar" || Math.abs(p.x) < 0.2 || !sleeve.length) return;
      const under = sleeve.reduce((best, j) => (mesh[j].distanceToSquared(p) < mesh[best].distanceToSquared(p) ? j : best)), gap = mesh[under].distanceTo(p);
      if (gap < 0.02) straps.push({ m, i, under, gap, part: name(i) });
    });
  });
  for (const part of ["kneeboard", "holster", "knife"]) {
    const of = (name: string) => still.flatMap((mesh, m) => mesh.filter((_, i) => rig.parts[Math.round(partOf[m].getX(i))] === name));
    const inside = of(part).filter((p) => Math.abs(p.x) < 0.045 && p.z > 0), side = Math.sign(of(part).reduce((sum, p) => sum + p.x, 0)), leg = of("legs").filter((p) => p.x * side > 0);
    const off = Math.max(0, ...inside.map((p) => Math.min(...leg.map((q) => q.distanceTo(p)))));
    if (off > LOOSE) problems.push(`the ${part} strap stands ${(off * 1000).toFixed(0)} mm off the inside of the leg`);
  }
  for (const [name, pose] of Object.entries<PilotPose>({ ...poses, ...strains })) {
    skeleton.pose(pose);
    const moved = points(), torn = new Map<string, Worst>();
    meshes.forEach((mesh, m) => {
      const parts = mesh.geometry.getAttribute("_part") as T.BufferAttribute;
      for (let e = 0; e < rest[m].length; e += 2) {
        const a = rest[m][e], b = rest[m][e + 1], length = still[m][a].distanceTo(still[m][b]) * 1000, mm = moved[m][a].distanceTo(moved[m][b]) * 1000 - length;
        const part = rig.parts[Math.round(parts.getX(a))], last = torn.get(part);
        if (mm <= SPIKE || mm <= length) continue;
        torn.set(part, { edges: (last?.edges ?? 0) + 1, mm: Math.max(mm, last?.mm ?? 0), at: mm > (last?.mm ?? 0) ? still[m][a].toArray().map((n) => +n.toFixed(2)) : last!.at });
      }
    });
    const caved = cloth.map(({ m, i, side, far }) => ({ kept: offAxis(moved[m][i], upperArm(side)) / far, at: still[m][i].toArray().map((n) => +n.toFixed(2)) })).filter(({ kept }) => kept < CAVE).sort((a, b) => a.kept - b.kept);
    if (caved.length) problems.push(`${name}: ${caved.length} points of the sleeve cave in, to ${Math.round(caved[0].kept * 100)}% of their distance from the bone near ${caved[0].at}`);
    const slips = straps.map(({ m, i, under, gap }) => Math.abs(moved[m][i].distanceTo(moved[m][under]) - gap) * 1000).filter((mm) => mm > SLIP);
    if (slips.length) problems.push(`${name}: ${slips.length} strap points slide on the sleeve, by up to ${Math.max(...slips).toFixed(0)} mm`);
    for (const [part, t] of torn) problems.push(`${name}: ${t.edges} edges of the ${part} spike, by up to ${t.mm.toFixed(0)} mm near ${t.at}`);
  }
  for (const [name, joint, degrees, from, to, part, keep] of bends) for (const side of sides) {
    skeleton.reset();
    const at = (bone: string) => skeleton.position(skeleton.bone(`${bone}_${side}`)), centre = at(joint), along = at(to).sub(at(from)).normalize();
    const ring = still.flatMap((mesh, m) => mesh.flatMap((p, i) => {
      const away = p.clone().sub(centre), far = away.length();
      return rig.parts[Math.round(partOf[m].getX(i))] === part && p.x * centre.x > 0 && Math.abs(away.dot(along)) < 0.02 && far > 0.02 && far < 0.17 ? [{ m, i, far }] : [];
    }));
    skeleton.pose({ joints: { [`${joint}_${side}`]: { bend: degrees } } });
    const moved = points(), now = at(joint), kept = ring.map(({ m, i, far }) => moved[m][i].distanceTo(now) / far).sort((a, b) => a - b), low = kept[Math.floor(kept.length / 10)];
    if (!(low >= keep)) problems.push(`the ${name}_${side} pinches to ${Math.round(low * 100)}% of its size at ${degrees}°, under ${keep * 100}%`);
  }
  return { bones: skeleton.bones.size, triangles, poses: Object.keys(poses).length, strains: Object.keys(strains).length, problems };
}

/** Checks that a hand the locker room puts on the body rests there: touching, not sunk in, and flat when it lies on the harness strap. */
export async function checkRestingHands(looks: Record<string, Outfit> = resting, file = new URL("../public/assets/pilot/fighter-pilot.glb", import.meta.url)) {
  const { scene } = await loadGeometryOnly(file);
  scene.updateMatrixWorld(true);
  const skeleton = new PilotSkeleton(scene), mesh = scene.getObjectByName("Pilot_body") as T.SkinnedMesh, names = mesh.skeleton.bones.map((bone) => bone.name), problems: string[] = [];
  const restTurn = { L: skeleton.rotation(skeleton.bone("hand_L")).invert(), R: skeleton.rotation(skeleton.bone("hand_R")).invert() };
  for (const [look, outfit] of Object.entries(looks)) for (const seconds of [0, 1, 3]) {
    const pose = lockerPose(outfit, seconds);
    shape(mesh, outfit);
    skeleton.pose(pose);
    scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    const { index, attributes } = wornOf(mesh.geometry, hiddenParts(outfit), outfit.suit, outfit.figure), joint = attributes.skinIndex, weight = attributes.skinWeight;
    const share = (i: number, bones: RegExp) => [0, 1, 2, 3].reduce((sum, k) => sum + (bones.test(names[joint.getComponent(i, k)]) ? weight.getComponent(i, k) : 0), 0);
    const moved = new Map<number, T.Vector3>(), at = (i: number) => moved.get(i) ?? moved.set(i, mesh.getVertexPosition(i, new T.Vector3())).get(i)!;
    for (const side of Object.keys(pose.arms ?? {}) as ("L" | "R")[]) {
      const ownArm = new RegExp(`^(shoulder|upperarm|upperroll.|elbow|forearm|foreroll.)_${side}$`), ownHand = new RegExp(`^(hand|(thumb|index|middle|ring|little).)_${side}$`);
      const facing = new T.Vector3(rig.hand.palm[0] * (side === "L" ? 1 : -1), rig.hand.palm[1], rig.hand.palm[2]), body: Face[] = [], hand = new Set<number>();
      for (let t = 0; t < index!.count; t += 3) {
        const corners = [index!.getX(t), index!.getX(t + 1), index!.getX(t + 2)], part = rig.parts[Math.round(attributes._part.getX(corners[0]))];
        if (part === "gloves") for (const i of corners) if (share(i, ownHand) > 0.9) hand.add(i);
        // The mask's hose hangs loose, so a hand may slip behind it.
        if (part === "gloves" || part === "hose" || share(corners[0], ownArm) > 0.3) continue;
        const triangle = new T.Triangle(at(corners[0]), at(corners[1]), at(corners[2]));
        body.push({ triangle, box: new T.Box3().setFromPoints([triangle.a, triangle.b, triangle.c]), part });
      }
      const tree = new Tree(body), palm = [...hand].filter((i) => share(i, /^thumb/) === 0 && facing.dot(new T.Vector3().fromBufferAttribute(attributes.normal as T.BufferAttribute, i)) > 0.6);
      const away = facing.clone().applyQuaternion(skeleton.rotation(skeleton.bone(`hand_${side}`)).multiply(restTurn[side])).negate();
      const nearest = Math.min(...[...hand].map((i) => tree.nearest(at(i), 0.1))) * 1000, gaps = palm.map((i) => tree.nearest(at(i), 0.1) * 1000).sort((a, b) => a - b), middle = gaps[gaps.length >> 1];
      const sunk = Math.max(0, ...[...hand].map((i) => tree.hit(new T.Ray(at(i), away), 0.03)?.distance ?? 0)) * 1000, who = `${look} at ${seconds} s: the ${side} hand`;
      if (nearest > TOUCH) problems.push(`${who} hangs ${nearest.toFixed(0)} mm off the body`);
      if (sunk > PRESS) problems.push(`${who} sinks ${sunk.toFixed(0)} mm into the body`);
      if (!outfit.suit && middle > FLAT) problems.push(`${who} lies ${middle.toFixed(0)} mm off the harness`);
    }
  }
  return problems;
}
/** Every outfit whose locker pose puts a hand on the body, and the strap hand on the smallest and largest figures. */
export const resting: Record<string, Outfit> = {
  tactical, smallestTactical: { ...tactical, build: every(-1) }, averageTactical: { ...tactical, build: averageBuild }, largestTactical: { ...tactical, build: every(1) },
  ...Object.fromEntries(flightSuits.map(({ outfit }) => [outfit.suit!, outfit])),
};

if (import.meta.main) {
  const file = process.argv[2] ? Bun.pathToFileURL(process.argv[2]) : undefined;
  const hands = await checkRestingHands(resting, file);
  console.log(["resting hands", ...hands.map((problem) => `- ${problem}`), hands.length ? `FAIL, ${hands.length} problems` : "PASS"].join("\n"));
  if (hands.length) process.exitCode = 1;
  for (const [id, body] of Object.entries(bodies)) {
    const { problems, ...summary } = await checkPilotRig(file, body);
    console.log(id, JSON.stringify(summary));
    for (const problem of problems) console.log(`- ${problem}`);
    console.log(problems.length ? `FAIL, ${problems.length} problems` : "PASS");
    if (problems.length) process.exitCode = 1;
  }
}
