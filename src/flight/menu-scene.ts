import * as T from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import type { AircraftModel } from "../aircraft/aircraft";
import { coast } from "../../scripts/tern-debut/coast";
import { environment } from "../../scripts/tern-debut/display";
import { grade } from "../../scripts/tern-debut/grade";
import { islands } from "../../scripts/tern-debut/rocks";
import { water } from "../../scripts/tern-debut/water";

/** The cliffs repeat every 28 rows of 94 m, so wrapping by this distance leaves no gap. */
export const MENU_LOOP = 28 * 94;
const SPEED = 38;
const FOV = 30;
/** Camera direction from the plane: ahead of the wing, slightly above. Taken from the film's "Sea spray" shot. */
const VIEW = new T.Vector3(-0.82, 0.13, 0.56).normalize();
const MAX_PIXELS = 1_300_000;
const { degToRad: rad } = T.MathUtils;

/** Where a cliff at `z` sits relative to a plane that has flown `travel` metres. */
export const wrapAhead = (z: number, travel: number, length: number) =>
  T.MathUtils.euclideanModulo(z - travel + length / 2, length) - length / 2;

/** Camera distance at which a plane fills about three quarters of the window's width. */
export function menuFrame(size: { length: number; span: number }, aspect: number) {
  const across = size.length * Math.hypot(VIEW.x, VIEW.y) + size.span * VIEW.z * 0.5;
  return across / (0.74 * 2 * Math.tan(rad(FOV / 2)) * Math.min(aspect, 1.9));
}

/** Bounds of the solid airframe; flames, glass and hidden parts would throw off the framing. */
function airframe(group: T.Object3D) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert(),
    bounds = new T.Box3(),
    part = new T.Box3();
  group.traverseVisible((node) => {
    if (!(node instanceof T.Mesh) || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh) return;
    if (Array.isArray(node.material) || node.material.transparent) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    bounds.union(part.copy(node.geometry.boundingBox!).applyMatrix4(node.matrixWorld).applyMatrix4(inverse));
  });
  const size = bounds.getSize(new T.Vector3());
  return { length: size.z, span: size.x, center: bounds.getCenter(new T.Vector3()) };
}

const sky = async (name: "day" | "dusk") =>
  environment(await new HDRLoader().loadAsync(`/assets/tern-sky-${name}.hdr`));

export type MenuScene = Awaited<ReturnType<typeof loadMenuScene>>;

