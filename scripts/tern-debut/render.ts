// Offline frame capture. Bun routes every request to local production files.
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
declare global {
  interface Window {
    prepare(width: number): Promise<number>;
    bake(count: number): unknown;
    renderFrame(index: number): string;
  }
}
const root = resolve(import.meta.dir, "../..");
const dir = resolve(root, "output/tern-debut");
const mode = process.argv[2] ?? "proof",
  stream = mode === "stream",
  final = mode === "film" || stream;
const out = dir + "/" + mode;
if (!stream) await mkdir(out, { recursive: true });
const w = Number(process.env.WIDTH) || (final ? 2560 : 1024);
const bundle = await Bun.build({
  entrypoints: [import.meta.dir + "/film.ts"],
  target: "browser",
  format: "iife",
});
if (!bundle.success) throw new AggregateError(bundle.logs);
const files: Record<string, string> = {
  "/model.glb": "assets/tern27/flight/game/Tern-27-Full-Motion.glb",
  "/dawn.hdr": "assets/tern27/debut/kloppenheim_06_puresky.hdr",
  "/day.hdr": "assets/tern27/debut/kloofendal_48d_partly_cloudy_puresky.hdr",
  "/brand.svg": "public/branding/emblem-white.svg",
};
const browser = await chromium.launch({
  executablePath:
    process.env.BROWSER ||
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  headless: true,
  args: [
    "--mute-audio",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--disable-background-networking",
    "--disable-renderer-backgrounding",
  ],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e));
  page.on("console", (m) => console.error(m.text().slice(0, 1200)));
  await page.route("**/*", async (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/")
      return r.fulfill({
        contentType: "text/html",
        body: "<!doctype html><meta charset=utf-8><body></body>",
      });
    if (!files[p]) return r.abort();
    await r.fulfill({ path: resolve(root, files[p]) });
  });
  await page.goto("https://film.local/");
  await page.addScriptTag({ content: await bundle.outputs[0].text() });
  const count = await page.evaluate(async (w) => await window.prepare(w), w);
  const list = process.argv.slice(3).map(Number);
  const frames = final
    ? Array.from({ length: count }, (_, i) => i).filter(
        (i) =>
          list.length === 0 ||
          list.some(
            (start, j) =>
              j % 2 === 0 && i >= start && i < (list[j + 1] ?? count),
          ),
      )
    : list.map((t) => Math.round(t * 24));
  const start = Date.now();
  if (mode === "keys") {
    const data = await page.evaluate((n) => window.bake(n), count);
    await writeFile(
      dir + "/staging.json.gz",
      Bun.gzipSync(Buffer.from(JSON.stringify(data))),
    );
  } else
    for (const frame of frames) {
      const path = out + "/" + String(frame).padStart(5, "0") + ".jpg";
      if (
        final &&
        !stream &&
        !process.env.REDO &&
        (await Bun.file(path).exists())
      )
        continue;
      const data = await page.evaluate((i) => window.renderFrame(i), frame);
      const image = Buffer.from(
        data.substring(data.indexOf(",") + 1),
        "base64",
      );
      if (stream) {
        if (!process.stdout.write(image))
          await new Promise<void>((done) => process.stdout.once("drain", done));
      } else await writeFile(path, image);
      if (!final || frame % 72 === 0)
        console.error(frame, Math.round((Date.now() - start) / 100) / 10);
    }
} finally {
  await browser.close();
}
