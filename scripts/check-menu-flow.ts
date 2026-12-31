// Clicks through the main menu like a player, against a served production build:
//   bun run build && bunx vite preview --port 4173 &  then  bun scripts/check-menu-flow.ts [--base <url>]
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

const at = process.argv.indexOf("--base");
const base = (at > 0 ? process.argv[at + 1] : "http://127.0.0.1:4173").replace(/\/$/, "");
const out = "output/menu";
type Game = { mode: string; night: boolean; renderer: { info: { memory: { textures: number; geometries: number } } }; aircraft: { id: string }; };
declare global { interface Window { pocketFlight?: Game } }

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.BROWSER, args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"] });
const errors: string[] = [];
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail && ` (${detail})`}`); };
const open = async (width: number, height: number, query = "") => {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(`${base}/?e2e=1${query}`);
  await page.getByRole("tab", { name: "Fly" }).waitFor({ timeout: 60_000 });
  return page;
};
const title = (page: Page) => page.locator(".main-menu h1").innerText();
const mode = (page: Page, wanted: string) => page.waitForFunction((value) => window.pocketFlight!.mode === value, wanted, { timeout: 30_000 });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Nothing in the menu may overlap or leave the window. */
const layout = (page: Page) => page.evaluate(() => {
  const boxes = [...document.querySelectorAll(".main-menu header > *, .main-menu section > *")].map((node) => node.getBoundingClientRect());
  return boxes.every((a, i) => a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight &&
    boxes.slice(i + 1).every((b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top));
});

try {
  const page = await open(1440, 900, "&aircraft=finch");
  check("opens on Fly with the plane's name", (await title(page)) === "The Finch");
  await page.getByRole("tab", { name: "Film" }).click();
  await page.getByRole("heading", { name: "No flights yet" }).waitFor();
  await page.screenshot({ path: `${out}/film-empty.png` });
  await button(page, "Go flying").click();
  check("Film sends a new player to Fly", (await title(page)) === "The Finch");
  await page.getByRole("tab", { name: "Fly" }).press("ArrowRight");
  check("arrow keys change tab", (await title(page)) === "Stormwatch");
  check("an unarmed plane cannot enter the weapons sandbox", await button(page, "Weapons sandbox").isDisabled());
  await page.screenshot({ path: `${out}/fight.png` });
  await button(page, "Start Stormwatch").click();
  check("Fight opens the briefing with the Tern chosen", (await page.getByRole("button", { name: "Tern 27", pressed: true }).count()) === 1);
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Fly" }).click();

  await button(page, "Customize").click();
  await page.locator(".customize-paint .swatch").nth(1).click();
  check("paint changes from Customize", (await page.locator(".customize-paint .swatch").nth(1).getAttribute("aria-pressed")) === "true");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/customize.png` });
  await button(page, "Dress the pilot").click();
  await page.getByRole("dialog", { name: "pilot" }).waitFor();
  await page.keyboard.press("Escape");

  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: /Tern/ }).click();
  await page.getByRole("heading", { name: "Tern 27" }).waitFor({ timeout: 30_000 });
  check("Change plane loads the Tern", (await page.evaluate(() => window.pocketFlight!.aircraft.id)) === "tern");
  await button(page, "Customize").click();
  await button(page, "Watch the debut film, 1:40").click();
  check("the debut film opens", await page.locator(".debut-film[open]").isVisible());
  await button(page, "Close film").click();

  for (const [name, panel] of [["Log", "log"], ["Help", "controls"], ["Settings", "settings"]]) {
    await button(page, name).click();
    check(`${name} opens`, await page.getByRole("dialog", { name: panel, exact: true }).isVisible());
    await page.keyboard.press("Escape");
  }
  await button(page, "Switch to night").click();
  check("night is set for the flight", await page.evaluate(() => window.pocketFlight!.night));
  await button(page, "Switch to daylight").click();

  await button(page, "Change mission").click();
  await page.getByRole("button", { name: /Nowhere to be/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start flight" }).click();
  await mode(page, "playing");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/flight.png` });
  const leave = async () => {
    await page.keyboard.press("Escape");
    await mode(page, "paused");
    await page.getByRole("button", { name: "Back to the island" }).click();
    await mode(page, "menu");
  };
  await leave();
  await page.getByRole("tab", { name: "Film" }).click();
  await page.getByRole("heading", { name: "Your last flight" }).waitFor();
  await page.screenshot({ path: `${out}/film.png` });
  await button(page, "Make a film").click();
  await page.locator(".studio-clip").first().waitFor({ timeout: 30_000 });
  check("Make a film opens Studio with the flight", (await page.locator(".studio-clip").count()) === 1);
  // Close at once: the film's last save must still finish before the menu looks for it.
  await button(page, "Close replay studio").click();
  const next = page.locator(".main-menu-go:enabled");
  await next.waitFor();
  check("the same flight continues its film", (await next.innerText()) === "Continue your film");
  await next.click();
  await page.locator(".studio-clip").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  check("continuing keeps one film", (await page.getByRole("option", { name: "Untitled flight film" }).count()) === 1);
  await page.screenshot({ path: `${out}/studio.png` });
  await button(page, "Close replay studio").click();

  const memory = () => page.evaluate(() => ({ ...window.pocketFlight!.renderer.info.memory }));
  const history: Awaited<ReturnType<typeof memory>>[] = [];
  for (let i = 0; i < 10; i++) {
    await page.getByRole("tab", { name: "Fly" }).click();
    await button(page, "Start flight").click();
    await mode(page, "playing");
    await page.waitForTimeout(250);
    await leave();
    await page.waitForTimeout(250);
    history.push(await memory());
  }
  const [early, late] = [history[2], history[9]];
  check("ten flights leave graphics memory level", late.textures <= early.textures && late.geometries <= early.geometries, `textures ${early.textures} to ${late.textures}, meshes ${early.geometries} to ${late.geometries}`);

  for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]] as const) {
    const sized = await open(width, height, "&aircraft=tomcat");
    let fits = await layout(sized);
    for (const tab of ["Fight", "Film"]) { await sized.getByRole("tab", { name: tab }).click(); await sized.waitForTimeout(400); fits &&= await layout(sized); }
    check(`everything fits at ${width} × ${height}`, fits);
    await sized.getByRole("tab", { name: "Fly" }).click();
    await sized.screenshot({ path: `${out}/size-${width}.png` });
    await sized.context().close();
  }
} finally { await browser.close(); }
check("no browser errors", !errors.length, errors.slice(0, 3).join("; "));
if (failed) process.exitCode = 1;
