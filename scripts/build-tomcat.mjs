// Run from the Pocket Flight root. Offline asset processing only.
import { Matrix4, MathUtils } from "three";
import { intake } from "./tomcat-intakes.mjs";
import { noseArtwork } from "./tomcat-nose.mjs";
import { cutBays, groupStrut } from "./tomcat-bays.mjs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  joinPrimitives,
  meshopt,
  prune,
  textureCompress,
  transformPrimitive,
} from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const doc = await io.read("assets/f14a/Tomcat-205.glb"),
  root = doc.getRoot(),
  scene = root.listScenes()[0];
const original = root.listNodes();
root.listAnimations().forEach((a) => a.dispose());
const frame = doc
  .createNode("Tomcat")
  .setTranslation([0, -2.3, -10.6])
  .setRotation([0, 1, 0, 0]);
scene.addChild(frame);
const groups = new Map();
const buckets = new Map();
function pivot(name, xyz = [0, 0, 0], parent = frame) {
  if (!groups.has(name)) {
    const node = doc.createNode(name).setTranslation(xyz);
    parent.addChild(node);
    groups.set(name, node);
  }
  return groups.get(name);
}
const gear = pivot("LandingGear", [0, 0, 0], scene);
const carriage = pivot("Carriage", [0, 0, 0], gear);
const doors = pivot("Doors", [0, 0, 0], gear);
const { smoothstep } = MathUtils;
const identity = new Matrix4().toArray();
const gameSpace = new Matrix4().fromArray(frame.getWorldMatrix());
const bays = [];
for (const sign of [-1, 1]) {
  const label = sign < 0 ? "Left" : "Right";
  const bay = (kind, front, x0, x1, z0, z1, y, yMax) => {
    const hinge = [sign * x1, y, (z0 + z1) / 2];
    const name = kind + "Door_" + label;
    bays.push({
      front,
      name,
      hinge,
      bounds: [
        [0, sign * x0, sign],
        [0, sign * x1, -sign],
        [2, z0, 1],
        [2, z1, -1],
        [1, yMax, -1],
      ],
    });
  };
  bay("NoseForward", true, 0, 0.337, -7.065, -5.73, -0.745, -0.55);
  bay("NoseAft", true, 0, 0.337, -5.73, -4.695, -0.745, -0.55);
  bay("MainForward", false, 2.125, 3.105, -0.81, 0.53, 0.17, 0.2);
  bay("MainAft", false, 2.208, 2.925, 0.53, 1.91, -0.111, 0.2);
  // A curved inboard shutter slides around the nacelle as the leg swings.
  bays.push({
    inboard: true,
    name: "InboardDoor_" + label,
    hinge: [sign * 1.41, -0.48, 1.14],
    bounds: [
      [0, sign * 1.78, sign],
      [2, 0.2, 1],
      [2, 2.08, -1],
      [1, -0.095, -1],
    ],
  });
}
function gearMesh(node, name, letter, side, matrix) {
  if (name.includes("fairings")) return;
  const front = name.includes("Nose") || name.includes("fork");
  const hinge = front ? [0, -0.606, -5.331] : [-side * 1.93, -0.066, 1.467];
  const leg = pivot(front ? "NoseLeg" : "Leg_" + letter, hinge, carriage);
  const slider = pivot(
    front ? "NoseSlider" : "Slider_" + letter,
    [0, 0, 0],
    leg,
  );
  const joint = front ? [0, -2.029, -5.16] : [-side * 2.15, -1.842, 1.917];
  const axle = pivot(
    front ? "NoseAxle" : "Axle_" + letter,
    joint.map((x, i) => x - hinge[i]),
    slider,
  );
  const wheel = front ? [0, -2.029, -5.16] : [-side * 2.465, -1.842, 1.917];
  const rim = pivot(
    front ? "NoseWheels" : "Wheel_" + letter,
    wheel.map((x, i) => x - joint[i]),
    axle,
  );
  for (const p of node.getMesh().listPrimitives()) {
    transformPrimitive(p, matrix);
    if (name.includes("tyre")) batch(rim, p, shift(identity, wheel));
    else
      groupStrut(p, front, (part, geometry) => {
        const parent =
          part === "axle" && !front
            ? pivot("Shaft_" + letter, [0, 0, 0], axle)
            : { upper: leg, slider, axle }[part];
        batch(
          parent,
          geometry,
          shift(identity, part === "axle" ? joint : hinge),
        );
      });
  }
}
const inletPaint = doc
  .createMaterial("Intake lining")
  .setRoughnessFactor(0.56)
  .setMetallicFactor(0.19);
