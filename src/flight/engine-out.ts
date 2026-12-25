import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { runways } from "../world/terrain";
import { aircraftAerodynamics, aircraftStallSpeed, airDensity, GRAVITY } from "./aerodynamics";
import type { FlightPhysics } from "./physics";
import { runwayAimPoint, wheelHeight } from "./runway-approach";

/** Wheel height above the runway when the engine quits, in metres. */
const START_HEIGHT = 180;
/** Wheel height above the runway where automatic gear and flaps come out over the sea. */
const LANDING_HEIGHT = 25;
/** Share of the range used, which leaves some height and speed for imperfect flying. */
const RANGE_USED = 0.95;

/**
 * Speed for the longest clean glide. Aircraft with flaps stay 70% above the stall, because automatic
 * gear and flaps come out at 50%, and within 75% so the extra speed can still be lost before touchdown.
 */
function glideSpeed(p: FlightPhysics) {
  const { aerodynamics: a, geometry: g } = p.design;
  const stall = aircraftStallSpeed(p.design, p.loadedMass, airDensity(p.position.y));
  // Lift over drag peaks where induced drag equals parasite drag.
  const bestLift = Math.sqrt(a.cd0 * a.efficiency * Math.PI * (g.span ** 2 / g.wingArea));
  const best = stall * Math.sqrt(a.clMax / bestLift);
  return p.hasFlaps ? MathUtils.clamp(best, stall * 1.7, stall * 1.75) : best;
}

/** Recommended speed for a clean glide without power, in knots. */
export const glideKnots = (p: FlightPhysics) => Math.round(glideSpeed(p) * 1.943844);

/** Angle of attack, elevator and descent angle that hold a steady speed without power. */
function solveGlide(p: FlightPhysics, speed: number, gear: number, flap: number) {
  const { aerodynamics: a, geometry: g, moments } = p.design;
  const areaPressure = 0.5 * airDensity(p.position.y) * speed ** 2 * g.wingArea;
  const airflow = new Vector3(0, 0, -speed), still = new Vector3();
  let alpha = 0, elevator = 0, slope = 0;
  // The descent angle slightly reduces the lift needed, which changes the descent angle.
  for (let i = 0; i < 4; i++) {
    const lift = (p.loadedMass * GRAVITY * Math.cos(slope)) / areaPressure;
    alpha = (lift - a.cl0 - a.flapLift * flap) / a.liftSlope - g.incidence;
    const aero = aircraftAerodynamics(p.design, airflow, still, new Quaternion().setFromEuler(new Euler(alpha, 0, 0)),
      p.position.y, p.massProperties.cg, still, undefined, { gear, flap, sweep: p.wingSweep, wingDamage: 0, gearDamage: 0 });
    slope = Math.atan(aero.drag / aero.lift);
    elevator = -aero.moment.x / (areaPressure * g.meanAerodynamicChord * moments.elevator);
  }
  return { alpha, elevator, slope };
}

/**
 * Turns a freshly reset air start into an engine failure over the sea, already in a steady glide toward Palm Bay.
 * The distance is just inside what the aircraft can cover: a clean glide down to LANDING_HEIGHT, then its remaining height and
 * speed spent with the gear and flaps out. Slowing down earlier or waiting to extend them stretches it.
 */
export function setupEngineOut(p: FlightPhysics) {
  const runway = runways[0];
  const aim = runwayAimPoint(runway);
  p.position.y = aim.y + START_HEIGHT;
  const speed = glideSpeed(p);
  p.initializeAirStart(speed);
  const glide = solveGlide(p, speed, p.jet ? 0 : 1, 0);

  const flap = p.hasFlaps ? (p.aircraftId === "heron" ? 0.5 : 0.65) : 0;
  const touchdown = 1.2 * aircraftStallSpeed(p.design, p.loadedMass, airDensity(aim.y), flap);
  const landing = solveGlide(p, Math.sqrt((speed ** 2 + touchdown ** 2) / 2), 1, flap);
  const spareSpeed = (speed ** 2 - touchdown ** 2) / (2 * GRAVITY);
  const distance = RANGE_USED * ((START_HEIGHT - LANDING_HEIGHT) / Math.tan(glide.slope)
    + (LANDING_HEIGHT + spareSpeed) / Math.tan(landing.slope));
  p.position.x = aim.x + Math.sin(runway.heading) * distance;
  p.position.z = aim.z + Math.cos(runway.heading) * distance;

  // Fly the glide through the air, with the nose turned into the wind so the track follows the runway.
  const level = speed * Math.cos(glide.slope);
  const crosswind = p.wind.x * Math.cos(runway.heading) - p.wind.z * Math.sin(runway.heading);
  p.yaw = runway.heading + Math.asin(crosswind / level);
  p.velocity.set(-Math.sin(p.yaw) * level, -speed * Math.sin(glide.slope), -Math.cos(p.yaw) * level).add(p.wind);
  p.verticalSpeed = p.velocity.y;
  p.pitch = glide.alpha - glide.slope;
  p.updateQuaternion();
  p.position.y += aim.y + START_HEIGHT - wheelHeight(p);
  p.elevatorTrim = p.surfaces.pitch = glide.elevator;

  p.engineOut = true;
  p.throttle = p.enginePower = 0;
  p.damage.engine = 0.9;
}
