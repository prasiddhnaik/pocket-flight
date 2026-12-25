// Pilot fit for aircraft without a detail cockpit: the Finch (and its attack variant) and the Heron
// seat the pilot in the airframe model's own seat, under its own canopy or cabin roof.
import * as T from "three";
import { loadGeometryOnly } from "../geometry-loader";
import { Pilot } from "../../src/aircraft/pilot";
import { moveHeronSeats } from "../../src/aircraft/aircraft";
import { FINCH_ATTACK_ROOT, finchAttackStores } from "../../src/aircraft/finch/attack";
import { addAircraftStores } from "../../src/aircraft/aircraft-stores";
import { faces, skinPoints, Tree, type SkinPoint } from "./geometry";
import { joints, poses } from "./checks";

export const airframeIds = ["finch", "finch-attack", "heron"] as const;
export type AirframeId = typeof airframeIds[number];
export type AirframeReport = { id: AirframeId; verdict: "PASS" | "NEAR PASS" | "REVIEW"; issues: string[]; seconds: number };

// Metres. The Finch's outside figure sits back in its seat with the boots short of the pedals (12 Nov 2026).
const limits = {
  finch: { canopy: 0, cushion: 0.04, back: [-0.02, 0.03], hand: 0.05, footSeat: 0.035, footOutside: 0.2 },
  heron: { canopy: 0, cushion: 0.04, back: [-0.02, 0.05], hand: 0.05, footSeat: 0.035, footOutside: 0.035 },
} as const;
const cm = (m: number) => (m * 100).toFixed(1);

export async function airframe(id: AirframeId) {
  const group = new T.Group();
  const { scene } = await loadGeometryOnly(new URL(`../../public/assets/${id === "heron" ? "heron-ut9" : "finch-u2"}.glb`, import.meta.url));
  group.add(scene);
  if (id === "heron") moveHeronSeats(scene);
  if (id === "finch-attack") {
    scene.getObjectByName("Finch_U2")!.name = FINCH_ATTACK_ROOT;
    if (!addAircraftStores(scene, "finch", finchAttackStores())) throw new Error("Finch attack stores did not attach");
  }
  const glass: T.Mesh[] = [], seat: T.Mesh[] = [];
  const roof = id === "heron" ? /^(Cabin_liner|Windshield|Windshield_post|Window_frames)$/ : /^Glass_Cabin/;
  const seatPart = id === "heron" ? /^Seat_(cushion|back)_0_-1$/ : /^Seat_Left/;
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    let named: T.Object3D | null = node;
    while (named && !seatPart.test(named.name) && named !== scene) named = named.parent;
    if (roof.test(node.name)) glass.push(node);
    else if (named && named !== scene) seat.push(node);
  });
  if (!glass.length || !seat.length) throw new Error(`${id}: canopy or seat meshes not found`);
  const pilot = new Pilot(group, id === "heron" ? "heron" : "finch", loadGeometryOnly(new URL("../../public/assets/pilot/fighter-pilot.glb", import.meta.url)));
  await pilot.ready;
  // Only the triangles round the seat: the Heron's cabin liner spans the whole fuselage.
  const around = new T.Box3().setFromCenterAndSize(new T.Vector3(...pilot.seat.eye), new T.Vector3(1.6, 2.4, 2));
  return { group, pilot, glass: near(glass, around), seat: near(seat, around) };
}
const near = (meshes: T.Mesh[], box: T.Box3) => new Tree(meshes.flatMap((mesh) => faces(mesh).faces.filter((f) => f.box.intersectsBox(box))));

/** The smallest gap in metres from the head and shoulders to the canopy, along rays from the eye. Negative is through it. */
export function headroom(eye: T.Vector3, points: SkinPoint[], canopy: Tree) {
  const ray = new T.Ray(eye);
  let gap = Infinity;
  for (const p of points) {
    if (!/^(head|neck|clavicle_.|chest|upperarm_.)$/.test(p.part)) continue;
    const length = ray.direction.subVectors(p.at, eye).length();
    if (length < 0.03 || length > 0.6) continue;
    ray.direction.normalize();
    // Glass farther off than the smallest gap so far cannot lower it.
    const hit = canopy.hit(ray, gap + length, 0);
    if (hit) gap = Math.min(gap, hit.distance - length);
  }
  return gap;
}

/** Checks one airframe in every control pose, outside and from the seat. */
export async function checkAirframe(id: AirframeId): Promise<AirframeReport> {
  const start = performance.now(), l = limits[id === "heron" ? "heron" : "finch"];
  const { group, pilot, glass, seat } = await airframe(id);
  const issues: string[] = [];
  for (const pose of poses) for (const firstPerson of [false, true]) {
    pilot.setFirstPerson(firstPerson); pilot.update(pose.c); group.updateMatrixWorld(true);
    const view = firstPerson ? "seat" : "outside", at = `${pose.name} ${view}`;
    for (const j of joints(pilot, pose.c)) {
      if (j.handMiss > l.hand) issues.push(`${at}: ${j.side} hand misses ${cm(j.handMiss)} cm`);
      const foot = firstPerson ? l.footSeat : l.footOutside;
      if (j.footMiss > foot) issues.push(`${at}: ${j.side} foot misses ${cm(j.footMiss)} cm`);
    }
    // The head folds away from the seat, where the camera sits inside the helmet: body checks are outside only.
    if (firstPerson) continue;
    const points = skinPoints(pilot.root);
    const eye = new T.Vector3(...pilot.seat.eye).add(new T.Vector3(...(pilot.seat.outside ?? [0, 0, 0])));
    const canopy = headroom(eye, points, glass);
    if (canopy < l.canopy) issues.push(`${at}: head through the canopy by ${cm(-canopy)} cm`);
    const hips = pilot.locate("hips");
    const below = seat.hit(new T.Ray(hips, new T.Vector3(0, -1, 0)), Infinity, 0);
    const sunk = below === undefined ? Infinity : hips.y - below.distance - Math.min(...points.filter((p) => p.part === "hips").map((p) => p.at.y));
    if (sunk > l.cushion) issues.push(`${at}: hips ${below === undefined ? "not over the seat" : `${cm(sunk)} cm into the cushion`}`);
    const chest = pilot.locate("chest");
    const back = Math.max(...points.filter((p) => /^(spine|chest)$/.test(p.part) && Math.abs(p.at.y - chest.y) < 0.05).map((p) => p.at.z));
    const behind = seat.hit(new T.Ray(new T.Vector3(chest.x, chest.y, back - 0.05), new T.Vector3(0, 0, 1)), Infinity, 0);
    const gap = behind === undefined ? Infinity : behind.distance - 0.05;
    if (gap < l.back[0] || gap > l.back[1]) issues.push(`${at}: back ${behind === undefined ? "has no seat back behind it" : `${cm(gap)} cm from the seat back`}`);
  }
  pilot.dispose();
  return { id, verdict: issues.length ? "REVIEW" : "PASS", issues, seconds: (performance.now() - start) / 1000 };
}

export function airframeText(report: AirframeReport) {
  const unique = [...new Set(report.issues.map((i) => i.replace(/^[\w-]+ (outside|seat): /, "$1: ").replace(/[\d.]+ cm/, "… cm")))];
  return [`${report.id}: ${report.verdict} | airframe seat | ${report.seconds.toFixed(2)} s | ${poses.length} poses × outside and seat`, ...unique.slice(0, 4).map((i) => `    ${i}`), `  ${report.issues.length} findings in --json.`].join("\n");
}
