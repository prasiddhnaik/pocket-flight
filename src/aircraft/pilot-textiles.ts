import rig from "./pilot-rig.json";
import { sculptedTops, suits, trim } from "./pilot-suits";

const part = (name: string) => rig.parts.indexOf(name);
/** The harness straps are straight strips in the atlas: the left and right edge of each, in U. */
const straps = [
  [0.029, 0.046], [0.051, 0.06], [0.066, 0.075], [0.078, 0.093], [0.098, 0.111], [0.117, 0.134],
  [0.136, 0.149], [0.152, 0.169], [0.175, 0.191], [0.194, 0.211], [0.217, 0.228], [0.233, 0.244],
] as const;
/** Buckles and rings packed between the straps: left, top, right, bottom. */
const fittings = [
  [0, 0.538, 0.0765, 0.6435], [0.172, 0.5, 0.206, 0.7225], [0.113, 0.6, 0.1345, 0.7305], [0.3, 0.75, 0.33, 0.8], [0.79, 0, 0.82, 0.12],
] as const;

// Patterns are laid out in rest metres or along the strap's own UVs, so they
// stay on the cloth in every pose. Each fades out before it is finer than a pixel.
const declarations = /* glsl */ `
float textileSheen = 0.0;
float textileFade(float pitch, float pixel) { return 1.0 - smoothstep(0.2, 0.48, pixel / pitch); }
/** Diagonal ribs on whichever way the cloth faces, blended round corners. */
float textileTwill(vec3 p, vec3 facing, float pitch) {
  vec3 w = facing * facing; w *= w; w /= w.x + w.y + w.z + 1e-5;
  vec3 ribs = cos(vec3(p.y + 0.62 * p.z, p.x + 0.62 * p.z, p.y + 0.62 * p.x) * 6.283185 / pitch);
  return dot(w, ribs);
}
/** Doubled yarns of a coated ripstop, as a raised square grid. */
float textileGrid(vec3 p, vec3 facing, float pitch) {
  vec3 w = facing * facing; w *= w; w /= w.x + w.y + w.z + 1e-5;
  vec3 line = pow(0.5 + 0.5 * cos(p * 6.283185 / pitch), vec3(10.0));
  return dot(w, max(line.yzx, line.zxy));
}
vec3 textileBump(vec3 n, float height) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  // Collapsed folds and slivers at a mesh seam have no usable slope of their own.
  vec3 face = normalize(cross(dx, dy) + 1e-20);
  float steep = length(slope) / max(abs(det), 1e-12);
  slope *= smoothstep(0.45, 0.7, abs(dot(face, n))) / max(1.0, steep / 0.8);
  vec3 bent = abs(det) * n - slope;
  return dot(bent, bent) > 0.0 ? normalize(bent) : n;
}
/** Creases that start, wander and die out as real ones do: 0 on the cloth, 1 in the valley.
 * \`across\` counts folds, and each runs about five times as long as it is wide. */
float textileCrease(float across, vec3 p, float size) {
  float n = pilotNoise(vec3(across, p.xz / (5.0 * size)) + vec3(3.1, 7.7, 1.9)) * 2.0 - 1.0;
  float v = 1.0 - min(1.0, abs(n) * 1.55);
  return v * v * (3.0 - 2.0 * v);
}
float textileBand(float d, float width) { d /= width; return exp(-d * d); }
/** How deep a crease is where a fitted suit takes up its slack, 0 to 1: at the elbows, armpits,
 * waist, hips, knees and boot tops. Broad panels between them stay taut. */
float textileDrape(vec3 p, bool upper) {
  float x = abs(p.x), deep = 0.0, amount;
  if (upper) {
    vec3 arm = vec3(x, p.yz) - vec3(0.1937, 1.4804, 0.0191);
    float along = dot(arm, vec3(0.606, -0.795, 0.041)), under = dot(arm, vec3(0.795, 0.606, 0.0));
    float sleeve = smoothstep(0.150, 0.185, x - 0.55 * max(1.44 - p.y, 0.0));
    if (sleeve > 0.01) {
      // Tight inside the elbow, then a looser twist above it and a gather at the cuff.
      amount = sleeve * textileBand(along - 0.325, 0.075) * mix(0.45, 1.0, smoothstep(0.04, -0.04, p.z));
      deep += amount * textileCrease((along + 0.35 * under) / 0.021, p, 0.021);
      amount = sleeve * (textileBand(along - 0.17, 0.09) * 0.7 + smoothstep(0.41, 0.49, along) * 0.8);
      deep += amount * textileCrease((along + 0.8 * under - 0.3 * p.z) / 0.030, p, 0.030);
    }
    if (sleeve < 0.99) {
      // Drag lines run from the armpit towards the middle of the chest and back.
      amount = (1.0 - sleeve) * textileBand(p.y - 1.345, 0.055) * smoothstep(0.075, 0.135, x);
      deep += amount * textileCrease((p.y + 0.75 * x) / 0.024, p, 0.024);
      // Cloth settles above the belt, more at the back and sides than down the front.
      amount = (1.0 - sleeve) * textileBand(p.y - 1.150, 0.048) * mix(0.55, 1.0, smoothstep(-0.05, 0.06, p.z));
      deep += amount * textileCrease((p.y - 0.28 * p.x) / 0.021, p, 0.026);
    }
  } else {
    // A few shallow lines across the hip where the thigh bends, clear of the middle.
    amount = smoothstep(0.055, 0.105, x) * textileBand(p.y - 0.885 - 0.25 * (x - 0.1), 0.030) * 0.6;
    deep += amount * textileCrease((p.y - 0.35 * x) / 0.024, p, 0.030);
    // Below the seat, and all round the knee with the tightest folds behind it.
    amount = smoothstep(0.02, 0.07, p.z) * textileBand(p.y - 0.790, 0.030) * 0.7
      + textileBand(p.y - 0.535, 0.062) * mix(0.5, 1.0, smoothstep(-0.02, 0.06, p.z));
    deep += amount * textileCrease((p.y - 0.35 * (x - 0.095)) / 0.020, p, 0.022);
    // Slack rests on the boot tops. A long, shallow twist runs down the thigh.
    amount = (1.0 - smoothstep(0.295, 0.385, p.y)) + textileBand(p.y - 0.69, 0.07) * 0.4;
    deep += amount * textileCrease((p.y + 0.42 * p.z + 0.2 * p.x) / 0.025, p, 0.028);
  }
  return min(deep, 1.0);
}
/** Across the strap, 0 to 1, and along it. x is below 0 on buckles and pads. */
vec2 textileStrap(vec2 at) {
  if (at.y < 0.537 && at.x < 0.1305) return vec2((at.y - 0.515) / 0.021, at.x * 1.75);
${fittings.map(([l, t, r, b]) => `  if (at.x > ${l.toFixed(4)} && at.x < ${r.toFixed(4)} && at.y > ${t.toFixed(4)} && at.y < ${b.toFixed(4)}) return vec2(-1.0);`).join("\n")}
${straps.map(([l, r]) => `  if (at.x > ${(l - 0.0012).toFixed(4)} && at.x < ${(r + 0.0012).toFixed(4)}) return vec2(clamp((at.x - ${l.toFixed(4)}) / ${(r - l).toFixed(4)}, 0.0, 1.0), at.y);`).join("\n")}
  return vec2(-2.0);
}
`;

