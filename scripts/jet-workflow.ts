import {
  AnimationMixer,
  LoopOnce,
  PropertyBinding,
  Vector3,
  type AnimationClip,
  type KeyframeTrack,
  type Object3D,
} from "three";
import { pathToFileURL } from "node:url";
import { loadGeometryOnly } from "./geometry-loader";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { parseAircraftChoice } from "../src/app/flight-ui";

const repo = resolve(import.meta.dir, "..");
const template = join(repo, "docs/aircraft/JET_WORKFLOW.html");

// Only authoring data belongs here. Registering an aircraft is a separate,
// deliberate step after we have geometry, motion, and a flight model.
export function startJet(id: string, name: string, root = repo) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || id.length > 48)
    throw Error(
      "Choose a short ID starting with a letter, using lowercase letters, digits and single hyphens.",
    );
  if (!name.trim() || name.trim().length > 100)
    throw Error("Supply a display name of 1 to 100 characters.");
  const folder = join(root, "assets", id);
  const occupied = [
    folder,
    join(root, "src/aircraft", id),
    join(root, "public/assets", id + ".glb"),
  ];
  if (parseAircraftChoice(id) || occupied.some((path) => existsSync(path)))
    throw Error(
      `Aircraft ID "${id}" already exists. Resume its files or choose another ID.`,
    );

  const page = readFileSync(template, "utf8");
  const marker = '<script type="application/json" id="project">{}</script>';
  if (!page.includes(marker))
    throw Error("Workflow template is missing its project field.");
  const project = JSON.stringify({ id, name: name.trim() }).replaceAll(
    "<",
    "\\u003c",
  );
  const html = page.replace(
    marker,
    () => `<script type="application/json" id="project">${project}</script>`,
  );
  mkdirSync(join(root, "assets"), { recursive: true });
  mkdirSync(folder); // exclusive even if another session just picked the same ID
  for (const dir of [
    "references",
    "concepts",
    "source",
    "models",
    "textures",
    "flight/game",
    "review",
  ])
    mkdirSync(join(folder, dir), { recursive: true });
  const file = join(folder, "workflow.html");
  writeFileSync(file, html, { flag: "wx" });
  return file;
}

type Jet = { scene: Object3D; animations: AnimationClip[] };

// Run in an isolated Blender process. Never load the project into the user's live scene.
function auditJet(blend: string, spec: string) {
  if (!blend.endsWith(".blend") || !spec.endsWith(".json"))
    throw Error("Use a .blend file and a .json measurement specification.");
  const runner = [
    process.env.CODEX_HOME || join(homedir(), ".codex"),
    join(homedir(), ".agents"),
    repo + "/.agents",
  ]
    .map((home) => join(home, "skills/blender-core/scripts/run_in_blender.py"))
    .find((path) => existsSync(path));
  if (!runner)
    throw Error(
      "Missing blender-core/scripts/run_in_blender.py. Check CODEX_HOME and installed skills.",
    );
  const result = Bun.spawnSync(
    [
      "python3",
      runner,
      "--blend",
      realpathSync(blend),
      join(repo, "scripts/jet-audit.py"),
      "--",
      realpathSync(spec),
    ],
    { stderr: "inherit" },
  );
  const text = result.stdout.toString();
  console.log(text.trim());
  if (result.exitCode !== 0 || JSON.parse(text).pass !== true)
    throw Error(
      "Aircraft measurement audit did not pass. Inspect the findings above.",
    );
}

