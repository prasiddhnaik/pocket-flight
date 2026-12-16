import { airshow } from "./airshow";
import { edit, markers, runningTime } from "./timeline";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { coast, V } from "./coast";
import { cuts, duration, releases, follows, fps } from "./cuts";
import { grade } from "./grade";
import { sequenceEffects } from "./fx";
import { titles } from "./titles";
import shots from "../../src/aircraft/tern/shots.json";
const { clamp, lerp, degToRad: rad, smoothstep } = T.MathUtils;

function environment(texture: T.DataTexture) {
  texture.wrapS = T.RepeatWrapping;
  texture.mapping = T.EquirectangularReflectionMapping;
  const { data, width, height } = texture.image;
  let sum = 0,
    n = 0,
    max = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < width * height; i += 5) {
    if (i >= (width * height) / 2) continue;
    const m = T.DataUtils.fromHalfFloat(data[i * 4 + 1]);
    if (m > max) {
      max = m;
      x = i % width;
      y = Math.floor(i / width);
    }
    sum += Math.min(m, 5);
    n++;
  }
  const lon = (x / width - 0.5) * Math.PI * 2,
    lat = (0.5 - y / height) * Math.PI;
  console.log("map", width, height, sum / n, max, lon, lat);
  return { texture, light: (0.43 * n) / sum, lon, lat };
}
async function prepare(w: number) {
  const h = Math.round((w * 27) / 64);
  const renderer = new T.WebGLRenderer({
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const s = new T.Scene(),
    camera = new T.PerspectiveCamera(25, w / h, 0.04, 4200);
  const [g, dawn, day, lettering] = await Promise.all([
    new GLTFLoader().loadAsync("/model.glb"),
    new HDRLoader().loadAsync("/dawn.hdr").then(environment),
    new HDRLoader().loadAsync("/day.hdr").then(environment),
    titles(ctx, w, h),
  ] as const);
  const render = grade(renderer, w, h),
    world = coast(s);
  const plane = new T.Group();
  s.add(plane);
  plane.add(g.scene);
  const nodes = new Map<string, T.Object3D>();
  const crew: T.Object3D[] = [];
  g.scene.traverse((obj) => {
    obj.frustumCulled = false;
    if (obj.userData.control) nodes.set(obj.userData.control, obj);
    if (obj.name === "Crew_mesh") crew.push(obj);
    if (!(obj instanceof T.Mesh)) return;
    const m = obj.material as T.MeshStandardMaterial;
    obj.castShadow = !m.transparent;
    obj.receiveShadow = !m.transparent;
    if (m.map) m.map.anisotropy = 8;
    if (m.transparent) {
      m.depthWrite = false;
      m.forceSinglePass = true;
      obj.renderOrder = 3;
    }
    if (m.name.includes("Smoke quartz")) {
      m.opacity = 0.3;
      m.roughness = 0.08;
      m.envMapIntensity = 2.4;
    }
    if (m.name.includes("Smoke visor")) {
      m.envMapIntensity = 2.5;
      m.roughness = 0.11;
    }
    if (
      m.name.includes("Flight instruments") ||
      m.name.includes("Flight readout")
    )
      m.emissiveIntensity = 1.25;
    if (m.name.startsWith("FX ")) {
      obj.renderOrder = 6;
      if (/Bloom|Glint/.test(m.name)) {
        m.blending = T.AdditiveBlending;
        m.color.setRGB(5, 2.3, 0.61);
        obj.renderOrder = 8;
      }
    }
  });
  console.log("controls", nodes.size, "crew", crew.length);
  const mixer = new T.AnimationMixer(g.scene);
  const bind = (name: string, condition: (id: string) => boolean) => {
    const orig = g.animations.find((c) => c.name === name)!;
    const keys = new Set(
      [...nodes].filter(([k]) => condition(k)).map(([, node]) => node.name),
    );
    const tracks = orig.tracks.filter(
      (tr) =>
        keys.has(tr.name.split(".")[0]) ||
        (name === "Canopy" && tr.name.startsWith("Crew_head.")),
    );
    if (!tracks.length) throw Error(name);
    const action = mixer.clipAction(
      new T.AnimationClip(name, orig.duration, tracks),
    );
    action.play().setLoop(T.LoopOnce, 1);
    action.paused = action.clampWhenFinished = true;
    return action;
  };
  const glass = bind("Canopy", (k) => k === "Canopy" || k === "Look");
  const flight = bind("Flight controls", (k) =>
    /^(Flap|Aileron|Tailplane|Rudder|Pulse|Stick|Wrist|Throttle)/.test(k),
  );
  const gear = bind("Gear retract", () => true);
  const weapons = shots.cues.map(({ id }) =>
    bind("Fire " + id, (k) => k.includes(id)),
  );
  const sun = new T.DirectionalLight(0xffe6c7, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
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
  s.add(sun);
  s.add(sun.target);
  const rim = new T.DirectionalLight(0xa7c4e3, 1.12);
  rim.position.set(-9, 5, 5);
  s.add(rim);
  const fill = new T.HemisphereLight(0xcddff2, 0x7994af, 0.31);
  s.add(fill);
  s.fog = new T.FogExp2(0xb1ada9, 0.0019);
  const effects = sequenceEffects(s, plane, nodes);
  const show = airshow(s, plane, g.scene);
  const set = (frame: number) => {
    show.hide();
    camera.up.set(0, 1, 0);
    const fog = s.fog as T.FogExp2;
    fog.color.set(0xb1ada9);
    fog.density = 0.0019;
    const clock = frame / fps,
      { source, scene: extra } = edit(clock);
    const t = extra ? source : Math.round(source * fps * 1e6) / 1e6 / fps,
      i = cuts.findLastIndex((c) => c.start <= t),
      cut = cuts[i];
    const local = t - cut.start,
      len = (cuts[i + 1]?.start ?? duration) - cut.start;
    const u = local / len,
      f = 0.66 * u + 0.34 * smoothstep(u, 0, 1);
    const v = Array.from({ length: 8 }, (_, i) =>
      lerp(cut.from[i] ?? 0, cut.to[i] ?? 0, f),
    );
    const early = t < 18,
      late = t >= 40,
      twilight = early || late;
    const location = twilight ? dawn : day;
    const az = late ? 1.37 : early ? -2.43 : 1.77,
      alt = twilight ? 0.125 : 0.81;
    const direct = V(
      Math.cos(az) * Math.cos(alt),
      Math.sin(alt),
      Math.sin(az) * Math.cos(alt),
    );
    const yaw = location.lon - az;
    const height =
      t < 14.5
        ? 2.444
        : t < 18
          ? lerp(3.84, 50, f)
          : 685 + 20 * Math.sin(t * 0.4);
    const travel = early
      ? t < 12.5
        ? 0
        : t < 14.5
          ? 5 * local * local
          : 20 + local * 72
      : t * 125;
    if (s.environment !== location.texture) s.environment = location.texture;
    s.environmentRotation.y = yaw;
    s.environmentIntensity = location.light * (twilight ? 0.62 : 0.51);
    world(
      height,
      t,
      travel,
      twilight,
      location.texture,
      location.light,
      yaw,
      direct,
    );
    sun.position.copy(direct).multiplyScalar(34);
    sun.color.set(twilight ? 0xffca92 : 0xffead4);
    sun.intensity = twilight ? 4.1 : 3.2;
    rim.position.set(6, 4, 4);
    rim.intensity = twilight ? (i === 2 ? 2.5 : 1.16) : i === 7 ? 1.35 : 0.75;
    plane.visible = !(i === 8 || follows.includes(cut.start));
    plane.rotation.set(
      rad(-cut.pitch),
      0,
      rad(lerp(cut.bank, cut.end, f)),
      "YXZ",
    );
    for (const c of crew) c.visible = i !== 3;
    glass.time = clamp(2 + (t - 7) * 0.76, 2, 4);
    flight.time = t < 12.5 ? 0 : ((extra ? clock : t) * 0.52) % 4;
    gear.time = 4 * clamp((t - 14.55) / 3.3, 0, 1);
    weapons.forEach((a, n) => (a.time = clamp(t - releases[n] + 0.45, 0, 3)));
    mixer.update(0);
    const power =
      t < 12.5
        ? 0.03
        : t < 14.5
          ? smoothstep(local, 0.06, 1.26)
          : t < 21.5
            ? 0.91
            : t < 44.5
              ? 0.55
              : 0.84;
    nodes
      .get("Exhaust • aperture")!
      .scale.set(1 + 0.135 * power, 1 + 0.135 * power, 1);
    plane.position.set(0, 0, 0);
    if (i === 16 && t > 43.08) {
      const p = (t - 43.08) / 1.42;
      plane.visible = true;
      plane.position.set(-4.7 + 9 * p, -12 + 19 * p, 11 + 38 * p);
      plane.rotation.set(-0.19, 0.29, -0.77 + 1.36 * p);
    }
    camera.position.set(v[0], v[1], v[2]);
    if (i === 14)
      camera.position
        .sub(V(0, 0, 47))
        .applyAxisAngle(V(1, 0, 0), 0.79)
        .add(V(0, 0, 47));
    const focus = V(v[3], v[4], v[5]);
    if (i === 14)
      focus
        .sub(V(0, 0, 47))
        .applyAxisAngle(V(1, 0, 0), 0.79)
        .add(V(0, 0, 47));
    const tremor = effects.update(
      t,
      cut.start,
      local,
      power,
      camera.position,
      focus,
    );
    if (extra) {
      const a = show.stage(extra, camera, focus);
      world(
        a.alt,
        clock,
        a.travel,
        extra.evening,
        location.texture,
        location.light,
        yaw,
        direct,
        a.marine,
        a.eclipse,
        a.mist,
      );
      for (const c of crew) c.visible = !a.cockpit;
      fog.color.set(0xd2e4f0);
      fog.density = (a.marine ? 0.0026 : 0.0012) + a.mist * 0.062;
      sun.intensity *= (1 - 0.67 * a.eclipse) * (1 - 0.86 * a.mist);
      rim.intensity += 0.72 * a.eclipse;
      s.environmentIntensity *= 1 - 0.43 * a.eclipse;
      camera.fov = a.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(focus);
      camera.rotateZ(rad(a.bank));
      camera.updateMatrixWorld();
      plane.updateMatrixWorld();
      return { i: -1, local: extra.local, len, t: clock, exp: a.exposure };
    }
    camera.position.y +=
      0.007 * Math.sin(t * 5.56) + tremor * Math.sin(t * 102);
    camera.position.x += 0.004 * Math.cos(t * 3.36) + tremor * Math.cos(t * 59);
    camera.fov = v[6];
    camera.updateProjectionMatrix();
    camera.lookAt(focus);
    camera.rotateZ(rad(v[7] + 0.13 * Math.sin(t * 1.9)));
    camera.updateMatrixWorld();
    plane.updateMatrixWorld();
    return {
      i,
      local,
      len,
      t,
      exp:
        i === 3
          ? 0.98
          : i === 2
            ? 0.94
            : i === 7
              ? 0.91
              : twilight
                ? 0.7
                : 0.75,
    };
  };
  const renderFrame = (idx: number) => {
    const { i, t, local, len } = set(idx);
    // Sample the fast pan more densely to keep a single continuous silhouette.
    const tracking = i >= 0 && follows.includes(cuts[i].start) && local < 1.5;
    const samples = w < 1920 ? 1 : tracking ? 11 : 3;
    const spacing = tracking ? 0.015 : i < 0 ? 0.096 : 0.163;
    for (let j = 0; j < samples; j++) {
      const { t: at, exp } = set(
        idx + (j - (samples - 1) / 2) * spacing * (local === 0 ? 0 : 1),
      );
      render(s, camera, at, exp);
      ctx.globalAlpha = 1 / (j + 1);
      ctx.drawImage(renderer.domElement, 0, 0);
    }
    ctx.globalAlpha = 1;
    if (i >= 0) lettering(t, i, local, len);
    return canvas.toDataURL("image/jpeg", 0.977);
  };
  const bake = (n: number) => {
    const xyz = (o: T.Object3D) =>
      [
        ...o.position.toArray(),
        ...o.quaternion.toArray(),
        ...o.scale.toArray(),
      ].map((a) => +a.toFixed(6));
    const geo = effects.template.children.map((o) => {
      if (!(o instanceof T.Mesh)) throw new Error("Expected drone mesh");
      o.updateMatrix();
      const g = o.geometry.clone().applyMatrix4(o.matrix);
      return {
        points: Array.from(g.attributes.position.array),
        triangles: Array.from(g.index.array),
        color: o.material.color.toArray(),
      };
    });
    return {
      landscape: show.landscape(),
      cuts: markers,
      fps,
      geo,
      frames: Array.from({ length: n }, (_, k) => {
        set(k);
        return {
          coast: show.coast.visible ? xyz(show.coast) : null,
          trails: show.trails(),
          crew: crew[0].visible,
          wingmen: [0, 1].map((j) =>
            show.partners[j]?.visible ? xyz(show.partners[j]) : null,
          ),
          eye: xyz(camera),
          fov: camera.fov,
          air: xyz(plane),
          visible: plane.visible,
          drone: effects.poses(),
          follow: effects.followPose(),
          nodes: [...nodes.values()].map(xyz),
        };
      }),
      followIds: shots.cues.map((c) => c.id),
      names: [...nodes.keys()],
    };
  };
  Object.assign(window, { renderFrame, bake });
  return runningTime * fps;
}
Object.assign(window, { prepare });
