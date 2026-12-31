import { describe, expect, test } from "bun:test";
import { MENU_LOOP, menuFrame, wrapAhead } from "../src/flight/menu-scene";

describe("menu background", () => {
  test("cliffs stay around the plane and repeat after one loop", () => {
    for (const z of [-870, 0, 640, 1668])
      for (const travel of [0, 45, 1316, 2632, 98_765]) {
        const at = wrapAhead(z, travel, MENU_LOOP);
        expect(at).toBeGreaterThanOrEqual(-MENU_LOOP / 2);
        expect(at).toBeLessThan(MENU_LOOP / 2);
        expect(wrapAhead(z, travel + MENU_LOOP, MENU_LOOP)).toBeCloseTo(at, 6);
      }
  });
  test("cliffs move back past the plane as it flies", () => {
    expect(wrapAhead(100, 30, MENU_LOOP)).toBeCloseTo(70, 6);
  });
  test("a plane twice as large is viewed from twice as far", () => {
    const near = menuFrame({ length: 8, span: 10 }, 1.6);
    expect(menuFrame({ length: 16, span: 20 }, 1.6)).toBeCloseTo(near * 2, 6);
  });
  test("a narrower window moves the camera back", () => {
    const size = { length: 16, span: 11 };
    expect(menuFrame(size, 1.3)).toBeGreaterThan(menuFrame(size, 1.78));
  });
});
