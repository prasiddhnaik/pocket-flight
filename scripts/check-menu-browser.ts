// Pictures and frame times of the main menu, against a served production build:
//   bun run build && bunx vite preview --port 4173 &  then  bun scripts/check-menu-browser.ts [--base <url>] [--only <choice>] [--island]
// --island blocks the menu's sky file, which leaves the older Palm Bay view for comparison.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const base = (arg("--base") ?? "http://127.0.0.1:4173").replace(/\/$/, "");
const island = process.argv.includes("--island");
const all = ["finch", "finch-attack", "peregrine", "aurelia", "stormbird", "heron", "f15c", "tomcat", "tern"];
const choices = arg("--only")?.split(",") ?? all;
const out = "output/menu";
type Game = {
  night: boolean; menuReady: Promise<void>; menuScene: object | null;
  aircraft: { ready: Promise<unknown> }; world: { ready: Promise<unknown> };
  renderer: { info: { render: { frame: number }; memory: { textures: number; geometries: number } } };
};

mkdirSync(out, { recursive: true });
// Uncapped frames show the real cost instead of the display's refresh rate.
const browser = await chromium.launch({ executablePath: process.env.BROWSER, args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
for (const choice of choices) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error" && !island) errors.push(message.text()); });
  if (island) await page.route("**/tern-sky-*.hdr", (route) => route.abort());
  const started = Date.now();
  await page.goto(`${base}/?e2e=1&aircraft=${choice}`);
  await page.locator(".loading").waitFor({ state: "detached", timeout: 60_000 });
  const load = (Date.now() - started) / 1000;
  await page.waitForTimeout(800);
  for (const night of [false, true]) {
    await page.evaluate((value) => { (window as unknown as { pocketFlight: Game }).pocketFlight.night = value; }, night);
    await page.waitForTimeout(700);
    const times = await page.evaluate(() => new Promise<number[]>((resolve) => {
      const gl = document.querySelector<HTMLCanvasElement>(".viewport canvas")!.getContext("webgl2")!;
      const samples: number[] = [], pixel = new Uint8Array(4);
      let last = 0;
      const step = () => {
        // Reading one pixel waits for the GPU, so each interval covers the whole frame.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const now = performance.now();
        if (last) samples.push(now - last);
        last = now;
        if (samples.length < 150) requestAnimationFrame(step);
        else resolve(samples);
      };
      requestAnimationFrame(step);
    }));
    times.sort((a, b) => a - b);
    const at = (q: number) => times[Math.floor(times.length * q)].toFixed(1);
    await page.screenshot({ path: `${out}/${choice}-${island ? "island" : night ? "dusk" : "day"}.jpg`, scale: "css", type: "jpeg", quality: 85 });
    console.log(`${choice} ${night ? "dusk" : "day"}: median ${at(0.5)} ms, 95% ${at(0.95)} ms, load ${load.toFixed(1)} s${errors.length ? `, errors: ${errors.join("; ")}` : ""}`);
  }
  await page.close();
}
await browser.close();
