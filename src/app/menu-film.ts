import type { SavedReplay } from "../replay/replay-data";
import type { StudioProject } from "../studio/studio-model";

/**
 * What the menu's Film tab opens. Both lists are newest first, as the library returns them.
 * `started` means the newest film already uses the last flight, so Studio should reopen it.
 */
export function filmChoice(replays: SavedReplay[], projects: StudioProject[]) {
  const [replay] = replays;
  if (!replay) return null;
  const started = Object.values(projects[0]?.sources ?? {}).some(
    (source) => source.id === replay.id && source.duration === replay.duration,
  );
  return { replay, started };
}
