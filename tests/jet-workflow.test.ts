import { expect, test } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AnimationClip,
  BoxGeometry,
  Group,
  Mesh,
  QuaternionKeyframeTrack,
  VectorKeyframeTrack,
} from "three";
import { checkJet, compareMotion, startJet } from "../scripts/jet-workflow";

test("the worksheet hands each stage to skills in the jet guide", () => {
  const root = join(import.meta.dir, "..");
  const guide = readFileSync(
    join(root, ".agents/skills/pocket-flight-jet/SKILL.md"),
    "utf8",
  );
  const page = readFileSync(
    join(root, "docs/aircraft/JET_WORKFLOW.html"),
    "utf8",
  );
  const stages = [
    ...page.matchAll(
      /<section data-stage=.*? id="(.*?)">([\s\S]*?)<\/section>/g,
    ),
  ];
  expect(stages).toHaveLength(11);
  for (const [, id, content] of stages) {
    const skills = content.match(/data-skills="(.*?)"/)?.[1].split(" ") ?? [];
    expect(skills.length).toBeGreaterThan(0);
    for (const skill of skills) expect(guide).toContain("$" + skill);
    if (skills.some((name) => name.startsWith("blender-")))
      expect(skills[0]).toBe("blender-core");
    if (id === "finish") {
      for (const name of [
        "blender-retopology-uv",
        "blender-texture-baking",
        "blender-asset-qa",
      ])
        expect(skills).toContain(name);
    }
  }
});

test("the workshop creates an isolated worksheet and protects existing aircraft", async () => {
  const root = mkdtempSync(join(tmpdir(), "jet-workshop-"));
  try {
    for (const id of [
      "../tern",
      "/elsewhere",
      "K-3",
      "a--b",
      "tern",
      "finch-attack",
    ])
      expect(() => startJet(id, "Other", root)).toThrow();
    expect(() => startJet("k-3", "  ", root)).toThrow();
    expect(existsSync(join(root, "assets"))).toBeFalse();

    const name = "Kestrel $& </script><script>test()</script>";
    const path = startJet("k-3", name, root);
    const page = readFileSync(path, "utf8");
    expect(page).not.toContain(name);
    const seed = page.match(/id="project">(.*?)<\/script>/)?.[1];
    expect(JSON.parse(seed!)).toEqual({ id: "k-3", name });
    const images = JSON.parse(page.match(/id="plates">(.*?)<\/script>/)?.[1]!);
    for (const [, id] of page.matchAll(/data-plate="(.*?)"/g))
      expect(images[id]).toStartWith("data:image/webp;base64,");
    expect(existsSync(join(root, "public"))).toBeFalse();
    const master = join(root, "assets/k-3/flight/game/motion.glb");
    writeFileSync(master, "saved work");
    expect(() => startJet("k-3", "Other", root)).toThrow("already exists");
    expect(readFileSync(master, "utf8")).toBe("saved work");
    await expect(checkJet(master, master)).rejects.toThrow("different GLB");
  } finally {
    rmSync(root, { recursive: true });
  }
});

function jet() {
  const scene = new Group();
  const mesh = new Mesh(new BoxGeometry());
  mesh.name = "Door";
  mesh.userData.control = "hinge";
  scene.add(mesh);
  const clip = new AnimationClip("Retract", 1, [
    new VectorKeyframeTrack("Door.position", [0, 1], [0, 0, 0, 1, 0, 0]),
    new QuaternionKeyframeTrack(
      "Door.quaternion",
      [0, 1],
      [0, 0, 0, 1, 0, 0, 0, 1],
    ),
  ]);
  return { scene, animations: [clip] };
}

test("static keys may collapse and equivalent quaternion signs may change", () => {
  const packed = jet();
  packed.animations[0].tracks[1] = new QuaternionKeyframeTrack(
    "Door.quaternion",
    [0],
    [0, 0, 0, -1],
  );
  expect(compareMotion(jet(), packed, 0)).toMatchObject({
    clips: 1,
    channels: 2,
    tags: 1,
    samples: 6,
  });
});

test("world checks catch shifted parents and restore the rest pose after playback", () => {
  const packed = jet();
  packed.scene.rotation.z = Math.PI / 2;
  expect(() => compareMotion(jet(), packed, 0.001)).toThrow("control=hinge");
  expect(packed.scene.children[0].position.x).toBe(0);
  packed.scene.rotation.z = 0;
  packed.scene.position.y = 0.0005;
  expect(compareMotion(jet(), packed, 0.001).drift).toContain("0.000500000");
  expect(() => compareMotion(jet(), packed, NaN)).toThrow("finite");
  expect(() => compareMotion(jet(), packed, -1)).toThrow("non-negative");
  const untagged = jet();
  delete untagged.scene.children[0].userData.control;
  expect(() => compareMotion(untagged, packed, 0.01)).toThrow("No tagged");
});

test("even identical exports cannot pass with invalid key data or missing targets", () => {
  const source = jet();
  const [position, rotation] = source.animations[0].tracks;
  position.values[0] = Infinity;
  expect(() => compareMotion(source, jet())).toThrow("Invalid key data");
  position.values[0] = 0;
  rotation.values[3] = 0.5;
  expect(() => compareMotion(source, source)).toThrow("Non-unit quaternion");
  source.scene.children[0].name = "Moved";
  expect(() => compareMotion(source, jet())).toThrow(
    "Missing animation target",
  );
});

test("detect changed motion between original keys, missing bindings and retiming", () => {
  const packed = jet();
  const clip = packed.animations[0];
  clip.tracks[0] = new VectorKeyframeTrack(
    "Door.position",
    [0, 0.25, 1],
    [0, 0, 0, 0.75, 0, 0, 1, 0, 0],
  );
  expect(() => compareMotion(jet(), packed)).toThrow("Changed pose");
  clip.tracks.shift();
  expect(() => compareMotion(jet(), packed)).toThrow("Missing channel");
  clip.duration = 2;
  expect(() => compareMotion(jet(), packed)).toThrow("Changed duration");
  clip.name = "Other";
  expect(() => compareMotion(jet(), packed)).toThrow("Missing clip");
  packed.scene.children[0].userData.control = "latch";
  expect(() => compareMotion(jet(), packed)).toThrow("hinge");
});
