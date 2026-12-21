import { errorCode } from "../../sdk/errors.ts";
import { ONE_SHOT_BYTES, oneShotBytes, readTagged, senderOf } from "../../sdk/oneShots.ts";
import { TEXT } from "../../text.ts";
import type { HostedRoom } from "../room.ts";
import { collectChunks, splitForWire } from "./chunks.ts";
import type { DeterministicGame, TimedInput } from "./game.ts";
import { MOST_SNAPSHOT_PARTS, packSessionMessage, readSessionMessage, type SessionMessage } from "./messages.ts";
import { type Checkpoint, type Timeline, type TimelinePacing, timeline } from "./timeline.ts";

export interface SessionOptions<State, Input> {
  tag: string;
  game: DeterministicGame<State, Input>;
  tickMs: number;
  // watching pages run this many ticks behind the player, so most inputs arrive before their tick
  delayTicks?: number;
  beatEvery?: number;
  checkpointEvery?: number;
  checkpointsKept?: number;
  mostStepsPerAdvance?: number;
}

// 0.3 s behind at 60 ticks a second, two beats a second and five seconds to go back to
export const SESSION_DEFAULTS = {
  delayTicks: 18,
  beatEvery: 30,
  checkpointEvery: 10,
  checkpointsKept: 30,
  mostStepsPerAdvance: 8,
} as const;

// a watching page asks again no sooner than this, so a missed answer costs one more ask, not a flood
const NEED_EVERY_MS = 1000;
// the playing page answers one sender's asks no closer than this, so a page sending a flood of them costs it little
const NEED_ANSWER_GAP_MS = NEED_EVERY_MS / 2;
// a playing page starts a snapshot no sooner than this after its last, so every page asking for one shares it
const SNAPSHOT_EVERY_MS = 3000;
// one snapshot part goes out this often, so a late joiner's snapshot never bursts the room's one-shots
const SNAPSHOT_PART_MS = 100;
// room left in a one-shot for the tag, the session id and the numbers around a snapshot part's data
const SNAPSHOT_ENVELOPE_BYTES = 400;
// a watching page this far behind asks for a snapshot rather than replaying every tick between
const RESYNC_BEHIND_BEATS = 20;

export interface GameSession<State, Input> {
  readonly id: string;
  readonly owner: string;
  readonly mine: boolean;
  // null on a watching page still waiting for its first snapshot
  state(): State | null;
  // the playing page's input, applied at its next tick and sent to every other page; false anywhere else or once over
  input(input: Input): boolean;
  // plays on to where the session should stand now, on this page's own clock
  advance(now: number): void;
  inputs(): TimedInput<Input>[];
  // when this page last heard the playing page, in this page's ms; the playing page itself is always heard
  heardAt(now: number): number;
  lastInputAt(): number;
  counts(): { rollbacks: number; resyncs: number };
}

export interface GameSessions<State, Input> {
  // `fresh` when this page saw the run start, so it plays from the seed; otherwise it asks for a snapshot first
  open(id: string, seed: string, owner: string, fresh: boolean): GameSession<State, Input>;
  close(id: string): void;
  // stops the snapshot timer and the one-shot listener, and drops every session
  dispose(): void;
}

interface Running<State, Input> extends GameSession<State, Input> {
  hear(message: SessionMessage, now: number, from: string): void;
  nextPart(): SessionMessage | null;
}

interface Wiring<State, Input> {
  send(message: SessionMessage): void;
  options: Required<SessionOptions<State, Input>>;
}

function pacingOf<State, Input>(options: Required<SessionOptions<State, Input>>): TimelinePacing {
  return {
    checkpointEvery: options.checkpointEvery,
    checkpointsKept: options.checkpointsKept,
    beatEvery: options.beatEvery,
    beatsKept: Math.ceil((options.checkpointEvery * options.checkpointsKept) / options.beatEvery) + 2,
  };
}

// what fits of the inputs from `seq` on in one message
function inputsThatFit<Input>(session: string, seq: number, list: TimedInput<Input>[], tag: string): SessionMessage {
  const fitted: [number, unknown][] = [];
  for (const [tick, input] of list) {
    const next: SessionMessage = { kind: "inputs", session, seq, list: [...fitted, [tick, input]] };
    if (fitted.length > 0 && oneShotBytes({ ...packSessionMessage(next), tag }) > ONE_SHOT_BYTES) break;
    fitted.push([tick, input]);
  }
  return { kind: "inputs", session, seq, list: fitted };
}

function snapshotParts(session: string, id: number, checkpoint: Checkpoint): SessionMessage[] {
  const parts = splitForWire(JSON.stringify(checkpoint.saved), ONE_SHOT_BYTES - SNAPSHOT_ENVELOPE_BYTES);
  if (parts.length > MOST_SNAPSHOT_PARTS) {
    console.warn(TEXT.sessions.snapshotTooLarge(session, parts.length, MOST_SNAPSHOT_PARTS));
    return [];
  }
  return parts.map((data, part) => ({
    kind: "snapshot",
    session,
    id,
    part,
    parts: parts.length,
    tick: checkpoint.tick,
    applied: checkpoint.applied,
    data,
  }));
}