function bindings({ scene, animations }: Jet) {
  const tags = new Map<string, Object3D>();
  let hasMesh = false;
  scene.traverse((node) => {
    if ("isMesh" in node && node.isMesh) hasMesh = true;
    for (const field of ["control", "asset_id"]) {
      const value = node.userData[field];
      if (value === undefined) continue;
      const tag = field + "=" + value;
      if (typeof value !== "string" || !value.trim() || tags.has(tag))
        throw Error("Invalid or duplicate node tag " + tag);
      tags.set(tag, node);
    }
  });
  if (!hasMesh || !animations.length)
    throw Error("Expected a jet with geometry and named animation clips.");
  const clips = new Map<string, AnimationClip>();
  for (const clip of animations) {
    if (
      !clip.name ||
      !Number.isFinite(clip.duration) ||
      clips.has(clip.name) ||
      !clip.tracks.length ||
      !clip.validate()
    )
      throw Error("Invalid, unnamed or duplicate clip " + clip.name);
    if (new Set(clip.tracks.map((t) => t.name)).size !== clip.tracks.length)
      throw Error("Duplicate animation binding in " + clip.name);
    for (const track of clip.tracks) {
      const target = PropertyBinding.parseTrackName(track.name).nodeName;
      if (!PropertyBinding.findNode(scene, target))
        throw Error("Missing animation target " + track.name);
      if (
        track.times.some(
          (t, i) =>
            !Number.isFinite(t) || t < 0 || (i > 0 && t <= track.times[i - 1]),
        ) ||
        !track.values.every(Number.isFinite)
      )
        throw Error("Invalid key data in " + track.name);
    }
    clips.set(clip.name, clip);
  }
  return { tags, clips };
}

// Packing can preserve local curves while changing a parent transform.
// Play the two actual hierarchies at identical times, including clip ends.
function worldProbe(
  source: Jet,
  packed: Jet,
  pairs: [string, Object3D, Object3D][],
) {
  const mixers = [
    new AnimationMixer(source.scene),
    new AnimationMixer(packed.scene),
  ];
  const a = new Vector3(),
    b = new Vector3();
  const worst = { metres: 0, tag: "", clip: "rest", time: 0 };
  function sample(clip: string, time: number) {
    source.scene.updateMatrixWorld(true);
    packed.scene.updateMatrixWorld(true);
    for (const [tag, before, after] of pairs) {
      a.setFromMatrixPosition(before.matrixWorld);
      b.setFromMatrixPosition(after.matrixWorld);
      const metres = a.distanceTo(b);
      if (!Number.isFinite(metres))
        throw Error("Invalid world transform on " + tag);
      if (metres > worst.metres)
        Object.assign(worst, { metres, tag, clip, time });
    }
  }
  sample("rest", 0);
  return {
    worst,
    play(
      original: AnimationClip,
      candidate: AnimationClip,
      times: Set<number>,
    ) {
      if (!pairs.length) return;
      try {
        for (const [i, clip] of [original, candidate].entries()) {
          const action = mixers[i].clipAction(clip);
          action.clampWhenFinished = true;
          action.setLoop(LoopOnce, 1).play();
        }
        for (const time of [...times].sort((a, b) => a - b)) {
          for (const mixer of mixers) mixer.setTime(time);
          sample(original.name, time);
        }
      } finally {
        for (const mixer of mixers) mixer.stopAllAction();
        source.scene.updateMatrixWorld(true);
        packed.scene.updateMatrixWorld(true);
      }
    },
  };
}

// Use the loader's actual interpolation (including glTF cubic splines).
// Three installs this method at runtime but omits it from KeyframeTrack's types.
function sampler(track: KeyframeTrack) {
  if (
    !("createInterpolant" in track) ||
    typeof track.createInterpolant !== "function"
  )
    throw Error("Cannot sample " + track.name);
  const curve = track.createInterpolant();
  return (time: number): Float32Array => curve.evaluate(time);
}

