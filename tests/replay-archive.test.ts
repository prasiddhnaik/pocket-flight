import { expect, test } from "bun:test";
import { Quaternion, Vector3 } from "three";
import { IDBFactory } from "fake-indexeddb";
import type { ReplayFrame } from "../src/flight/game";
import { ReplayArchive } from "../src/replay/replay-archive";
import { ReplayTimeline } from "../src/replay/replay";
import {
  decodeFrames,
  encodeFrame,
  saveFrames,
  validateReplay,
  type SavedReplay,
} from "../src/replay/replay-data";
import { ReplayLibrary } from "../src/replay/replay-library";

const frame = (t: number, jet = false): ReplayFrame => ({
  p: new Vector3(t * 3.1, 20 + t / 7, -t),
  q: new Quaternion(0.01 * t, 0.2, 0, 1).normalize(),
  t,
  simulationTick: Math.round(t * 60),
  suspensionResolved: true,
  elevatorTrim: -0.12,
  gearPosition: 1,
  flapPosition: 0.3,
  automaticConfiguration: true,
  worldTime: t + 0.123456789,
  jet: jet ? { gear: 1, canopy: 0, nozzle: 0.42 } : undefined,
  throttle: 0.7,
  speed: 41.33333,
  suspension: 0.02,
  gearDamage: 0,
  propAngle: t * 1.7,
  propRpm: 2100,
  surfaces: { pitch: 0.1, roll: -0.2, yaw: 0 },
  propVisible: true,
  gearVisible: true,
  wings: [true, false],
  engineOut: false,
  night: false,
  ring: 1,
  debris: [
    { p: new Vector3(1, 2, 3), q: new Quaternion(), visible: true },
  ],
}) as ReplayFrame;
const details: Omit<SavedReplay, "frames"> = {
  schemaVersion: 1,
  id: "archived",
  name: "Autosave",
  aircraft: "finch",
  paint: 0,
  mission: "free",
  createdAt: 1,
  updatedAt: 2,
  duration: 0,
  trimmed: true,
};

test("encoded autosave frames decode to the saveFrames record", () => {
  // A trimmed recording starts after zero, so times must be rebased.
  const frames = [12.4, 12.5, 13.9].map((t, i) => frame(t, i === 1));
  const decoded = decodeFrames(
    `[${frames.map(encodeFrame).join(",")}]`,
    frames[0].t,
  );
  // JSON omits keys whose value is undefined; the stored data is otherwise identical.
  expect(decoded).toEqual(JSON.parse(JSON.stringify(saveFrames(frames))));
  expect(decoded.map((f) => f.t)).toEqual(saveFrames(frames).map((f) => f.t));
});

test("archive stores a valid replay without a worker", async () => {
  const library = new ReplayLibrary(new IDBFactory(), crypto.randomUUID());
  const archive = new ReplayArchive(() => library, false);
  const frames = Array.from({ length: 31 }, (_, i) => frame(5 + i / 15));
  const duration = frames.at(-1)!.t - frames[0].t;
  await archive.save({ ...details, duration }, frames);
  // A later save reuses cached frame text and adds the newest frame.
  frames.push(frame(5 + 31 / 15));
  await archive.save(
    { ...details, duration: frames.at(-1)!.t - frames[0].t },
    frames,
  );
  const stored = await library.getReplay("archived");
  expect(stored && validateReplay(stored)).toBe(true);
  expect(stored!.frames).toHaveLength(32);
  expect(stored!.frames[0].t).toBe(0);
  expect(stored!.frames).toEqual(
    JSON.parse(JSON.stringify(saveFrames(frames))),
  );
});

test("the saved wire bend survives JSON and rejects invalid cable indices", () => {
  const frames = [frame(0), frame(1)];
  frames[1].wire = { index: 2, x: -10, y: 0.075, z: 55 };
  const replay = { ...details, aircraft: "tomcat", duration: 1, frames: saveFrames(frames) };
  const saved = JSON.parse(JSON.stringify(replay));
  expect(validateReplay(saved)).toBe(true);
  expect(saved.frames[1].wire).toEqual(frames[1].wire);
  saved.frames[1].wire.index = 4;
  expect(validateReplay(saved)).toBe(false);
  saved.frames[1].wire.index = 0;
  saved.frames[1].wire.z = null;
  expect(validateReplay(saved)).toBe(false);
});

test("trimmed Tern replays preserve animation time and validate the recorded cues", () => {
  const frames = [frame(12, true), frame(13, true)];
  frames[1].jet!.time = 13;
  frames[1].ternCues = [{ take: "sequence", start: 12.4 }];
  const saved = decodeFrames(`[${frames.map(encodeFrame).join(",")}]`, 12);
  const replay = { ...details, aircraft: "tern", duration: 1, frames: saved };
  expect(validateReplay(replay)).toBe(true);
  expect(saved[1].t).toBe(1);
  expect(saved[1].jet?.time).toBe(13);
  expect(saved[1].ternCues).toEqual(frames[1].ternCues);
  expect(validateReplay({ ...replay, aircraft: "finch" })).toBe(false);
  saved[1].ternCues = [{ take: "unknown", start: 12.4 }];
  expect(validateReplay(replay)).toBe(false);
});