// The playing page: runs live on its own clock, sends each input and a beat, and answers what watching pages need.
function playing<State, Input>(
  id: string,
  owner: string,
  seed: string,
  { send, options }: Wiring<State, Input>,
): Running<State, Input> {
  const copy = timeline(options.game, options.game.newGame(seed), pacingOf(options));
  let startedAt = Date.now();
  let lastBeatAt = Number.NEGATIVE_INFINITY;
  let lastInputAt = startedAt;
  let snapshotId = 0;
  let snapshotAt = Number.NEGATIVE_INFINITY;
  let parts: SessionMessage[] = [];
  const askedAt = new Map<string, number>();
  return {
    id,
    owner,
    mine: true,
    state: copy.state,
    input(input) {
      // the page's own input goes through the reader every watching page and a score server use, so none refuses it
      const read = options.game.readInput(input);
      const entry = read === null ? null : copy.record(read);
      if (!entry) return false;
      lastInputAt = Date.now();
      send({ kind: "input", session: id, seq: entry.seq, tick: entry.tick, input: read });
      return true;
    },
    advance(now) {
      const state = copy.state()!;
      const tick = options.game.tick(state);
      const most = options.mostStepsPerAdvance;
      // a page too slow to keep up slows its game rather than jumping it
      if ((now - startedAt) / options.tickMs - tick > most) startedAt = now - (tick + most) * options.tickMs;
      copy.advanceTo(Math.floor((now - startedAt) / options.tickMs), most);
      if (now - lastBeatAt < options.beatEvery * options.tickMs) return;
      const latest = copy.latestHash();
      if (!latest) return;
      lastBeatAt = now;
      send({ kind: "beat", session: id, tick: latest.tick, applied: latest.applied, hash: latest.hash });
    },
    inputs: copy.timedInputs,
    heardAt: (now) => now,
    lastInputAt: () => lastInputAt,
    counts: () => ({ rollbacks: 0, resyncs: 0 }),
    hear(message, now, from) {
      if (message.kind !== "need" || now - (askedAt.get(from) ?? Number.NEGATIVE_INFINITY) < NEED_ANSWER_GAP_MS) return;
      askedAt.set(from, now);
      if (!message.full && message.known < copy.known()) {
        send(inputsThatFit(id, message.known, copy.inputsFrom(message.known), options.tag));
        return;
      }
      if (!message.full || parts.length > 0 || now - snapshotAt < SNAPSHOT_EVERY_MS) return;
      const checkpoint = copy.snapshot();
      if (!checkpoint) return;
      snapshotAt = now;
      parts = snapshotParts(id, ++snapshotId, checkpoint);
    },
    nextPart: () => parts.shift() ?? null,
  };
}

interface Reference {
  tick: number;
  at: number;
}

type WireInputs = readonly (readonly [tick: number, wire: unknown])[];

