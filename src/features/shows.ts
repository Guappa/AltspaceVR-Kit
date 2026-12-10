import { cuesBetween, type Timeline, type TimelineCue, timelineMoment } from "../math/timeline.ts";
import { TEXT } from "../text.ts";

export interface ShowOptions<Name extends string> {
  startedAt: number;
  // seconds into the cue, so a late joiner's Animator or clip lands on the frame everyone else sees
  onCue: (cue: TimelineCue<Name>, secondsInto: number) => void;
  onEnd?: () => void;
  clock?: () => number;
}

export interface Show {
  stop(): void;
}

// setTimeout fires at once for anything past a signed 32-bit count of milliseconds, so a longer wait is taken in steps
const LONGEST_TIMER_MS = 2 ** 31 - 1;

// Plays a timeline from its shared start: a page joining mid-show gets the cues it lands in, then every later one on time.
export function runShow<Name extends string>(timeline: Timeline<Name>, options: ShowOptions<Name>): Show {
  const { startedAt, onCue, onEnd, clock = Date.now } = options;
  if (!Number.isFinite(startedAt)) throw new RangeError(TEXT.shows.badStart(startedAt));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const finish = (): void => {
    stopped = true;
    onEnd?.();
  };
  // each wait is worked out afresh from the clock, so a late timer never pushes the cues after it later
  const scheduleFrom = (heardUpTo: number): void => {
    const moment = timelineMoment(timeline, startedAt, clock());
    for (const cue of cuesBetween(timeline, heardUpTo, Math.min(moment.elapsedSeconds, timeline.lastsSeconds))) {
      if (stopped) return;
      onCue(cue, moment.elapsedSeconds - cue.at);
    }
    if (stopped) return;
    if (moment.over) {
      finish();
      return;
    }
    const nextAt = moment.next?.at ?? timeline.lastsSeconds;
    const waitMs = Math.min(LONGEST_TIMER_MS, Math.max(0, (nextAt - moment.elapsedSeconds) * 1000));
    timer = setTimeout(() => scheduleFrom(moment.elapsedSeconds), waitMs);
  };
  const joined = timelineMoment(timeline, startedAt, clock());
  if (joined.over) finish();
  else {
    // several cues can share one moment (lights and sound together), and a late joiner needs them all
    const landedAt = joined.current?.cue.at;
    for (const cue of timeline.cues.filter((candidate) => candidate.at === landedAt)) {
      if (stopped) break;
      onCue(cue, joined.elapsedSeconds - cue.at);
    }
    if (!stopped) scheduleFrom(joined.elapsedSeconds);
  }
  return {
    stop(): void {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