export function compareMotion(source: Jet, packed: Jet, worldLimitM?: number) {
  if (
    worldLimitM !== undefined &&
    (!Number.isFinite(worldLimitM) || worldLimitM < 0)
  )
    throw Error(
      "World tolerance must be a finite non-negative distance in metres.",
    );
  const before = bindings(source),
    after = bindings(packed);
  let channels = 0,
    samples = 0;
  const pairs: [string, Object3D, Object3D][] = [];
  for (const [tag, node] of before.tags) {
    const other = after.tags.get(tag);
    if (!other || other.name !== node.name)
      throw Error(`Lost or reassigned ${tag} on ${node.name}`);
    pairs.push([tag, node, other]);
  }
  if (worldLimitM !== undefined && !pairs.length)
    throw Error("No tagged origins to measure in world space.");
  const world = worldProbe(source, packed, pairs);
  for (const [name, clip] of before.clips) {
    const result = after.clips.get(name);
    if (!result) throw Error("Missing clip " + name);
    if (Math.abs(result.duration - clip.duration) > 0.001)
      throw Error("Changed duration for " + name);
    const tracks = new Map(result.tracks.map((t) => [t.name, t]));
    const timesToPlay = new Set([0, clip.duration, result.duration]);
    for (const track of clip.tracks) {
      const next = tracks.get(track.name);
      if (!next) throw Error(`Missing channel ${name} / ${track.name}`);
      if (track.ValueTypeName !== next.ValueTypeName)
        throw Error(`Changed channel type in ${name} / ${track.name}`);
      channels++;
      // A packer can collapse constant tracks. Compare local poses at the
      // union of key times and between keys, not the number of samples.
      const read = sampler(track),
        check = sampler(next);
      const times = [...new Set([...track.times, ...next.times])].sort(
        (a, b) => a - b,
      );
      function compareAt(time: number) {
        timesToPlay.add(time);
        const a = read(time),
          b = check(time);
        if (
          track.name.endsWith(".quaternion") &&
          [a, b].some((q) => Math.abs(Math.hypot(...q) - 1) > 0.0001)
        )
          throw Error(`Non-unit quaternion in ${name} / ${track.name}`);
        // q and -q encode the same orientation.
        const matches = (sign: number) =>
          a.every((v, i) => Math.abs(v - sign * b[i]) <= 0.0001);
        if (
          a.length !== b.length ||
          !(matches(1) || (track.name.endsWith(".quaternion") && matches(-1)))
        )
          throw Error(
            `Changed pose in ${name} / ${track.name} at ${time.toFixed(4)} s`,
          );
        samples++;
      }
      times.forEach((t, i) => {
        compareAt(t);
        if (i) compareAt((times[i - 1] + t) / 2);
      });
    }
    if (tracks.size !== clip.tracks.length)
      throw Error("Unexpected extra channels in " + name);
    world.play(clip, result, timesToPlay);
  }
  const { metres, tag, clip, time } = world.worst;
  const drift = pairs.length
    ? `Worst tagged origin drift ${metres.toPrecision(6)} m` +
      (tag ? ` on ${tag} in ${clip} at ${time.toFixed(5)} s` : "")
    : "No tagged world origins measured";
  if (worldLimitM !== undefined && metres > worldLimitM)
    throw Error(`${drift} exceeds ${worldLimitM} m.`);
  return {
    clips: before.clips.size,
    channels,
    tags: before.tags.size,
    samples,
    drift,
  };
}

export async function checkJet(
  source: string,
  packed: string,
  worldLimitM?: number,
) {
  if (!source.endsWith(".glb") || !packed.endsWith(".glb"))
    throw Error("Use two binary .glb files.");
  if (realpathSync(source) === realpathSync(packed))
    throw Error("Choose two different GLB files.");
  const read = (path: string) => loadGeometryOnly(pathToFileURL(path), true);
  const [master, game] = await Promise.all([read(source), read(packed)]);
  const stats = compareMotion(master, game, worldLimitM);
  return (
    `${stats.clips} clips, ${stats.channels} channels, ${stats.tags} source tags and ${stats.samples} local pose samples matched.\n${stats.drift}. ` +
    (worldLimitM === undefined
      ? "No world tolerance supplied."
      : `Limit ${worldLimitM} m.`)
  );
}

if (import.meta.main) {
  const [action, first, second, ...extra] = Bun.argv.slice(2);
  try {
    if (action === "start" && first && second && !extra.length)
      console.log(
        "Created",
        startJet(first, second),
        "\nLocal authoring files only. Nothing was registered in the game.",
      );
    else if (action === "audit" && first && second && !extra.length)
      auditJet(first, second);
    else if (action === "check" && first && second && extra.length <= 1)
      console.log(
        await checkJet(
          first,
          second,
          extra.length ? Number(extra[0].trim() || "NaN") : undefined,
        ),
        "\nInspect surfaces, clearances and gameplay separately.",
      );
    else
      throw Error(
        'Usage: bun run jet:start <id> "Display name"  |  bun run jet:audit <model.blend> <spec.json>  |  bun run jet:check <motion.glb> <game.glb> [world-tolerance-metres]',
      );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
