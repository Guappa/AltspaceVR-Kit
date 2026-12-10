// A show or a ride as cues at seconds after one shared start, so every page and a late joiner work out the same moment.
export interface TimelineCue<Name extends string = string> {
  name: Name;
  at: number;
}

export interface Timeline<Name extends string = string> {
  cues: readonly TimelineCue<Name>[];
  lastsSeconds: number;
}

export interface TimelineMoment<Name extends string = string> {
  elapsedSeconds: number;
  current: { cue: TimelineCue<Name>; secondsInto: number } | null;
  next: TimelineCue<Name> | null;
  over: boolean;
}

// how a start reached this page: a record carries the sender's clock and the lead it gave before the start
export interface TimelineStart {
  stampedAt: number;
  leadSeconds: number;
}

export function timelineMoment<Name extends string>(
  timeline: Timeline<Name>,
  startedAt: number,
  now: number,
): TimelineMoment<Name> {
  const elapsedSeconds = (now - startedAt) / 1000;
  let current: TimelineCue<Name> | null = null;
  let next: TimelineCue<Name> | null = null;
  for (const cue of timeline.cues) {
    if (cue.at <= elapsedSeconds) {
      if (!current || cue.at >= current.at) current = cue;
    } else if (!next || cue.at < next.at) next = cue;
  }
  const over = elapsedSeconds >= timeline.lastsSeconds;
  return {
    elapsedSeconds,
    current: current && !over ? { cue: current, secondsInto: elapsedSeconds - current.at } : null,
    next: over ? null : next,
    over,
  };
}

// every cue past `afterSeconds` and up to `upToSeconds`, in order, for a page catching up after a late timer
export function cuesBetween<Name extends string>(
  timeline: Timeline<Name>,
  afterSeconds: number,
  upToSeconds: number,
): TimelineCue<Name>[] {
  return timeline.cues
    .filter((cue) => cue.at > afterSeconds && cue.at <= upToSeconds)
    .sort((first, second) => first.at - second.at);
}

// a start heard live was stamped moments ago by a clock that may be off this one's, so it counts from now; one read on joining is all there is
export function timelineStartedAt(start: TimelineStart, heardLive: boolean, now: number): number {
  return (heardLive ? now : start.stampedAt) + start.leadSeconds * 1000;
}
