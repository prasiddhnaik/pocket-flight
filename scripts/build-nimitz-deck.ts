// bun scripts/build-nimitz-deck.ts — bake the non-skid, markings and wear once.
// Geometry and paint share the same metre coordinates, including the bow track.
import sharp from "sharp";
import { catapult, deckOutline, elevators, nimitz } from "../src/world/nimitz-layout";
import { random } from "../src/world/terrain";

const rng = random(68);
const grey = "#b8b7ac",
  yellow = "#edbb35",
  white = "#e4e2d5";
const art: string[] = [];
function rect(x: number, z: number, w: number, d: number, color: string, opacity = 1) {
  art.push(`<rect x="${x}" y="${z}" width="${w}" height="${d}" fill="${color}" fill-opacity="${opacity}"/>`);
}
function line(path: string, color: string, width: number, dash = "", alpha = 1) {
  art.push(
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${alpha}" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`,
  );
}
function track(x: number, z: number, angle: number, length: number) {
  art.push(`<g transform="translate(${x},${z}) rotate(${angle})">`);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 280; i++)
      rect(
        side * (0.65 + rng() * 2.9),
        -length * rng() - 5,
        0.06 + rng() * 0.32,
        rng() * 28 + 6,
        "#161719",
        0.048,
      );
    line(`M${side * 3.65} -5 v-${length - 9}`, grey, 0.115, "1.6 1.2", 0.86);
    for (let i = 0; i < 6; i++) rect(side * 0.79 - 0.08, -length + 2 + i * 3, 0.16, 1.15, white, 0.76);
  }
  rect(-0.64, -length, 1.28, length, "#282c2d");
  rect(-0.53, -length, 1.06, length, "#8f8b7f");
  rect(-0.14, -length, 0.28, length, "#121921");
  for (let i = 0; i < length; i += 1.65) rect(-0.56, -i, 1.12, 0.068, "#333638");
  if (x === catapult.x) art.push('<g transform="translate(0,15)">');
  line("M-6.9 2 h13.8 v4.5 h-13.8Z", yellow, 0.17);
  rect(-6.7, 2.2, 13.4, 4.1, "#787870");
  for (let j = 0; j <= 6; j++) rect(-6.6 + j * 2.2, 2.2, 0.08, 4.1, "#323636");
  if (x === catapult.x) art.push("</g>");
  art.push("</g>");
}
rect(-44, -168, 88, 336, "#535657");
for (let x = -42; x < 42; x += 3.05) {
  for (let z = -170 + rng() * 5; z < 167; z += 12.2) {
    rect(x, z, 3.05, 12.2, rng() > 0.52 ? "#adb4af" : "#161d23", rng() * 0.077);
    rect(x, z, 0.047, 12.2, "#1b2226", 0.36);
    rect(x, z, 3.05, 0.054, "#373838", 0.36);
  }
}
for (let i = 0; i < 16000; i++)
  rect(
    rng() * 84 - 42,
    rng() * 338 - 169,
    rng() * 0.29,
    0.1 + rng() * 5,
    rng() > 0.5 ? "#d1c8a3" : "#0b1724",
    rng() * 0.062,
  );
for (const [side, z] of elevators) {
  art.push(`<g transform="translate(${side * 36.2},${z}) scale(${-side},1)">`);
  rect(0, -12.5, 15.8, 25, "#666967");
  line("M0 -12.5 H11 L15.8 -9 V9 L11 12.5 H0", "#292d30", 0.24);
  line("M0 -12.9 H11.2 L16.2 -9.2 V9.2 L11.2 12.9 H0", yellow, 0.15, "1 .5");
  art.push("</g>");
}
// The painted landing lane runs obliquely from the stern to the port shoulder.
art.push('<g transform="translate(3 167) rotate(-8.25)">');
for (let i = 0; i < 600; i++)
  rect((rng() - 0.5) * 11, -40 - rng() * 120, rng() * 0.32 + 0.06, 5 + rng() * 51, "#11151a", 0.052);
