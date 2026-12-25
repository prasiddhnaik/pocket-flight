import { MathUtils, Vector3 } from "three";
import { RUNWAY_PAVEMENT_HEIGHT, type runways } from "../world/terrain";
import { aircraftThrust, airDensity, GRAVITY } from "./aerodynamics";
import { aircraftWheels, wheelSupportPoint } from "./airframe-contact";
import type { FlightPhysics } from "./physics";

type Runway = (typeof runways)[number];

/** Approach angle in radians. */
export const GLIDE = MathUtils.degToRad(3);
const FINAL_SECONDS = 30;

/** Touchdown point on the centerline pavement: 45 m past a short field's threshold, 90 m past the others. */
export function runwayAimPoint(runway: Runway) {
  const along = runway.length / 2 - (runway.short ? 45 : 90);
  return new Vector3(
    runway.x + Math.sin(runway.heading) * along,
    runway.y + RUNWAY_PAVEMENT_HEIGHT,
    runway.z + Math.cos(runway.heading) * along,
  );
}

/** World height of the bottom of the lowest tire. On the glide path it is the aim point's y plus distance × tan(GLIDE). */
export function wheelHeight(p: FlightPhysics) {
  return Math.min(...aircraftWheels[p.aircraftId].map((_, i) =>
    wheelSupportPoint(p.aircraftId, i, p.jet ? p.gearPosition : 1, p.position, p.quaternion).y));
}

/** Puts a freshly reset air start on final: configured, on speed, trimmed for the descent and crabbed into the wind. */
export function setupRunwayApproach(p: FlightPhysics, runway: Runway) {
  p.setLandingConfiguration();
  const speed = p.stallSpeed * 1.3;
  const path = new Vector3(
    -Math.sin(runway.heading) * Math.cos(GLIDE),
    -Math.sin(GLIDE),
    -Math.cos(runway.heading) * Math.cos(GLIDE),
  );
  // The groundspeed along the glide path that gives this airspeed in the current wind.
  const tailwind = path.dot(p.wind);
  const groundspeed = tailwind + Math.sqrt(tailwind ** 2 + speed ** 2 - p.wind.lengthSq());
  const start = runwayAimPoint(runway).addScaledVector(path, -groundspeed * FINAL_SECONDS);
  p.position.copy(start);

  const trim = p.initializeAirStart(speed);
  p.velocity.copy(path).multiplyScalar(groundspeed);
  p.verticalSpeed = p.velocity.y;
  const air = p.velocity.clone().sub(p.wind);
  const slope = Math.asin(air.y / speed);
  p.yaw = Math.atan2(-air.x, -air.z);
  p.pitch = trim.alpha + slope;
  p.updateQuaternion();
  p.position.y += start.y - wheelHeight(p);

  // Gravity now pulls along the path, so descend on less thrust and retrim for the smaller pitching moment.
  const density = airDensity(p.position.y);
  const { propulsion, geometry, moments } = p.design;
  const level = aircraftThrust(p.design, speed, trim.throttle, density);
  const spare = -p.loadedMass * GRAVITY * Math.sin(slope);
  p.throttle = p.enginePower = trim.throttle * (1 - spare / level);
  const arm = propulsion.thrustCenter[1] - p.massProperties.cg.y;
  const authority = 0.5 * density * speed ** 2 * geometry.wingArea * geometry.meanAerodynamicChord * moments.elevator;
  p.elevatorTrim = p.surfaces.pitch = trim.pitch - (arm * spare) / authority;
}
