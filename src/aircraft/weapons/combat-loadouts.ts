import { Box3, Mesh, Object3D, Vector3 } from "three";
import { finchAttackHardpoints } from "../finch/attack";
import { F15C_MUZZLE } from "../../flight/cannon";
import {
  validateLoadout,
  type Hardpoint,
  type Loadout,
} from "../../flight/combat/loadout";

export type CombatAircraft = {
  hardpoints: Hardpoint[];
  loadout: Loadout;
  gun: [number, number, number] | null;
  /** Stores the model already shows, left on the aircraft instead of a stand-in. */
  keepStores?: string[];
};
const fighters = new Set(["f15c", "peregrine", "stormbird", "tomcat", "tern"]);
export function isFighter(id: string) {
  return fighters.has(id);
}
const registered = new Map<string, CombatAircraft>();
export function supportsCombat(id: string) {
  return fighters.has(id) || id === "finch-attack" || registered.has(id);
}
/** The attack-Finch owner can register its declared hardpoints and default loadout here. */
export function registerCombatAircraft(
  id: string,
  configuration: CombatAircraft,
) {
  const errors = validateLoadout(
    configuration.hardpoints,
    configuration.loadout,
  );
  if (errors.length) throw new Error(errors.join("; "));
  registered.set(id, configuration);
}

export function combatAircraft(
  id: string,
  root: Object3D,
): CombatAircraft | null {
  const supplied = registered.get(id);
  if (supplied) return supplied;
  if (id === "finch-attack")
    return {
      hardpoints: finchAttackHardpoints,
      // Rocket pods outboard, a missile on each inner pylon where the bombs hang
      // until bomb release exists.
      loadout: finchAttackHardpoints.map((point) => ({
        hardpoint: point.id,
        store: point.id.endsWith("outer") ? "rocket-pod-7" : "air-to-air",
      })),
      gun: null,
      keepStores: ["rocket-pod-7"],
    };
  if (!fighters.has(id)) return null;
  // Work in the aircraft frame even if it has already moved in the world.
  const tomcat = id === "tomcat";
  const flash = tomcat ? root.getObjectByName("Tomcat_flash") : undefined;
  if (tomcat && !flash) return null;
  root.updateWorldMatrix(true, true);
  const hardpoints: Hardpoint[] = [];
  const missiles = new Map<string, string>();
  if (id === "tern") {
    // Stable station order also identifies the rounds in saved replays.
    const rails = new Map<string, Object3D>();
    root.traverse((node) => {
      if (node.userData.weaponStore) rails.set(node.userData.asset_id, node);
    });
    const loadout: Loadout = [];
    for (const key of ["SBL-01", "SBL-02", "RME-01", "RME-02"]) {
      const rail = rails.get(key);
      if (!rail || !rail.children.some((node) => node instanceof Mesh)) return null;
      const store: unknown = rail.userData.storeLoad;
      if (store !== "sable" && store !== "air-to-air") return null;
      const position = root.worldToLocal(rail.getWorldPosition(new Vector3())).toArray();
      hardpoints.push({ id: rail.name, position, loads: [store] });
      loadout.push({ hardpoint: rail.name, store });
    }
    // The starboard cheek is 0.67 m from the centreline here.
    return { hardpoints, loadout, gun: [0.69, 0.15, -4] };
  }
  root.traverse((node) => {
    if (node.userData.weaponStore !== true) return;
    // Tomcat artwork has named, centred pivots shared with replay. Older
    // meshes have offsets, so their centres come from their bounding boxes.
    const box = tomcat ? null : new Box3().setFromObject(node);
    const position = new Vector3();
    if (box && !box.isEmpty()) box.getCenter(position);
    else node.getWorldPosition(position);
    root.worldToLocal(position);
    const station = tomcat ? node.name : `station-${hardpoints.length + 1}`;
    const load: unknown = node.userData.storeLoad;
    const missile = load === "rime-2" || load === "halcyon" || load === "jolt" ? load : "air-to-air";
    missiles.set(station, missile);
    hardpoints.push({
      id: station,
      position: [position.x, position.y, position.z],
      loads: ["rocket", missile],
    });
  });
  if (!hardpoints.length || (tomcat && hardpoints.length !== 6)) return null;
  const rocketStations = new Set<string>();
  for (const side of [-1, 1]) {
    const point = hardpoints.find(
      (point) => Math.sign(point.position[0]) === side,
    );
    if (point) rocketStations.add(point.id);
  }
  return {
    hardpoints,
    loadout: hardpoints.map((point) => ({
      hardpoint: point.id,
      store: rocketStations.has(point.id) ? "rocket" : missiles.get(point.id)!,
    })),
    gun: flash
      ? root.worldToLocal(flash.getWorldPosition(new Vector3())).toArray()
      : id === "f15c"
        ? [F15C_MUZZLE.x, F15C_MUZZLE.y, F15C_MUZZLE.z]
        : // Just outside the skin at z = -4, measured from each model.
          id === "peregrine" ? [1.6, 0.3, -4] : [1, 0, -4],
  };
}
