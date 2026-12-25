import shots from "./shots.json";

export const order = shots.cues.map((cue) => cue.id);
export const sequence = "sequence";
export type TernCues = readonly { take: string; start: number }[];

// Only accept clip references shipped with the model. A four-shot sequence
// occupies all four models, so it never shares a frame with a solo take.
export function isTernCues(value: unknown): value is TernCues {
  if (!Array.isArray(value) || value.length > order.length) return false;
  return value.every(
    (cue, index) =>
      cue &&
      Number.isFinite(cue.start) &&
      (cue.take === order[index] ||
        (value.length === 1 && cue.take === sequence)),
  );
}
