import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  CALLSIGN_LENGTH,
  SCALE,
  builds,
  cleanCallsign,
  currentOutfit,
  defaultOutfit,
  defaultWoman,
  designs,
  drawPatch,
  figures,
  finishes,
  gear,
  outfitChosen,
  palettes,
  parseOutfit,
  patches,
  patterns,
  presetOutfit,
  presetsFor,
  setOutfit,
  visors,
  wears,
  type Camo,
  type GearId,
  type Outfit,
  type PatchId,
  type TintId,
} from "../aircraft/pilot-outfit";
import { standing } from "../aircraft/pilot-skeleton";
import { pilotPreview, type PreviewView } from "./pilot-preview";
import "./PilotPanel.css";

const sections = [
  { id: "body", name: "Body", view: "body" },
  { id: "camo", name: "Camo", view: "body" },
  { id: "gear", name: "Gear", view: "body" },
  { id: "helmet", name: "Helmet", view: "head" },
  { id: "marks", name: "Marks", view: "arm" },
] as const satisfies readonly { id: string; name: string; view: PreviewView }[];
type Section = (typeof sections)[number]["id"];
const stances = [
  { id: "stand", name: "Stand" },
  { id: "salute", name: "Salute" },
  { id: "thumbsUp", name: "Thumbs up" },
  { id: "wave", name: "Wave" },
] as const;
type Stance = (typeof stances)[number]["id"];
const previewPose = (id: Stance, figure: Outfit["figure"]) => id === "stand" ? "locker" : standing(id, figure);
const tinted = (id: GearId | TintId): id is GearId & TintId => id in defaultOutfit.tints;
// Use the saved field order for both hand-authored presets and reloaded outfits.
const outfitKey = (outfit: Outfit) => JSON.stringify(parseOutfit(outfit));
const camoNames = ["Base", "Second", "Third", "Accent"];
const sizeName = (value: number) => (Math.abs(value) < 0.1 ? "Average" : value < -0.55 ? "Small" : value < 0 ? "Smaller" : value > 0.55 ? "Large" : "Larger");
const stripes = (colors: readonly string[]) => {
  const step = 100 / colors.length;
  return `linear-gradient(135deg, ${colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(", ")})`;
};

function PatchIcon({ id }: { id: Exclude<PatchId, "none"> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    c.setTransform(0.44, 0, 0, 0.44, 48, 48);
    drawPatch(c, id, "#15254f", "#ffffff");
  }, [id]);
  return <canvas ref={ref} width={96} height={96} aria-hidden="true" />;
}

