// Run after bun run build. Optional arguments are width, height, fighter label and ID.
// Uses local build assets with sound muted. Advance the real fixed-step loop between inputs.
import { validateReplay } from "../src/replay/replay-data";
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
const root = resolve("dist"),
  origin = "http://127.0.0.1:5190",
  dir = resolve("output/stormwatch");
if (!(await Bun.file(resolve(root, "index.html")).exists()))
  throw new Error("Run bun run build first.");
const browser = await chromium.launch({
  executablePath: process.env.BROWSER,
  headless: true,
  args: [
    "--mute-audio",
    "--enable-gpu",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
// MANUAL=1 steers using short WASD taps without engaging pursuit.
const manual = process.env.MANUAL === "1";
const width = Number(process.argv[2]) || 1280,
  height = Number(process.argv[3]) || 720;
const page = await browser.newPage({ viewport: { width, height } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 250));
});
page.setDefaultTimeout(180000);
await page.route("**/*", async (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== origin) return route.fulfill({ status: 204 });
  const file = resolve(
    root,
    decodeURIComponent(url.pathname.slice(1)) || "index.html",
  );
  if (!file.startsWith(root + "/") || !(await Bun.file(file).exists()))
    return route.fulfill({ status: 404 });
  return route.fulfill({ path: file });
});
await page.addInitScript(() =>
  localStorage.setItem("pocket-flight-audio-muted", "true"),
);
const shot = async (name) => {
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  await page.screenshot({
    path: resolve(dir, `${width}${manual ? "-manual" : ""}-${name}.png`),
    timeout: 180000,
  });
  console.log(name);
};
const opState = async (n = 0) =>
  page.evaluate((n) => {
    const g = window.pocketFlight,
      p = g.physics;
    const op = g.combat.operation;
    for (let i = 0; i < n && g.mode === "playing"; i++) {
      g.simulate();
      if (i % 4 === 0 && g.mode === "playing") g.recordReplay();
      if (i % 3 === 0) {
        g.animateAircraft(0.05);
        g.cameraUpdate(0.05);
      }
    }
    g.emit();
    const delta = op.selected?.position.clone().sub(p.position);
    const bearing = delta ? Math.atan2(-delta.x, -delta.z) - p.yaw : 0;
    return {
      bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)),
      elevation: delta ? Math.atan2(delta.y, Math.hypot(delta.x, delta.z)) : 0,
      roll: p.roll,
      pitch: p.pitch,
      manualWaves: op.manualWaves,
      id: g.aircraft.id,
      mode: g.mode,
      time: op.time,
      wave: op.wave,
      selected: op.selected?.id,
      hull: op.hull,
      score: op.score,
      launched: op.sim.projectiles.some((r) => r.target === op.selected?.id),
      lock: op.sim.locked,
      missiles: op.sim.ammunition("missile"),
      kills: op.sim.destroyed,
      dodged: op.dodged,
      warning: !!op.incoming,
      pursuit: g.keys.has("Space"),
      health: p.health,
      crashed: p.crashed,
      over: op.outcome,
    };
  }, n);
const button = (name) =>
  page.getByRole("button", { name, exact: typeof name === "string" });
