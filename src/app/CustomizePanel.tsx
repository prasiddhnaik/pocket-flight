import { ArrowUpRight, Check, Play, Shirt } from "lucide-react";
import type { CSSProperties } from "react";

/** Paint, pilot and viewer for the aircraft on show in the menu. */
export function CustomizePanel({
  name, viewer, liveries, livery, onPaint, onPilot, onFilm,
}: {
  name: string;
  viewer: string;
  /** Empty for aircraft with a single paint scheme. */
  liveries: { name: string; color: string }[];
  livery: number;
  onPaint: (index: number) => void;
  onPilot: () => void;
  /** Present for aircraft with a debut film. */
  onFilm?: () => void;
}) {
  return (
    <>
      <h2>Customize {name.replace(/^The /, "the ")}</h2>
      {!!liveries.length && (
        <div className="customize-paint">
          <b>Paint</b>
          <div className="swatches">
            {liveries.map((paint, i) => (
              <button key={paint.name} className={`swatch ${livery === i ? "selected" : ""}`}
                style={{ "--paint": paint.color } as CSSProperties} title={paint.name}
                aria-label={`${paint.name} paint`} aria-pressed={livery === i} onClick={() => onPaint(i)}>
                {livery === i && <Check size={12} />}
              </button>
            ))}
          </div>
          <span>{liveries[livery].name}</span>
        </div>
      )}
      <div className="customize-list">
        <button onClick={onPilot}><Shirt size={19} /> Dress the pilot</button>
        <a href={viewer}><ArrowUpRight size={19} /> Look around the aircraft</a>
        {onFilm && <button aria-haspopup="dialog" onClick={onFilm}><Play size={19} /> Watch the debut film, 1:40</button>}
      </div>
      {onFilm && <p><a href="/assets/tern-27-credits.txt" target="_blank" rel="noreferrer">Pilot credits</a></p>}
    </>
  );
}
