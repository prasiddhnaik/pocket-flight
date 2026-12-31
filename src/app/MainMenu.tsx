import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Moon, Settings2, Sun, Volume2, VolumeX } from "lucide-react";
import type { ReplayLibrary } from "../replay/replay-library";
import type { SavedReplay } from "../replay/replay-data";
import type { Mission } from "../flight/missions";
import { isFighter, supportsCombat } from "../aircraft/weapons/combat-loadouts";
import { AircraftPicker } from "./AircraftPicker";
import { aircraftChoice, choiceName, formatClock, type AircraftChoice } from "./flight-ui";
import { filmChoice } from "./menu-film";
import "./MainMenu.css";

const tabs = ["Fly", "Fight", "Film"] as const;
type Tab = (typeof tabs)[number];
type Panel = "missions" | "log" | "controls" | "settings" | "customize";
type Film = "loading" | "failed" | ReturnType<typeof filmChoice>;

export function MainMenu({
  choice, mission, switching, launchDisabled, night, sound, studioBusy, library, saveFlight,
  onAircraft, onFly, onStormwatch, onSandbox, onStudio, onPanel, onNight, onSound,
}: {
  choice: AircraftChoice;
  mission: Mission;
  switching: boolean;
  launchDisabled: boolean;
  night: boolean;
  sound: boolean;
  /** Studio is open or saving, so the list of films may still change. */
  studioBusy: boolean;
  library: () => ReplayLibrary;
  /** Finishes saving the flight that just ended, so it can be listed. */
  saveFlight: () => Promise<unknown>;
  onAircraft: (choice: AircraftChoice) => void;
  onFly: () => void;
  onStormwatch: () => void;
  onSandbox: () => void;
  /** Opens Studio on a new film of this flight, or on the newest film. */
  onStudio: (replay: SavedReplay | null) => void;
  onPanel: (panel: Panel) => void;
  onNight: () => void;
  onSound: () => void;
}) {
  const [tab, setTab] = useState<Tab>("Fly");
  const [film, setFilm] = useState<Film>("loading");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tab !== "Film") return;
    let open = true;
    setFilm("loading");
    if (studioBusy) return;
    saveFlight()
      .catch(() => {})
      .then(() => Promise.all([library().listReplays(), library().listProjects()]))
      .then(
        ([replays, projects]) => { if (open) setFilm(filmChoice(replays, projects)); },
        () => { if (open) setFilm("failed"); },
      );
    return () => { open = false; };
  }, [tab, studioBusy]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (tabs.indexOf(tab) + step + tabs.length) % tabs.length;
    setTab(tabs[next]);
    list.current?.querySelectorAll("button")[next].focus();
  };
  const armed = supportsCombat(choice);
  const last = film && typeof film === "object" ? film : null;

  return (
    <div className="main-menu">
      <div className="main-menu-shade" />
      <header>
        <img src="/branding/logo-white.svg" alt="Pocket Flight" width={172} height={59} />
        <div className="main-menu-tabs" role="tablist" aria-label="Menu" ref={list} onKeyDown={onKeyDown}>
          {tabs.map((name) => (
            <button key={name} role="tab" id={`menu-tab-${name}`} aria-controls="menu-view"
              aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className="main-menu-tools">
          <button onClick={() => onPanel("log")}>Log</button>
          <button onClick={() => onPanel("controls")}>Help</button>
          <button onClick={onNight} aria-label={night ? "Switch to daylight" : "Switch to night"}>
            {night ? <Moon size={17} /> : <Sun size={18} />}
          </button>
          <button onClick={onSound} aria-label={sound ? "Mute audio" : "Enable audio"}>
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button onClick={() => onPanel("settings")} aria-label="Settings"><Settings2 size={18} /></button>
        </div>
      </header>
      <section id="menu-view" role="tabpanel" aria-labelledby={`menu-tab-${tab}`}>
        {tab === "Fly" && (
          <>
            <div>
              <h1>{choiceName(choice)}</h1>
              <div className="main-menu-row">
                <AircraftPicker label={switching ? "Loading plane…" : "Change plane"} value={choice} disabled={launchDisabled} onChange={onAircraft} />
                <button className="main-menu-link" disabled={switching} onClick={() => onPanel("customize")}>Customize</button>
              </div>
            </div>
            <div className="main-menu-launch">
              <button className="main-menu-go" disabled={launchDisabled} onClick={onFly}>Start flight</button>
              <div className="main-menu-row">
                <span>{mission.name}, {mission.duration}</span>
                <button className="main-menu-link" onClick={() => onPanel("missions")}>Change mission</button>
              </div>
            </div>
          </>
        )}
        {tab === "Fight" && (
          <>
            <div>
              <h1>Stormwatch</h1>
              <div className="main-menu-row"><span>Three waves of drones in the {choiceName(isFighter(choice) ? choice : "tern").replace(/^The /, "")}</span></div>
            </div>
            <div className="main-menu-launch">
              <button className="main-menu-go" disabled={launchDisabled} onClick={onStormwatch}>Start Stormwatch</button>
              <div className="main-menu-row">
                {!armed && <span>{choiceName(choice)} has no weapons</span>}
                <button className="main-menu-link" disabled={launchDisabled || !armed} onClick={onSandbox}>Weapons sandbox</button>
              </div>
            </div>
          </>
        )}
        {tab === "Film" && (
          <>
            <div aria-live="polite">
              <h1>{film === "loading" ? "Film" : film === "failed" ? "Flights unavailable" : last ? "Your last flight" : "No flights yet"}</h1>
              <div className="main-menu-row">
                <span>
                  {film === "loading" ? "Finding your last flight…"
                    : film === "failed" ? "Saved flights could not be read in this browser."
                    : last ? `${last.replay.name} in the ${choiceName(aircraftChoice(last.replay.aircraft, last.replay.variant ?? "trainer")).replace(/^The /, "")}, ${formatClock(last.replay.duration)}`
                    : "Every flight is recorded. Fly one, then turn it into a film."}
                </span>
              </div>
            </div>
            <div className="main-menu-launch">
              {film === null ? (
                <button className="main-menu-go" onClick={() => setTab("Fly")}>Go flying</button>
              ) : (
                <button className="main-menu-go" disabled={launchDisabled || film === "loading"}
                  onClick={() => onStudio(last && !last.started ? last.replay : null)}>
                  {film === "failed" ? "Open Studio" : last?.started ? "Continue your film" : "Make a film"}
                </button>
              )}
              <div className="main-menu-row">
                <button className="main-menu-link" disabled={launchDisabled} onClick={() => onStudio(null)}>All flights and films</button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