const detail = pivot("CabinDetails");
function batch(group, p, matrix) {
  transformPrimitive(p, matrix);
  const key = [
    group.getName(),
    p.getMaterial().getName(),
    ...p.listSemantics().sort(),
  ].join("|");
  if (!buckets.has(key)) buckets.set(key, { group, ps: [] });
  buckets.get(key).ps.push(p);
}
function shift(mat, point) {
  const m = mat.slice();
  for (let i = 0; i < 3; i++) m[i + 12] -= point[i];
  return m;
}
for (const node of original) {
  if (!node.getMesh()) continue;
  const name = node.getName(),
    mat = node.getWorldMatrix(),
    side = name.endsWith("L") || name.includes(" L  ") ? -1 : 1,
    letter = side < 0 ? "Right" : "Left";
  let group = pivot("Airframe"),
    offset = [0, 0, 0];
  if (name.startsWith("01.11")) continue; // Replaced by the continuous duct below.
  if (/^(Pilot|Rear)_/.test(name)) {
    if (name.includes("_Dial_")) group = detail;
    else {
      const parent = pivot(
        name.startsWith("Pilot") ? "PilotPanel" : "RearPanel",
        [0, 0, 0],
        detail,
      );
      group = pivot(name, node.getTranslation(), parent).setRotation(
        node.getRotation(),
      );
      const data = node.getMesh().listPrimitives();
      for (const p of data)
        batch(group, p, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      continue;
    }
  } else if (name.startsWith("02.03")) {
    group = pivot(
      "Wing_" + letter,
      (offset = node.getParentNode().getTranslation()),
    );
    // The original inner wing is a solid airfoil extending through the
    // wheel bay. Trim the buried leading edge in pivot space, keeping
    // the UVs on the exposed skin throughout the sweep.
    const relief = [
      [0.435, 0.76],
      [0.26, 1.02],
      [0.08, 1.41],
      [-0.17, 1.88],
    ].map(([x, z]) => ({
      bounds: [
        [0, side * x, -side],
        [2, -z, 1],
      ],
    }));
    for (const p of node.getMesh().listPrimitives()) {
      const wing = cutBays(p, relief);
      if (!wing.getIndices().getCount()) continue;
      batch(group, wing, shift(mat, offset));
    }
    continue;
  } else if (name.startsWith("02.04")) {
    group = pivot("Tail_" + letter, (offset = [side * 2.18, 1.858, -16.15]));
  } else if (name.includes("Tail hook")) {
    // Keep the source shank, stripes and shoe together about the forward pin.
    const hinge = [0, -0.641, 4.725];
    const hook = pivot("Tailhook", hinge, scene);
    const world = gameSpace.clone().multiply(new Matrix4().fromArray(mat));
    for (const p of node.getMesh().listPrimitives())
      batch(hook, p, shift(world.toArray(), hinge));
    continue;
  } else if (name.startsWith("03")) {
    gearMesh(
      node,
      name,
      letter,
      side,
      gameSpace.clone().multiply(new Matrix4().fromArray(mat)).toArray(),
    );
    continue;
  } else if (/^(01\.02|01\.03|01\.10|02\.01|02\.02)/.test(name)) {
    const inboard = name.startsWith("01.10");
    const front = !inboard && name.startsWith("01");
    for (const p of node.getMesh().listPrimitives()) {
      transformPrimitive(
        p,
        gameSpace.clone().multiply(new Matrix4().fromArray(mat)).toArray(),
      );
      if (inboard) {
        const liner = intake(doc, p, -side).setMaterial(inletPaint);
        batch(pivot("Intakes"), liner, gameSpace.clone().invert().toArray());
      }
      const skin = p.getMaterial().getName();
      // The forward end of the seal tucks under the painted glove. Leave
      // the exposed aft cushion and the wheel opening at their original height.
      if (name.startsWith("02.02")) {
        const position = p.getAttribute("POSITION");
        for (let i = 0; i < position.getCount(); i++) {
          const point = position.getElement(i, []);
          const [x, y, z] = point;
          const fade =
            (1 - smoothstep(z, 2.57, 3.23)) *
            (1 - smoothstep(Math.abs(x), 2.25, 2.45));
          point[1] -= Math.max(0, y - 0.09) * 0.48 * fade;
          position.setElement(i, point);
        }
      }
      function fitGlove(part) {
        if (!name.startsWith("02.01") || !skin.startsWith("under")) return;
        // The old lower glove curved up through the sweep slot. Form a
        // shallow blister on both sides of each cut, including new vertices.
        const position = part.getAttribute("POSITION");
        for (let i = 0; i < position.getCount(); i++) {
          const point = position.getElement(i, []);
          const [x, y, z] = point;
          const span = Math.abs(x);
          const weight =
            smoothstep(span, 1.82, 2.184) *
            (1 - smoothstep(span, 2.93, 3.3)) *
            smoothstep(z, 0.03, 0.54) *
            (1 - smoothstep(z, 1.92, 2.38));
          point[1] =
            y + weight * (Math.min(y, -0.117 + 0.012 * (z - 1.1) ** 2) - y);
          position.setElement(i, point);
        }
      }
      // Remove the internal bulkheads crossing the well, but only hinge the
      // outside skin. The fixed upper glove stays intact.
      const cap = front && !skin.startsWith("nose");
      const openings = bays
        .filter((b) => (inboard ? b.inboard : b.front === front))
        .map((b) =>
          cap
            ? {
                ...b,
                bounds: [...b.bounds.slice(0, 4), [1, -0.01, -1]],
              }
            : b,
        );
      // Two coincident end caps close the original nose and crew sections
      // at the same seam. Trim only their buried patch inside the fairing.
      if (cap) {
        openings.push({
          bounds: [
            [0, -0.46, -1],
            [1, -0.53, 1],
            [1, -0.225, -1],
            [2, -6.641, 1],
            [2, -6.639, -1],
          ],
        });
      }
      let body = cutBays(
        p,
        skin.startsWith("upper") ? [] : openings,
        ({ name, hinge }, piece) => {
          if (cap || skin === "Dark gull grey") return;
          fitGlove(piece);
          batch(pivot(name, hinge, doors), piece, shift(identity, hinge));
        },
      );
      fitGlove(body);
      // The source is turned around Y in the flight scene. Source noseR
      // is the aircraft's left cheek in that frame.
      if (name.startsWith("01.02") && skin.startsWith("noseR")) {
        const display = pivot("TomcatCannon", [0, 0, 0], scene);
        body = noseArtwork(
          doc,
          body,
          display,
          (name, geometry, parent = scene) => {
            batch(pivot(name, [0, 0, 0], parent), geometry, identity);
          },
        );
      }
      batch(group, body, gameSpace.clone().invert().toArray());
    }
    continue;
  } else if (/^0[56]\.(3|4|5|7|9|10|11)\s/.test(name)) group = detail;
  else if (/^0[4567]/.test(name)) group = pivot("Cabin");
  for (const p of node.getMesh().listPrimitives()) {
    // Pull the fin heels and moving tail roots clear of the exhausts.
    // Keep the markings and the original pivots in the authoring frame.
    if (
      /^02\.0[456]/.test(name) ||
      (name.startsWith("01.20") && p.getMaterial().getName() === "Recess")
    ) {
      const pos = p.getAttribute("POSITION");
      for (let i = 0; i < pos.getCount(); i++) {
        const point = pos.getElement(i, []);
        const [x, y, z] = point;
        if (name.startsWith("02.04")) {
          const root = 1 - smoothstep(Math.abs(x), 1.92, 2.54);
          const aft = smoothstep(-z, 15.95, 17.7);
          point[0] += side * root * (0.13 + 0.14 * aft);
        } else if (name.startsWith("02.05")) {
          point[2] += 0.78 * smoothstep(-z, 16.1, 17.95);
        } else {
          point[2] +=
            1.18 *
            smoothstep(-z, 15.82, 18.16) *
            (1 - smoothstep(y, 2.42, 2.915));
        }
        pos.setElement(i, point);
      }
    }
    if (
      name.startsWith("05.4") &&
      !["Cabin • oxide", "Anti-glare"].includes(p.getMaterial().getName())
    ) {
      batch(pivot("Throttle", [0, 0, 0], detail), p, mat);
      continue;
    }
    if (name.startsWith("05.5")) {
      // Keep the boot, base and pedestal fixed. The upper stem moves around the boot.
      const pos = p.getAttribute("POSITION").getArray(),
        index = p.getIndices().getArray();
      const fixed = [],
        moving = [];
      for (let j = 0; j < index.length; j += 3) {
        const tri = index.slice(j, j + 3);
        (tri.every((v) => pos[v * 3 + 1] > 2.369) ? moving : fixed).push(
          ...tri,
        );
      }
      if (moving.length) {
        const q = p
          .clone()
          .setIndices(p.getIndices().clone().setArray(new Uint32Array(moving)));
        for (const key of q.listSemantics())
          q.setAttribute(key, p.getAttribute(key).clone());
        const axis = [0, 2.37, -4.69];
        batch(pivot("Stick", axis, detail), q, shift(mat, axis));
      }
      if (!fixed.length) continue;
      p.setIndices(p.getIndices().clone().setArray(new Uint32Array(fixed)));
    }
    batch(group, p, shift(mat, offset));
  }
}
for (const [name, node] of groups) {
  const batches = [...buckets.values()].filter((b) => b.group === node);
  if (!batches.length) continue;
  const mesh = doc.createMesh();
  // Extra child preserves the original pivot after mesh quantization.
  node.addChild(doc.createNode().setMesh(mesh));
  for (const { ps } of batches) mesh.addPrimitive(joinPrimitives(ps));
}
original.forEach((n) => n.dispose());
await doc.transform(
  prune(),
  textureCompress({
    encoder: sharp,
    targetFormat: "webp",
    quality: 91,
    resize: [2048, 2048],
    pattern: /^(?!faceglass|instruments|legends|keycaps)/,
  }),
  textureCompress({
    encoder: sharp,
    targetFormat: "webp",
    quality: 95,
    resize: [3072, 3072],
    pattern: /^(faceglass|keycaps)/,
  }),
  meshopt({
    encoder: MeshoptEncoder,
    level: "medium",
    quantizePosition: 16,
    quantizeNormal: 12,
    quantizeTexcoord: 16,
  }),
);
console.log(
  root.listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0),
  "primitives",
);
for (const bay of bays)
  if (!groups.has(bay.name)) throw Error("No door skin for " + bay.name);
await io.write(process.argv[2] ?? "public/assets/tomcat-205.glb", doc);
