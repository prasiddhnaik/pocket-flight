import { test, expect } from "bun:test";
import { FlightPhysics } from "../src/flight/physics";
import { gearContactHeight, aureliaWheels } from "../src/aircraft/landing-gear";
import { groundAt } from "../src/world/terrain";
function jet() {
  const p = new FlightPhysics();
  p.aircraftId = "aurelia";
  p.reset();
  return p;
}
test("Aurelia starts with all four tires clear of both runways", () => {
  for (const short of [false, true]) {
    const p = jet();
    p.reset(false, short);
    expect(p.position.y).toBeCloseTo(
      gearContactHeight(p.position, p.quaternion, aureliaWheels),
      6,
    );
    for (const wheel of aureliaWheels) {
      const center = wheel.center
        .clone()
        .applyQuaternion(p.quaternion)
        .add(p.position);
      expect(
        center.y -
          wheel.major -
          wheel.minor -
          groundAt(center.x, center.z).height,
      ).toBeGreaterThanOrEqual(-0.001);
    }
  }
});
