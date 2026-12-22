import { useEffect, useReducer, useState } from "react";
import type { PocketFlight } from "../flight/game";
import { Routine } from "../flight/airshow/routine";
import { showSound } from "../flight/airshow/sound";
import { prepareShow } from "../flight/airshow/scene";
import { AirshowHud } from "../hud/AirshowHud";

export default function Airshow({
  game,
  onExit,
}: {
  game: PocketFlight;
  onExit: () => void;
}) {
  const { audio } = game;
  const exitLabel = game.mode === "paused" ? "Return to flight" : "Back to menu";
  const [r] = useState(
    () =>
      new Routine((name) => {
        if (name === "pass") audio.launch();
        else if (name === "impact") audio.blast(0);
        else audio.chime(name === "chime");
      }),
  );
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [, refresh] = useReducer((n) => n + 1, 0);
  function press(code: string) {
    if (code === "KeyM" && r.state === "flying") audio.toggle();
    else r.command(code);
    refresh();
  }
  useEffect(() => {
    game.setSuspended(true);
    const ambience = audio.effectsOutput && showSound(audio.effectsOutput);
    let alive = true,
      frame = 0,
      last = 0,
      hud = 0,
      active = false;
    let view: Awaited<ReturnType<typeof prepareShow>> | undefined;
    const loseFocus = () => {
      r.pause();
      refresh();
      audio.setVisible(false);
      active = false;
    };
    const visibility = () => {
      if (document.hidden) loseFocus();
    };
    const down = (e: KeyboardEvent) => {
      if (!view || e.metaKey || e.altKey) return;
      if (
        e.code === "Tab" ||
        e.code === "Enter" ||
        (e.code === "Space" && r.state !== "flying")
      )
        return;
      if (e.ctrlKey && e.code !== "ControlLeft" && e.code !== "ControlRight")
        return;
      if (
        !/^(Arrow|Key[WSADQEGLVCTRPMZ]$|Escape|Space|Shift|Control|Equal|Minus)/.test(
          e.code,
        )
      )
        return;
      e.preventDefault();
      if (r.state === "flying") r.keys.add(e.code);
      if (!e.repeat) press(e.code);
    };
    const up = (e: KeyboardEvent) => r.keys.delete(e.code);
    function failed(e: unknown) {
      if (!alive) return;
      console.error(e);
      r.pause();
      audio.setVisible(false);
      setError(e instanceof Error ? e.message : String(e));
      audio.update(0, 0, false);
    }
    function tick(now: number) {
      if (!view || !alive) return;
      try {
        let dt = last ? Math.min(0.12, (now - last) / 1000) : 0;
        last = now;
        const flying = r.state === "flying";
        if (flying !== active) {
          active = flying;
          audio.setVisible(active && !document.hidden);
          dt = 0;
        }
        if (flying) {
          while (dt > 0) {
            const d = Math.min(dt, 1 / 90);
            r.step(d);
            dt -= d;
          }
          view.render(r);
          ambience?.update(r);
          audio.update(
            r.throttle,
            r.speed,
            r.state === "flying",
            r.view === "Cockpit" && r.passTime === null ? 0.63 : 1,
            {
              burner: Math.max(0, 5 * r.throttle - 4),
            },
          );
          audio.updateMusic({
            mode: "playing",
            grounded: r.act === 0 && r.phase < 3,
            speed: r.speed,
            night: r.act === 5,
            warning: false,
            visible: !document.hidden,
          });
          if (now - hud > 70 || r.state !== "flying") {
            refresh();
            hud = now;
          }
        }
        frame = requestAnimationFrame(tick);
      } catch (e) {
        failed(e);
      }
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", loseFocus);
    document.addEventListener("visibilitychange", visibility);
    prepareShow(game)
      .then((show) => {
        if (!alive) {
          show.dispose();
          return;
        }
        view = show;
        if (document.hidden) r.pause();
        setReady(true);
        frame = requestAnimationFrame(tick);
      })
      .catch(failed);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", loseFocus);
      document.removeEventListener("visibilitychange", visibility);
      r.release();
      view?.dispose();
      ambience?.dispose();
      audio.update(0, 0, false);
      game.setSuspended(false);
    };
  }, [game, r, audio]);
  return (
    <section
      role="dialog"
      aria-label="Tern 27 airshow"
      aria-modal="true"
      className="airshow"
    >
      {error || !ready ? (
        <div className="show-dimmer">
          <div className="show-panel">
            <small>TERN 27 / AIRSHOW</small>
            <h2>
              {error ? "Couldn’t open the airshow" : "Preparing the runway…"}
            </h2>
            {error && <p>{error}</p>}
            <button className="show-action" onClick={onExit}>
              {exitLabel}
            </button>
          </div>
        </div>
      ) : (
        <AirshowHud
          r={r}
          exitLabel={exitLabel}
          sound={audio.enabled}
          press={press}
          practice={(i) => {
            r.begin(i, true);
            refresh();
          }}
          onExit={onExit}
        />
      )}
    </section>
  );
}
