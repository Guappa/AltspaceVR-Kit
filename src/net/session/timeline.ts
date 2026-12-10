import type { DeterministicGame, TimedInput } from "./game.ts";

export interface TimelinePacing {
  checkpointEvery: number;
  checkpointsKept: number;
  beatEvery: number;
  beatsKept: number;
}

// a saved state at a tick, before that tick's inputs, with how many inputs it had folded in
export interface Checkpoint {
  tick: number;
  applied: number;
  saved: unknown;
}

interface HashRecord {
  tick: number;
  hash: number;
  applied: number;
}

// kept for its tick, already known, out of order, replayed into the past, or too old to replay without a snapshot
type Received = "stored" | "duplicate" | "refused" | "rolled-back" | "too-late";

export interface Timeline<State, Input> {
  // null on a page still waiting for its first snapshot
  state(): State | null;
  applied(): number;
  // the first input number this page doesn't have, counting on from what it has without a gap
  known(): number;
  // the playing page's own input, folded in at the state's tick before it steps on
  record(input: Input): { seq: number; tick: number } | null;
  receive(seq: number, tick: number, input: Input): Received;
  advanceTo(tick: number, mostSteps: number): number;
  hashAt(tick: number): HashRecord | undefined;
  latestHash(): HashRecord | undefined;
  snapshot(): Checkpoint | null;
  restore(checkpoint: Checkpoint): boolean;
  inputsFrom(seq: number): TimedInput<Input>[];
  timedInputs(): TimedInput<Input>[];
}

// One copy of a run: inputs by number, checkpoints to go back to, and the hash at every beat tick.
export function timeline<State, Input>(
  game: DeterministicGame<State, Input>,
  start: State | null,
  pacing: TimelinePacing,
): Timeline<State, Input> {
  let state = start;
  let applied = 0;
  let base = 0;
  const inputs = new Map<number, { tick: number; input: Input }>();
  let checkpoints: Checkpoint[] = [];
  const hashes = new Map<number, HashRecord>();

  // a state at a tick is taken before that tick's inputs, on every page alike, so checkpoints and hashes compare
  const prepare = (current: State): void => {
    const tick = game.tick(current);
    if (tick % pacing.checkpointEvery === 0) {
      checkpoints = [...checkpoints.filter((kept) => kept.tick !== tick), { tick, applied, saved: game.save(current) }];
      checkpoints = checkpoints.slice(-pacing.checkpointsKept);
    }
    if (tick % pacing.beatEvery === 0) {
      hashes.delete(tick);
      hashes.set(tick, { tick, hash: game.hash(current), applied });
      for (const old of hashes.keys()) {
        if (hashes.size <= pacing.beatsKept) break;
        hashes.delete(old);
      }
    }
    for (let next = inputs.get(applied); next && next.tick === tick; next = inputs.get(applied)) {
      game.applyInput(current, next.input);
      applied += 1;
    }
  };

  const advanceTo = (target: number, mostSteps: number): number => {
    if (!state) return 0;
    let steps = 0;
    while (game.tick(state) < target && steps < mostSteps && !game.over(state)) {
      prepare(state);
      game.step(state);
      steps += 1;
    }
    return steps;
  };

  const rollBack = (toTick: number): boolean => {
    if (!state) return false;
    const resumeAt = game.tick(state);
    const checkpoint = checkpoints.filter((kept) => kept.tick <= toTick).at(-1);
    const loaded = checkpoint ? game.load(checkpoint.saved) : null;
    if (!checkpoint || !loaded) return false;
    state = loaded;
    applied = checkpoint.applied;
    checkpoints = checkpoints.filter((kept) => kept.tick <= checkpoint.tick);
    for (const tick of [...hashes.keys()]) if (tick > checkpoint.tick) hashes.delete(tick);
    advanceTo(resumeAt, Number.POSITIVE_INFINITY);
    return true;
  };

  // inputs are numbered in the order they were played, so their ticks never run backward
  const fitsBetweenNeighbours = (seq: number, tick: number): boolean =>
    (inputs.get(seq - 1)?.tick ?? 0) <= tick && tick <= (inputs.get(seq + 1)?.tick ?? Number.POSITIVE_INFINITY);

  const known = (): number => {
    let seq = applied;
    while (inputs.has(seq)) seq += 1;
    return seq;
  };

  const listFrom = (seq: number): TimedInput<Input>[] => {
    const list: TimedInput<Input>[] = [];
    for (let next = inputs.get(seq); next; next = inputs.get(seq + list.length)) list.push([next.tick, next.input]);
    return list;
  };

  return {
    state: () => state,
    applied: () => applied,
    known,
    record(input) {
      if (!state || game.over(state)) return null;
      const entry = { seq: known(), tick: game.tick(state) };
      inputs.set(entry.seq, { tick: entry.tick, input });
      return entry;
    },
    receive(seq, tick, input) {
      if (seq < applied || seq < base || inputs.has(seq)) return "duplicate";
      if (!fitsBetweenNeighbours(seq, tick)) return "refused";
      inputs.set(seq, { tick, input });
      const next = inputs.get(applied);
      if (!state || !next || next.tick >= game.tick(state)) return "stored";
      return rollBack(next.tick) ? "rolled-back" : "too-late";
    },
    advanceTo,
    hashAt: (tick) => hashes.get(tick),
    latestHash: () => [...hashes.values()].at(-1),
    snapshot: () => (state ? { tick: game.tick(state), applied, saved: game.save(state) } : null),
    restore(checkpoint) {
      const loaded = game.load(checkpoint.saved);
      if (!loaded || game.tick(loaded) !== checkpoint.tick) return false;
      state = loaded;
      applied = checkpoint.applied;
      base = applied;
      for (const seq of [...inputs.keys()]) if (seq < base) inputs.delete(seq);
      checkpoints = [checkpoint];
      hashes.clear();
      return true;
    },
    inputsFrom: listFrom,
    timedInputs: () => listFrom(base),
  };
}
