import { type ControlIntents, NEUTRAL_INTENTS } from "../controls/schemes.ts";

// the intents a mount's graph drives by; exit is the page's own, to get off
export const DRIVE_INTENTS = ["moveX", "moveY", "turn", "jump", "action"] as const;

export type DriveIntent = (typeof DRIVE_INTENTS)[number];

// a pushed stick changes many times a second; this many sends per intent carry it while the bridge stays far from per frame
export const INTENT_SENDS_PER_SECOND = 10;

export interface IntentLink {
  set(intents: ControlIntents): void;
  // every intent was just sent as zero (on getting on or off), so nothing pending is still owed
  reset(): void;
  dispose(): void;
}

const sentValue = (intents: ControlIntents, intent: DriveIntent): number => {
  const value = intents[intent];
  return typeof value === "number" ? value : value ? 1 : 0;
};

// Sends each intent only when it changes, at most `sendsPerSecond` times, the latest value always landing last.
export function linkIntents(
  send: (intent: DriveIntent, value: number) => void,
  sendsPerSecond: number = INTENT_SENDS_PER_SECOND,
): IntentLink {
  const spacingMs = 1000 / sendsPerSecond;
  const fields = new Map(
    DRIVE_INTENTS.map((intent) => [
      intent,
      { sent: 0, wanted: 0, sentAt: Number.NEGATIVE_INFINITY, timer: null as ReturnType<typeof setTimeout> | null },
    ]),
  );
  const flush = (intent: DriveIntent): void => {
    const field = fields.get(intent)!;
    field.timer = null;
    if (field.wanted === field.sent) return;
    const now = Date.now();
    const waitMs = field.sentAt + spacingMs - now;
    if (waitMs > 0) {
      field.timer = setTimeout(() => flush(intent), waitMs);
      return;
    }
    field.sent = field.wanted;
    field.sentAt = now;
    send(intent, field.wanted);
  };
  const cancel = (): void => {
    for (const field of fields.values()) if (field.timer !== null) clearTimeout(field.timer);
  };
  return {
    set(intents) {
      for (const intent of DRIVE_INTENTS) {
        const field = fields.get(intent)!;
        field.wanted = sentValue(intents, intent);
        if (field.timer === null) flush(intent);
      }
    },
    reset() {
      cancel();
      for (const [intent, field] of fields) {
        field.timer = null;
        field.sent = sentValue(NEUTRAL_INTENTS, intent);
        field.wanted = field.sent;
      }
    },
    dispose: cancel,
  };
}
