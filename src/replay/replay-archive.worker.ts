import type { ArchiveReply, ArchiveRequest } from "./replay-archive";
import { ArchiveFrames } from "./replay-data";
import { ReplayLibrary } from "./replay-library";

const library = new ReplayLibrary();
const frames = new ArchiveFrames();
let pending = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<ArchiveRequest>) => {
  // Keep the received frames even if storage fails. The next complete write
  // can then recover without asking the game to resend the whole recording.
  pending = pending.then(async () => {
    const reply: ArchiveReply = { id: data.id };
    try {
      await library.saveReplay({ ...data.replay, frames: frames.append(data) });
    } catch (error) {
      reply.error = error instanceof Error ? error.message : String(error);
    }
    self.postMessage(reply);
  });
};
