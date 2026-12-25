// Run after bun run build. Play the entire built airshow through normal HUD
// controls. All game requests are served from dist in memory, without a server.
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { chromium } from "playwright";

const dist = resolve(import.meta.dir, "../../dist");
if (!(await Bun.file(resolve(dist, "index.html")).exists()))
  throw Error("Run bun run build first.");
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.BROWSER ||
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  args: [
    "--mute-audio",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
    "--disable-background-networking",
  ],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1240, height: 740 },
  });
  const errors: string[] = [],
    assets: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  const origin = "http://127.0.0.1:5174";
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    const file = resolve(
      dist,
      decodeURIComponent(url.pathname.slice(1)) || "index.html",
    );
    if (!file.startsWith(dist + "/") || !(await Bun.file(file).exists()))
      return route.fulfill({ status: 404 });
    assets.push(url.pathname);
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() =>
    localStorage.setItem("pocket-flight-audio-muted", "true"),
  );
  page.setDefaultTimeout(60000);
  const key = (code: string) => page.keyboard.press(code);
  const button = (name: RegExp) => page.getByRole("button", { name });
  async function next(label: string, code = "Space") {
    const action = page
      .locator(".show-prompt .show-action:enabled")
      .filter({ hasText: label });
    await action.waitFor();
    console.log(label, await page.locator(".show-metric").innerText());
    await key(code);
  }
  await page.goto(origin + "/?aircraft=tern&e2e=1");
  await button(/fly the debut/i).waitFor();
  assert.equal(
    assets.some((p) => p.includes("tern-sky-")),
    false,
  );
  await button(/fly the debut/i).click();
  await next("Close canopy");
  await next("Full power");
  await next("Lift off", "s");
  await next("Gear up", "g");
  await next("Barrel roll");
  await next("Line assist");
  await key("Escape");
  await button(/resume/i).click();
  await page
    .locator(".show-metric")
    .filter({ hasText: "4 / 6 gates" })
    .waitFor();
  await key("c");
  await page
    .locator(".show-metric")
    .filter({ hasText: "6 / 6 gates" })
    .waitFor();
  await next("Climb & roll");
  await next("Roll upright");
  await next("Single pass", "l");
  await page
    .locator(".show-metric")
    .filter({ hasText: "8 / 32 drones" })
    .waitFor();
  await next("Single pass", "v");
  await next("Join formation");
  await next("Call wingman");
  await next("Join flight");
  await next("Smoke on", "t");
  await next("Three-way split");
  await button(/fly again/i).waitFor();
  const end = await page.locator(".show-panel").innerText();
  assert.match(end, /1900 PTS/);
  assert.match(end, /6 gates · 32 drones/);
  await button(/back to menu/i).click();
  await button(/fly the debut/i).click();
  await button(/pause airshow/i).click();
  await button(/the needles/i).click();
  await page.keyboard.down("w");
  await button(/retry act/i).waitFor();
  await page.keyboard.up("w");
  await key("r");
  await button(/exit airshow/i).click();
  assert.equal(assets.filter((p) => p.endsWith("tern-27.glb")).length, 1);
  assert.equal(
    assets.some((p) => p.endsWith(".mp4")),
    false,
  );
  assert.equal(await page.locator(".viewport canvas").count(), 1);
  await button(/free flight/i).click();
  await page.waitForFunction(
    () =>
      (window as any).pocketFlight.mode === "playing" &&
      !(window as any).pocketFlight.suspended,
  );
  assert.deepEqual(errors, []);
  console.log("All acts, restart, retry and return to free flight passed.");
} finally {
  await browser.close();
}
