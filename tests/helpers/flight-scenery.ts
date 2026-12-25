import { Scene } from "three";
import { ObstacleIndex } from "../../src/flight/obstacle-index";
import { plantForest } from "../../src/world/environment-assets";
import { makeWorld } from "../../src/world/world";

/** The mission's own scenery with the browser forest. Only the canvas for runway paint needs a DOM. */
export function flightScenery() {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
  });
  try {
    const world = makeWorld(new Scene());
    const scenery = world.obstacles.filter((o) => o.label !== "tree");
    world.dispose();
    plantForest(scenery);
    return new ObstacleIndex(scenery);
  } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  }
}
