// Seats the pilot properly in the outside view. The airframe models' simple seats are older than the
// seated pilot, whose place comes from the cockpit, so each seat (and stick) moves to meet the pilot.
import * as T from "three";
import type { AircraftId } from "./aircraft";

type Range = readonly [number, number];
type Move = {
  parts: RegExp;
  /** Moves only the vertices in here, for a seat merged into a larger mesh. */
  box?: { x: Range; y: Range; z: Range };
  by: readonly [x: number, y: number, z: number];
  /** Three heights and where each goes, for a seat that has to stretch: its base, cushion top and headrest top. */
  heights?: readonly [base: Range, cushion: Range, headrest: Range];
};

/** In the airframe file's own units. A vertex follows the first move that holds it. */
const moves: Partial<Record<AircraftId, Move[]>> = {
  heron: [{ parts: /^Seat_(cushion|back|pedestal)_0_-?1$/, by: [0, -0.06, 0.73] }],
  f15c: [
    { parts: /^(Seat_pan|Ejection_handle)$/, by: [0, 0.105, -0.2] },
    { parts: /^(Seat_(back|bolster_Left|bolster_Right|headrest)|Ejection_seat_rail_(Left|Right))$/, by: [0, 0.105, -0.275] },
  ],
  peregrine: [
    { parts: /^(Control_stick|Seat_1_\|_Seats_\|_charcoal_textile)$/, box: { x: [-0.05, 0.05], y: [4.05, 4.68], z: [-9.98, -9.83] }, by: [0, -0.336, 0.045] },
    { parts: /^(Ejection_handle$|Seat_1_)/, box: { x: [-0.4, 0.4], y: [3.8, 5.2], z: [-9.94, -8.9] }, by: [0, 0, 0.385], heights: [[3.87, 3.7], [4.19, 3.81], [5.16, 5.1]] },
    // The cockpit floor's front edge, so the lowered seat stands on it.
    { parts: /^Cockpit_\|_Duct_interiors_/, box: { x: [-1, 1], y: [3.7, 3.9], z: [-10.9, -10.8] }, by: [0, -0.21, 0] },
  ],
  stormbird: [
    // The stick, to the pilot's hand on the right console.
    { parts: /^Airframe_mesh_[13]$/, box: { x: [-0.03, 0.03], y: [1.93, 2.44], z: [-5.9, -5.785] }, by: [0.35, -0.22, 0.19] },
    // The seat's floor rails stay, along with the pedals beside them.
    { parts: /^Airframe_mesh_1$/, box: { x: [-0.26, 0.26], y: [2.05, 2.97], z: [-5.83, -5.1] }, by: [0, 0, 0.29], heights: [[2.015, 1.945], [2.198, 1.993], [2.964, 2.93]] },
    { parts: /^Airframe_mesh_[0567]$/, box: { x: [-0.26, 0.26], y: [1.98, 2.97], z: [-5.83, -5.1] }, by: [0, 0, 0.29], heights: [[2.015, 1.945], [2.198, 1.993], [2.964, 2.93]] },
  ],
};

export function moveSeats(scene: T.Object3D, id: AircraftId) {
  const seat = moves[id];
  if (!seat) return;
  scene.updateMatrixWorld(true);
  const toScene = new T.Matrix4(), toNode = new T.Matrix4(), at = new T.Vector3();
  const within = (value: number, [min, max]: Range) => value >= min && value <= max;
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const own = seat.filter((move) => move.parts.test(node.name));
    if (!own.length) return;
    // Seats side by side share one geometry.
    const geometry: T.BufferGeometry = node.geometry.clone(), positions = geometry.attributes.position;
    toScene.copy(scene.matrixWorld).invert().multiply(node.matrixWorld);
    toNode.copy(toScene).invert();
    for (let i = 0; i < positions.count; i++) {
      at.fromBufferAttribute(positions, i).applyMatrix4(toScene);
      const move = own.find(({ box }) => !box || (within(at.x, box.x) && within(at.y, box.y) && within(at.z, box.z)));
      if (!move) continue;
      if (move.heights) {
        const [base, cushion, headrest] = move.heights, [low, high] = at.y < cushion[0] ? [base, cushion] : [cushion, headrest];
        at.y = T.MathUtils.mapLinear(at.y, low[0], high[0], low[1], high[1]);
      }
      at.add(new T.Vector3(...move.by)).applyMatrix4(toNode);
      positions.setXYZ(i, at.x, at.y, at.z);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    node.geometry = geometry;
  });
}