/** The airshow's sea and cliffs, flown past forever behind the main menu. */
export async function loadMenuScene() {
  const day = await sky("day");
  let dusk: typeof day | undefined, duskRequested = false, disposed = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(FOV, 1, 0.1, 4200),
    focus = new T.Vector3();
  const drawSky = coast(scene),
    sea = water(true),
    land = islands(true);
  // The arch and lighthouse stand in the flight path or block the camera.
  for (const name of ["Arch", "Cape", "Cape rock"]) land.getObjectByName(name)?.removeFromParent();
  const rows = land.children.map((node) => ({ cliff: node as T.Mesh, z: node.position.z }));
  scene.add(sea.mesh, land);
  // The plane is always nearest, so the scenery draws first with its own ordinary depth and the
  // plane starts from a clear buffer. Unlike the game's logarithmic depth, that lets the GPU skip
  // hidden sky, sea and rock instead of shading all of it.
  land.traverse((node) => { node.renderOrder = -4; });
  sea.mesh.renderOrder = -3;
  const backdrop = scene.children.find((node): node is T.Mesh<T.PlaneGeometry, T.ShaderMaterial> =>
    node instanceof T.Mesh && node.renderOrder === -99)!;
  backdrop.renderOrder = -2;
  backdrop.material.depthTest = true;
  const divider = new T.Mesh(new T.PlaneGeometry(0, 0), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  divider.renderOrder = -1;
  divider.frustumCulled = false;
  divider.onBeforeRender = (renderer) => renderer.clearDepth();
  scene.add(divider);
  const duskUniforms = [sea.mesh.material, rows[0].cliff.material].map((material) => (material as T.ShaderMaterial).uniforms.dusk);
  // The sea reflects the cliffs and sky; drawing the whole plane again for it would not be noticed.
  const reflect = sea.mesh.onBeforeRender;
  sea.mesh.onBeforeRender = (...args) => {
    const plane = shown?.group;
    if (plane) plane.visible = false;
    reflect.apply(sea.mesh, args);
    if (plane) plane.visible = true;
  };
  const sun = new T.DirectionalLight(),
    rim = new T.DirectionalLight(0xa7c4e3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.00011;
  sun.shadow.normalBias = 0.009;
  // Drawing the largest planes a second time for their shadow is most of a frame's cost. The sun
  // sways with the plane instead, so one shadow stays true; it is redrawn once a second for parts
  // that load late.
  sun.shadow.autoUpdate = false;
  rim.position.set(6, 4, 4);
  scene.add(sun, sun.target, rim, new T.HemisphereLight(0xcddff2, 0x7994af, 0.31));
  scene.fog = new T.FogExp2(0xd2e4f0, 0.0026);

  let draw: ReturnType<typeof grade> | undefined, width = 0, height = 0;
  let shown: AircraftModel | undefined, resize = true, frame = { length: 1, span: 1, center: new T.Vector3() };
  const direction = new T.Vector3(), attitude = new T.Euler(0, 0, 0, "YXZ");
  const level = new T.Quaternion().setFromEuler(attitude.set(rad(1.2), Math.PI, 0)).invert(), sway = new T.Quaternion();
  let shadowDrawn = "";

  function pose(aircraft: AircraftModel, time: number) {
    const model = aircraft.group;
    if (model.parent !== scene) scene.add(model);
    model.position.set(0, 0, 0);
    model.scale.setScalar(1);
    // The film flies toward +Z; the game's aircraft face -Z.
    attitude.set(rad(1.2) + Math.sin(time * 0.6) * 0.012, Math.PI, Math.sin(time * 0.45) * 0.06);
    model.quaternion.setFromEuler(attitude);
    model.visible = true;
    if (shown !== aircraft) {
      shown = aircraft;
      resize = true;
      // Parts keep arriving until the model is ready.
      void aircraft.ready.then(() => { resize = true; }, () => {});
    }
    if (resize) {
      resize = false;
      frame = airframe(model);
      const reach = Math.max(frame.length, frame.span) * 0.62;
      Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 70 });
      sun.shadow.camera.updateProjectionMatrix();
    }
    const distance = menuFrame(frame, camera.aspect);
    focus.copy(frame.center).applyQuaternion(model.quaternion);
    camera.position.copy(VIEW).multiplyScalar(distance).add(focus);
    camera.position.y += distance * 0.03 * Math.sin(time * 0.21);
    camera.position.z += distance * 0.07 * Math.sin(time * 0.13);
    // Look below the plane, so it sits above the title.
    focus.y -= distance * 0.045;
    camera.lookAt(focus);
    camera.rotateZ(rad(1.4 * Math.cos(time * 0.17)));
    camera.updateMatrixWorld();
  }

  return {
    camera,
    scene,
    render(renderer: T.WebGLRenderer, aircraft: AircraftModel, { time, night }: { time: number; night: boolean }) {
      const canvas = renderer.domElement;
      if (!canvas.width || !canvas.height) return;
      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (canvas.width * canvas.height)));
      const w = Math.max(32, Math.round(canvas.width * scale)),
        h = Math.max(32, Math.round(canvas.height * scale));
      if (!draw || w !== width || h !== height) {
        draw?.dispose();
        draw = grade(renderer, (width = w), (height = h), 2);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      if (night && !duskRequested) {
        duskRequested = true;
        sky("dusk").then(
          (loaded) => { if (disposed) loaded.texture.dispose(); else dusk = loaded; },
          () => { duskRequested = false; },
        );
      }
      const evening = night && !!dusk;
      const light = evening ? dusk! : day,
        azimuth = evening ? 1.37 : 1.77,
        altitude = evening ? 0.125 : 0.81,
        yaw = light.lon - azimuth;
      direction.set(Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude), Math.sin(azimuth) * Math.cos(altitude));
      scene.environment = light.texture;
      scene.environmentRotation.y = yaw;
      scene.environmentIntensity = light.light * (evening ? 0.62 : 0.51);
      sun.position.copy(direction).multiplyScalar(34);
      sun.color.set(evening ? 0xffca92 : 0xffead4);
      sun.intensity = evening ? 4.1 : 3.2;
      rim.intensity = evening ? 1.16 : 0.75;

      for (const uniform of duskUniforms) uniform.value = +evening;
      (scene.fog as T.FogExp2).color.set(evening ? 0xb99a86 : 0xd2e4f0);
      const refit = resize || shown !== aircraft;
      pose(aircraft, time);
      sway.copy(aircraft.group.quaternion).multiply(level);
      sun.position.applyQuaternion(sway);
      sun.shadow.camera.up.set(0, 1, 0).applyQuaternion(sway);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      const shadow = `${evening} ${Math.floor(time)}`;
      if (refit || shadow !== shadowDrawn) sun.shadow.needsUpdate = true;
      shadowDrawn = shadow;
      const travel = time * SPEED,
        above = 9 + Math.sin(time * 0.31);
      for (const { cliff, z } of rows) cliff.position.z = wrapAhead(z, travel, MENU_LOOP);
      land.position.y = -above;
      sea.update(above, travel, 0, 0);
      // Times under 18 s would draw the film's runway hills.
      drawSky(above, time + 18, travel, evening, light.texture, light.light, yaw, direction, true);
      draw(scene, camera, time, evening ? 0.7 : 0.75);
    },
    /** Frees the full-size drawing buffers while the menu is closed. */
    rest() {
      draw?.dispose();
      draw = undefined;
      shown = undefined;
    },
    dispose() {
      disposed = true;
      // The aircraft belongs to the game and may still be on show here.
      shown?.group.removeFromParent();
      draw?.dispose();
      day.texture.dispose();
      dusk?.texture.dispose();
      sea.mesh.dispose();
      sun.shadow.dispose();
      scene.traverse((node) => {
        if (node instanceof T.InstancedMesh) node.dispose();
        if (!(node instanceof T.Mesh)) return;
        node.geometry.dispose();
        for (const material of [node.material].flat()) material.dispose();
      });
    },
  };
}
