import insertions from "./show.json";
import { cuts, duration } from "./cuts";

const shift = (time: number) =>
  insertions.reduce((t, s) => t + (time >= s.at ? s.length : 0), time);
export const runningTime = shift(duration);
export const markers = [
  ...cuts.map((c) => ({ ...c, start: shift(c.start) })),
  ...insertions.flatMap((s) =>
    s.shots.map(([offset, name]) => ({
      start: shift(s.at) - s.length + Number(offset),
      name,
    })),
  ),
].sort((a, b) => a.start - b.start);
export function edit(time: number) {
  let source = time;
  for (const block of insertions) {
    if (source < block.at) break;
    const dt = source - block.at;
    if (dt < block.length) {
      let j = block.shots.length - 1;
      while (j > 0 && dt < Number(block.shots[j][0])) j--;
      const base = Number(block.shots[j][0]);
      const length = Number(block.shots[j + 1]?.[0] ?? block.length) - base;
      return {
        source: block.at - 0.001,
        scene: {
          name: String(block.shots[j][1]),
          local: dt - base,
          block: dt,
          u: (dt - base) / length,
          evening: block.at === 48,
        },
      };
    }
    source -= block.length;
  }
  return { source, scene: null };
}
export type ShowShot = NonNullable<ReturnType<typeof edit>["scene"]>;
