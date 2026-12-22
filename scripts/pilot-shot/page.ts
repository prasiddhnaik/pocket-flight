import { bake } from "./bake";
import { parseOutfit, setOutfit, type Outfit } from "../../src/aircraft/pilot-outfit";
import { PilotPreview, type PreviewPose, type PreviewView } from "../../src/app/pilot-preview";

export type Shot = { label: string; outfit: Outfit; pose: PreviewPose; view: PreviewView; turn: number };
declare global {
  interface Window { bake: typeof bake; shoot(shots: Shot[], width: number, height: number, columns: number): Promise<string> }
}
window.bake = bake;
window.shoot = async (shots, width, height, columns) => {
  const host = document.createElement("div");
  host.style.cssText = `width:${width}px;height:${height}px`;
  document.body.append(host);
  const preview = new PilotPreview(true);
  preview.mount(host);
  await preview.ready;
  await document.fonts.ready;
  const sheet = document.createElement("canvas");
  sheet.width = width * Math.min(columns, shots.length);
  sheet.height = height * Math.ceil(shots.length / columns);
  const c = sheet.getContext("2d")!;
  c.fillStyle = "#dfe6f2";
  c.fillRect(0, 0, sheet.width, sheet.height);
  for (const [i, shot] of shots.entries()) {
    setOutfit(parseOutfit(shot.outfit));
    preview.pose(shot.pose);
    preview.look(shot.view, true);
    preview.turnBy(shot.turn);
    while (preview.render());
    const x = (i % columns) * width, y = Math.floor(i / columns) * height;
    c.drawImage(preview.canvas, x, y, width, height);
    c.fillStyle = "#0b1543";
    c.font = "600 15px system-ui";
    c.fillText(shot.label, x + 12, y + 24);
  }
  return sheet.toDataURL("image/png");
};
