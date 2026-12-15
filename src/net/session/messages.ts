import { isCount } from "../../math/readers.ts";
import { ONE_SHOT_BYTES } from "../../sdk/oneShots.ts";

const SESSION_ID_LENGTH_LIMIT = 64;
// a snapshot of more parts than this takes over six seconds to send, longer than a game state for a one-shot needs
export const MOST_SNAPSHOT_PARTS = 64;

// the playing page's input, numbered so a page tells a lost or reordered one from the rest
interface InputMessage {
  kind: "input";
  session: string;
  seq: number;
  tick: number;
  input: unknown;
}

// inputs sent again from `seq` on, for a page that missed some
interface InputsMessage {
  kind: "inputs";
  session: string;
  seq: number;
  list: [tick: number, input: unknown][];
}

// the playing page's hash at a tick, before that tick's inputs, and how many inputs it had folded in by then
interface BeatMessage {
  kind: "beat";
  session: string;
  tick: number;
  applied: number;
  hash: number;
}

// a watching page asks the player's page for inputs from `known` on, or for a whole snapshot
interface NeedMessage {
  kind: "need";
  session: string;
  known: number;
  full: boolean;
}

interface SnapshotPartMessage {
  kind: "snapshot";
  session: string;
  id: number;
  part: number;
  parts: number;
  tick: number;
  applied: number;
  data: string;
}

export type SessionMessage = InputMessage | InputsMessage | BeatMessage | NeedMessage | SnapshotPartMessage;

const WIRE_KINDS = { input: "in", inputs: "ins", beat: "hb", need: "need", snapshot: "sn" } as const;

export function packSessionMessage(message: SessionMessage): Record<string, unknown> {
  const head = { k: WIRE_KINDS[message.kind], s: message.session };
  switch (message.kind) {
    case "input":
      return { ...head, n: message.seq, t: message.tick, i: message.input };
    case "inputs":
      return { ...head, n: message.seq, l: message.list };
    case "beat":
      return { ...head, t: message.tick, n: message.applied, h: message.hash };
    case "need":
      return { ...head, n: message.known, f: message.full ? 1 : 0 };
    case "snapshot":
      return {
        ...head,
        id: message.id,
        p: message.part,
        of: message.parts,
        t: message.tick,
        n: message.applied,
        d: message.data,
      };
  }
}

function readInputList(wire: unknown): [number, unknown][] | null {
  if (!Array.isArray(wire)) return null;
  const list: [number, unknown][] = [];
  for (const entry of wire) {
    if (!Array.isArray(entry) || entry.length !== 2 || !isCount(entry[0])) return null;
    list.push([entry[0], entry[1]]);
  }
  return list;
}

function readSnapshotPart(fields: Record<string, unknown>, session: string): SnapshotPartMessage | null {
  const { id, p: part, of: parts, t: tick, n: applied, d: data } = fields;
  if (!isCount(id) || !isCount(part) || !isCount(parts) || !isCount(tick) || !isCount(applied)) return null;
  if (typeof data !== "string" || data.length > ONE_SHOT_BYTES || part >= parts || parts > MOST_SNAPSHOT_PARTS) return null;
  return { kind: "snapshot", session, id, part, parts, tick, applied, data };
}

// A session message from another page, checked field by field; anything malformed is null.
export function readSessionMessage(fields: Record<string, unknown>): SessionMessage | null {
  const { k: kind, s: session, n: count, t: tick } = fields;
  if (typeof session !== "string" || session.length === 0 || session.length > SESSION_ID_LENGTH_LIMIT) return null;
  if (kind === WIRE_KINDS.input)
    return isCount(count) && isCount(tick) ? { kind: "input", session, seq: count, tick, input: fields.i } : null;
  if (kind === WIRE_KINDS.inputs) {
    const list = readInputList(fields.l);
    return isCount(count) && list ? { kind: "inputs", session, seq: count, list } : null;
  }
  if (kind === WIRE_KINDS.beat)
    return isCount(count) && isCount(tick) && isCount(fields.h)
      ? { kind: "beat", session, tick, applied: count, hash: fields.h }
      : null;
  if (kind === WIRE_KINDS.need) return isCount(count) ? { kind: "need", session, known: count, full: fields.f === 1 } : null;
  if (kind === WIRE_KINDS.snapshot) return readSnapshotPart(fields, session);
  return null;
}
