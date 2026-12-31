import { describe, expect, test } from "bun:test";
import { filmChoice } from "../src/app/menu-film";
import { addReplayClip, newProject } from "../src/studio/studio-model";
import type { SavedReplay } from "../src/replay/replay-data";

const flight = (id: string, duration = 41): SavedReplay => ({
  schemaVersion: 1, id, name: "Stormwatch", aircraft: "tern", paint: 0, mission: "combat",
  createdAt: 1, updatedAt: 2, duration, trimmed: false, frames: [],
});

describe("the menu's Film tab", () => {
  test("has nothing to offer before the first flight", () => {
    expect(filmChoice([], [])).toBeNull();
    expect(filmChoice([], [newProject()])).toBeNull();
  });
  test("starts a new film from the last flight", () => {
    const last = flight("b");
    expect(filmChoice([last, flight("a")], [])).toEqual({ replay: last, started: false });
    expect(filmChoice([last], [addReplayClip(newProject(), flight("a"))])?.started).toBe(false);
  });
  test("continues the newest film when it already uses the last flight", () => {
    const last = flight("b"), film = addReplayClip(newProject(), last);
    expect(filmChoice([last], [film])?.started).toBe(true);
    // Renaming a flight changes its saved time, but not what was filmed.
    expect(filmChoice([{ ...last, name: "My best run", updatedAt: 9 }], [film])?.started).toBe(true);
  });
  test("an older film does not hide a new flight", () => {
    const last = flight("b");
    expect(filmChoice([last], [newProject(), addReplayClip(newProject(), last)])?.started).toBe(false);
  });
  test("a flight that went on after its film was made starts a new film", () => {
    const film = addReplayClip(newProject(), flight("b", 41));
    expect(filmChoice([flight("b", 90)], [film])?.started).toBe(false);
  });
});
