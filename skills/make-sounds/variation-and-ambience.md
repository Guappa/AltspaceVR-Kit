# Varied sounds and ambience

## Sound variation and pacing

Native AudioSources and graph timing own playback. `shuffleBag(items, below?)` (math) supplies choices for page
game decisions: every distinct item once per bag, with no adjacent repeat across bags when there is a choice.
An empty bag returns undefined; one item repeats. Inject a seeded integer draw below a bound for reproducible games.
`cueScheduler(cues, minimumGapSeconds, below?)` (features) combines this with cue ids, durations and cooldowns,
all supplied by the world. `next(nowSeconds)` admits one cue or returns null; a blocked choice stays pending
instead of skipping the bag. `finish(nowSeconds)` reports an actual early stop, starting the gap and cooldown there.
Cooldowns count from the end, not the start. `readyAt()` gives the next possible decision time; `reset()` clears the visit.
This is admission policy with an injected clock, not a playback timer or a queue of sounds that all fire later.

For autonomous scenery, implement the same bag and gap variables directly in a graph. For page-owned content,
the graph requests a decision on its timer, plays the returned clip natively and waits until the returned readyAt
before asking again. Use the same monotonic clock for all scheduler calls. Give a cue its full audible duration,
including tails; reset only after stopping active playback. When a shared event needs the same take, the host
chooses and shares its id using the existing event path, never each listener drawing separately.

## Ambience around areas or objects

Use native looping spatial AudioSources first. `pointsAlongPath(points, spacing, closed)` (math) supplies authoring
positions along a path, or a closed outline around an area or object. Spacing carries over corners and a closed
outline has no duplicate seam. `nearestOnPath(listener, points)` is the pure projection for authoring checks;
it returns null for an empty path. A prop's emitter points are children, so native transforms carry them with it.
For a long continuous sound, a graph may instead place one source at the nearest path point using the same
segment projection: clamp(dot(listener-start, end-start)/lengthSquared), treating a zero-length segment as its start.

*Needs an app test:* one shared ambience graph owns all channels that overlap. Store the emitter references,
base gains, correlation groups, area colliders, blend distances and fade rates as world configuration.
Use Get Local User State for live listener position, never page pose-update. See
[graph nodes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md) and
[AudioSource](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md).

1. Each frame in the graph, find distance from the listener to each area's Collider.ClosestPoint; inside is zero.
   Raw area weight is 1-SmoothStep(0, blendDistance, distance). For a global fallback area use
   max(0, 1-max(rawWeights)); divide all weights by their sum when that sum exceeds 1.
   Thus an overlap blends areas without making their combined level louder, and outside them the fallback takes over.
2. For each correlated group (copies of the same recording), evaluate each emitter's native attenuation curve at
   its listener distance. For a linear curve use Clamp01((maxDistance-distance)/(maxDistance-minDistance)).
   Ease areaWeight/pageLevel with MoveTowards using delta time and the world's rate, then compute
   heardWeight=baseGain*areaWeight*pageLevel*attenuation using those eased values.
   Normalizer=max(heardWeights)/sum(heardWeights), or zero when silent. Muted or inactive areas contribute zero.
   A single source gives 1; two equally audible copies give 0.5 each. Keep unrelated recordings in separate groups.
3. Native source volume is baseGain*normalizer*areaWeight*pageLevel. Do not multiply attenuation again: the native
   source applies it. Use the same eased areaWeight/pageLevel values used to calculate heardWeight.
   Keep a shared group's normalization common to its sources; never smooth those sources independently.
4. The page wires `wireAmbience(scene, [{ name, graph, gain }])` (features) and calls `set(name, gain, muted)`
   only when content/permissions/settings change. Each channel listens to `<graph>:level` as a number, parsed
   invariantly. `restore()` resends current effective gains after a graph reset; `dispose()` silences them.
   The graph receives levels, not listener positions. Build all configured channel listeners in the shared graph.
5. Check endpoints, corners, a moving prop, overlapping copies, leaving every area and a zero sum. Compare loudness
   at a junction with one source enabled, then all copies. Test on Quest with the world's voice budget.
