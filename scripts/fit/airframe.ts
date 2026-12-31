// Pilot fit in the airframe model's own seat, under its own canopy or cabin roof: what the outside views show
// for every aircraft with the shared pilot. The Tern carries its own.
import * as T from "three";
import { loadGeometryOnly } from "../geometry-loader";
import { Pilot, pilotSeats } from "../../src/aircraft/pilot";
import { currentOutfit, outfitChosen, presets, setOutfit, flightSuits } from "../../src/aircraft/pilot-outfit";
import { JET_SCALE } from "../../src/aircraft/aircraft";
import { moveSeats } from "../../src/aircraft/outside-seats";
import { FINCH_ATTACK_ROOT, finchAttackStores } from "../../src/aircraft/finch/attack";
import { addAircraftStores } from "../../src/aircraft/aircraft-stores";
import { faces, skinPoints, Tree, type SkinPoint } from "./geometry";
import { joints, poses } from "./checks";
import { sceneY } from "./load";

type Airframe = {
  file: string; canopy: RegExp; seat: RegExp;
  /** Metres: how far the hips may sink in, and the gap from the back to the seat back. */
  cushion: number; back: [min: number, max: number]; footOutside: number;
};
const finch: Airframe = { file: "finch-u2.glb", canopy: /^Glass_Cabin/, seat: /^Seat_Left/, cushion: 0.04, back: [-0.02, 0.03], footOutside: 0.2 };
const airframes = {
  // The Finch's outside figure sits back in its seat with the boots short of the pedals (12 Nov 2026).
  finch,
  "finch-attack": finch,
  heron: { file: "heron-ut9.glb", canopy: /^(Cabin_liner|Windshield|Windshield_post|Window_frames)$/, seat: /^Seat_(cushion|back)_0_-1$/, cushion: 0.04, back: [-0.02, 0.05], footOutside: 0.035 },
  aurelia: { file: "aurelia-phenom300e.glb", canopy: /^(Windshield|Cockpit_side_window|Forward_liner_Pressure_shell_upper)/, seat: /^Pilot_seat_Left$/, cushion: 0.04, back: [-0.03, 0.03], footOutside: 0.2 },
  f15c: { file: "f15c-eagle.glb", canopy: /^Canopy_glass$/, seat: /^Seat_/, cushion: 0.04, back: [-0.02, 0.03], footOutside: 0.035 },
  peregrine: { file: "peregrine-hx27.glb", canopy: /^Bubble_canopy_glazing$/, seat: /^Seat_1_\|_Seats/, cushion: 0.04, back: [-0.02, 0.03], footOutside: 0.035 },
  // The hips rest on the harness buckle too.
  stormbird: { file: "stormbird-hx40.gltf", canopy: /^Canopy_mesh_4$/, seat: /^Airframe_mesh_/, cushion: 0.06, back: [-0.02, 0.03], footOutside: 0.035 },
  // Its seat's straps and buckle stand 5 cm proud of the cushions.
  tomcat: { file: "tomcat-205.glb", canopy: /^mesh_32_20$/, seat: /^mesh_32_(?!20$)/, cushion: 0.05, back: [-0.05, 0.05], footOutside: 0.2 },
} satisfies Record<string, Airframe>;
export type AirframeId = keyof typeof airframes;
export const airframeIds = Object.keys(airframes) as AirframeId[];
export type AirframeReport = { id: AirframeId; verdict: "PASS" | "NEAR PASS" | "REVIEW"; issues: string[]; seconds: number };

// Metres. The seat has to reach the lowest of the hips and thighs, or the pilot hovers.
const limits = { headroom: 0, headrest: 0, touch: 0, hand: 0.05, footSeat: 0.035 };
const cm = (m: number) => (m * 100).toFixed(1);