const key = async (k) => {
  await page.keyboard.down(k);
  await opState(3);
  await page.keyboard.up(k);
};
try {
  await page.goto(origin + "/?e2e=1&aircraft=finch", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForFunction(() => !!window.pocketFlight);
  await page.evaluate(async () => {
    const g = window.pocketFlight;
    await Promise.all([g.aircraft.ready, g.world.ready]);
    if (g.audio.enabled) g.audio.toggle();
  });
  await page.getByRole("tab", { name: "Fight" }).click();
  await shot("menu");
  await button("Start Stormwatch").click();
  await button("Launch Stormwatch").waitFor();
  await page.waitForTimeout(350);
  await shot("briefing");
  if (process.argv[4]) await button(process.argv[4]).click();
  await button("Launch Stormwatch").click();
  await page.locator(".stormwatch").waitFor({ timeout: 90000 });
  const start = await opState(20);
  console.log(start);
  assert.equal(start.id, process.argv[5] || "tern");
  assert.equal(start.wave, 1);
  await page.keyboard.down("Space");
  await opState(64);
  assert.equal(
    await page.evaluate(() => window.pocketFlight.controls().brake),
    false,
  );
  await page.keyboard.down("b");
  await opState(7);
  assert.equal(
    await page.evaluate(() => window.pocketFlight.controls().brake),
    true,
  );
  await page.keyboard.up("b");
  await shot("pursuit");
  await page.keyboard.up("Space");
  await page.keyboard.press("Escape");
  const a = await opState();
  await page.waitForTimeout(280);
  const b = await opState();
  assert.equal(a.mode, "paused");
  assert.equal(a.time, b.time);
  await button("How to fly").click();
  assert.match(await page.locator(".panel").innerText(), /Hold to pursue/);
  await button("Back to pause menu").click();
  await page.keyboard.press("Escape");
  await page.waitForSelector(".stormwatch");
  await page.keyboard.down("Space");
  let state = await opState(18);
  for (let i = 0; i < 75 && !state.warning; i++) state = await opState(12);
  assert.ok(state.warning);
  await shot("alert");
  await page.keyboard.press("v");
  state = await opState(4);
  assert.equal(state.dodged, 1);
  assert.equal(state.hull, 100);
  await shot("flares");
  if (start.id === "tern") {
    await page.keyboard.down("z");
    for (let tries = 0; tries < 60; tries++) {
      await opState(9);
      if (
        await page.evaluate(() => {
          const g = window.pocketFlight;
          return (
            g.physics.position.distanceTo(
              g.combat.operation.selected.position,
            ) < 230
          );
        })
      )
        break;
    }
    await shot("close");
    await page.keyboard.up("z");
  }
  await page.keyboard.up("Space");
  await page.keyboard.press("r");
  await page.waitForFunction(() => window.pocketFlight.physics.flightTime < 2);
  const reset = await opState(5);
  assert.equal(reset.score, 0);
  assert.equal(reset.hull, 100);
  if (!manual) await page.keyboard.down("Space");
  const steering = new Set();
  async function steer(state) {
    const turn = state.bearing - 0.1 * state.roll;
    const pitch = state.elevation - state.pitch * 0.23;
    for (const [k, down] of Object.entries({
      a: turn > 0.075,
      d: turn < -0.075,
      s: pitch > 0.08,
      w: pitch < -0.08,
    })) {
      if (down && !steering.has(k)) {
        await page.keyboard.down(k);
        steering.add(k);
      }
      if (!down && steering.delete(k)) await page.keyboard.up(k);
    }
  }
  let swapped = false;
  let wave3 = false;
  let last = "";
  for (let i = 0; i < (manual ? 1800 : 800); i++) {
    state = await opState(manual ? 5 : 14);
    const label = [
      state.wave,
      state.selected,
      state.kills,
      state.hull,
      state.lock,
      state.missiles,
      state.over,
    ].join(" ");
    if (label !== last) {
      console.log(state.time.toFixed(2), label);
      last = label;
    }
    if (state.mode !== "playing") break;
    if (state.warning) await page.keyboard.press("v");
    if (state.wave === 2 && !swapped) {
      await page.keyboard.press("t");
      const swap = await opState(1);
      assert.notEqual(swap.selected, state.selected);
      await page.keyboard.press("t");
      swapped = true;
      await shot("wave2");
    }
    if (state.wave === 3 && !wave3) {
      wave3 = true;
      await shot("wave3");
      // Engage Osprey from range while it still has a decoy.
      await page.keyboard.press("t");
      await page.keyboard.press("t");
      state = await opState(1);
      assert.equal(state.selected, "OSPREY");
    }
    if (manual) await steer(state);
    if (state.lock && state.missiles && !state.launched) await key("l");
  }
  await page.keyboard.up("Space");
  for (const k of steering) await page.keyboard.up(k);
  console.log("result", state);
  await page.waitForTimeout(300);
  await shot("result");
  assert.equal(state.over, "clear");
  assert.equal(state.kills, 6);
  assert.equal(state.manualWaves, manual ? 3 : 0);
  const recap = await page.locator(".result-card").innerText();
  assert.match(recap, /Anvil Key secured/);
  const recording = await page.evaluate(() =>
    window.pocketFlight.captureSavedReplay(),
  );
  assert.ok(
    validateReplay(recording),
    "saved replay must pass import validation",
  );
  assert.ok(recording.frames.every((f) => f.combat?.tracks?.length === 6));
  assert.ok(
    recording.frames.some((f) => f.combat.rounds.some((r) => r[0] === -1)),
  );
  assert.ok(
    recording.frames.some((f) => f.combat.rounds.some((r) => r[0] <= -6)),
    "Osprey deployed flares",
  );
  console.log("Replay", recording.frames.length, "frames");
  await page.evaluate(() => window.pocketFlight.playReplay());
  await button("Exit replay").waitFor({ timeout: 6000 });
  assert.equal(
    await page.evaluate(
      () =>
        window.pocketFlight.combat.replayGroup.getObjectByName("Combat_KITE")
          ?.visible,
    ),
    true,
  );
  await shot("replay");
  await button("Exit replay").click();
  if (start.id === "tern") {
    await button("Edit replay").click();
    await page.locator(".replay-studio").waitFor();
    await button("Play preview").click({ timeout: 45000 });
    await page.waitForFunction(
      () =>
        Number(
          document.querySelector('[aria-label="Replay playhead"]')?.value,
        ) > 0.25,
    );
    await button("Pause preview").click();
    await shot("studio");
    assert.equal(await page.locator(".studio-error").count(), 0);
    await button("Close replay studio").click();
  }
  await button(/Fly it again/i).click();
  await page.waitForSelector(".stormwatch");
  const fresh = await opState(4);
  assert.equal(fresh.kills, 0);
  assert.equal(fresh.wave, 1);
  await page.keyboard.press("c");
  await opState(18);
  await shot("cockpit");
  if (start.id === "tern") {
    const weapons = () =>
      page.evaluate(() => {
        const g = window.pocketFlight;
        return {
          rockets: g.combat.simulation.ammunition("rocket"),
          gun: g.cannon.simulation.ammunition,
        };
      });
    const before = await weapons();
    await key("k");
    await page.keyboard.down("j");
    await opState(30);
    await page.keyboard.up("j");
    const after = await weapons();
    assert.ok(after.gun < before.gun);
    assert.equal(after.rockets, before.rockets - 1);
    await page.keyboard.down("w");
    const loss = await opState(630);
    await page.keyboard.up("w");
    assert.ok(loss.crashed);
    assert.equal(loss.mode, "result");
    await page.waitForTimeout(300);
    await shot("loss");
    await button("Try again").click();
    await page.waitForSelector(".stormwatch");
    assert.equal((await opState()).hull, 100);
    const engine = () =>
      page.evaluate(() => {
        const { aircraft, physics } = window.pocketFlight;
        const { motion, exhaust } = aircraft.effects;
        return {
          lag: Math.abs(motion.rpm - physics.enginePower),
          burn: motion.burner,
          lit: exhaust.children.some((part) => part.isMesh && part.visible),
        };
      });
    await page.keyboard.down("Shift");
    await opState(91);
    const boost = await engine();
    assert.ok(boost.lag < 0.001 && boost.burn > 0.95 && boost.lit);
    await shot("afterburner");
    await page.keyboard.up("Shift");
    await opState(61);
    const cruise = await engine();
    assert.ok(cruise.lag < 0.001 && cruise.burn < 0.01 && !cruise.lit);
  }
  await page.keyboard.press("Escape");
  await button(/Back to the island/i)
    .first()
    .click({ timeout: 4500 });
  await button("Change mission").click();
  const mission = page
    .locator(".mission-option")
    .filter({ hasText: "Stormwatch" });
  assert.equal(await mission.count(), 1);
  await mission.click();
  await button("Start flight").last().click();
  await page.waitForSelector(".stormwatch");
  assert.equal((await opState()).wave, 1);
  await page.keyboard.press("Escape");
  await button(/Back to the island/i)
    .first()
    .click();
  await button("Change mission").click();
  await button(/Nowhere to be/).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start flight" }).click();
  await page.waitForFunction(
    () =>
      window.pocketFlight.mode === "playing" &&
      !window.pocketFlight.combat.operation,
  );
  assert.equal(await page.locator(".stormwatch").count(), 0);
  assert.equal(await page.locator("[data-combat-hud]").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("PASS");
} catch (e) {
  console.error(
    e,
    errors,
    (await page.locator("body").innerText()).slice(0, 710),
  );
  await shot("error");
  throw e;
} finally {
  await browser.close();
}