// A watching page: replays the run a little behind the player, rolls back for a late input and resyncs on a wrong hash.
function watching<State, Input>(
  id: string,
  owner: string,
  start: State | null,
  { send, options }: Wiring<State, Input>,
): Running<State, Input> {
  const copy: Timeline<State, Input> = timeline(options.game, start, pacingOf(options));
  const openedAt = Date.now();
  let reference: Reference | null = start ? { tick: 0, at: openedAt } : null;
  let heardAt = openedAt;
  let lastInputAt = openedAt;
  let lastNeedAt = Number.NEGATIVE_INFINITY;
  // a page in step ignores a snapshot another page asked for, which would only cost it a reload
  let wantsSnapshot = start === null;
  let beats: { tick: number; applied: number; hash: number }[] = [];
  let rollbacks = 0;
  let resyncs = 0;
  const chunks = collectChunks();

  const estimate = (now: number): number => (reference ? reference.tick + (now - reference.at) / options.tickMs : 0);
  // a heard tick well under the estimate means the player's page stalled and slowed its game, so the estimate goes back
  const heardTick = (tick: number, now: number, mayLagTicks: number): void => {
    const estimated = estimate(now);
    if (reference && tick <= estimated && tick >= estimated - mayLagTicks - options.delayTicks / 2) return;
    reference = { tick, at: now };
  };
  const ask = (full: boolean, now: number, reason?: string): void => {
    if (full) wantsSnapshot = true;
    if (now - lastNeedAt < NEED_EVERY_MS) return;
    lastNeedAt = now;
    if (reason) console.log(reason);
    send({ kind: "need", session: id, known: copy.known(), full: wantsSnapshot });
  };
  const take = (seq: number, wires: WireInputs, now: number): void => {
    const list: TimedInput<Input>[] = [];
    for (const [tick, wire] of wires) {
      const input = options.game.readInput(wire);
      if (input === null) break;
      list.push([tick, input]);
    }
    const received = copy.receive(seq, list);
    if (received === "rolled-back") rollbacks += 1;
    if (received === "too-late") ask(true, now, TEXT.sessions.tooLate(id));
  };
  const restore = (whole: string, tick: number, applied: number, now: number): void => {
    let saved: unknown;
    try {
      saved = JSON.parse(whole);
    } catch {
      saved = undefined;
    }
    if (!copy.restore({ tick, applied, saved })) {
      console.warn(TEXT.sessions.snapshotUnreadable(id));
      return;
    }
    resyncs += 1;
    beats = [];
    wantsSnapshot = false;
    reference = { tick, at: now };
  };
  // a beat is checked once this page has its own hash for that tick: fewer inputs means some are missing, a different hash a drift
  const checkBeats = (now: number): void => {
    beats = beats.filter((beat) => {
      const mine = copy.hashAt(beat.tick);
      if (!mine) return beat.tick > (copy.latestHash()?.tick ?? -1);
      if (mine.applied < beat.applied) ask(false, now);
      else if (mine.applied > beat.applied || mine.hash !== beat.hash) ask(true, now, TEXT.sessions.diverged(id, beat.tick));
      return false;
    });
  };
  return {
    id,
    owner,
    mine: false,
    state: copy.state,
    input: () => false,
    advance(now) {
      const state = copy.state();
      if (!state || !reference) {
        ask(true, now);
        return;
      }
      const target = Math.floor(estimate(now)) - options.delayTicks;
      const behind = target - options.game.tick(state);
      if (behind > RESYNC_BEHIND_BEATS * options.beatEvery) ask(true, now, TEXT.sessions.farBehind(id, behind));
      // a page left behind catches up a few times faster than the game runs
      const most = behind > options.mostStepsPerAdvance * 2 ? options.mostStepsPerAdvance * 4 : options.mostStepsPerAdvance;
      copy.advanceTo(target, most);
      checkBeats(now);
      if (beats.some((beat) => beat.applied > copy.known())) ask(false, now);
    },
    inputs: copy.timedInputs,
    heardAt: () => heardAt,
    lastInputAt: () => lastInputAt,
    counts: () => ({ rollbacks, resyncs }),
    hear(message, now) {
      if (message.kind === "need") return;
      heardAt = now;
      if (message.kind === "input") {
        lastInputAt = now;
        heardTick(message.tick, now, 0);
        take(message.seq, [[message.tick, message.input]], now);
      } else if (message.kind === "inputs") {
        take(message.seq, message.list, now);
      } else if (message.kind === "beat") {
        // a beat carries the newest hash, up to a beat's ticks behind the player's own
        heardTick(message.tick, now, options.beatEvery);
        beats = [...beats, { tick: message.tick, applied: message.applied, hash: message.hash }];
      } else if (wantsSnapshot) {
        const whole = chunks.add(message.id, message.part, message.parts, message.data);
        if (whole !== null) restore(whole, message.tick, message.applied, now);
      }
    },
    nextPart: () => null,
  };
}

// Deterministic sessions on one one-shot tag: the player's page plays live, every other page replays its inputs.
export function wireSessions<State, Input>(
  scene: BS.Scene,
  room: Pick<HostedRoom, "me">,
  sessionOptions: SessionOptions<State, Input>,
): GameSessions<State, Input> {
  const options = { ...SESSION_DEFAULTS, ...sessionOptions };
  const running = new Map<string, Running<State, Input>>();
  const send = (message: SessionMessage): void => {
    const packed = { ...packSessionMessage(message), tag: options.tag };
    const bytes = oneShotBytes(packed);
    if (bytes > ONE_SHOT_BYTES) {
      console.warn(TEXT.sessions.tooLarge(message.kind, bytes, ONE_SHOT_BYTES));
      return;
    }
    scene.OneShot(packed).catch((error: unknown) => console.warn(TEXT.sessions.sendMissed(errorCode(error))));
  };
  const wiring: Wiring<State, Input> = { send, options };
  const hear = (event: CustomEvent<BS.OneShotDetail>): void => {
    const fields = readTagged(event.detail.data, options.tag);
    const message = fields ? readSessionMessage(fields) : null;
    const session = message ? running.get(message.session) : undefined;
    const sender = senderOf(scene, event.detail.fromId);
    if (!message || !session || !sender) return;
    // only the player's own page speaks for the run; anyone in the room may ask it for what they missed
    if (message.kind !== "need" && sender.uid !== session.owner) return;
    session.hear(message, Date.now(), sender.uid);
  };
  scene.On("one-shot", hear);
  const partTimer = setInterval(() => {
    for (const session of running.values()) {
      const part = session.nextPart();
      if (part) send(part);
    }
  }, SNAPSHOT_PART_MS);
  return {
    open(id, seed, owner, fresh) {
      const existing = running.get(id);
      if (existing) return existing;
      const session =
        owner === room.me()
          ? playing(id, owner, seed, wiring)
          : watching(id, owner, fresh ? options.game.newGame(seed) : null, wiring);
      running.set(id, session);
      return session;
    },
    close(id) {
      running.delete(id);
    },
    dispose() {
      clearInterval(partTimer);
      scene.Off("one-shot", hear);
      running.clear();
    },
  };
}
