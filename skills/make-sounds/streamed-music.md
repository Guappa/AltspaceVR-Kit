# Streamed music and playlists

## The page's player

Use the native [Audio Stream](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md#audio-stream)
alone for a fixed URL, live station or hosted M3U/HLS playlist. It already decodes, buffers and advances those playlists.
Use `musicPlayer` (features) only for page-owned track lists, selecting tracks from game/content decisions,
shuffle order, transport controls or crossfades between independent streams. It does not decode audio.

- Place one or two Audio Streams and their channel sources in Unity. Bind each with
  `audioStreamDeck(scene, holder, { graph })` (sdk), after unity-loaded. A stream cannot be created by the page;
  its lifecycle and status calls are documented on the audio page. Keep the stream and graph holders active.
- Give `musicPlayer([deck]` or `[first, second], options)` the world's tracks (unique id, absolute HTTP(S) url,
  optional seconds), order (in-order or shuffled), fadeSeconds, loadTimeoutMs and volume. Call `play()`,
  `pause()`, `choose(id)`, `next()`, `previous()`, `volume(value)` from the world's controls; call
  `update(performance.now())` on a modest status-poll interval chosen by the world and after a press.
  The player serializes updates; it sends no per-frame volume writes.
- With two decks, a known track length starts the next stream near the end; the outgoing deck remains audible
  until the incoming stream reports Playing. With unknown lengths it advances at the native Stopped state.
  Supplied lengths are estimates when a stream stalls; test the transition on a slow connection.
  One deck fades to silence, changes the URL and fades back in. These are local playlists, not synchronized radio.
- The native stream has Play and Stop, with no pause/seek. Pause fades out and stops; Play restarts the selected
  track. A player that needs true seek/pause uses a native media component supporting it, not a fictional stream API.
- The failure callback receives actionable text; load timeout, decoder failure and bridge rejection are tested.
  A track that fails is skipped, and the player stops only once every track has failed with none playing in between;
  Play retries. Dispose the player when leaving, and stop the
  world's polling timer. It disposes its decks, listeners and pending envelope acknowledgements.

## Native deck envelope

*Needs an app test:* build one shared Script Graph asset for the deck envelope, with per-instance source references
and Return IDs. Use [graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
and the [allowed member nodes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation).
The graph, not the page, executes the ramp:

1. Object variables: Sources (the deck's AudioSources), Gain=0, Volume=1, From=0, Target=0, Start=0,
   Seconds=0, Serial=0, Pending=false. On Start writes every source volume to zero.
2. On BS Callback for `<graph>:fade`: strip JSON quotes, split on `|`, parse Serial, Target and Seconds
   with String To Float Invariant Culture. Capture From=Gain and Start=Time.unscaledTime; set Pending=true.
   The payload is `serial|gain|seconds`, including a zero-duration reset before loading.
3. On Update, while Pending, set progress to 1 if Seconds is zero, otherwise Clamp01((unscaledTime-Start)/Seconds).
   Set Gain=Mathf.Lerp(From, Target, progress). Write each AudioSource.volume=Gain*Volume.
   At progress=1 clear Pending and Send Page Message `<graph>:faded:<serial>` to the stream holder with its BS Object Id.
   Convert Serial to invariant whole-number text. Each command acknowledges once, including zero duration.
4. On BS Callback `<graph>:volume`, parse its numeric JSON text, clamp to 0..1 and set Volume, then apply Gain*Volume
   to all sources without restarting the ramp. The world may apply a perceptual curve before calling volume.
5. Test a fade reversal, two decks crossfading, missing completion messages, a stopped graph, and disposal mid-fade.
   The page times out missing acknowledgements instead of assuming a bridge send means the fade finished.