// Runs once the suit has chosen its colours, roughness and normal.
const surface = /* glsl */ `{
  vec3 p = vPilotRest, facing = normalize(vPilotFacing);
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float cloth = 1.0 - pilotMetal, height = 0.0, leather = 0.0;
  int trimId = int(vPilotTrim + 0.5);
  bool sewn = pilotId == ${part("tailoring")};
  // Redline's flag for bare skin covers the whole front of the jacket. Her skin has the only finish this dull.
  bool jacket = pilotStyle == ${suits.redline} && pilotId == 0;
  bool skin = (jacket ? suitRough > 0.565 : bareSkin) || (sewn && trimId == ${trim.skin});
  if (pilotId == ${part("harness")} && !pilotClasp) {
    vec2 strap = textileStrap(vMapUv);
    float side = abs(strap.x - 0.5) * 2.0, blur = fwidth(side);
    if (strap.x >= 0.0) {
      // Nylon webbing: cross ribs in a shallow herringbone between two bound edges.
      float fine = textileFade(0.0030, pixel), broad = 1.0 - smoothstep(0.09, 0.25, blur);
      float rib = cos((strap.y / 0.0020 + 0.9 * abs(fract(strap.x * 2.0) - 0.5)) * 6.283185);
      float lip = smoothstep(0.80, 0.86, side);
      float groove = smoothstep(0.70, 0.78, side) * (1.0 - lip);
      float tracer = smoothstep(0.36, 0.42, side) * (1.0 - smoothstep(0.50, 0.56, side));
      float tone = 1.0 + 0.20 * rib * fine * (1.0 - lip);
      tone *= 1.0 + broad * (0.20 * lip - 0.38 * groove + 0.20 * tracer);
      // The painted grooves run lengthwise like wood grain. Weave over them.
      diffuseColor.rgb = mix(diffuseColor.rgb, pilotDye * 1.12 * tone, cloth);
      normal = normalize(mix(normal, smoothPilotNormal, 0.86 * cloth));
      height = (0.00020 * rib * fine * (1.0 - lip) + 0.00018 * (lip - groove) * broad) * cloth;
      roughnessFactor = mix(roughnessFactor, 0.80 - 0.10 * lip, cloth);
      textileSheen = 0.35 * cloth;
    } else if (strap.x > -1.5) {
      // Moulded buckles are darker and smoother than the straps they join.
      diffuseColor.rgb *= mix(1.0, 0.55, cloth);
      roughnessFactor = mix(roughnessFactor, 0.40, cloth);
    }
  } else if (pilotId == ${part("gloves")}) {
    // The atlas marks a leather palm. Standard gloves have a knitted flame-proof
    // back. The fitted suits' gloves are leather all over with a suede palm.
    float palm = 1.0 - smoothstep(0.48, 0.62, texture2D(roughnessMap, vRoughnessMapUv).g);
    bool dress = pilotCut == 2;
    leather = dress ? 1.0 : palm;
    float knit = dress ? 0.0 : 1.0 - palm;
    float rib = textileTwill(p, facing, 0.0020) * textileFade(0.0020, pixel);
    diffuseColor.rgb *= 1.0 + 0.08 * rib * knit;
    diffuseColor.rgb *= mix(1.0, dress ? 0.86 : 0.62, palm);
    height = 0.00006 * rib * knit;
    roughnessFactor = mix(0.86, dress ? mix(0.50, 0.68, palm) : 0.60, leather);
    textileSheen = 0.30 * knit;
  } else if (pilotId == ${part("collar")}) {
    // Urethane-coated ripstop, dull enough to read as fabric.
    float grid = textileGrid(p, facing, 0.0066) * textileFade(0.0036, pixel);
    diffuseColor.rgb *= 1.0 + 0.10 * grid * cloth;
    height = 0.00008 * grid * cloth;
    roughnessFactor = mix(roughnessFactor, 0.70 - 0.08 * grid, cloth);
    textileSheen = 0.22 * cloth;
  } else if (pilotId == ${part("boots")}) {
    leather = smoothstep(0.036, 0.046, p.y) * cloth;
    roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.52), leather);
  } else if (sewn && (trimId == ${trim.leather} || trimId == ${trim.webbing})) {
    leather = 1.0;
    roughnessFactor = 0.50;
  } else if (pilotStyle == ${suits.nightflare} && sewn && trimId == ${trim.fabric}) {
    // Satin has a smooth face and a soft, brighter edge as it turns away.
    roughnessFactor = 0.44;
    textileSheen = 0.32;
  } else if (!skin && (pilotId < 2 || pilotId == ${part("vest")} || (sewn && trimId == ${trim.fabric} && p.y < 1.35))) {
    // Clean leather panels are the smoothest non-metal surface these two suits have.
    if ((pilotStyle == ${suits.redline} || pilotStyle == ${suits.widow}) && suitRough > 0.0)
      leather = (1.0 - smoothstep(0.362, 0.374, suitRough)) * (1.0 - smoothstep(0.0, 0.1, suitMetal));
    // Preserve the gloss on the stretch panels and boot leather. The woven
    // fabric pass would otherwise roughen them to the same finish as canvas.
    bool smoothPanel = (pilotStyle & ${sculptedTops}) != 0 && pilotId < 2 && suitRough > 0.0 && suitRough < 0.45;
    bool coated = smoothPanel || pilotStyle == ${suits.altitude} || (pilotStyle == ${suits.offDuty} && pilotId == 0);
    float woven = coated ? 0.0 : (1.0 - leather) * cloth * (1.0 - smoothstep(0.0, 0.1, suitMetal));
    float pitch = pilotId == ${part("vest")} ? 0.0030 : 0.0022;
    float rib = sewn ? 0.0 : textileTwill(p, facing, pitch) * textileFade(pitch, pixel);
    if (suitRough > 0.0) rib *= 0.5; // Fitted suits keep their topstitching on top.
    // Calm the marbled print in the shared texture. Folds and seams stay.
    float weave = clamp(pilotWeave, 0.4, 1.45);
    // The atlas bleeds pale at the edge of each island, which would dot the seams of a plain suit.
    if (suitRough > 0.0 && pilotId < 2) diffuseColor.rgb = pilotDye * mix(1.0, weave, tailoredLeg ? 0.09 : 0.42);
    if (jacket) normal = normalize(mix(normal, smoothPilotNormal, 0.7));
    if (suitRough < 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, pilotDye * mix(1.0, weave, 0.42), woven);
    diffuseColor.rgb *= 1.0 + 0.09 * rib * woven;
    height = 0.00006 * rib * woven;
    if (leather > 0.0) {
      roughnessFactor = mix(roughnessFactor, 0.45, leather);
      // Trousers are already smooth, and fold back with a reversed normal.
      if (!tailoredLeg) normal = normalize(mix(normal, smoothPilotNormal, 0.55 * leather));
    }
    else if (pilotStyle != ${suits.nightflare}) roughnessFactor = mix(roughnessFactor, max(roughnessFactor, suitRough > 0.0 ? 0.66 : 0.78), woven);
    textileSheen = (suitRough > 0.0 ? 0.12 : 0.28) * woven;
    if (pilotId < 2) {
      float drape = textileDrape(p, pilotId == 0);
      if (pilotStyle == ${suits.nightflare}) drape *= 0.40;
      // Leather breaks into fewer, shallower folds than cloth. Jersey and rubber hardly fold.
      float slack = (coated ? 0.45 : mix(1.0, 0.62, leather)) * (1.0 - smoothstep(0.0, 0.1, suitMetal)) * (1.0 - smoothstep(0.004, 0.012, pixel));
      height -= 0.0040 * slack * drape;
      diffuseColor.rgb *= 1.0 - 0.34 * slack * drape;
      if (tailoredLeg && suitRough < 0.0) diffuseColor.rgb = valkyrieLegs(p, pilotDye * mix(1.0, weave, 0.09)) * (1.0 - 0.34 * slack * drape);
      else if (suitRough < 0.0) diffuseColor.rgb *= mix(1.0, standardSeams(p, pilotId == 0), cloth);
    }
    height += sewnRelief;
  }
  if (leather > 0.0) {
    // Pebbled hide: broad, slow wear in the finish, then the grain up close.
    float wear = pilotNoise(p * 46.0) - 0.5;
    float near = textileFade(0.0024, pixel);
    float grain = near > 0.0 ? (pilotNoise(p * 760.0) + 0.5 * pilotNoise(p * 1610.0) - 0.75) * near : 0.0;
    diffuseColor.rgb *= 1.0 + leather * (0.16 * wear + 0.15 * grain);
    roughnessFactor = clamp(roughnessFactor + leather * (0.12 * wear - 0.10 * grain), 0.3, 1.0);
    height += 0.00009 * grain * leather;
  }
  if (height != 0.0 || pixel < 0.003) normal = textileBump(normal, height);
}
`;

/** Gives the pilot's cloth, webbing and leather their own surface. Call after the suit's own shader edits. */
export const weaveTextiles = (fragmentShader: string) =>
  fragmentShader
    .replace("void main() {", `${declarations}\nvoid main() {`)
    .replace("#include <emissivemap_fragment>", `${surface}\n#include <emissivemap_fragment>`)
    // Loose fibres catch light at the edge of a fold. Scaling lit colour keeps them dark in the dark.
    .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      if (textileSheen > 0.0) {
        float fibres = 1.0 + textileSheen * 2.2 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        reflectedLight.directDiffuse *= fibres;
        reflectedLight.indirectDiffuse *= fibres;
      }`);
