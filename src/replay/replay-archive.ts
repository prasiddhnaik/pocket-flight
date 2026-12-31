import type { ReplayFrame } from "../flight/game";
import { ArchiveFrames, encodeFrame, type SavedReplay } from "./replay-data";
import type { ReplayLibrary } from "./replay-library";

export type ArchiveRequest = {
  id: number;
  replay: Omit<SavedReplay, "frames">;
  keep: number;
  frames: string[];
  origin: number;
};
export type ArchiveReply = { id: number; error?: string };

type History = { length: number; at(index: number): ReplayFrame | undefined };

/** Send only the new end of the ring. The worker still commits complete replays. */
export class ReplayArchive {
  private anchor?: ReplayFrame;
  private recording?: string;
  private inline = new ArchiveFrames();
  private worker: Worker | null | undefined;
  private pending = new Map<
    number,
    { resolve: () => void; reject: (error: Error) => void }
  >();
  private nextId = 0;
  constructor(
    private library: () => ReplayLibrary,
    useWorker = true,
  ) {
    if (!useWorker) this.worker = null;
  }

  save(replay: Omit<SavedReplay, "frames">, history: History) {
    const worker = this.closing ? null : this.start();
    // The final frame can be replaced at the same timestamp. Everything through
    // the penultimate frame is immutable until it falls off the front of the ring.
    let keep = 0;
    if (this.anchor && this.recording === replay.id) {
      keep = history.length;
      while (keep && history.at(keep - 1) !== this.anchor) keep--;
    }
    const frames: string[] = [];
    for (let i = keep; i < history.length; i++) frames.push(encodeFrame(history.at(i)!));
    const origin = history.length ? history.at(0)!.t : 0;
    const id = this.nextId++;
    const data = { id, replay, keep, frames, origin };
    if (worker) worker.postMessage(data satisfies ArchiveRequest);
    this.anchor = history.length >= 2 ? history.at(history.length - 2) : undefined;
    this.recording = replay.id;
    if (!worker) return this.library().saveReplay({ ...replay, frames: this.inline.append(data) });
    return new Promise<void>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }
  /** Stop the worker once any save already in progress has finished. */
  dispose() {
    this.closing = true;
    this.anchor = undefined;
    if (!this.pending.size) this.stop();
  }
  private closing = false;
  private stop() {
    this.worker?.terminate();
    this.worker = null;
  }
  // Workers are unavailable in tests and some embedded browsers; save inline there.
  private start() {
    if (this.worker !== undefined) return this.worker;
    if (typeof Worker === "undefined") return (this.worker = null);
    try {
      const worker = new Worker(
        new URL("./replay-archive.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = ({ data }: MessageEvent<ArchiveReply>) => {
        const job = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) job?.reject(new Error(data.error));
        else job?.resolve();
        if (this.closing && !this.pending.size) this.stop();
      };
      worker.onerror = (event) => {
        event.preventDefault();
        worker.terminate();
        this.worker = null;
        this.anchor = undefined;
        this.fail(new Error("Replay archive worker failed."));
      };
      return (this.worker = worker);
    } catch {
      return (this.worker = null);
    }
  }
  private fail(error: Error) {
    for (const job of this.pending.values()) job.reject(error);
    this.pending.clear();
  }
}
