// Pictures of the pilot with the game's own materials, without opening the game.
// bun run pilot:shot --outfit Jungle,Fleet --pose stand,salute --view body,head --out output/pilot.png
// --turn 0,90,180 adds views from further round, in degrees.
// --outfit and --pose also take JSON: --outfit '{"pattern":"tiger","callsign":"ECHO"}' --pose '{"joints":{"forearm_R":{"bend":90}}}'
import { portraitPalette } from "../src/aircraft/pilot-suit-material";
import { trim, visorHardware } from "../src/aircraft/pilot-suits";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { defaultOutfit, defaultWoman, flightSuits, parseOutfit, presets, seated, tactical, type Outfit } from "../src/aircraft/pilot-outfit";
import { lockerPose } from "../src/aircraft/pilot-stance";
import { loadGeometryOnly } from "./geometry-loader";
import { PilotSkeleton, poses, type PilotPose, type PoseName } from "../src/aircraft/pilot-skeleton";
import type { PreviewView } from "../src/app/pilot-preview";
import type { Shot } from "./pilot-shot/page";

const { values } = parseArgs({ options: {
  bake: { type: "string" }, model: { type: "string" },
  outfit: { type: "string", default: "Blackout" }, pose: { type: "string", default: "stand" }, view: { type: "string", default: "body" }, turn: { type: "string", default: "0" },
  out: { type: "string", default: "output/pilot-shot.png" }, width: { type: "string", default: "480" }, height: { type: "string", default: "640" }, columns: { type: "string", default: "4" },
} });
const views: readonly PreviewView[] = ["body", "head", "side", "chest", "arm", "legs", "back", "hand", "gear", "holster"];
const list = (text: string) => (/^[[{]/.test(text.trim()) ? [JSON.parse(text) as unknown].flat() : text.split(","));
const looks = [...new Set([...presets, ...flightSuits])];
const outfits = list(values.outfit).map((item): [string, Outfit] => {
  if (typeof item !== "string") {
    const custom = item as Partial<Outfit>;
    const base = custom?.figure === "woman" ? defaultWoman : defaultOutfit;
    return ["custom", parseOutfit({ ...base, ...custom, gear: { ...base.gear, ...custom?.gear } })];
  }
  const found = looks.find((p) => p.name.toLowerCase() === item.toLowerCase());
  if (!found) throw new Error(`No outfit called ${item}. Known: ${looks.map((p) => p.name).join(", ")}`);
  return [found.name, found.outfit];
});
const stances = list(values.pose).map((item): [string, Shot["pose"]] => {
  if (typeof item !== "string") return ["custom", item as PilotPose];
  if (item === "locker") return [item, item];
  if (!Object.hasOwn(poses, item)) throw new Error(`No pose called ${item}. Known: locker, ${Object.keys(poses).join(", ")}`);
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
// Inspect a trial export without replacing the model currently used by the game.
const model = values.model ? pathToFileURL(resolve(values.model)) : new URL("public/assets/pilot/fighter-pilot.glb", root);
if (!(await Bun.file(model).exists())) throw new Error(`Missing pilot model: ${model.href}`);
const built = await Bun.build({ entrypoints: [new URL("./pilot-shot/page.ts", import.meta.url).pathname.replaceAll("%20", " ")], target: "browser" });
if (!built.success) throw new AggregateError(built.logs, "The page did not build");
const script = await built.outputs[0].text();
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(request) {
  const path = new URL(request.url).pathname;
  if (path === "/") return new Response(`<!doctype html><body style="margin:0"><script type="module" src="/page.js"></script>`, { headers: { "content-type": "text/html" } });
  if (path === "/page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
  if (path === "/assets/pilot/fighter-pilot.glb") return new Response(Bun.file(model));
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
  if (values.bake) {
    const out = resolve(values.bake);
    await mkdir(out, { recursive: true });
    const bake = await page.evaluateHandle(() => window.bake());
    const looks = [];
    for (const { name, outfit } of flightSuits) {
      const id = outfit.suit!;
      const { atlas, marks, portrait, ...details } = await bake.evaluate((fn, id) => fn(id), id);
      if (portrait) await Bun.write(resolve(out, "portrait.png"), Buffer.from(portrait.split(",")[1], "base64"));
      await Bun.write(resolve(out, id + ".png"), Buffer.from(atlas.split(",")[1], "base64"));
      await Bun.write(resolve(out, id + "-marks.png"), Buffer.from(marks.split(",")[1], "base64"));
      looks.push({ name, outfit, ...details });
      console.log(name, details.triangles);
    }
    const { scene } = await loadGeometryOnly(model);
    scene.updateMatrixWorld(true);
    const skeleton = new PilotSkeleton(scene);
    const inverse = new Map([...skeleton.bones].map(([name, bone]) => [name, bone.matrixWorld.clone().invert()]));
    const actions: Record<string, PoseName | PilotPose> = {
      herStand: "herStand", herSalute: "herSalute", herThumbsUp: "herThumbsUp", wave: "wave", seated: "seated",
      tacticalStand: lockerPose(tactical), valkyrieStand: lockerPose(defaultWoman),
      redlineStand: lockerPose(flightSuits.find(({ outfit }) => outfit.suit === "redline")!.outfit),
    };
    const keys = Object.fromEntries(Object.entries(actions).map(([name, pose]) => {
      const flex = { ...skeleton.pose(pose), seated: pose === "seated" ? 1 : 0 };
      scene.updateMatrixWorld(true);
      const bones = Object.fromEntries([...skeleton.bones].map(([name, bone]) =>
        [name, bone.matrixWorld.clone().multiply(inverse.get(name)!).toArray()]));
      return [name, { bones, flex }];
    }));
    // Sample the same cushion correction the game uses at both ends of the positive leg slider.
    const cushion = [0, 1].map(legs => seated({ ...defaultWoman, build: { ...defaultWoman.build, legs } }).build.seat);
    await Bun.write(resolve(out, "suits.json"), JSON.stringify({ trim, visorHardware, looks, poses: keys, cushion, portraitPalette }));
  } else {
    const data = await page.evaluate(([s, w, h, c]) => window.shoot(s, w, h, c), [shots, Number(values.width), Number(values.height), Number(values.columns)] as const);
    const out = resolve(values.out);
    await mkdir(dirname(out), { recursive: true });
    await Bun.write(out, Buffer.from(data.split(",")[1], "base64"));
    console.log(out);
  }
  const shown = problems.filter((p) => !/favicon|404|GPU stall/.test(p));
  if (shown.length) console.error([...new Set(shown)].join("\n").slice(0, 3000));
  if (shown.some((p) => /shader|error/i.test(p))) process.exitCode = 1;
} finally {
  await browser.close();
  await server.stop(true);
}
