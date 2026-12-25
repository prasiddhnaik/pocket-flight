import { formatClock, headingReadout } from "../app/flight-ui";
import type { ScopeContact, Snapshot, Sortie } from "../flight/game-types";
import { TOTAL_BANDITS } from "../flight/combat/stormwatch";
import "./stormwatch.css";

function radarPoint(s: Snapshot, t: ScopeContact) {
  const a = (s.heading * Math.PI) / 180;
  const x = t.x - s.x,
    z = t.z - s.z;
  const scale = 74 / Math.max(2500, Math.hypot(x, z));
  return [
    (x * Math.cos(a) + z * Math.sin(a)) * scale,
    (z * Math.cos(a) - x * Math.sin(a)) * scale,
  ];
}

export function StormwatchHud({ s, op }: { s: Snapshot; op: Sortie }) {
  const incoming = op.contacts.find((c) => c.kind === "missile");
  const target = op.arrow;
  return (
    <div className="stormwatch" aria-label="Stormwatch flight instruments">
      {op.flash > 0 && <div className="strike" style={{ opacity: op.flash }} />}
      <section className="sortie-score">
        <span>STORMWATCH &nbsp; / &nbsp; WAVE {op.wave} OF 3</span>
        <b className={op.seconds <= 30 ? "urgent" : ""}>
          {formatClock(Math.ceil(op.seconds))}
        </b>
        <b>
          {String(op.score).padStart(6, "0")} <small>PTS</small>
        </b>
        <div className="kill-track">
          {Array.from({ length: TOTAL_BANDITS }, (_, i) => (
            <i key={i} className={i < op.destroyed ? "lit" : ""} />
          ))}
          {op.destroyed}/{TOTAL_BANDITS}
        </div>
      </section>
      <div className="sortie-heading">{headingReadout(s.heading).degrees}°</div>
      {op.radio && (
        <div className="sortie-radio" role="status">
          <b>CONTROL</b> {op.radio}
        </div>
      )}
      <div className="flight-value knots">
        <small>SPD &nbsp; KT</small>
        <b>{Math.round(s.speed)}</b>
      </div>
      <div className="flight-value feet">
        <small>ALT &nbsp; FT</small>
        <b>{Math.round(s.altitude)}</b>
      </div>
      {target && !target.visible && (
        <div
          className="bandit-pointer"
          style={{
            left: 50 + target.x * 23 + "%",
            top: 50 - target.y * 35 + "%",
          }}
        >
          <svg
            viewBox="-15 -15 30 30"
            style={{ transform: "rotate(" + target.angle + "deg)" }}
          >
            <path fill="currentColor" d="M0 -14L10 8L0 3L-10 8Z" />
          </svg>
          {op.selected} · {Math.round(target.distance)} M
        </div>
      )}
      <section className="sortie-scope" aria-label="Radar">
        <svg viewBox="-90 -90 180 180" aria-hidden="true">
          <g fill="none" stroke="currentColor">
            <circle r="83" fill="#051e2ddd" strokeWidth="1.5" />
            <g opacity=".45">
              <circle r="54" />
              <circle r="27" />
              <path
                d="M-82 0H82M0 -82V82M-42 -71L0 0L42 -71"
                strokeDasharray="3 4"
              />
            </g>
            <path d="M0 -87V-76M87 0H76M0 87V76M-87 0H-76" strokeWidth="3" />
          </g>
          <path
            d="M0 -80L-39 -70L0 0L39 -70Z"
            fill="currentColor"
            opacity=".1"
          />
          <path d="M0 -8L6 6L0 3L-6 6Z" fill="white" />
          {op.contacts.map((t) => {
            const [x, y] = radarPoint(s, t);
            return (
              <g key={t.id} transform={`translate(${x} ${y})`}>
                {t.id === op.selected && (
                  <circle r="8" stroke="white" fill="none" />
                )}
                {t.kind === "missile" ? (
                  <circle r="4" fill="#ff544d" stroke="#fff" />
                ) : (
                  <path
                    d="M0 -5L5 0L0 5L-5 0Z"
                    fill={t.id === op.selected ? "#ffce69" : "#fa816a"}
                  />
                )}
              </g>
            );
          })}
        </svg>
        <b>RADAR &nbsp; 2.5 KM</b>
      </section>
      <div className="sortie-notices">
        {incoming && (
          <strong role="alert">
            MISSILE &nbsp; {Math.round(incoming.distance)} M &nbsp; / &nbsp;{" "}
            {op.cooldown > 0 ? "BREAK TURN" : "V · FLARES"}
          </strong>
        )}
        {s.agl < 380 && <strong>PULL UP</strong>}
        {op.returning && <strong>RETURNING TO ANVIL KEY</strong>}
      </div>
      <div className="sortie-guide">
        <div>
          <b>{op.selected ?? "ALL CLEAR"}</b>{" "}
          {op.pursuing ? "PURSUIT" : "SPACE · PURSUE"} &nbsp; / &nbsp; T · NEXT
        </div>
        <div>
          HULL {op.hull}% &nbsp; · &nbsp; V &nbsp;{" "}
          {op.cooldown > 0
            ? "FLARES IN " + Math.ceil(op.cooldown) + " S"
            : "FLARES READY"}
        </div>
      </div>
    </div>
  );
}