export async function airframe(id: AirframeId) {
  const plane = id === "finch-attack" ? "finch" : id, { file, canopy, seat: seatPart } = airframes[id];
  const group = new T.Group();
  const { scene } = await loadGeometryOnly(new URL(`../../public/assets/${file}`, import.meta.url));
  group.add(scene);
  moveSeats(scene, plane);
  scene.position.y = sceneY[plane];
  if (id === "peregrine") scene.scale.setScalar(JET_SCALE);
  if (id === "finch-attack") {
    scene.getObjectByName("Finch_U2")!.name = FINCH_ATTACK_ROOT;
    if (!addAircraftStores(scene, "finch", finchAttackStores())) throw new Error("Finch attack stores did not attach");
  }
  const glass: T.Mesh[] = [], seat: T.Mesh[] = [];
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    let named: T.Object3D | null = node;
    while (named && !seatPart.test(named.name) && named !== scene) named = named.parent;
    if (canopy.test(node.name)) glass.push(node);
    else if (named && named !== scene) seat.push(node);
  });
  group.updateMatrixWorld(true);
  if (!glass.length || !seat.length) throw new Error(`${id}: canopy or seat meshes not found`);
  const pilot = new Pilot(group, plane, loadGeometryOnly(new URL("../../public/assets/pilot/fighter-pilot.glb", import.meta.url)));
  await pilot.ready;
  // Only the triangles round the seat: the Heron's cabin liner spans the whole fuselage.
  const around = new T.Box3().setFromCenterAndSize(new T.Vector3(...pilotSeats[plane].eye), new T.Vector3(1.6, 2.4, 2));
  return { group, pilot, glass: near(glass, around), seat: near(seat, around) };
}
const near = (meshes: T.Mesh[], box: T.Box3) => new Tree(meshes.flatMap((mesh) => faces(mesh).faces.filter((f) => f.box.intersectsBox(box))));

/** The smallest gap in metres from the head, shoulders and arms to the canopy, along rays from the eye. Negative is through it. */
export function headroom(eye: T.Vector3, points: SkinPoint[], canopy: Tree) {
  const ray = new T.Ray(eye);
  let gap = Infinity;
  for (const p of points) {
    if (!/^(head|neck|clavicle_.|chest|upperarm_.|forearm_.|hand_.)$/.test(p.part)) continue;
    const length = ray.direction.subVectors(p.at, eye).length();
    if (length < 0.03 || length > 1) continue;
    ray.direction.normalize();
    // Glass farther off than the smallest gap so far cannot lower it.
    const hit = canopy.hit(ray, gap + length, 0);
    if (hit) gap = Math.min(gap, hit.distance - length);
  }
  return gap;
}

/** Metres the seat rises past the undersides of the hips and thighs, where they press deepest. Negative is hovering. */
export function contact(points: SkinPoint[], seat: Tree) {
  // The lowest skin in each 4 cm square.
  const lowest = new Map<string, T.Vector3>();
  for (const { part, at } of points) {
    if (!/^(hips|thigh_.)$/.test(part)) continue;
    const square = `${Math.round(at.x / 0.04)},${Math.round(at.z / 0.04)}`, low = lowest.get(square);
    if (!low || at.y < low.y) lowest.set(square, at);
  }
  const rises: number[] = [];
  for (const at of lowest.values()) {
    const hit = seat.hit(new T.Ray(at.clone().setY(at.y + 0.12), new T.Vector3(0, -1, 0)), 1, 0);
    if (hit) rises.push(0.12 - hit.distance);
  }
  // The seat back and side bolsters rise past the outermost squares, so the highest quarter proves nothing.
  return rises.length ? rises.sort((a, b) => a - b)[Math.floor(rises.length * 0.75)] : -Infinity;
}

/** The gap in metres from the back of the helmet to whatever stands behind it. Negative is in the headrest. */
export function headrest(points: SkinPoint[], seat: Tree) {
  const head = points.filter((p) => p.part === "head"), rear = Math.max(...head.map((p) => p.at.z));
  return Math.min(...head.filter((p) => p.at.z > rear - 0.06).map(({ at }) =>
    (seat.hit(new T.Ray(at.clone().setZ(at.z - 0.12), new T.Vector3(0, 0, 1)), Infinity, 0)?.distance ?? Infinity) - 0.12));
}

/** The locker's other bodies: her standard and tailored cuts in full kit, without the vest and in the bomber, and him without the rig. */
export const otherPilots = ["Tactical", "Valkyrie", "Black Widow", "Nightflare", "Island hopper"];

