import { TernEffects } from "./tern/effects";
import { TomcatEffects } from "./tomcat/effects";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as T from "three";
import { CockpitDisplays } from "./cockpit-displays";
import { CockpitInterior } from "./cockpit-interior";
import { cockpitSpecs } from "./cockpit-specs";
import { cockpitDriver, type CockpitSpec, type CockpitState } from "./cockpit-state";
import { refineAircraftMaterials as prepareAircraftMaterials } from "./aircraft-materials";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AureliaEffects } from "./aurelia/aurelia-effects";
import { AureliaFlightDisplays } from "./aurelia/flight-displays";
import { aureliaFlightOffsetY } from "./aurelia/flight-model";
import { loadPilot, Pilot } from "./pilot";
import { JetEffects } from "./jet-effects";
import { STORMBIRD_CENTER, stormbirdLayout } from "./stormbird/stormbird-config";
export type AircraftId = "finch" | "peregrine" | "aurelia" | "stormbird" | "heron" | "f15c" | "tomcat" | "tern";
import { F15CEffects } from "./f15c/effects";
import { f15cControlSurfaces } from "./f15c/mechanisms";
import { addAircraftStores } from "./aircraft-stores";
import { FINCH_ATTACK_ROOT, type FinchVariant, finchAttackStores, paintFinchAttack, removeRegistration } from "./finch/attack";
export const isPropellerAircraft = (id: AircraftId) => id === "finch" || id === "heron";
export const JET_SCALE = 0.7;
export const JET_CENTER = 2.3;
// The Heron's front seats overlap its panel; moved aft and down, they meet the seated pilot under the cabin roof.
const HERON_SEAT_SHIFT = new T.Vector3(0, -0.06, 0.7);
const HERON_SEATS = ["Seat_cushion_0_-1", "Seat_back_0_-1", "Seat_pedestal_0_-1", "Seat_cushion_0_1", "Seat_back_0_1", "Seat_pedestal_0_1"];
export const moveHeronSeats = (scene: T.Object3D) => { for (const name of HERON_SEATS) scene.getObjectByName(name)!.position.add(HERON_SEAT_SHIFT); };
import { controlSurfaces } from "./finch/control-surfaces";
import { propellerAnimation } from "./finch/propeller";
export const paints = [
  { name: "Sunrise", color: "#eab34c", dark: "#bc702f" },
  { name: "Lagoon", color: "#48b9b1", dark: "#1f746e" },
  { name: "Coral", color: "#e67862", dark: "#a64335" },
  { name: "Cloud", color: "#e8e4d8", dark: "#7b898b" },
  { name: "Midnight", color: "#526980", dark: "#2a3b50" },
];
export const AIRCRAFT_URL = "/assets/finch-u2.glb";
export { refineAircraftMaterials as prepareAircraftMaterials } from "./aircraft-materials";
export function disposeAircraft(root: T.Object3D, disposeTextures = true) {
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  root.traverse((object) => {
    if (!(
      object instanceof T.Mesh ||
      object instanceof T.Points ||
      object instanceof T.Sprite
    ))
      return;
    if (!(object instanceof T.Sprite)) object.geometry.dispose();
    for (const m of Array.isArray(object.material)
      ? object.material
      : [object.material])
      materials.add(m);
  });
  for (const material of materials) {
    for (const value of Object.values(material))
      if (value instanceof T.Texture) textures.add(value);
    material.dispose();
  }
  if (disposeTextures) textures.forEach((texture) => texture.dispose());
}
export function makeAircraft(paintIndex = 0, id: AircraftId = "finch", variant: FinchVariant = "trainer") {
  const attack = id === "finch" && variant === "attack";
  const group = new T.Group();
  group.name = `PocketFlight_${id}${attack ? "_attack" : ""}`;
  let scene: T.Object3D | null = null;
  let selectedPaint = paintIndex;
  let disposed = false;
  const livery = new Set<T.MeshStandardMaterial>();
  const restPositions = new Map<string, T.Vector3>();
  const controls = new Map<string, T.Object3D>();
  const f15Surfaces = f15cControlSurfaces(controls);
  const model = {
    group,
    id,
    displays: null as CockpitDisplays | AureliaFlightDisplays | null,
    interior: null as CockpitInterior<CockpitState> | null,
    pilot: null as Pilot | null,
    get pilotSkeleton() {
      return this.effects instanceof TernEffects ? this.effects.pilotSkeleton : this.pilot?.skeleton;
    },
    cockpit: (cockpitSpecs[id] ?? null) as CockpitSpec | null,
    effects: null as JetEffects | AureliaEffects | F15CEffects | TomcatEffects | TernEffects | null,
    cameraScale: id === "tern" ? 1 : id === "f15c" ? 1.9 : id === "aurelia" ? 1.8 : id === "heron" ? 1.55 : id === "finch" ? 1 : 1.4,
    wings: [new T.Group(), new T.Group()] as T.Object3D[],
    gear: new T.Group() as T.Object3D,
    propeller: new T.Group() as T.Object3D,
    propellerMotion: propellerAnimation(id === "heron" ? { radius: 1.32, blades: 4, idleRpm: 600, maxRpm: 1900 } : undefined),
    ready: Promise.resolve(),
    controls,
    surfaces: id === "f15c" ? f15Surfaces : controlSurfaces(controls),
    setConfiguration(flaps: number, steering = 0) {
      if (id === "f15c") {
        f15Surfaces.setFlaps(flaps);
        return;
      }
      if (id !== "heron") return;
      for (const name of ["Flap_Left", "Flap_Right"]) {
        const node = controls.get(name);
        if (node) node.rotation.x = T.MathUtils.degToRad(35 * T.MathUtils.clamp(flaps, 0, 1));
      }
      const nose = controls.get("Front_Wheel_Steering");
      if (nose) nose.rotation.y = T.MathUtils.degToRad(25 * steering);
    },
    variant: (attack ? "attack" : "trainer") as FinchVariant,
    setPaint(index: number) {
      selectedPaint = index;
      if (attack) {
        if (scene) paintFinchAttack(scene, index);
        return;
      }
      livery.forEach((material) => material.color.set(paints[index].color));
    },
    bodyCompression(meters: number, suspensionResolved = false) {
      if (id === "tern" || id === "tomcat") return T.MathUtils.clamp(meters, 0, 0.155);
      if (suspensionResolved) return 0;
      // Finch has authored telescoping carriers. Stormbird contact already
      // includes its oleo stroke; the other jets have rigid exported legs.
      return id === "finch" ? T.MathUtils.clamp(meters, 0, 0.16) : 0;
    },
    setSuspension(meters: number) {
      if (id === "heron") return; // Rigid fixed legs; contact datums match the CAD.
      const travel = T.MathUtils.clamp(meters, 0, 0.16);
      if (model.effects) {
        if (id === "tern") model.effects.setSuspension(model.bodyCompression(meters));
        else model.effects.setSuspension(id === "stormbird" || id === "tomcat" ? travel : 0);
        return;
      }
      for (const name of [
        "Suspension_Main_Left",
        "Suspension_Main_Right",
        "Suspension_Nose",
      ]) {
        const node = model.controls.get(name),
          rest = restPositions.get(name);
        if (!node || !rest) continue;
        node.position.copy(rest);
        node.position.y += travel;
        if (name !== "Suspension_Nose")
          node.position.x += (name.endsWith("Left") ? 1 : -1) * travel * 0.65;
      }
    },
    dispose() {
      disposed = true;
      model.displays?.dispose();
      model.interior?.dispose();
      model.pilot?.dispose();
      if (model.effects instanceof F15CEffects || model.effects instanceof TernEffects) model.effects.dispose();
      disposeAircraft(group);
    },
  };
  const loader = new GLTFLoader();
  if (id === "tomcat" || id === "tern") loader.setMeshoptDecoder(MeshoptDecoder);
  const airframe = loader.loadAsync(
      id === "tern" ? "/assets/tern-27.glb" : id === "tomcat"
        ? "/assets/tomcat-205.glb"
        : id === "f15c"
        ? "/assets/f15c-eagle.glb"
        : id === "heron"
        ? "/assets/heron-ut9.glb"
        : id === "stormbird"
        ? "/assets/stormbird-hx40.gltf"
        : id === "aurelia"
          ? "/assets/aurelia-phenom300e.glb"
          : id === "peregrine"
            ? "/assets/peregrine-hx27.glb"
            : AIRCRAFT_URL,
    )
    .then((gltf) => {
      if (disposed) {
        disposeAircraft(gltf.scene);
        return;
      }
      scene = gltf.scene;
      if (id === "tern") {
        // The pilot, cockpit and the two animated skins ship with this model.
        gltf.scene.rotation.y = Math.PI;
        const tern = new TernEffects(gltf.scene, gltf.animations);
        model.effects = tern;
        model.gear = tern.gear;
        model.wings = tern.wings;
        group.add(gltf.scene, tern.exhaust, tern.wheels.contacts);
        return tern.crewReady;
      }
      // The attack variant's root name selects its tactical finish.
      const finchRoot = attack ? gltf.scene.getObjectByName("Finch_U2") : undefined;
      if (finchRoot) finchRoot.name = FINCH_ATTACK_ROOT;
      // Tomcat's instrument glass, cockpit paint and animated dials ship in the GLB.
      if (id !== "tomcat") prepareAircraftMaterials(gltf.scene);
      if (id !== "aurelia" && id !== "tomcat") model.displays = new CockpitDisplays(gltf.scene, id);
      if (model.cockpit) model.interior = new CockpitInterior(gltf.scene, cockpitDriver(model.cockpit));
      group.add(gltf.scene);
      if (id === "heron") moveHeronSeats(gltf.scene);
      // The rigged pilot replaces the F-15C's simple mannequin.
      if (id === "f15c") gltf.scene.traverse((node) => { if (node.name.startsWith("Pilot_")) node.visible = false; });
      const part = (name: string) => {
        const node = gltf.scene.getObjectByName(name);
        if (!node) throw new Error(`The ${id} aircraft is missing ${name}.`);
        return node;
      };
      model.wings = [part("Wing_Left"), part("Wing_Right")];
      model.gear = part("LandingGear");
      if (id === "tomcat") {
        model.effects = new TomcatEffects(gltf.scene);
        return;
      }
      if (id === "f15c") {
        for (const name of ["Aileron_Left", "Aileron_Right", "Flap_Left", "Flap_Right", "Stabilator_Left", "Stabilator_Right", "Rudder_Left", "Rudder_Right", "Canopy", "Airbrake", "Gear_Nose", "Gear_Left", "Gear_Right"])
          controls.set(name, part(name));
        model.effects = new F15CEffects(gltf.scene, gltf.animations);
        model.effects.reset();
        addAircraftStores(gltf.scene, id);
        return;
      }
      if (id === "stormbird") {
        gltf.scene.position.y = -STORMBIRD_CENTER;
        model.effects = new JetEffects(gltf.scene, stormbirdLayout);
        addAircraftStores(gltf.scene, id);
        return;
      }
      if (id === "aurelia") {
        gltf.scene.position.y = aureliaFlightOffsetY;
        model.effects = new AureliaEffects(gltf.scene, gltf.animations);
        model.displays = new AureliaFlightDisplays(gltf.scene, () => model.effects!.motion);
        return;
      }
      if (id === "peregrine") {
        gltf.scene.scale.setScalar(JET_SCALE);
        gltf.scene.position.y = -JET_CENTER * JET_SCALE;
        gltf.scene.traverse((node) => {
          if (node instanceof T.Mesh) {
            for (const material of Array.isArray(node.material)
              ? node.material
              : [node.material]) {
              if (
                material instanceof T.MeshStandardMaterial &&
                material.name.startsWith("Glass")
              ) {
                material.side = T.FrontSide;
                material.opacity = 0.22;
              }
            }
          }
        });
        model.effects = new JetEffects(gltf.scene);
        addAircraftStores(gltf.scene, id);
        return;
      }
      model.propeller = part("Propeller");
      model.propellerMotion.bind(model.propeller);
      for (const name of [
        "Aileron_Left",
        "Aileron_Right",
        "Flap_Left",
        "Flap_Right",
        "Elevator",
        "Rudder",
        "Wheel_Main_Left",
        "Wheel_Main_Right",
        "Wheel_Front",
        "Front_Wheel_Steering",
        "Suspension_Main_Left",
        "Suspension_Main_Right",
        "Suspension_Nose",
      ])
        model.controls.set(name, part(name));
      gltf.scene.traverse((object) => {
        if (!(object instanceof T.Mesh)) return;
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          if (
            material instanceof T.MeshStandardMaterial &&
            material.name.startsWith("Livery • coastal")
          )
            livery.add(material);
        }
      });
      for (const [name, node] of model.controls)
        restPositions.set(name, node.position.clone());
      if (attack) {
        removeRegistration(gltf.scene);
        addAircraftStores(gltf.scene, id, finchAttackStores());
      }
      model.surfaces.apply(model.surfaces.snapshot());
      model.setPaint(selectedPaint);
    });
  // Fetch the pilot alongside the plane. Attach it after the airframe so
  // the first child stays the airframe for batching, and wait for the seat pose.
  if (id === "tern") {
    model.ready = airframe; // Includes its own animated crew.
  } else {
    const pilot = loadPilot();
    model.ready = Promise.all([airframe, pilot]).then(() => {
      if (disposed) return;
      model.pilot = new Pilot(group, id, pilot);
      return model.pilot.ready;
    });
  }
  return model;
}
export type AircraftModel = ReturnType<typeof makeAircraft>;
