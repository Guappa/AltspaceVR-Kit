import { errorCode } from "../sdk/errors.ts";
import { ONE_SHOT_BYTES, oneShotBytes, readTagged, senderOf } from "../sdk/oneShots.ts";
import { TEXT } from "../text.ts";
import type { HostedRoom, HostHeartbeat } from "./room.ts";

// the phase the host's game is in, as a world names it, and how long it has run there by the host's own count
export interface PhaseClock {
  id: string;
  elapsedSeconds: number;
}

export interface HeardPhase extends PhaseClock {
  // in this page's ms, so the time since counts on this page's own clock
  heardAt: number;
}

export interface SnapshotLink<Snapshot> extends HostHeartbeat {
  send(packed: object): void;
  // with nothing to send, the host only says it's still here and where its game stands
  beat(phase: PhaseClock): void;
  // the host's snapshots as they arrive; a snapshot from anyone but the host is never passed on
  onSnapshot(handler: (snapshot: Snapshot) => void): void;
  heardPhase(): HeardPhase | null;
}

const PHASE_ID_LENGTH_LIMIT = 64;
// the host beats about once a second between rounds, so an older beat no longer says its game is between rounds
const BEAT_CURRENT_MS = 2500;

function readPhase(message: Record<string, unknown>): PhaseClock | null {
  const { phase, elapsed } = message;
  if (typeof phase !== "string" || phase.length === 0 || phase.length > PHASE_ID_LENGTH_LIMIT) return null;
  if (typeof elapsed !== "number" || !Number.isFinite(elapsed) || elapsed < 0) return null;
  return { id: phase, elapsedSeconds: elapsed };
}

// Seconds the host's game has spent in the phase, counted from the beat on this page's clock, so a skewed clock reads the same.
export function phaseElapsed(heard: HeardPhase | null, phaseId: string, now: number): number | null {
  if (heard === null || heard.id !== phaseId) return null;
  return heard.elapsedSeconds + (now - heard.heardAt) / 1000;
}

export interface SnapshotChannel<Snapshot> {
  tag: string;
  read(message: Record<string, unknown>): Snapshot | null;
}

export function wireSnapshots<Snapshot>(
  scene: BS.Scene,
  room: HostedRoom,
  channel: SnapshotChannel<Snapshot>,
): SnapshotLink<Snapshot> {
  let handler: ((snapshot: Snapshot) => void) | null = null;
  let phase: HeardPhase | null = null;
  let heardFrom: string | null = null;
  let heardSnapshot = false;
  let heard = Date.now();
  let lastHost = room.host;
  let heartbeat: ((uid: string) => void) | null = null;
  scene.On("one-shot", (event) => {
    const message = readTagged(event.detail.data, channel.tag);
    if (!message) return;
    const sender = senderOf(scene, event.detail.fromId);
    if (!sender) return;
    const clock = message.beat === 1 ? readPhase(message) : null;
    // a game's own snapshot may hold a field named beat, so only a readable clock makes a message a beat
    const snapshot = clock ? null : channel.read(message);
    if (!clock && !snapshot) return;
    heartbeat?.(sender.uid);
    if (sender.uid !== room.host) return;
    heard = Date.now();
    heardFrom = sender.uid;
    heardSnapshot = clock === null;
    if (clock) {
      phase = { ...clock, heardAt: heard };
      return;
    }
    if (snapshot && handler) handler(snapshot);
  });
  return {
    onHeartbeat(next) {
      heartbeat = next;
    },
    send(packed) {
      const message = { ...packed, tag: channel.tag };
      const bytes = oneShotBytes(message);
      if (bytes > ONE_SHOT_BYTES) {
        console.warn(TEXT.snapshots.tooLarge(bytes, ONE_SHOT_BYTES));
        return;
      }
      scene.OneShot(message).catch((error: unknown) => console.warn(TEXT.snapshots.updateMissed(errorCode(error))));
    },
    beat({ id, elapsedSeconds }) {
      scene
        .OneShot({ tag: channel.tag, beat: 1, phase: id, elapsed: Math.round(elapsedSeconds * 100) / 100 })
        .catch((error: unknown) => console.warn(TEXT.snapshots.beatMissed(errorCode(error))));
    },
    onSnapshot(next) {
      handler = next;
    },
    heardPhase: () => phase,
    caughtUp: () => heardFrom !== null && heardFrom === room.host && (heardSnapshot || Date.now() - heard < BEAT_CURRENT_MS),
    heardAt() {
      // a new host gets its full grace from the moment it took over, not from when the last one went quiet
      if (room.host !== lastHost) {
        lastHost = room.host;
        heard = Date.now();
      }
      return heard;
    },
  };
}