test("pilot spring samples round-trip with old neutral frames and reject invalid offsets", () => {
  const frames = [frame(0), frame(1)];
  frames[1].pilotMotion = [-0.2, -0.3, 0.05, 0.06];
  const replay = { ...details, duration: 1, frames: saveFrames(frames) };
  expect(validateReplay(replay)).toBe(true);
  expect(replay.frames[1].pilotMotion).toEqual(frames[1].pilotMotion);
  replay.frames[1].pilotMotion = [0, 2, 0, 0];
  expect(validateReplay(replay)).toBe(false);
});

test("the 30-minute ring sends only its new tail and replaces a forced final sample", async () => {
  const library = new ReplayLibrary(new IDBFactory(), crypto.randomUUID());
  const archive = new ReplayArchive(() => library, false);
  const timeline = new ReplayTimeline<ReplayFrame>();
  for (let i = 0; i <= 27000; i++) timeline.push(frame(i / 15));
  await archive.save({ ...details, duration: timeline.duration }, timeline);

  timeline.push({ ...frame(1800), speed: 123 });
  for (let i = 27001; i <= 27150; i++) timeline.push(frame(i / 15));
  let reads = 0;
  await archive.save({ ...details, duration: timeline.duration }, {
    length: timeline.length,
    at(i) { reads++; return timeline.at(i); },
  });
  expect(reads).toBeLessThan(320);
  const stored = (await library.getReplay(details.id))!;
  expect(stored.frames).toHaveLength(27001);
  expect(stored.frames[0].worldTime).toBe(timeline.at(0).worldTime);
  expect(stored.frames[26850].speed).toBe(123);
  expect(stored.frames.at(-1)!.t).toBe(1800);
  expect(stored.frames.every((f, i) => f.t === timeline.at(i).t - timeline.at(0).t)).toBe(true);
  library.close();
});

test("saves keep their own frames across a time trim and a reset before commit", async () => {
  const library = new ReplayLibrary(new IDBFactory(), crypto.randomUUID());
  const archive = new ReplayArchive(() => library, false);
  const timeline = new ReplayTimeline<ReplayFrame>(10, 5);
  for (const t of [0, 1, 3, 5]) timeline.push(frame(t));
  const first = archive.save({ ...details, duration: 5 }, timeline);
  timeline.push(frame(7));
  const final = archive.save({ ...details, duration: 4 }, timeline);
  timeline.clear();
  for (const t of [0, 2]) timeline.push(frame(t));
  const next = archive.save({ ...details, id: "new", duration: 2 }, timeline);
  await Promise.all([first, final, next]);
  expect((await library.getReplay(details.id))!.frames.map((f) => f.t)).toEqual([0, 2, 4]);
  expect((await library.getReplay("new"))!.frames.map((f) => f.t)).toEqual([0, 2]);
  library.close();
});

test("a failed checkpoint leaves the last save readable and the next save complete", async () => {
  const library = new ReplayLibrary(new IDBFactory(), crypto.randomUUID());
  const archive = new ReplayArchive(() => library, false);
  const frames = [frame(0), frame(1)];
  await archive.save({ ...details, duration: 1 }, frames);
  frames.push(frame(2));
  await expect(archive.save({ ...details, duration: 99 }, frames)).rejects.toThrow("invalid flight data");
  expect((await library.getReplay(details.id))!.duration).toBe(1);
  frames.push(frame(3));
  await archive.save({ ...details, duration: 3 }, frames);
  expect((await library.getReplay(details.id))!.frames).toEqual(JSON.parse(JSON.stringify(saveFrames(frames))));
  library.close();
});

test("a version 1 replay without modern optional fields still opens in the library", async () => {
  const library = new ReplayLibrary(new IDBFactory(), crypto.randomUUID());
  const legacy = saveFrames([frame(0), frame(1)]).map((f) => ({
    t: f.t, p: f.p, q: f.q, worldTime: f.worldTime, throttle: f.throttle, speed: f.speed,
    propAngle: f.propAngle, propRpm: f.propRpm, suspension: f.suspension, gearDamage: f.gearDamage,
    surfaces: f.surfaces, gearVisible: true, propVisible: true, engineOut: false, night: false,
    wings: f.wings, ring: f.ring, debris: [],
  }));
  const old = { ...details, duration: 1, frames: legacy };
  await library.saveReplay(old);
  expect(await library.getReplay(old.id)).toEqual(old);
  library.close();
});
