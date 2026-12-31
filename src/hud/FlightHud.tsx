import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, CircleHelp, Navigation, Pause, Volume2, VolumeX, Wind } from "lucide-react";
import type { AircraftId } from "../aircraft/aircraft";
import type { PocketFlight, Snapshot } from "../flight/game";
import type { Mission } from "../flight/missions";
import { Betty } from "../audio/betty";
import { cockpitSpecs } from "../aircraft/cockpit-specs";
import { hasSpeedBrake } from "../flight/flight-envelope";
import { flightProfiles } from "../flight/flight-profiles";
import { aircraftNames, climbReadout, formatClock, headingReadout } from "../app/flight-ui";
import { BarGauge } from "./BarGauge";
import { isNewFlight } from "./boot";
import { landingCue } from "./landing-cue";
import { CompassRose } from "./CompassRose";
import { Dial } from "./Dial";
import { airspeedScale, clamp01 } from "./geometry";
import { SlotGauge } from "./SlotGauge";
import { TouchControls } from "./TouchControls";
import { prefersReducedMotion } from "./useSpring";
import { WarningBanner } from "./WarningBanner";
import { evaluateWarnings, freshLatch, type WarningId } from "./warnings";
import "./hud.css";
import { StormwatchHud } from "./StormwatchHud";

const rpmTick = (v: number) => String(v / 100);
const climbTick = (v: number) => String(Math.abs(v / 1000));

function targetPosition({ x, y, visible }: NonNullable<Snapshot["target"]>) {
  const left = `${(1 + x) * 50}%`, top = `${(1 - y) * 50}%`;
  // Preserve the exact aim point. Only edge arrows can move in to clear the instruments.
  return visible ? { left, top } : {
    left: `clamp(min(24vw, 252px), ${left}, max(76vw, 100% - 252px))`,
    top: `clamp(min(30vh, 210px), ${top}, max(75vh, 100% - 220px))`,
  };
}

export type FlightHudProps = {
  game: PocketFlight | null;
  snapshot: Snapshot;
  mission: Mission;
  aircraftId: AircraftId;
  beginnerAssist: boolean;
  automaticConfiguration: boolean;
  sound: boolean;
  voiceWarnings: boolean;
  map: ReactNode;
  onToggleSound: () => void;
  onOpenControls: () => void;
  onFlyDebut: () => void;
};

type BootPhase = "off" | "sweep" | "return";

function useBoot(mode: Snapshot["mode"], time: number) {
  const [phase, setPhase] = useState<BootPhase>("off");
  const [flight, setFlight] = useState<{ mode: Snapshot["mode"]; time: number; key: number | null }>({
    mode: "menu", time: 0, key: null,
  });
  // Derive the key before effects so StrictMode can replay the same timers.
  if (flight.mode !== mode || flight.time !== time) {
    setFlight({
      mode, time,
      key: isNewFlight(flight.mode, flight.time, mode, time)
        ? (flight.key ?? 0) + 1
        : mode === "playing" ? flight.key : null,
    });
  }
  useEffect(() => {
    if (flight.key === null || prefersReducedMotion()) {
      setPhase("off");
      return;
    }
    setPhase("sweep");
    const back = setTimeout(() => setPhase("return"), 550);
    const done = setTimeout(() => setPhase("off"), 1200);
    return () => {
      clearTimeout(back);
      clearTimeout(done);
    };
  }, [flight.key]);
  return phase;
}

