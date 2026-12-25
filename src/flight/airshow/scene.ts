import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { V, coast } from "../../../scripts/tern-debut/coast";
import { grade } from "../../../scripts/tern-debut/grade";
import { sequenceEffects } from "../../../scripts/tern-debut/fx";
import { releases } from "../../../scripts/tern-debut/cuts";
import { displayRig, environment } from "../../../scripts/tern-debut/display";
import { ternWheels } from "../../aircraft/tern/wheels";
import { TernEffects } from "../../aircraft/tern/effects";
import type { PocketFlight } from "../game";
import type { Routine } from "./routine";
import { course } from "./course";
import { frame } from "./camera";
import { readout } from "../../aircraft/tern/readout";
import { flightTeam } from "./formation";

const { smoothstep: ss, degToRad: rad, radToDeg: deg, clamp } = T.MathUtils;
// The film uses a linear depth buffer. Pocket Flight uses logarithmic depth.
// Make all the film's world-space shaders agree with the aircraft's depth,
// including the reflector, rocks, runway, smoke, glow and airborne effects.
function matchDepth(scene: T.Scene) {
  const visited = new Set<T.ShaderMaterial>();
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const m = obj.material;
    if (!(m instanceof T.ShaderMaterial) || !m.depthTest || visited.has(m))
      return;
    visited.add(m);
    m.vertexShader =
      "#include <common>\n#include <logdepthbuf_pars_vertex>\n" +
      m.vertexShader.replace(/}\s*$/, "\n#include <logdepthbuf_vertex>\n}");
    m.fragmentShader =
      "#include <logdepthbuf_pars_fragment>\n" +
      m.fragmentShader.replace(/}\s*$/, "\n#include <logdepthbuf_fragment>\n}");
  });
}
/** The display clips animate the Tern's own crew. Leave the player's fitted
 * pilot on the flight rig so the lead and wingmen each have only one pilot. */
export function cloneAirshowJet(root: T.Group, player?: T.Object3D) {
  const jet = clone(root) as T.Group;
  // TernCrew seats the figure directly under root. SkeletonUtils preserves child order.
  if (player?.parent === root) jet.children[root.children.indexOf(player)].removeFromParent();
  const crew = jet.getObjectsByProperty("name", "Crew_mesh");
  return {
    jet,
    showCrew(visible: boolean) {
      for (const node of crew) node.visible = visible;
    },
  };
}

