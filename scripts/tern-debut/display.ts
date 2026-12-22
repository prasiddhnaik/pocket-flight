import * as T from "three";
import shots from "../../src/aircraft/tern/shots.json";

export function environment(texture: T.DataTexture) {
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
  return { texture, light: (0.43 * n) / sum, lon, lat };
}

export function displayRig(
  g: { scene: T.Group; animations: T.AnimationClip[] },
  nodes: Map<string, T.Object3D>,
) {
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
  return { mixer, glass, flight, gear, weapons };
}
