import { type LateJoin, runStartAt, type SharedSchedule, sharedEventPlan } from "../math/sharedEvents.ts";
import type { Timeline, TimelineCue } from "../math/timeline.ts";
import { runShow, type Show } from "./shows.ts";

export interface SharedEventOptions<Name extends string> {
  // on this page's clock: a record's start read through onMyClock, or a repeat's epoch read the same way
  schedule: SharedSchedule;
  lateJoin: LateJoin;
  onCue: (cue: TimelineCue<Name>, secondsInto: number) => void;
  // after each run; a repeating event then waits for its next
  onEnd?: () => void;
  clock?: () => number;
}

// Plays a shared event from its schedule, a page arriving mid-run doing as `lateJoin` says, and a repeating one run after run.
export function runSharedEvent<Name extends string>(timeline: Timeline<Name>, options: SharedEventOptions<Name>): Show {
  const { schedule, lateJoin, onCue, onEnd, clock = Date.now } = options;
  let show: Show | null = null;
  let stopped = false;
  const play = (startedAt: number): void => {
    const run = runShow(timeline, {
      startedAt,
      onCue: (cue, secondsInto) => {
        if (!stopped) onCue(cue, secondsInto);
      },
      clock,
      onEnd: () => {
        if (stopped) return;
        onEnd?.();
        if ("startsAt" in schedule) return;
        // a run played from the top on its own ends inside the next one, so it waits for the run after rather than replay that one's tail
        const playedFromTop = runStartAt(schedule, startedAt) !== startedAt;
        const next = playedFromTop
          ? sharedEventPlan(timeline.lastsSeconds, schedule, clock(), "wait-for-next", Number.MIN_VALUE)
          : sharedEventPlan(timeline.lastsSeconds, schedule, clock(), "catch-up");
        if (next) play(next.startedAt);
      },
    });
    // a run's first cue fires before runShow returns, and may stop the event
    if (stopped) run.stop();
    else show = run;
  };
  const plan = sharedEventPlan(timeline.lastsSeconds, schedule, clock(), lateJoin);
  if (plan) play(plan.startedAt);
  return {
    stop(): void {
      stopped = true;
      show?.stop();
    },
  };
}