for (const s of [-1, 1]) {
  rect(s * 10.2 - 0.32, -232, 0.64, 232, white);
  rect(s * 12.5 - 0.1, -232, 0.2, 232, grey);
  for (let i = 0; i < 225; i += 12) rect(s > 0 ? 10.3 : -12.6, -i - 1.15, 2.3, 1.15, white);
}
line("M0 0 v-231", white, 0.75);
line("M0 0 v-231", yellow, 0.78, "13 13");
for (let z = -44; z >= -77; z -= 11)
  for (const s of [-1, 1]) {
    rect(s * 9.1 - 0.4, z - 1, 0.8, 1.8, yellow);
    line(`M${s * 9.1} ${z} l${s * 2.3} -2.2`, yellow, 0.43);
  }
art.push("</g>");
track(-32, 54, -4.7, 102);
track(-21, 42, -7.5, 98);
track(17, -37, -4.2, 118);
track(catapult.x, catapult.z - 5, 0, catapult.stroke + 2);
line("M-8.6 -32 V35 Q-8.6 48 1 52 L14 58 V109", yellow, 0.18);
line("M-8.6 -12 Q-8.6 0 4 0 Q17 0 17 -13 V-34", yellow, 0.18);
for (const path of [
  "M36 47 H20 L18 49 V87 L20 89 H36",
  "M36 -35 H25 L20 -29 V22 L25 28 H36",
  "M-36 82 H-27 V120 H-36",
]) {
  line(path, "#b64a3b", 0.48);
  line(path, white, 0.48, "1.05 1.05");
}
line("M" + deckOutline.join(" L") + " Z", grey, 0.53);
line("M0 -160 V-58", white, 0.14, "1.7 1.5", 0.78);
// Open, chamfered deck numerals, with a narrow dark underprint.
for (const [x, digit] of [
  [-5.6, 6],
  [0.55, 8],
]) {
  art.push(`<g transform="translate(${x},-162)">`);
  const path =
    (digit === 6
      ? "M5 3 V1 L4 0 H1 L0 1 V11 L1 12 H4 L5 11 V6.6 L4 5.6 H1.25 V1.8 L1.8 1.25 H3.2 L3.75 1.8 V3Z"
      : "M1 0 H4 L5 1 V5 L4.3 5.8 L5 6.6 V11 L4 12 H1 L0 11 V6.6 L.7 5.8 L0 5 V1Z M1.25 1.8 L1.8 1.25 H3.2 L3.75 1.8 V4.1 L3.2 4.65 H1.8 L1.25 4.1Z") +
    " M1.25 7.2 L1.8 6.65 H3.2 L3.75 7.2 V10.2 L3.2 10.75 H1.8 L1.25 10.2Z";
  line(path, "#282b2c", 0.44);
  line(path, white, 0.23);
  art.push("</g>");
}
art.push(
  '<defs><pattern id="tie" width="3.05" height="3.05" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".135" fill="#22292d" stroke="#878988" stroke-width=".055"/><path d="M1 .89V1.11M.89 1H1.11" stroke="#929694" stroke-width=".048"/></pattern></defs>',
);
rect(-43, -167, 86, 334, "url(#tie)");
const height = 4096,
  width = 1024;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="-42 ${-nimitz.length / 2} 84 ${nimitz.length}" preserveAspectRatio="none">${art.join("")}</svg>`;
const pixels = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
for (let i = 0; i < pixels.length; i += 3) {
  const noise = (rng() + rng() - 1) * 17;
  for (let k = 0; k < 3; k++) pixels[i + k] = Math.min(255, Math.max(0, pixels[i + k] + noise));
}
await sharp(pixels, { raw: { width, height, channels: 3 } })
  .webp({ quality: 88 })
  .toFile("public/assets/range/nimitz-deck.webp");
