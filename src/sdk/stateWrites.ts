import { TEXT } from "../text.ts";
import { errorCode } from "./errors.ts";

export const WRITE_RETRY_MS = 500;
export const LONGEST_WRITE_RETRY_MS = 4000;
// the server or the connection is busy or briefly gone: the same write succeeds later
export const RETRIED = new Set(["rate_limited", "timeout", "not_connected", "session_not_found"]);
// nothing in the app holds shared state (Play mode alone), so the page runs on its own copy
const LOCAL_ONLY = "app_unavailable";

// a value worked out at send time that threw: that write fails and the queue goes on
export const NO_VALUE = Symbol("no value");

export function valueWorkedOut(value: () => unknown, path: string, feature: string): unknown {
  try {
    return value();
  } catch (error) {
    console.warn(TEXT.store.writeFailed(feature, path, errorCode(error)));
    return NO_VALUE;
  }
}

interface Write {
  value: () => unknown;
  feature: string;
  allowed(): boolean;
  resolve(shared: boolean): void;
}

interface Queue {
  latest: Write;
  inFlight?: Write;
  delay: number;
  reported: boolean;
}

export interface StateWrites {
  pending(): boolean;
  share(path: string, value: () => unknown, feature: string, allowed: () => boolean): Promise<boolean>;
}

export function queueStateWrites(
  send: (path: string, value: unknown) => Promise<void>,
  keepLocally: (path: string, value: unknown) => void,
  refuses: (path: string, value: unknown, feature: string) => boolean,
): StateWrites {
  const queues = new Map<string, Queue>();
  const drain = async (path: string, queue: Queue): Promise<void> => {
    for (;;) {
      const entry = queue.latest;
      if (!entry.allowed()) {
        entry.resolve(false);
        queues.delete(path);
        return;
      }
      const value = valueWorkedOut(entry.value, path, entry.feature);
      if (value === NO_VALUE || refuses(path, value, entry.feature)) entry.resolve(false);
      else {
        queue.inFlight = entry;
        try {
          await send(path, value);
          delete queue.inFlight;
          entry.resolve(true);
        } catch (error) {
          delete queue.inFlight;
          const code = errorCode(error);
          if (RETRIED.has(code)) {
            if (queue.latest !== entry) entry.resolve(false);
            if (!queue.reported) console.warn(TEXT.store.retrying(entry.feature, path));
            queue.reported = true;
            await new Promise<void>((resolve) => setTimeout(resolve, queue.delay));
            queue.delay = Math.min(LONGEST_WRITE_RETRY_MS, queue.delay * 2);
            continue;
          }
          if (queue.latest === entry && entry.allowed()) {
            if (code === LOCAL_ONLY) {
              console.warn(TEXT.store.writeLocal(entry.feature, path));
              keepLocally(path, value);
            } else console.warn(TEXT.store.writeFailed(entry.feature, path, code));
          }
          entry.resolve(false);
        }
      }
      if (queue.latest !== entry) continue;
      queues.delete(path);
      return;
    }
  };
  return {
    pending: () => queues.size > 0,
    share(path, value, feature, allowed) {
      return new Promise((resolve) => {
        const entry = { value, feature, allowed, resolve };
        const queue = queues.get(path);
        if (queue) {
          if (queue.latest !== queue.inFlight) queue.latest.resolve(false);
          queue.latest = entry;
          return;
        }
        const next = { latest: entry, delay: WRITE_RETRY_MS, reported: false };
        queues.set(path, next);
        void drain(path, next);
      });
    },
  };
}