export function FlightHud({
  game, snapshot: s, mission, aircraftId, beginnerAssist, automaticConfiguration,
  sound, voiceWarnings, map, onToggleSound, onOpenControls, onFlyDebut,
}: FlightHudProps) {
  const boot = useBoot(s.mode, s.time);
  const sweeping = boot === "sweep";
  const latch = useRef(freshLatch());
  const betty = useRef<Betty | null>(null);
  const [warnings, setWarnings] = useState<WarningId[]>([]);
  const profile = flightProfiles[aircraftId];
  const jet = aircraftId !== "finch" && aircraftId !== "heron";
  const cue = landingCue({
    active: s.mode === "playing" && s.slowingToLand && !s.grounded && !s.approach?.flare && !s.approach?.brakeEarly && !s.engineOut,
    speed: s.speed,
    approachKnots: profile.approachKnots,
    speedBrake: hasSpeedBrake(aircraftId),
  });

  useEffect(() => {
    if (game && !betty.current) betty.current = new Betty(game.audio);
    // A fresh flight (clock restarted, full health) starts with clean one-shot warnings.
    if (s.time < 1 && s.health >= 99.9) latch.current = freshLatch();
    const r = evaluateWarnings(
      { ...s, fuelFraction: s.instruments.fuelFraction, jet, approachKnots: profile.approachKnots },
      latch.current,
      s.time,
    );
    latch.current = r.latch;
    setWarnings((previous) => previous.length === r.active.length && previous.every((id, i) => id === r.active[i])
      ? previous : r.active);
    if (betty.current) {
      betty.current.enabled = voiceWarnings;
      betty.current.update(s.crashed ? [] : r.active, performance.now() / 1000);
    }
  }, [s, game, jet, profile.approachKnots, voiceWarnings]);

  useEffect(() => () => betty.current?.silence(), []);

  const flightTools = (
      <div className="hud-tools">
        {s.sortie ? (
          <span className="hud-wind hud-glass" title="Load factor and engine setting">
            {s.sortie.load.toFixed(1)} G <small>{s.speedBrake > 0.35 ? "BRAKE" : s.throttle > 95 ? "BOOST" : "THR " + Math.round(s.throttle) + "%"}</small>
          </span>
        ) : <span className="hud-wind hud-glass" title="Wind direction and speed">
          <Wind size={16} />
          {s.windFrom != null && <small>FROM {headingReadout(s.windFrom).degrees}°</small>}
          {s.wind.toFixed(0)} <small>KT</small>
        </span>}
        <button className="hud-glass" title="Cycle camera (C)" aria-label="Cycle camera" onClick={() => game?.cycleCamera()}>
          <Camera size={18} />
        </button>
        <button className="hud-glass" aria-label="Toggle flight audio" onClick={onToggleSound}>
          {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        <button className="hud-glass hud-help" title="Flight controls" aria-label="Flight controls" onClick={onOpenControls}>
          <CircleHelp size={18} />
        </button>
        <button className="hud-glass" aria-label="Pause flight" onClick={() => game?.pause()}>
          <Pause size={18} />
        </button>
      </div>
  );
  if (s.sortie && s.mode === "playing") return <div className="holo-hud">
    <StormwatchHud s={s} op={s.sortie}/>
    {flightTools}
  </div>;

  const speed = airspeedScale(aircraftId);
  const engine = s.instruments.engine;
  const fuel = s.instruments.fuelFraction;
  const aoa = clamp01(s.instruments.aoaDegrees / Math.max(1, s.instruments.stallAoaDegrees));
  const climbFpm = s.verticalSpeed * 196.8504;
  const damaged = Object.entries(s.damage).filter(([, d]) => d > 0.1);
  const gearState = s.gearPosition > 0.995 ? "down" : s.gearPosition < 0.005 ? "up" : "moving";
  const taxi = s.carrierTaxi;
  const deckStatus = taxi
    ? `BOW CATAPULT · ${Math.round(Math.hypot(taxi.across, taxi.ahead))} M · ${Math.round(taxi.speed * 1.94384)} KT`
    : s.carrierLaunch
    ? `CVN-68 · ${s.camera === "chase" ? "C FOR COCKPIT" : "BOW CATAPULT"}`
    : s.tomcat?.wire ? "CVN-68 · ARRESTED LANDING"
      : s.tomcat?.hook === "down" ? "TAILHOOK DOWN" : null;
  const flightWarning = s.stall || (s.engineOut && !s.grounded);
  const rangeRunway = mission.id === "combat" && s.grounded && !s.onDeck;
  const progress = deckStatus ?? (
    s.totalRings > 0 ? `${s.ring}/${s.totalRings}`
    : mission.id === "free" ? "FREE FLIGHT"
    : mission.id !== "combat" ? "LANDING MISSION"
    : !rangeRunway ? "STOP ON A RUNWAY TO REARM"
    : s.camera === "cockpit" ? "HOLD Z FOR INSTRUMENTS" : "C TO CHANGE VIEW"
  );
  const showPath = s.flightPath && !(s.camera === "cockpit" && cockpitSpecs[aircraftId]?.hud);
  const guidance = s.approach;
  const range = s.target && (s.target.distance > 1000
    ? `${(s.target.distance / 1000).toFixed(1)} km` : `${Math.round(s.target.distance)} m`);

  return (
    <div className={`holo-hud ${boot !== "off" ? "booting" : ""} ${s.camera === "cockpit" && (cockpitSpecs[aircraftId] || aircraftId === "tomcat" || aircraftId === "tern") ? "hud-in-cockpit" : ""}`}>
      <WarningBanner warning={warnings[0] ?? null} />

      <CompassRose heading={s.heading} />
      {s.mode === "playing" && (
        <section className="hud-nav hud-glass" aria-label="Altitude and ground track">
          <div><span>MSL</span><b>{Math.round(s.altitude).toLocaleString("en-US")}</b> FT</div>
          <div><span>AGL</span><b>{s.grounded ? 0 : Math.max(0, Math.round(s.agl)).toLocaleString("en-US")}</b> FT</div>
          <div><span>GS</span><b>{Math.round(s.groundSpeed)}</b> KT</div>
          <div><span>TRK</span><b>{s.track == null ? "—" : headingReadout(s.track).degrees + "°"}</b></div>
          {s.fineControl && <strong>FINE · ¼ INPUT</strong>}
        </section>
      )}

      <header className="hud-objective hud-glass">
        <span className="hud-label">{rangeRunway ? "Weapons sandbox" : mission.name}</span>
        <h3>{s.objective}{guidance && range && ` · ${range}`}</h3>
        {guidance ? (
          <div className="hud-guidance">
            {guidance.gearUp ? <strong>CHECK GEAR</strong> : guidance.flare ? (
              <strong>FLARE · EASE NOSE UP</strong>
            ) : (
              <>
                <span aria-hidden="true" className="hud-lights">
                  {[0, 1, 2, 3].map(i => <i key={i} className={i < guidance.whiteLights ? "white" : ""} />)}
                </span>
                <strong>{guidance.whiteLights === 2 ? "ON PATH" : guidance.whiteLights > 2 ? "HIGH" : "LOW"}</strong>
                <span>{guidance.correction}</span>
              </>
            )}
          </div>
        ) : <div className="hud-progress">
          {Array.from({ length: s.totalRings }, (_, i) => (
            <i key={i} className={i < s.ring ? "done" : i === s.ring ? "next" : ""} />
          ))}
          <span>{progress}</span>
        </div>}
      </header>

      {flightTools}

      <div className="hud-map">
        {map}
        <div className="hud-clock hud-glass">
          <b>{formatClock(mission.id === "race" ? mission.par * 1.5 - s.time : s.time)}</b>
          <span className="hud-label">{mission.id === "race" ? "REMAINING" : "FLIGHT TIME"}</span>
        </div>
      </div>

      {s.mode === "playing" && s.target && !(s.tern && s.camera === "wing" && !s.target.visible) && (
        <div
          className={`target-label ${s.target.visible ? guidance ? "approach" : "" : "offscreen"}`}
          style={targetPosition(s.target)}
        >
          <span className="target-diamond">{s.target.visible ? "" : (
            <Navigation size={19} style={{ transform: `rotate(${s.target.angle - 45}deg)` }} />
          )}</span>
          <span>
            {taxi ? "CAT" : s.ring < s.totalRings ? String(s.ring + 1).padStart(2, "0") : mission.land}{" "}
            <b>{range}</b>
          </span>
        </div>
      )}
      {showPath && s.flightPath && (
        <svg
          className="hud-flight-path" viewBox="-21 -14 42 28" role="img" aria-label="Flight path"
          style={{ left: `${(1 + s.flightPath.x) * 50}%`, top: `${(1 - s.flightPath.y) * 50}%` }}
        >
          <circle r="6" />
          <path d="M-19 0H-6 M6 0H19 M0 -6V-13" />
        </svg>
      )}
      {s.mode === "playing" && !showPath && mission.id !== "combat" && (
        <div className="center-reticle">
          <span />
          <i />
          <span />
        </div>
      )}

      <section className="hud-cluster hud-left" aria-label="Flight instruments">
        <div className="hud-status">
          {aircraftNames[aircraftId].toUpperCase()} <b className={s.grounded ? "ground" : ""}>· {s.grounded ? (s.onDeck ? "ON DECK" : "ON RUNWAY") : "AIRBORNE"}</b>
        </div>
        {s.health < 97 && (
          <div className="hud-damage hud-glass">
            HULL {Math.round(s.health)}%
            {damaged.map(([part, d]) => ` · ${part.toUpperCase()} ${Math.round((1 - d) * 100)}%`).join("")}
          </div>
        )}
        {guidance?.brakeEarly && <div className="hud-landing-cue hud-glass">Idle · Hold B for short field</div>}
        {cue && <div className={`hud-landing-cue hud-glass ${cue.state}`}>{cue.text}</div>}
        <div className="hud-row">
          <Dial
            label="KNOTS" size="large" min={0} max={speed.max} value={sweeping ? speed.max : s.speed}
            majorStep={speed.majorStep} minorStep={speed.minorStep} bands={speed.bands} redline={speed.redline}
            readout={String(Math.round(s.speed))}
          />
          {engine.kind === "propeller" ? (
            <Dial
              className="hud-engine" label="RPM" size="small" min={0} max={3000} value={sweeping ? 3000 : engine.rpm}
              majorStep={500} minorStep={100} tickLabel={rpmTick}
              bands={[{ from: 2000, to: 2500, tone: "green" }]} redline={2500}
              readout={Math.round(engine.rpm).toLocaleString("en-US")}
            />
          ) : (
            <Dial
              className="hud-engine" label="THRUST" size="small" min={0} max={100} value={sweeping ? 100 : engine.percent}
              majorStep={20} minorStep={5}
              bands={profile.afterburner > 0 ? [{ from: 88, to: 100, tone: "amber" }] : []}
              readout={String(Math.round(engine.percent))} unit="%"
            />
          )}
          <div className="hud-bars">
            <BarGauge
              label="THR" tone="cyan" fraction={sweeping ? 1 : s.throttle / 100} readout={`${Math.round(s.throttle)}%`}
              onDrag={(f) => {
                if (game) game.physics.throttle = f;
              }}
            />
            <BarGauge
              label="FUEL" tone={fuel <= 0.1 ? "red" : fuel <= 0.2 ? "amber" : "green"}
              fraction={sweeping ? 1 : fuel} readout={`${Math.round(fuel * 100)}%`}
            />
            <BarGauge
              label="AOA" segments={8} fraction={sweeping ? 1 : aoa} pulse={aoa >= 0.85}
              readout={`${Math.round(s.instruments.aoaDegrees)}°`}
            />
          </div>
        </div>
      </section>

      <section className="hud-cluster hud-right" aria-label="Configuration and vertical speed">
        {jet && (
          <div className="hud-configuration">
            {s.tomcat && !s.carrierLaunch && s.mode === "playing" && (
              <button
                className="hud-hook hud-glass"
                type="button"
                aria-label="Toggle tailhook"
                aria-pressed={s.tomcat.hook === "down" || s.tomcat.hook === "lowering"}
                disabled={!!s.tomcat.wire && !s.tomcat.stopped}
                onClick={() => game?.toggleHook()}
              >
                <kbd>H</kbd>
                {s.tomcat.wire ? (s.tomcat.stopped ? "RELEASE" : `WIRE ${s.tomcat.wire}`) : `HOOK ${s.tomcat.hook.toUpperCase()}`}
              </button>
            )}
            <div className={`hud-gear hud-glass ${gearState}`} role="img" aria-label={`Landing gear ${gearState}`}>
              <i />
              <i />
              <i />
              <span className="hud-label">GEAR</span>
              <b>{s.automaticConfiguration ? "AUTO" : "MAN"}</b>
            </div>
          </div>
        )}
        {s.tern && s.mode === "playing" && (
          <div className="hud-tern hud-glass" role="group" aria-label="Tern 27 animations">
            {s.grounded ? (
              <button onClick={onFlyDebut}>Fly the debut</button>
            ) : (
              <>
                <span aria-live="polite">{s.tern.next ?? (s.tern.busy ? "PLAYING" : "EMPTY")} · {s.tern.remaining}/4</span>
                <button disabled={!s.tern.next && s.tern.busy} onClick={() => game?.playTern(false)}>
                  <kbd>L</kbd>{s.tern.next || s.tern.busy ? "Fire" : "Reset"}
                </button>
                <button disabled={s.tern.busy} onClick={() => game?.playTern(true)}>
                  <kbd>V</kbd>Sequence
                </button>
              </>
            )}
            <button aria-pressed={s.camera === "wing"} onClick={() => game?.toggleWingView()}>
              <Camera size={13}/>Wing
            </button>
          </div>
        )}
        {s.tomcat && (
          <div className="hud-sweep hud-glass">
            SWEEP {Math.round(s.tomcat.sweep)}° · {s.tomcat.load.toFixed(1)} G{s.tomcat.burner && " · AB"}{s.speedBrake > 0.05 && " · SPEED BRAKE"}
          </div>
        )}
        {!s.tomcat && s.speedBrake > 0.05 && <div className="hud-speed-brake hud-glass">SPEED BRAKE</div>}
        <div className="hud-row">
          <div className="hud-slots">
            {aircraftId !== "finch" && <SlotGauge label="FLAPS" position={s.flapPosition} readout={`${Math.round(s.flapPosition * 100)}%`} />}
            {!beginnerAssist && (
              <SlotGauge label="TRIM" position={0.5 - s.elevatorTrim / 2} readout={`${s.elevatorTrim > 0 ? "+" : ""}${Math.round(s.elevatorTrim * 100)}`} />
            )}
          </div>
          <Dial
            label="V.SPEED" size="small" min={-2000} max={2000} start={15} sweep={330}
            value={sweeping ? 2000 : climbFpm} majorStep={1000} minorStep={250}
            tickLabel={climbTick} readout={climbReadout(s.verticalSpeed)}
          />
        </div>
      </section>

      {(flightWarning || (s.grounded && !s.onDeck && s.time < 18 && !(s.tomcat && s.camera === "cockpit"))) && (
        <div className="flight-center-bottom">
          <div className={`flight-hint ${flightWarning ? "warning" : ""}`}>
            {s.grounded && !flightWarning
              ? `Shift: power up · ↓ / S: raise nose at ${profile.rotationKnots} kn · B: brake`
              : s.hint}
          </div>
        </div>
      )}

      {s.mode === "playing" && (
        <TouchControls game={game} aircraftId={aircraftId} automaticConfiguration={automaticConfiguration} beginnerAssist={beginnerAssist} />
      )}
    </div>
  );
}
