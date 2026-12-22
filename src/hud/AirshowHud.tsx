import {
  Camera,
  ChevronDown,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { acts, gates, type Routine } from "../flight/airshow/routine";
import "./airshow.css";
function Stick({ r }: { r: Routine }) {
  return (
    <div
      className="show-stick"
      aria-label="Drag to roll or pitch"
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const box = e.currentTarget.getBoundingClientRect();
        const axis = (v: number) => Math.min(1, Math.max(-1, v));
        r.stick.roll = axis(((e.clientX - box.left) / box.width - 0.5) * 2.5);
        r.stick.pitch = axis(((e.clientY - box.top) / box.height - 0.5) * 2.5);
      }}
      onLostPointerCapture={() => {
        r.stick.pitch = r.stick.roll = 0;
      }}
    >
      <span
        style={{
          transform:
            "translate(" +
            r.stick.roll * 30 +
            "px," +
            r.stick.pitch * 30 +
            "px)",
        }}
      />
    </div>
  );
}
type Props = {
  r: Routine;
  sound: boolean;
  press: (code: string) => void;
  practice: (i: number) => void;
  exitLabel: string;
  onExit: () => void;
};
export function AirshowHud({
  r,
  sound,
  press,
  practice,
  exitLabel,
  onExit,
}: Props) {
  const stopped = r.state !== "flying",
    done = r.state === "finished";
  const goal = gates[r.gate];
  const metric =
    r.act === 2
      ? r.gatesHit +
        " / 6 gates" +
        (goal ? "  ·  " + Math.ceil(goal.z - r.z) + " m" : "")
      : r.act === 4
        ? r.hits + " / 32 drones"
        : r.score + " pts";
  const button = (code: string, label: string) => (
    <button type="button" onClick={() => press("Key" + code)}>
      <kbd>{code}</kbd>
      {label}
    </button>
  );
  if (stopped)
    return (
      <div className="show-dimmer">
        <div className="show-panel">
          <small>
            TERN 27 / {acts[r.act]} · {r.score} PTS
          </small>
          <h2>
            {done
              ? "Airshow complete"
              : r.state === "paused"
                ? "Flight paused"
                : r.reason}
          </h2>
          {done ? (
            <p>
              {r.awards.size} flight achievements ·{" "}
              {[...r.awards].filter((n) => n.startsWith("Gate ")).length} gates
              · {8 * [...r.awards].filter((n) => n.startsWith("Kites ")).length}{" "}
              drones
            </p>
          ) : (
            <p>
              {r.state === "missed"
                ? "Retry from the start of the coast. Line assist will guide you through all six gates."
                : "W / S pitch · A / D roll · Q / E yaw · Shift / Ctrl power · C camera · Z instruments · G gear · T smoke · Space next action · R retry"}
            </p>
          )}
          <div className="show-row">
            {r.state === "paused" && (
              <button className="show-action" onClick={() => press("Escape")}>
                <Play size={16} />
                Resume
              </button>
            )}
            <button
              className={r.state !== "paused" ? "show-action" : ""}
              onClick={() => (done ? practice(0) : press("KeyR"))}
            >
              <RotateCcw size={16} />
              {done ? "Fly again" : "Retry act"}
            </button>
            <button onClick={onExit}>{exitLabel}</button>
          </div>
          <small>Practice from an act · resets score</small>
          <div className="show-acts">
            {acts.map((act, i) => (
              <button key={act} onClick={() => practice(i)}>
                <b>0{i + 1}</b>
                {act}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  return (
    <>
      <header className="show-head">
        <button
          className="show-current"
          aria-label="Pause and choose an act"
          onClick={() => press("Escape")}
        >
          <small>TERN 27 / AIRSHOW</small>
          <strong>
            {acts[r.act]} <ChevronDown size={15} />
          </strong>
          <span>
            {acts.map((name, i) => (
              <i key={name} data-active={i <= r.act} />
            ))}
          </span>
        </button>
        <div className="show-row">
          <button
            disabled={r.passTime !== null}
            aria-label="Change camera"
            onClick={() => press("KeyC")}
          >
            <Camera size={17} />
            <span>{r.passTime === null ? r.view : "Follow"}</span>
            <kbd>C</kbd>
          </button>
          <button
            aria-label={sound ? "Mute" : "Unmute"}
            onClick={() => press("KeyM")}
          >
            {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button aria-label="Pause airshow" onClick={() => press("Escape")}>
            <Pause size={17} />
          </button>
          <button aria-label="Exit airshow" onClick={onExit}>
            <X size={18} />
          </button>
        </div>
      </header>
      <div className="show-metric">{metric}</div>
      <aside className="show-stats">
        <span>
          <b>{Math.round(r.speed * 1.94384)}</b> KT
        </span>
        <span>
          <b>{Math.round(r.y)}</b> M
        </span>
        <span>
          <b>{Math.round(r.throttle * 100)}</b> % PWR
        </span>
      </aside>
      <Stick r={r} />
      <div className="show-controls">
        <div className="show-row">
          {r.view === "Cockpit" &&
            r.passTime === null &&
            button("Z", r.instruments ? "Look up" : "Instruments")}
          {(r.act !== 0 || r.phase >= 3) &&
            button(
              "G",
              r.gear > 0 && r.gear < 1
                ? "Gear moving"
                : r.gearDown
                  ? "Gear down"
                  : "Gear up",
            )}
          {r.act > 0 && button("T", r.smoke ? "Smoke on" : "Smoke off")}
        </div>
        <div className="show-power">
          {["Minus", "Equal"].map((key, i) => (
            <button
              key={key}
              aria-label={i ? "More power" : "Less power"}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                r.keys.add(key);
              }}
              onLostPointerCapture={() => r.keys.delete(key)}
            >
              {i ? "+" : "−"}
            </button>
          ))}
        </div>
      </div>
      <div className="show-prompt">
        <p aria-live="polite">{r.hint}</p>
        <div className="show-row">
          <button
            className="show-action"
            disabled={!r.ready}
            onClick={() => press("Space")}
          >
            <kbd>Space</kbd>
            {r.action}
          </button>
          {r.act === 4 &&
            r.wave < 4 &&
            !r.sequence &&
            button("V", "All passes")}
        </div>
      </div>
    </>
  );
}
