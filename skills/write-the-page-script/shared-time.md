# Things everyone sees at the same moment

## Shared time

- **Shared time:** the SDK's shared clock (the multiplayer overview's Shared time) is corrected to the server, but only
  scene components and graphs read it: a page has no shared clock, and its `Date.now()` can be seconds or minutes off
  another player's. So:
  - A loop every player sees in step (an ambient cycle, a flicker, a train) runs in the scene on **Sync Loop** or
    **Spline Clock Rider**, with nothing sent, never on a phase the page works out from `Date.now()`.
  - A one-off event (a door that shuts itself, a ride, a scare, a show) is a `SharedEventRecord` from
    `altspacevr-kit/math`: its start on the sender's clock with who sent it and when (`newSharedEvent`), written
    through `stampEachSend` so a retried write is restamped as it goes. Every page reads it with
    `onMyClock(record, arrival, me, Date.now())`, which moves a live arrival onto its own clock by the time since it
    was sent and takes its own echo and the snapshot read on joining as they stand.
    `runSharedEvent(timeline, { schedule, lateJoin, onCue })` in `altspacevr-kit/features` then plays it; a repeating
    event (`{ everySeconds, epoch }`) counts its runs from one stamped epoch, with nothing more stored.
  - The world chooses what a page arriving mid-event does (`lateJoin`): `"catch-up"` joins it in step (a ride, a
    door), `"wait-for-next"` sits it out until the next run (a scare, a round), `"from-start"` plays it from the top on
    its own, out of step (an intro). A finished one-off plays for nobody; a start a moment late plays in step for all.
  - Whoever timed an event keeps timing it while present and able to host (`timesSharedEvent(game, builds, record)` in
    `altspacevr-kit/net`, falling to the room's host when they leave or are left watch-only), so a player arriving
    never re-times one under way.
  - A request from another player is timed from when this page heard it, never from a time inside it.
  - *Needs an app test:* a graph reading `BS.SyncedClock.NowSeconds` and sending it with Send Page Message gives the
    page the shared clock; once a world proves it in the app, it takes over from the send stamps above.
  - The snapshot read on joining is on its sender's clock, so a joiner can be that skew off until the next live write;
    a host that sends joiners a snapshot one-shot closes it by passing the record through `onMyClock` as it sends.
  - The kit's optional report (`deviceClockReport`, checks/style-rules) names lines that share or schedule a device
    time.

## Ambient loops

- An ambient animation everyone should see at the same moment (a pet waking) needs no shared state: a Sync Loop in the
  scene restarts it every cycle on the shared clock (Shared time, above). Use
  `AlwaysAnimate` when its clock and animated properties must advance unseen; `CullCompletely` pauses evaluation off
  screen. A Legacy loop can instead restart with `SetActive` off and on at cycle boundaries, with Animation culling
  Always Animate. Toggling restarts a sound on the same object too, so keep continuous sound on a separate object.
