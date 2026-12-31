// Pictures of any aircraft's cockpit and seated pilot with the game's own materials and live screens, without opening the game.
// bun run cockpit:shot heron,finch --view seat,panel,side --out output/cockpits
// Views: seat (the game's cockpit camera), panel (holding Z), left, right, down, up, canopy (from outside), side (near wall cut away), section (cut through the left thigh) and front.
// --state takes JSON over a cruise, such as '{"flaps":1,"power":0}'. --suit takes a locker outfit, such as Nightflare. --night and --attack do as they say.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import type { AircraftId } from "../src/aircraft/aircraft";
import type { CockpitShot, CockpitView } from "./cockpit-shot/page";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  view: { type: "string", default: "seat" }, out: { type: "string", default: "output/cockpits" }, state: { type: "string", default: "{}" },
  night: { type: "boolean", default: false }, attack: { type: "boolean", default: false }, tag: { type: "string", default: "" }, suit: { type: "string", default: "" },
} });
const known: Record<AircraftId, true> = { finch: true, heron: true, aurelia: true, peregrine: true, stormbird: true, f15c: true, tomcat: true, tern: true };
const ids = (positionals[0] === "all" ? Object.keys(known) : (positionals[0] ?? "").split(",")) as AircraftId[];
const unknown = ids.filter((id) => !known[id]);
if (unknown.length) throw new Error(`Unknown aircraft: ${unknown.join(", ") || "none given"}. Known: ${Object.keys(known).join(", ")}, all`);

const root = new URL("../", import.meta.url);
const built = await Bun.build({ entrypoints: [Bun.fileURLToPath(new URL("./cockpit-shot/page.ts", import.meta.url))], target: "browser", define: { "import.meta.env.DEV": "false" } });
if (!built.success) throw new AggregateError(built.logs, "The page did not build");
const script = await built.outputs[0].text();
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(request) {
  const path = decodeURIComponent(new URL(request.url).pathname);
  if (path === "/") return new Response(`<!doctype html><body><script type="module" src="/page.js"></script>`, { headers: { "content-type": "text/html" } });
  if (path === "/page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
  const file = Bun.file(new URL(`public${path}`, root));
  return path.startsWith("/assets/") && !path.includes("..") && (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
} });
const args = process.platform === "darwin" ? ["--use-angle=metal"] : ["--enable-unsafe-swiftshader"];
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? `${homedir()}/${process.platform === "darwin" ? "Library/Caches" : ".cache"}/ms-playwright`;
const downloaded = [...new Bun.Glob("chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}{,.exe}").scanSync({ cwd: cache, absolute: true })].sort().at(-1);
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, ...(downloaded ? { executablePath: downloaded } : { channel: "chrome" }) }));
try {
  await mkdir(resolve(values.out), { recursive: true });
  const page = await browser.newPage();
  const problems = new Set<string>();
  page.on("pageerror", (error) => problems.add(String(error)));
  page.on("console", (message) => { if (message.type() === "error") problems.add(message.text()); });
  await page.goto(server.url.href);
  await page.waitForFunction(() => "shoot" in window);
  for (const id of ids) for (const view of values.view.split(",")) {
    const shot: CockpitShot = { id, attack: values.attack, view: view as CockpitView, night: values.night, suit: values.suit, state: JSON.parse(values.state) };
    const data = await page.evaluate((one) => window.shoot(one, 1280, 720), shot);
    const out = resolve(values.out, `${[id, values.tag, view].filter(Boolean).join("-")}.jpg`);
    await Bun.write(out, Buffer.from(data.split(",")[1], "base64"));
    console.log(out);
  }
  const shown = [...problems].filter((p) => !/favicon|404|GPU stall/.test(p));
  if (shown.length) {
    console.error(shown.join("\n").slice(0, 3000));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.stop(true);
}
