// Pictures of the pilot with the game's own materials, without opening the game.
// bun run pilot:shot --outfit Jungle,Fleet --pose stand,salute --view body,head --out output/pilot.png
// --turn 0,90,180 adds views from further round, in degrees.
// --outfit and --pose also take JSON: --outfit '{"pattern":"tiger","callsign":"ECHO"}' --pose '{"joints":{"forearm_R":{"bend":90}}}'
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { defaultOutfit, defaultWoman, parseOutfit, presets, type Outfit } from "../src/aircraft/pilot-outfit";
import { poses, type PilotPose, type PoseName } from "../src/aircraft/pilot-skeleton";
import type { PreviewView } from "../src/app/pilot-preview";
import type { Shot } from "./pilot-shot/page";

const { values } = parseArgs({ options: {
  outfit: { type: "string", default: "Blackout" }, pose: { type: "string", default: "stand" }, view: { type: "string", default: "body" }, turn: { type: "string", default: "0" },
  out: { type: "string", default: "output/pilot-shot.png" }, width: { type: "string", default: "480" }, height: { type: "string", default: "640" }, columns: { type: "string", default: "4" },
} });
const views: readonly PreviewView[] = ["body", "head", "side", "chest", "arm", "legs", "back", "hand", "gear"];
const list = (text: string) => (/^[[{]/.test(text.trim()) ? [JSON.parse(text) as unknown].flat() : text.split(","));
const outfits = list(values.outfit).map((item): [string, Outfit] => {
  if (typeof item !== "string") {
    const custom = item as Partial<Outfit>;
    const base = custom?.figure === "woman" ? defaultWoman : defaultOutfit;
    return ["custom", parseOutfit({ ...base, ...custom, gear: { ...base.gear, ...custom?.gear } })];
  }
  const found = presets.find((p) => p.name.toLowerCase() === item.toLowerCase());
  if (!found) throw new Error(`No outfit called ${item}. Known: ${presets.map((p) => p.name).join(", ")}`);
  return [found.name, found.outfit];
});
const stances = list(values.pose).map((item): [string, PoseName | PilotPose] => {
  if (typeof item !== "string") return ["custom", item as PilotPose];
  if (!Object.hasOwn(poses, item)) throw new Error(`No pose called ${item}. Known: ${Object.keys(poses).join(", ")}`);
  return [item, item as PoseName];
});
const shots: Shot[] = outfits.flatMap(([o, outfit]) => stances.flatMap(([p, pose]) => values.view.split(",").flatMap((name) => values.turn.split(",").map((degrees) => {
  const view = views.find((v) => v === name);
  if (!view) throw new Error(`No view called ${name}. Known: ${views.join(", ")}`);
  return { label: `${o} · ${p} · ${view}`, outfit, pose, view, turn: (Number(degrees) * Math.PI) / 180 };
}))));

function browserCache() {
  if (process.platform === "darwin") return `${homedir()}/Library/Caches/ms-playwright`;
  return process.platform === "win32" ? `${homedir()}/AppData/Local/ms-playwright` : `${homedir()}/.cache/ms-playwright`;
}
const root = new URL("../", import.meta.url);
const built = await Bun.build({ entrypoints: [new URL("./pilot-shot/page.ts", import.meta.url).pathname.replaceAll("%20", " ")], target: "browser" });
if (!built.success) throw new AggregateError(built.logs, "The page did not build");
const script = await built.outputs[0].text();
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(request) {
  const path = new URL(request.url).pathname;
  if (path === "/") return new Response(`<!doctype html><body style="margin:0"><script type="module" src="/page.js"></script>`, { headers: { "content-type": "text/html" } });
  if (path === "/page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
  return path.startsWith("/assets/pilot/") && !path.includes("..") ? new Response(Bun.file(new URL(`public${path}`, root))) : new Response(null, { status: 404 });
} });
// The Chromium this Playwright asks for, else the newest headless one already downloaded, else the installed Chrome.
const args = process.platform === "darwin" ? ["--use-angle=metal"] : ["--enable-unsafe-swiftshader"];
const downloaded = [...new Bun.Glob("chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}{,.exe}").scanSync({ cwd: process.env.PLAYWRIGHT_BROWSERS_PATH ?? browserCache(), absolute: true })].sort().at(-1);
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, ...(downloaded ? { executablePath: downloaded } : { channel: "chrome" }) }));
try {
  const page = await browser.newPage();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" || message.type() === "warning") problems.push(message.text()); });
  await page.goto(server.url.href);
  await page.waitForFunction(() => "shoot" in window);
  const data = await page.evaluate(([s, w, h, c]) => window.shoot(s, w, h, c), [shots, Number(values.width), Number(values.height), Number(values.columns)] as const);
  const out = resolve(values.out);
  await mkdir(dirname(out), { recursive: true });
  await Bun.write(out, Buffer.from(data.split(",")[1], "base64"));
  const shown = problems.filter((p) => !/favicon|404|GPU stall/.test(p));
  if (shown.length) console.error([...new Set(shown)].join("\n").slice(0, 3000));
  console.log(out);
  if (shown.some((p) => /shader|error/i.test(p))) process.exitCode = 1;
} finally {
  await browser.close();
  await server.stop(true);
}