export async function prepareShow(game: PocketFlight) {
  const rig = game.aircraft.effects;
  if (!(rig instanceof TernEffects))
    throw Error("Choose the Tern 27 to fly the airshow.");
  const skies = await Promise.all(
    ["day", "dusk"].map(async (name) =>
      environment(
        await new HDRLoader().loadAsync("/assets/tern-sky-" + name + ".hdr"),
      ),
    ),
  );
  const renderer = game.renderer;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.04, 4200),
    focus = V();
  const sky = coast(scene),
    shore = course(scene);
  const plane = new T.Group();
  const { jet, showCrew } = cloneAirshowJet(rig.root, rig.pilotSkeleton?.root);
  // SkeletonUtils may express the menu's 180° yaw as two Euler half-turns.
  jet.quaternion.identity();
  plane.add(jet);
  scene.add(plane);
  const nodes = new Map<string, T.Object3D>();
  const hud = readout();
  const shared = new Set<T.Material | T.BufferGeometry>();
  jet.traverse((o) => {
    if (o.userData.control) nodes.set(o.userData.control, o);
    o.visible = true;
    o.frustumCulled = false;
    if (!(o instanceof T.Mesh)) return;
    shared.add(o.geometry);
    shared.add(o.material);
    o.castShadow = o.receiveShadow = !o.material.transparent;
    const m = o.material;
    if (m.name.includes("Flight readout")) {
      o.material = hud.material;
      o.renderOrder = 4;
      o.castShadow = false;
      return;
    }
    if (m.name.startsWith("Gear | ")) {
      // Use the show's own changing sky, leaving the free-flight rig intact.
      o.material = m.clone();
      o.material.envMap = null;
      return;
    }
    if (/Smoke quartz|Smoke visor|Flight instruments/.test(m.name)) {
      const mat = (o.material = m.clone());
      if (m.name.includes("Smoke quartz"))
        Object.assign(mat, {
          opacity: 0.3,
          roughness: 0.08,
          envMapIntensity: 2.4,
        });
      else if (m.name.includes("Smoke visor")) {
        // Keep the tinted alpha and environment reflections. Refracting this
        // small visor would allocate an extra render target for every camera.
        Object.assign(mat, {
          transmission: 0,
          roughness: 0.11,
          envMapIntensity: 2.5,
        });
      } else mat.emissiveIntensity = 1.25;
    }
  });
  const anim = displayRig({ scene: jet, animations: rig.animations }, nodes);
  const wheels = ternWheels(nodes);
  scene.add(wheels.contacts);
  const effects = sequenceEffects(scene, plane, nodes),
    team = flightTeam(scene, plane, jet);
  matchDepth(scene);
  const sun = new T.DirectionalLight(),
    rim = new T.DirectionalLight(0xa7c4e3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.00011;
  sun.shadow.normalBias = 0.009;
  Object.assign(sun.shadow.camera, {
    left: -11,
    right: 11,
    top: 11,
    bottom: -11,
    near: 1,
    far: 70,
  });
  sun.shadow.camera.updateProjectionMatrix();
  rim.position.set(6, 4, 4);
  scene.add(
    sun,
    sun.target,
    rim,
    new T.HemisphereLight(0xcddff2, 0x7994af, 0.31),
  );
  const fog = (scene.fog = new T.FogExp2(0xd2e4f0, 0.0012));
  let draw: ReturnType<typeof grade> | undefined,
    width = 0,
    height = 0;
  function render(r: Routine) {
    const canvas = renderer.domElement;
    if (!canvas.width || !canvas.height) return;
    const scale = Math.min(
      1,
      Math.sqrt(1300000 / (canvas.width * canvas.height)),
    );
    const w = Math.max(32, Math.round(canvas.width * scale)),
      h = Math.max(32, Math.round(canvas.height * scale));
    if (!draw || w !== width || h !== height) {
      draw?.dispose();
      width = w;
      height = h;
      draw = grade(renderer, w, h, 0);
    }
    camera.aspect = w / h;
    const dusk = r.act === 0 || r.act === 5 || (r.act === 4 && r.wave >= 3);
    const light = skies[+dusk],
      az = r.act === 0 ? -2.43 : dusk ? 1.37 : 1.77,
      alt = dusk ? 0.125 : 0.81;
    const dir = V(
        Math.cos(az) * Math.cos(alt),
        Math.sin(alt),
        Math.sin(az) * Math.cos(alt),
      ),
      yaw = light.lon - az;
    const b = r.formation;
    const eclipse = ss(b, 8.2, 10.6) * (1 - ss(b, 13.8, 16.4));
    const mist =
      r.act === 1
        ? 0.85 * Math.exp(-((r.elapsed - 0.49) ** 2) / 0.22) +
          (r.phase ? 0.73 * Math.exp(-((r.local - 1.63) ** 2) / 0.2) : 0)
        : 0;
    const spray = r.act === 2 ? 1 - ss(r.y, 6, 12) : 0;
    scene.environment = light.texture;
    scene.environmentRotation.y = yaw;
    scene.environmentIntensity =
      light.light * (dusk ? 0.62 : 0.51) * (1 - 0.43 * eclipse);
    sky(
      r.y,
      r.act === 0 ? r.time % 18 : r.time + 18,
      r.z,
      dusk,
      light.texture,
      light.light,
      yaw,
      dir,
      r.act !== 0,
      eclipse,
      mist,
    );
    sun.position.copy(dir).multiplyScalar(34);
    sun.color.set(dusk ? 0xffca92 : 0xffead4);
    sun.intensity =
      (dusk ? 4.1 : 3.2) * (1 - 0.67 * eclipse) * (1 - 0.86 * mist);
    rim.intensity = (dusk ? 1.16 : 0.75) + 0.72 * eclipse;
    fog.density = (r.act === 2 ? 0.0026 : 0.0012) + mist * 0.062;
    plane.rotation.set(-rad(r.pitch), rad(r.heading), rad(r.bank), "YXZ");
    if (r.passTime !== null) plane.quaternion.identity();
    const view = frame(r, camera, focus, plane);
    if (view.cockpit || !r.act) hud.update(r);
    plane.visible = !view.hide;
    showCrew(!view.cockpit);
    const { glass, gear, mixer, flight, weapons } = anim;
    glass.time = 2 + r.canopy * 2;
    gear.time = 4 * (1 - r.gear);
    flight.time = r.speed ? (r.time * 0.52) % 4 : 0;
    weapons.forEach((action, i) => {
      action.time =
        r.act === 5 || i < r.wave
          ? 3
          : r.passTime === null
            ? 0
            : clamp(r.passTime - releases[i] + 0.45, 0, 3);
    });
    mixer.update(0);
    wheels.pose(r.gear, r.act === 0 && r.phase < 3 ? r.z : undefined);
    wheels.project(r.act === 0 && r.y < 4 ? -r.y : undefined);
    for (const [key, node] of nodes)
      if (key.includes(" / ")) node.visible = node.scale.y > 0.0001;
    nodes
      .get("Exhaust • aperture")!
      .scale.set(1 + 0.135 * r.throttle, 1 + 0.135 * r.throttle, 1);
    shore.draw(r, plane.quaternion, spray);
    team(r, spray);
    const waiting = r.act === 4 && r.passTime === null && r.wave < 4;
    const shake = effects.update(
      r.passTime ?? 10 + (r.time % 15),
      waiting ? 24 : view.start,
      waiting ? 0 : view.local,
      r.throttle,
      camera.position,
      focus,
    );
    if (waiting)
      effects.drones.forEach((o, i) => {
        o.visible = i >= 8 * r.wave;
        o.position.z += 78 + 6 * Math.sin(r.time * 0.5);
      });
    camera.position.y += shake * Math.sin(r.time * 102);
    camera.position.x += shake * Math.cos(r.time * 59);
    const gate = view.cockpit ? 1.25 : r.passTime !== null ? 64 / 27 : 1.74;
    camera.fov = Math.min(
      110,
      deg(
        2 *
          Math.atan(
            Math.tan(rad(view.fov / 2)) * Math.max(1, gate / camera.aspect),
          ),
      ),
    );
    camera.updateProjectionMatrix();
    camera.lookAt(focus);
    camera.rotateZ(rad(view.tilt));
    draw(
      scene,
      camera,
      r.time,
      view.cockpit || (!r.act && r.phase === 1) ? 0.92 : dusk ? 0.7 : 0.75,
    );
  }
  function dispose() {
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = true;
    draw?.dispose();
    shore.dispose();
    hud.dispose();
    sun.shadow.dispose();
    anim.mixer.stopAllAction();
    anim.mixer.uncacheRoot(jet);
    const resources = new Set<
      T.Material | T.BufferGeometry | T.Texture | T.Skeleton
    >();
    for (const env of skies) resources.add(env.texture);
    scene.traverse((o) => {
      if (o instanceof T.Sprite) {
        if (o.material.map) resources.add(o.material.map);
        resources.add(o.material);
      }
      if (o instanceof T.InstancedMesh) o.dispose();
      if (o instanceof T.SkinnedMesh) resources.add(o.skeleton);
      if (!(o instanceof T.Mesh)) return;
      if (!shared.has(o.geometry)) resources.add(o.geometry);
      if (!shared.has(o.material)) {
        resources.add(o.material);
        if (o.material instanceof T.ShaderMaterial)
          for (const u of Object.values(o.material.uniforms) as T.IUniform[])
            if (u.value instanceof T.Data3DTexture) resources.add(u.value);
      }
    });
    for (const res of resources) res.dispose();
    scene.clear();
  }
  return { render, dispose };
}