/** Checks one airframe in every control pose, outside and from the seat, then the other pilots outside. */
export async function checkAirframe(id: AirframeId, others = otherPilots): Promise<AirframeReport> {
  const start = performance.now(), l = { ...limits, ...airframes[id] };
  const { group, pilot, glass, seat } = await airframe(id);
  const issues: string[] = [];
  const chosen = outfitChosen() ? currentOutfit() : null;
  const looks = others.map((name) => {
    const look = [...presets, ...flightSuits].find((p) => p.name === name);
    if (!look) throw new Error(`No outfit is called ${name}`);
    return { name: `${name} `, outfit: look.outfit, views: [false] };
  });
  try {
    for (const { name, outfit, views } of [{ name: "", outfit: null, views: [false, true] }, ...looks]) {
      setOutfit(outfit);
      for (const pose of poses) for (const firstPerson of views) inspect(name, pose, firstPerson);
    }
  } finally {
    setOutfit(chosen);
    pilot.dispose();
  }
  return { id, verdict: issues.length ? "REVIEW" : "PASS", issues, seconds: (performance.now() - start) / 1000 };

  function inspect(look: string, pose: (typeof poses)[number], firstPerson: boolean) {
    pilot.setFirstPerson(firstPerson); pilot.update(pose.c); group.updateMatrixWorld(true);
    const view = firstPerson ? "seat" : "outside", at = `${look}${pose.name} ${view}`;
    for (const j of joints(pilot, pose.c)) {
      if (j.handMiss > l.hand) issues.push(`${at}: ${j.side} hand misses ${cm(j.handMiss)} cm`);
      const foot = firstPerson ? l.footSeat : l.footOutside;
      if (j.footMiss > foot) issues.push(`${at}: ${j.side} foot misses ${cm(j.footMiss)} cm`);
    }
    const points = skinPoints(pilot.root).filter((p) => !firstPerson || !/^(head|neck)$/.test(p.part));
    const eye = new T.Vector3(...pilot.seat.eye).add(new T.Vector3(...(!firstPerson && pilot.seat.outside || [0, 0, 0])));
    const canopy = headroom(eye, points, glass);
    if (canopy < l.headroom) issues.push(`${at}: head or arms through the canopy by ${cm(-canopy)} cm`);
    // From the seat the head folds away, with the camera inside the helmet, and the cockpit has its own seat.
    if (firstPerson) return;
    const rest = headrest(points, seat);
    if (rest < l.headrest) issues.push(`${at}: helmet ${cm(-rest)} cm into the headrest`);
    const hips = pilot.locate("hips");
    const below = seat.hit(new T.Ray(hips, new T.Vector3(0, -1, 0)), Infinity, 0);
    const sunk = below === undefined ? Infinity : hips.y - below.distance - Math.min(...points.filter((p) => p.part === "hips").map((p) => p.at.y));
    if (sunk > l.cushion) issues.push(`${at}: hips ${below === undefined ? "not over the seat" : `${cm(sunk)} cm into the cushion`}`);
    const touch = contact(points, seat);
    if (touch < l.touch) issues.push(`${at}: hovers ${cm(-touch)} cm over the seat`);
    const chest = pilot.locate("chest");
    const back = Math.max(...points.filter((p) => /^(spine|chest)$/.test(p.part) && Math.abs(p.at.y - chest.y) < 0.05).map((p) => p.at.z));
    const behind = seat.hit(new T.Ray(new T.Vector3(chest.x, chest.y, back - 0.05), new T.Vector3(0, 0, 1)), Infinity, 0);
    const gap = behind === undefined ? Infinity : behind.distance - 0.05;
    if (gap < l.back[0] || gap > l.back[1]) issues.push(`${at}: back ${behind === undefined ? "has no seat back behind it" : `${cm(gap)} cm from the seat back`}`);
  }
}

export function airframeText(report: AirframeReport) {
  const unique = [...new Set(report.issues.map((i) => i.replace(/^[\w -]+ (outside|seat): /, "$1: ").replace(/[\d.]+ cm/, "… cm")))];
  return [`${report.id}: ${report.verdict} | airframe seat | ${report.seconds.toFixed(2)} s | ${poses.length} poses × outside and seat, ${1 + otherPilots.length} pilots`, ...unique.slice(0, 4).map((i) => `    ${i}`), `  ${report.issues.length} findings in --json.`].join("\n");
}