/** A piece's colour: its own, or the suit's pattern. */
function Tint({ name, value, disabled, onChange }: { name: string; value: string; disabled?: boolean; onChange: (value: string) => void }) {
  const camo = value === "camo";
  const last = useRef(camo ? "#4a4f57" : value);
  if (!camo) last.current = value;
  return (
    <span className="pilot-tint">
      <button
        type="button"
        className="pilot-match"
        aria-pressed={camo}
        aria-label={`${name}: match the suit`}
        disabled={disabled}
        onClick={() => onChange(camo ? last.current : "camo")}
      >
        Match suit
      </button>
      <input
        type="color"
        aria-label={`${name} colour`}
        disabled={disabled}
        value={last.current}
        data-off={camo || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </span>
  );
}

export default function PilotPanel() {
  const host = useRef<HTMLDivElement>(null);
  const [outfit, setLocal] = useState(currentOutfit);
  const [showSuits, setShowSuits] = useState(!!outfit.suit);
  const { standard, suits } = presetsFor(outfit.figure);
  const inSuits = showSuits && suits.length > 0;
  // Even a plain rescue or carrier uniform has independently dyed panels.
  const dyes = outfit.pattern !== "solid" ? camoNames
    : outfit.suit === "lifeline" ? ["Jacket", "Trousers", "Tape", "Edging"]
    : outfit.suit === "corsair" ? ["Base", "Cuffs", "Panels", "Insignia"]
    : ["Base"];
  const other = useRef<Outfit | null>(null);
  const selected = outfitKey(outfit);
  const [section, setSection] = useState<Section>("body");
  const [stance, setStance] = useState<Stance>("stand");
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const preview = pilotPreview();
    preview.look("body", true);
    preview.pose("locker");
    preview.ready.catch(() => setFailed(true));
    return preview.mount(host.current!);
  }, []);
  const change = (next: Partial<Outfit>) => {
    const whole = { ...outfit, ...next };
    if (whole.figure !== outfit.figure) other.current = outfit;
    setLocal(whole);
    setOutfit(whole);
  };
  const chooseFigure = (id: Outfit["figure"]) => {
    if (id === outfit.figure) return;
    const ready = other.current ?? (id === "woman" ? defaultWoman : defaultOutfit);
    setShowSuits(!!ready.suit);
    change({ ...ready, suit: ready.suit, callsign: outfit.callsign });
    pilotPreview().pose(previewPose(stance, id));
  };
  const look = (view: PreviewView) => pilotPreview().look(view);
  const tint = (id: TintId, value: string) => change({ tints: { ...outfit.tints, [id]: value } });
  const dye = (i: number, value: string) => change({ camo: outfit.camo.map((c, k) => (k === i ? value : c)) as unknown as Camo });
  const paint = (next: Partial<Outfit["helmet"]>) => change({ helmet: { ...outfit.helmet, ...next } });
  const always: { id: TintId; name: string; note: string }[] = [
    { id: "gloves", name: "Flight gloves", note: "Always worn" },
    { id: "boots", name: "Boots", note: "Always worn" },
  ];
  const gearRow = ({ id, name, note, on: carrier }: (typeof gear)[number]) => {
    const on = outfit.gear[id], hidden = on && !wears(outfit, id);
    return (
      <div key={id} className="pilot-row">
        <button type="button" role="switch" aria-checked={on} aria-label={name} className="pilot-switch" onClick={() => change({ gear: { ...outfit.gear, [id]: !on } })} />
        <span><b>{name}</b><small>{hidden ? `Needs the ${gear.find((g) => g.id === carrier)!.name.toLowerCase()}` : note}</small></span>
        {tinted(id) && <Tint name={name} value={outfit.tints[id]} disabled={!on} onChange={(value) => tint(id, value)} />}
      </div>
    );
  };
  const patchChoice = (label: string, chosen: PatchId, choose: (id: PatchId) => void) => (
    <div className="pilot-patches" role="group" aria-label={label}>
      {patches.map(({ id, name }) => (
        <button key={id} type="button" aria-pressed={chosen === id} onClick={() => choose(id)}>
          {id === "none" ? <i /> : <PatchIcon id={id} />}
          {name}
        </button>
      ))}
    </div>
  );
  return (
    <div className="pilot-panel">
      <div className="pilot-stage">
        <div
          className="pilot-canvas"
          ref={host}
          role="img"
          aria-label="Your pilot. Drag, or use the arrow keys, to turn."
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            pilotPreview().turnBy(event.key === "ArrowLeft" ? -0.4 : 0.4);
          }}
        />
        {failed && <p role="alert">The pilot could not load. Close this panel and try again.</p>}
        {stance === "stand" && !failed && (
          <button type="button" className="pilot-idle" aria-label={paused ? "Resume idle motion" : "Pause idle motion"}
            onClick={() => { pilotPreview().pauseIdle(!paused); setPaused(!paused); }}>
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        )}
        <div className="pilot-stances" role="group" aria-label="Pose">
          {stances.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={stance === id} onClick={() => { setStance(id); pilotPreview().pose(previewPose(id, outfit.figure)); look("body"); }}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="pilot-controls">
        <div className="eyebrow">THE LOCKER ROOM</div>
        <div className="pilot-title">
          <h2>Suit up.</h2>
          {suits.length > 0 && (
            <div className="pilot-collections" role="group" aria-label="Outfit collection">
              <button type="button" aria-pressed={showSuits} onClick={() => setShowSuits(true)}>Flight suits</button>
              <button type="button" aria-pressed={!showSuits} onClick={() => setShowSuits(false)}>Standard</button>
            </div>
          )}
        </div>
        <div className="pilot-presets" data-suits={inSuits || undefined} role="group" aria-label="Ready-made outfits">
          {(inSuits ? suits : standard).map((preset) => {
            const { name, includesBuild } = preset, ready = presetOutfit(preset, outfit);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected === outfitKey(ready)}
                title={includesBuild ? "Applies the pilot’s build and outfit" : undefined}
                onClick={() => {
                  change({ ...ready, suit: ready.suit });
                  if (includesBuild) {
                    setShowSuits(!!ready.suit);
                    pilotPreview().pose(previewPose(stance, ready.figure));
                    look("body");
                  }
                }}
              >
                <i style={{ background: stripes([ready.tints.helmet, ready.camo[0], ready.camo[1]]) }} />
                {name}
              </button>
            );
          })}
        </div>
        <div className="pilot-tabs" role="tablist" aria-label="What to change">
          {sections.map(({ id, name, view }) => (
            <button key={id} type="button" role="tab" id={`pilot-tab-${id}`} aria-controls="pilot-section" aria-selected={section === id} onClick={() => { setSection(id); look(view); }}>
              {name}
            </button>
          ))}
        </div>
        <div className="pilot-section" id="pilot-section" role="tabpanel" aria-labelledby={`pilot-tab-${section}`}>
          {section === "body" && (
            <>
              <h3>Pilot</h3>
              <div className="pilot-chips" role="group" aria-label="Pilot">
                {figures.map(({ id, name }) => (
                  <button key={id} type="button" aria-pressed={outfit.figure === id} onClick={() => chooseFigure(id)}>{name}</button>
                ))}
              </div>
              <h3>Size</h3>
              {builds.filter((size) => !("only" in size) || size.only === outfit.figure).map(({ id, name }) => (
                <label key={id} className="pilot-size pilot-build">
                  <b>{name}</b>
                  <input type="range" min={-1} max={1} step={0.05} value={outfit.build[id]} onPointerDown={() => look("body")} aria-valuetext={sizeName(outfit.build[id])} onChange={(event) => change({ build: { ...outfit.build, [id]: Number(event.target.value) } })} />
                  <span>{sizeName(outfit.build[id])}</span>
                </label>
              ))}
            </>
          )}
          {section === "camo" && (
            <>
              <h3>Pattern</h3>
              <div className="pilot-chips" role="group" aria-label="Camo pattern">
                {patterns.map(({ id, name }) => (
                  <button key={id} type="button" aria-pressed={outfit.pattern === id} onClick={() => change({ pattern: id })}>{name}</button>
                ))}
              </div>
              <h3>Colours</h3>
              <div className="pilot-palettes" role="group" aria-label="Colour sets">
                {palettes.map(({ name, colors }) => (
                  <button key={name} type="button" title={name} aria-label={name} aria-pressed={colors.every((c, i) => c === outfit.camo[i])} style={{ "--set": stripes(colors) } as CSSProperties} onClick={() => change({ camo: colors })} />
                ))}
              </div>
              <div className="pilot-dyes">
                {dyes.map((name, i) => (
                  <label key={name}>
                    <input type="color" value={outfit.camo[i]} onChange={(event) => dye(i, event.target.value)} />
                    {name}
                  </label>
                ))}
              </div>
              {outfit.pattern !== "solid" && (
                <label className="pilot-size">
                  <b>Pattern size</b>
                  <input type="range" min={SCALE.min} max={SCALE.max} step={0.05} value={outfit.scale} onChange={(event) => change({ scale: Number(event.target.value) })} />
                  <span>{Math.round(outfit.scale * 100)}%</span>
                </label>
              )}
            </>
          )}
          {section === "gear" && (
            <div className="pilot-rows">
              {gear.map(gearRow)}
              {always.map(({ id, name, note }) => (
                <div key={id} className="pilot-row">
                  <i />
                  <span><b>{name}</b><small>{note}</small></span>
                  <Tint name={name} value={outfit.tints[id]} onChange={(value) => tint(id, value)} />
                </div>
              ))}
            </div>
          )}
          {section === "helmet" && (
            <>
              <h3>Shell</h3>
              <div className="pilot-chips" role="group" aria-label="Finish">
                {finishes.map(({ id, name }) => (
                  <button key={id} type="button" aria-pressed={outfit.helmet.finish === id} onClick={() => paint({ finish: id })}>{name}</button>
                ))}
              </div>
              <div className="pilot-row"><span><b>Helmet colour</b></span><Tint name="Helmet" value={outfit.tints.helmet} onChange={(value) => tint("helmet", value)} /></div>
              <label className="pilot-row"><span><b>Edge and visor frame</b></span><input type="color" value={outfit.helmet.trim} onChange={(event) => paint({ trim: event.target.value })} /></label>
              <h3>Design</h3>
              <div className="pilot-chips" role="group" aria-label="Design">
                {designs.map(({ id, name }) => (
                  <button key={id} type="button" aria-pressed={outfit.helmet.design === id} onClick={() => { paint({ design: id }); look(id === "flash" ? "side" : "head"); }}>{name}</button>
                ))}
              </div>
              <h3>Side emblem</h3>
              {patchChoice("Side emblem", outfit.helmet.emblem, (id) => { paint({ emblem: id }); look("side"); })}
              {(outfit.helmet.design !== "none" || outfit.helmet.emblem !== "none") && (
                <div className="pilot-dyes">
                  {(["Main paint", "Second paint"] as const).map((name, i) => (
                    <label key={name}>
                      <input type="color" value={outfit.helmet.colors[i]} onChange={(event) => paint({ colors: i ? [outfit.helmet.colors[0], event.target.value] : [event.target.value, outfit.helmet.colors[1]] })} />
                      {name}
                    </label>
                  ))}
                </div>
              )}
              <h3>Visor</h3>
              <div className="pilot-chips" role="group" aria-label="Visor">
                {outfit.figure === "woman" && (
                  <button type="button" aria-pressed={!!outfit.helmet.open} onClick={() => { paint({ open: true }); look("head"); }}>Open</button>
                )}
                {visors.map(({ id, name, color }) => (
                  <button key={id} type="button" aria-pressed={!outfit.helmet.open && outfit.visor === id} onClick={() => { change({ visor: id, helmet: { ...outfit.helmet, open: false } }); look("head"); }}><i style={{ background: color }} />{name}</button>
                ))}
              </div>
              <h3>On the helmet</h3>
              <div className="pilot-rows">{gear.filter(({ id }) => id === "mask" || id === "goggles" || id === "strobe").map(gearRow)}</div>
            </>
          )}
          {section === "marks" && (
            <>
              <h3>Shoulder patch</h3>
              {patchChoice("Shoulder patch", outfit.patch, (id) => { change({ patch: id }); look("arm"); })}
              <label className="pilot-callsign">
                <h3>Callsign</h3>
                <input type="text" value={outfit.callsign} maxLength={CALLSIGN_LENGTH} placeholder="MAVERICK" autoComplete="off" spellCheck={false} onFocus={() => look("back")} onChange={(event) => change({ callsign: cleanCallsign(event.target.value) })} />
                <small>Up to {CALLSIGN_LENGTH} letters, across the back of the helmet.</small>
              </label>
            </>
          )}
        </div>
        <div className="pilot-foot">
          <span>Worn in every aircraft. Saved on this device.</span>
          <button type="button" disabled={!outfitChosen()} onClick={() => {
            other.current = null;
            setOutfit(null);
            setLocal(defaultOutfit);
            setShowSuits(false);
            pilotPreview().pose(previewPose(stance, defaultOutfit.figure));
          }}><RotateCcw size={14} /> Reset</button>
        </div>
      </div>
    </div>
  );
}
