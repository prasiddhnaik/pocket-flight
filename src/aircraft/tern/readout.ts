import * as T from "three";
import { drawHud } from "../cockpit-avionics";
import type { CockpitState } from "../cockpit-state";

export type FlightReadout = {
  time: number;
  heading: number;
  bank: number;
  pitch: number;
  speed: number;
  throttle: number;
  y: number;
};

// The Tern uses one full UV rectangle for its combiner. Each scene owns its own texture.
function panel(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d")!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.flipY = false;
  const material = new T.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  return { c, texture, material };
}

// This 220 × 182 mm panel is below eye level. Repeat the fighter instruments
// about the panel centre, keeping the true outside marker in the flight view.
export function fighterReadout() {
  const { c, texture, material } = panel(700, 560);
  material.toneMapped = false;
  let last = -1;
  function update(state: CockpitState) {
    if (state.time >= last && state.time - last < 1 / 30) return;
    last = state.time;
    drawHud(c, 700, 560, state, { distance: 0.567, height: 0.182, eyeAbove: 0 });
    texture.needsUpdate = true;
  }
  return { update, material };
}

// The debut has its own choreography, metric altitude and instrument timing.
export function readout() {
  const { c, texture, material } = panel(480, 384);
  let last = -1;
  function update(r: FlightReadout) {
    if (r.time >= last && r.time - last < 0.05) return;
    last = r.time;
    c.clearRect(0, 0, 480, 384);
    c.fillStyle = "rgba(5,38,33,.52)";
    c.fillRect(0, 0, 480, 384);
    c.fillStyle = c.strokeStyle = "#91ffbc";
    c.lineWidth = 4;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = "#00401f";
    c.shadowBlur = 3;
    const line = (x: number, y: number, x2: number, y2: number) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x2, y2);
      c.stroke();
    };
    const heading =
      Math.round(T.MathUtils.euclideanModulo(-r.heading, 360)) % 360;
    c.font = "bold 31px monospace";
    c.fillText(String(heading).padStart(3, "0"), 240, 33);
    for (let i = -5; i <= 5; i++)
      line(240 + i * 34, 60, 240 + i * 34, i % 2 ? 70 : 78);
    c.save();
    c.beginPath();
    c.rect(128, 82, 224, 228);
    c.clip();
    c.translate(240, 198);
    c.rotate(-T.MathUtils.degToRad(r.bank));
    for (let i = -90; i <= 90; i += 10) {
      const y = (r.pitch - i) * 6;
      const w = i === 0 ? 110 : 64;
      line(-w, y, -24, y);
      line(24, y, w, y);
    }
    c.restore();
    c.beginPath();
    c.arc(240, 198, 13, 0, 2 * Math.PI);
    c.stroke();
    line(240, 185, 240, 170);
    line(227, 198, 198, 198);
    line(253, 198, 282, 198);
    for (const [x, n, unit] of [
      [66, r.speed * 1.94384, "KT"],
      [414, r.y, "M"],
    ] as const) {
      c.strokeRect(x - 53, 173, 106, 50);
      c.font = "bold 36px monospace";
      c.fillText(String(Math.round(n)), x, 199, 94);
      c.font = "bold 24px monospace";
      c.fillText(unit, x, 248);
    }
    c.font = "bold 25px monospace";
    c.fillText("PWR " + Math.round(r.throttle * 100) + "%", 108, 346);
    c.fillText(
      "BANK " +
        Math.round(T.MathUtils.euclideanModulo(r.bank + 180, 360) - 180) +
        "°",
      354,
      346,
    );
    texture.needsUpdate = true;
  }
  return { update, material, dispose: () => texture.dispose() };
}
