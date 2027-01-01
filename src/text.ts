export const TEXT = {
  music: {
    unavailable: "Music: this app has no audio stream bridge. Update the app and rejoin to enable the world's music controls.",
    missing: (name: string): string =>
      `Music: "${name}" has no Audio Stream component. Add the stream and its envelope graph in Unity, keep the holder active at load, and upload the scene.`,
    disposed: "Music: this deck has been disposed and cannot play again. Bind a new deck when rebuilding the player's controls.",
    noEnvelope: (graph: string): string =>
      `Music: "${graph}" did not confirm its fade. Check its Return ID, completion message and active graph holder, then rejoin.`,
    badSetup:
      "Music: supply a non-empty playlist with unique ids, HTTP(S) URLs and positive durations where known; use non-negative fade seconds and a positive load timeout. Check the world's music configuration.",
    loadingTimedOut: "the stream did not start before the load timeout",
    exhausted:
      "Music stopped because every attempted track failed. Check the uploaded audio URLs and supported formats, then press Play to retry.",
    failed: (track: string, reason: string): string =>
      `Music could not play "${track}" (${reason}). Check the connection, uploaded URL and audio format; press Play to retry.`,
  },
  pageControls: {
    badRange:
      "Page slider: the minimum must be below the maximum and the step must be positive, all finite numbers. Check the world's slider range.",
  },
  soundGroups: {
    feature: "Sound groups",
    badGroups:
      "Sound groups: provide at least one group, each with a unique non-empty name. Use the same names in the world's controls and sound bindings.",
  },
  audioCues: {
    badSetup:
      "Sound cues: ids must be unique, durations positive, and gaps and cooldowns non-negative finite seconds. Check the world's cue table before scheduling sounds.",
  },
  ambience: {
    badChannels:
      "Ambience: channels need unique names, graph names and gains from 0 to 1. Check the world's channel table and graph Return IDs.",
    badChannel: (name: string): string =>
      `Ambience: "${name}" is unknown or its gain is outside 0 to 1. Use a configured channel and a finite gain in that range.`,
  },
  localSession: {
    cancelled: (purpose: string): string =>
      `${purpose} stopped while multiplayer was joining. Rejoin the room to start it again.`,
    timeout: (purpose: string): string =>
      `${purpose} could not find a joined multiplayer identity before the wait ended. Check the connection and rejoin the room.`,
  },
  pageScreens: {
    noTransform: "the screen has no Transform bridge handle",
    unavailable: (name: string, reason: string): string =>
      `Screen ${name} cannot map clicks (${reason}). Check its BS Object Id and update the app, then rejoin.`,
  },
  scene: {
    missingObject: (name: string, purpose: string): string => `Scene: no "${name}" object in the scene (${purpose}).`,
    missingObjects: (missing: number, total: number, first: string, purpose: string): string =>
      `Scene: ${missing} of ${total} objects missing, the first is "${first}" (${purpose}).`,
    otherBuild: (stampName: string): string =>
      `Scene: this page was built for the scene that carries "${stampName}", and the loaded one doesn't (the app keeps a built scene cached for a few minutes after an upload, or the scene generator didn't run before the build). Rejoin in a few minutes; if it stays, stamp the scene with the world's generator, rebuild the page and upload both.`,
  },
  sceneExport: {
    otherFormat: (found: number, expected: number): string =>
      `Scene export: the page's sceneExport module is format ${found} and this kit reads format ${expected}, so its objects can't be trusted. Rerun the export from the kit's Unity tools at the same tag the page pins (Tools > AltspaceVR-Kit > Export scene objects to the page) and rebuild the page.`,
    unknownKind: (name: string, kind: string): string =>
      `Scene export: "${name}" has kind "${kind}", which the page can't bind. Fix the marker's kind in Unity and rerun the export rather than editing the generated file.`,
    badPose: (name: string): string =>
      `Scene export: "${name}" carries a position or rotation that isn't a finite number, so the file was edited by hand or written by another tool. Rerun the export from Unity.`,
    unsorted:
      "Scene export: the objects aren't sorted by name, so the file wasn't written by the kit's export and its diffs won't read cleanly. Rerun the export from Unity rather than editing the file.",
    sharedName: (name: string): string =>
      `Scene export: two objects are named "${name}", so one(name) can't tell them apart. Give one marker its own name in Unity and rerun the export.`,
    sharedPath: (path: string): string =>
      `Scene export: two entries point at "${path}", so the page would bind both names to one object. Rerun the export from Unity, which refuses that.`,
    notExported: (name: string): string =>
      `Scene export: the page asks for "${name}", which the export doesn't hold (renamed or unmarked in Unity since). Mark the object again or change the page's name, then rerun the export.`,
    missingObject: (name: string, path: string): string =>
      `Scene export: "${name}" is exported at "${path}", and the loaded scene has no object there carrying a BS Object Id. The scene changed after the export, or the object is switched off at load: rerun the export from Unity, rebuild the page and upload both.`,
    waitingForObjects: (seconds: number): string =>
      `Scene export: the app reports the scene loaded before every exported object reached the page, so the page looks again until they all arrive, for up to ${seconds} s, and names any still missing after that.`,
    missingAtRuntime: (missing: number, total: number, firstPath: string, sceneFile: string): string =>
      `Scene export: ${missing} of ${total} exported objects aren't in the loaded scene, the first at "${firstPath}" (exported from ${sceneFile}). The page waited for them to arrive and they never did: the scene changed since the export, or the app still has the previous upload cached. Rerun the export, rebuild and upload both, and rejoin in a few minutes.`,
    ambiguousObject: (name: string, path: string): string =>
      `Scene export: "${name}" is exported at "${path}", and more than one object in the loaded scene sits at that path carrying a BS Object Id, so the page won't guess which is meant. The scene changed after the export, which refuses a shared path: rename one in Unity, rerun the export, rebuild the page and upload both.`,
    ambiguousAtRuntime: (ambiguous: number, total: number, firstPath: string, sceneFile: string): string =>
      `Scene export: ${ambiguous} of ${total} exported objects share their path with another object in the loaded scene, the first at "${firstPath}" (exported from ${sceneFile}), so the page binds none of them. The scene changed since the export, or the app still has the previous upload cached: rerun the export, which names the clash, rebuild and upload both, and rejoin in a few minutes.`,
  },
  placement: {
    moveFailed: (name: string, reason: string): string =>
      `Object ${name}: the app wouldn't move it (${reason}), so it stays where it was until the next move. Check it carries a BS Object Id and isn't removed from the scene, then rejoin.`,
  },
  shows: {
    badStart: (startedAt: number): string =>
      `Show: its start (${startedAt}) isn't a time in milliseconds, so there is no moment to play from. Pass timelineStartedAt's result, built from a record whose stampedAt is Date.now() and whose leadSeconds is a number.`,
  },
  checks: {
    bundleMissing: (bundlePath: string): string =>
      `Build stamp (optional report): no page bundle at ${bundlePath}, so its build stamp wasn't checked. Build the page (npm run build in page/) or pass the path of the script.js the Builder uploads.`,
    bundleUnstamped: (name: string, firstLine: string): string =>
      `Build stamp (optional report): ${name} starts with "${firstLine.slice(0, 60)}" rather than the kit's build banner, so a copy of this page a player still runs from cache can't tell it is stale: it keeps hosting beside the new upload and takes requests meant for it, and watchForUpdates never asks its players to rejoin. Have the world's build script write buildBanner(stamp) as the bundle's first line, with a new id and builtAt each build (docs/page-package.md, Each build knows itself), then build again.`,
    bundleStampUnreadable: (name: string, firstLine: string): string =>
      `Build stamp (optional report): ${name} starts with a build banner whose stamp doesn't read ("${firstLine.slice(0, 80)}"), so pages treat it as unstamped and a stale cached copy can keep hosting. A stamp needs an id of 1 to 64 characters, builtAt as a number and compatibility as a whole number: write it with buildBanner(stamp) and build again.`,
    kitFeatureReimplemented: (lines: readonly string[]): string =>
      `Kit features (optional suggestion): ${lines.length} line(s) do by hand what a kit feature already does (an owner check beside SetActive, a one-shot request loop that writes shared state). The feature also handles what a hand-written version usually misses: a room not yet known, a private instance's creator, a host that changes, lost or repeated presses. Tell the creator the kit has one, what it adds over the app's own and how it is wired (the skill named on the line says), and let them choose. A line that stays as it is takes a "kit-feature-exception: <why>" comment.\n${lines.map((line) => `  ${line}`).join("\n")}`,
    deviceClockTiming: (lines: readonly string[]): string =>
      `Shared clock (optional report): ${lines.length} line(s) share or schedule a time read off this device's clock (Date.now, performance.now, new Date), which can be seconds or minutes off another player's, so players fall out of step or skip the event. Pages have no shared clock: time a one-off event with the kit's shared-event record (newSharedEvent, onMyClock, runSharedEvent; write-the-page-script, Shared time), and run a loop every player sees in the scene on Sync Loop or Spline Clock Rider. A line that is right as it is takes a "shared-clock-exception: <why>" comment.\n${lines.map((line) => `  ${line}`).join("\n")}`,
  },
  store: {
    joining: "Reading the room's shared values",
    retrying: (feature: string, path: string): string =>
      `${feature}: the server is limiting writes to "${path}" (rate_limited); the latest value waits and retries while this page may still write it. Give the connection a moment to catch up.`,
    readFailed: (feature: string, path: string, reason: string): string =>
      `${feature}: could not read "${path}" (${reason}); it starts empty.`,
    writeFailed: (feature: string, path: string, reason: string): string =>
      `${feature}: the app refused to share "${path}" (${reason}), so the change is dropped for everyone; the SDK's space-state Errors list what the code means.`,
    writeLocal: (feature: string, path: string): string =>
      `${feature}: no shared state here (Play mode without local multiplayer), so "${path}" changes on this client only.`,
    unavailable: (reason: string, keptLocally: string): string =>
      `Shared state unavailable (${reason}), so ${keptLocally} stay on this client.`,
    keyRefused: (feature: string, path: string, problem: string): string =>
      `${feature}: "${path}" is not a key the app accepts (${problem}), so this write is dropped here and on every page, and further writes to it are dropped without another line. Build the part from keyPart(text), which turns text too long for a part into the same short hash on every page, and keep the original in the value.`,
  },
  sharedProgress: {
    unusable: (feature: string, path: string, round: number, value: number): string =>
      `${feature}: "${path}" can't take ${value} in round ${round}, so nothing changed. The value must be a finite number: look for a division by zero or a missing number where it is worked out. A round past ${Number.MAX_SAFE_INTEGER} means a page wrote a false round, and only a fresh room clears that.`,
  },
  stateKeys: {
    emptyPart: "a dotted part is empty, from a doubled or trailing dot or an empty name",
    prototypePart: (part: string): string =>
      `the part "${part}" names a JavaScript object's prototype, which every page would read back as part of every object; pass a player-chosen name through keyPart`,
    partTooLong: (part: string, limit: number): string =>
      `the part "${part}" has ${part.length} characters, over the ${limit} a part may hold`,
    encodedPartTooLong: (part: string, bytes: number, limit: number): string =>
      `the part "${part}" holds characters the app encodes and takes ${bytes} UTF-8 bytes, over the ${limit} such a part may hold`,
    tooManyParts: (count: number, limit: number): string => `the key has ${count} dotted parts, over the ${limit} a key may hold`,
    unpairedSurrogate: (part: string): string =>
      `the part "${part}" holds half of a UTF-16 surrogate pair, which the app cannot encode apart from any other half`,
    keyTooLong: (length: number, limit: number): string =>
      `the key takes ${length} characters as the app sends it (a part with characters outside A-Z a-z 0-9 _ - @ goes as ':' and the base64url of its UTF-8, a third longer), over the ${limit} a whole key may hold`,
  },
  savedChoices: {
    resetNotCount: (key: string, field: string, value: unknown): string =>
      `savedChoices "${key}": resetAt.${field} is ${String(value)}, not a whole count. resetAt names the settings version at which saved choices of a field reset, so give it a whole number, one above the highest version used so far (2 for the first reset).`,
  },
  requests: {
    choosingHost: "Requests: the room is still choosing who runs the game; this press goes to them once they're chosen.",
    ownershipSlow: (seconds: number): string =>
      `Requests: the app hasn't said within ${seconds} s whether this page owns the world (its room info and role token are slow or failing), so this page's own owner-only presses, while it hosts, are served as a non-owner's and refused. Rejoin the world if the owner's controls should work here.`,
    hostUnreachable: (reason: string): string => `Requests: could not reach the host (${reason}); press again in a moment.`,
    resent: (seconds: number): string =>
      `Requests: what a press asked for hasn't appeared within ${seconds} s (a lost message or a slow host), so it goes to the host again.`,
    tooMany: (name: string, uid: string, perSecond: number): string =>
      `Requests: ${name} (${uid}) is sending more than ${perSecond} presses a second, faster than the world's own pages pace them; the host drops the extra ones and logs this once until they go quiet.`,
    watchOnly:
      "Requests: this page only watches, as the world was updated to a build it can't play along with; rejoin the world to play.",
  },
  pools: {
    effectFailed: (name: string, reason: string): string =>
      `Effect ${name}: the app wouldn't switch it on or off (${reason}), so this burst may not show, or may stay on until the pool comes round to it again. Check it carries a BS Object Id and is switched on in the scene at load.`,
    soundFailed: (name: string, reason: string): string =>
      `Sound ${name}: the app wouldn't move the pooled source (${reason}), so this sound wasn't played. Check the source carries a BS Object Id, and the page's capabilities line for missing placement or sound members.`,
  },
  comfort: {
    label: "Comfort settings",
    watcherFailed: (reason: string): string =>
      `Comfort settings: one part of the world threw while taking a player's new choices (${reason}), so that part may still follow the old ones; the rest were told. Look for the watch callback that throws in the page's own code.`,
  },
  presence: {
    callbackTaken: (callback: string): string =>
      `Zone reports: the callback "${callback}" is already reserved by another script. Choose a different callback name in the page and its graph.`,
    recheckFailed: (name: string, reason: string): string =>
      `Zone ${name}: the app wouldn't switch it off and on to find a player already standing in it (${reason}), so one standing there counts only once they step out and back in. Check the zone's BS Object Id, then rejoin.`,
  },
  roles: {
    // the app's own words when SDK Play mode refuses a role token, which the page reads to tell Play mode apart
    appPlayModeWords: "not available in this build",
    noToken: (reason: string): string =>
      `Role: the app gave this page no role token (${reason}; a guest, SDK Play mode or a space still loading gets none), so this player isn't taken as the world's owner here. The owner's controls show in the published world, signed in to SideQuest.`,
  },
  scores: {
    playMode:
      "Scores: SDK Play mode gives the page no role token, so runs and saves aren't sent to the world's server here; the game plays on. Publish the world to try them.",
    noToken: (reason: string): string =>
      `Scores: the app gave this page no role token (${reason}; a guest or a space still loading gets none), so the world's server can't tell who this player is and keeps nothing for them. Sign in to SideQuest, or try again once the space has loaded.`,
    unreachable: (url: string, reason: string): string =>
      `Scores: could not reach the world's server at ${url} (${reason}; no connection, the server asleep or down, or its allowed address not this world's). Try again in a moment; if it stays, check the server is running and its WORLD_ORIGIN.`,
    noAnswerWithin: (seconds: number): string => `no answer within ${seconds} s`,
    refused: (code: string, detail: string, reason: string | null): string =>
      `Scores: the world's server turned the request down (${code}): ${detail}${reason ? ` Reason: ${reason}.` : ""}`,
    serverError: (status: number): string =>
      `Scores: the world's server answered HTTP ${status} without saying why (a crash or a proxy in front of it). Try again in a moment; if it stays, read the server's log.`,
    unreadableAnswer: (path: string): string =>
      `Scores: the world's server answered ${path} in a shape this page can't read (a server and page from different kit versions). Deploy the server from the kit tag the page pins.`,
    unreadableSave: (slot: string): string =>
      `Scores: the save in "${slot}" is no longer valid JSON, so it loads as empty; the next save replaces it.`,
    unsavable: (slot: string): string =>
      `Scores: the data for save slot "${slot}" has no JSON form (undefined, a function or a symbol), so nothing is sent; save an object, array, string, number or boolean.`,
    savingCrashed: (reason: string): string =>
      `Scores: a save failed on an error in the page (${reason}); later saves still go up. The error follows this line.`,
    saveFailed: "Your progress wasn't saved just now. It goes up again with the next save, so keep playing.",
    saveBeforeLoad:
      "Your saved progress hasn't loaded yet, so nothing is saved over it. If this stays, rejoin the world to try loading it again.",
    saveBehind:
      "There is newer saved progress than this, from another device or tab or put back by the world's owner, so this isn't saved. Rejoin to carry on from the newer one.",
    saveOffInPlayMode: "Saving is off in Play mode; publish the world to keep progress.",
    saveRefused: "The world didn't accept that progress, so your last save stands. Rejoin to carry on from it.",
  },
  room: {
    hostRuns: (who: string, uid: string): string => `Host: ${who} (${uid}) runs the game`,
    thisPlayer: "this player",
    hostSilent: (name: string, seconds: number): string =>
      `Host: nothing heard from ${name} for ${seconds} s (a stalled page or a headset taken off); this player takes over running the game.`,
    leftBehind: (name: string, uid: string): string =>
      `Room: nobody here is running the game ${name} (${uid}) last ran, and it has gone quiet (a crash or a closed app leaves it behind), so this player starts a fresh game.`,
    neverRun: "Room: nobody else is here and no host has stamped this room yet, so this player starts a fresh game.",
    resetLeftToNewer:
      "Room: this page can't follow the room's build, so it leaves the game as it stands for a page that can rather than starting a fresh one.",
    claimLost: (name: string, uid: string): string =>
      `Host: ${name} (${uid}) ran the game too (a split connection healing, or a stall long enough to be taken over from) and holds the last claim, so this player hands over and follows their game.`,
    splitEnded: (name: string, uid: string): string =>
      `Host: this player and ${name} (${uid}) have both been running the game (a connection that hung long enough to be taken over from), so this player stops and follows theirs. What this page's game did meanwhile may be lost.`,
    noHost: "no host",
    objectUnowned: (name: string, seconds: number): string =>
      `Host: nothing heard from ${name} for ${seconds} s (a stalled page or a headset taken off), so this player asks for the host object.`,
    claimRefused: (name: string, uid: string | null): string =>
      `Host: a claim naming ${name} (${uid}) was refused while this player runs the game; a cheat or a broken page is the likely cause. This player writes its own uid back; rejoin if the page keeps claiming.`,
    handoverMissed: (reason: string): string =>
      `Host: could not send the handover (${reason}; a lost connection or a closing page). The current host keeps running; rejoin if the room stops responding.`,
    newerBuildHosts: (name: string, uid: string): string =>
      `Host: ${name} (${uid}) is on a newer build of this world and has caught up with the game, so they run it and this player follows.`,
  },
  updates: {
    kitCredit: (version: string, link: string): string => `/*! Built with AltspaceVR-Kit v${version} - ${link} */`,
    sdkLine: (sdkPackage: string, version: string): string => `/*! Built against ${sdkPackage} ${version} */`,
    compatible: (buildId: string): string =>
      `Update: this world was updated (build ${buildId}) and the room can carry on with it, so this page plays on. A page never reloads itself, as the app would reload the whole space; rejoin the world to pick the update up.`,
    incompatible: (buildId: string): string =>
      `Update: this world was updated (build ${buildId}) in a way this page's build can't follow (shared state or rules changed), so it only watches. Rejoin the world to keep playing.`,
    noBanner: (url: string): string =>
      `Update check: the first line of ${url} carries no build stamp, so this page can't tell when the world is updated. Build the world with a build script that writes the kit's build banner.`,
    unstreamed:
      "Update check: this app hands the page the live script without a readable body, so the page can't read its build stamp and never learns of an update, as a newer player's announcement alone proves nothing. Rejoin the world to pick an update up.",
    storedNewer: (stored: number, mine: number): string =>
      `Update: this world's stored game was written by a newer build (compatibility ${stored}, this page has ${mine}), so this page only watches. Rejoin the world to keep playing.`,
    checkFailed: (url: string, reason: string): string =>
      `Update check: could not read ${url} (${reason}); this page carries on and tries again at the next check.`,
  },
  versions: {
    notLines: (version: string): string =>
      `Version board: the notes for ${version} aren't a list of one-line texts (a patch's line written as a list, or a line break inside a note). Write each note as one line, and a patch's as a single text, then build again.`,
    noNotes: (version: string): string =>
      `Version board: there are no notes for ${version}, so its board would show the version alone. Add an entry for its minor to the world's notes file (what players see or can do since the last one, in their words), then build again.`,
    tooManyNotes: (version: string, lines: number, fit: number): string =>
      `Version board: ${version} has ${lines} notes and its board holds ${fit}. Keep the ones players notice most, then build again.`,
    noteTooLong: (line: string, fit: number): string =>
      `Version board: the note "${line}" runs past the ${fit} characters a board line holds. Say it shorter, then build again.`,
  },
  owned: {
    watchOnly: (feature: string, path: string): string =>
      `${feature}: this page only watches, as it can't follow the room's build, so it leaves "${path}" to the room's host. Rejoin the world to play.`,
    restored: (feature: string, path: string): string =>
      `${feature}: "${path}" was changed by someone other than the host (a broken or modified page, or a second host as a split connection heals), so the host writes its own value back. During a host dispute it writes each key back at most once a second; rejoin if the game stays out of sync.`,
  },
  ui: {
    radialFull: (label: string, taken: readonly string[], slots: number): string =>
      `Radial menu: no slot left for "${label}"; the app gives a world ${slots} and ${taken.map((name) => `"${name}"`).join(" and ")} hold them. ` +
      "Move one of these jobs onto a panel's button, as players can hide radial buttons anyway.",
    radialFailed: (label: string, reason: string): string =>
      `Radial menu: the app turned down the "${label}" button (${reason}), so the radial menu may not show it as the page asks. ` +
      "Check the page's capabilities line for a missing world-option or object API, and Player.log for the app's own error.",
    fitStepTooSmall: (step: number): string =>
      `Theme: fit.step is ${step}, so a board that doesn't fit would never shrink its text to the readable size. ` +
      "Set fit.step to a share of full size of at least 0.01, such as the default 0.1.",
    notRemembered: (label: string, reason: string): string =>
      `${label}: this device won't keep the setting (${reason}), so it starts from its default on each visit.`,
    titleTooWide: (title: string, width: number): string =>
      `Offer card: the title "${title}" runs past the ${width} px a card's title row holds and would be cut short. Say it in fewer or shorter words.`,
    wordTooWide: (word: string, words: string, width: number): string =>
      `Offer card: "${word}" in "${words}" is wider than the card's ${width} px and can't wrap. Use a shorter word.`,
    wordsTooTall: (title: string, rows: number, limit: number): string =>
      `Offer card: "${title}"'s line and notes wrap to ${rows} rows, past the ${limit} its menu's panel holds, so the last would hang below the panel. Shorten them, or raise the theme's sizes.offerWordRows together with the menu panel's height.`,
  },
  capabilities: {
    line: (present: readonly string[], missing: readonly string[]): string =>
      `[capabilities] present: ${present.join(", ") || "none"}; missing: ${missing.join(", ") || "none"}`,
    missing: (capability: string, members: readonly string[], without: string): string =>
      `[capabilities] ${capability}: this app's page API has no ${members.join(", ")}, so ${without} An app or SDK update changed it; check the world's SDK watch report.`,
    // what a player loses, or what the page does instead, when the app lacks a capability
    without: {
      vectors: "nothing the page places, turns or colours can be built, and the page stops.",
      roomEvents: "the page hears nothing from the room: no joins, no shared state, no messages.",
      sceneObjects: "the page finds none of the world's objects, so nothing in the scene moves or changes.",
      objectPaths: "the page can't find an object by its place in the hierarchy, so objects sharing a name can't be told apart.",
      spaceState: "shared state stays on each player's own screen and nothing is kept for a joiner.",
      spaceStateListing:
        "a page can't read all shared keys at once or clear one, so claims and queues built on them stay off; update the app.",
      userState: "the page can't publish or read players' own values, so no dealer can seal a hand to anyone.",
      oneShots: "players' presses never reach the host, so only the host's own presses act.",
      roleToken: "nobody is taken as the world's owner, so owner controls stay hidden.",
      roomInfo:
        "the page can't tell which room this is or who runs it, so objects shown only to some players or rooms stay hidden.",
      teleport: "the page can't move a player, so a player stays where they stand.",
      spawnPoint: "the page can't move the spawn point, so arrivals land where the world's altvr.app settings put them.",
      graphMessages: "the page can't hand work to the scene's graphs, so it does that work itself, call by call.",
      toasts:
        "the page's notices (a player arriving) go through the scene's toast graph, or don't show where the world has none.",
      xpGrants: "the world's XP rewards are never sent, so players earn no XP here.",
      xpStatus: "the page can't read what a player can still earn, so no reward reads as earnable, while grants still go out.",
      inputNames:
        "the page can't read the app's numbers for those keys, buttons or hands, so control bindings that name them do nothing and a rider steers with the rest.",
      inputBlocking:
        "the page blocks only the controls it can, so a rider's stick, buttons, stick clicks or trigger may also do the app's own moving, turning, running, jumping, teleporting, recentring or grappling.",
      objectPlacement: "the page can't move, turn, show or hide anything in the scene.",
      grabRelease:
        "the page can't make a player let go of a held object, so someone who grabs a mount's steering wheel without riding it keeps hold of their own copy; it still steers nothing.",
      clickTargets:
        "the page can't move an object onto the UI layer or give it a collider, so an object it makes clickable takes no click.",
      syncedOwnership:
        "the page can't tell whether this player owns a synced object, so work it leaves to the object's owner never runs.",
      objectComponents: "the page can't reach sounds and bodies or add its own parts, so they stay silent or missing.",
      lights: "scene lights keep their built colour and brightness, so a player's light settings don't change them.",
      objectEvents: "zones, clicks and world options never reach the page.",
      componentLookup:
        "colour tints and animation controls are skipped, and particle effects switch off at once instead of dying down.",
      screenTransforms: "page-drawn screens cannot map world clicks to their controls.",
      rendererColours: "colour tints are skipped.",
      particleStops: "particle effects switch off at once instead of dying down.",
      animatorBools: "animations keep their default controller state; update the app to enable page-controlled transitions.",
      animatorFades:
        "animations can't be crossfaded to a shared moment, so page-driven characters stay in their default state; update the app.",
      sounds: "no sound the page plays is heard.",
      audioStreams: "streamed music controls are unavailable; update the app and rejoin.",
      playerPhysics: "areas that change how a player moves (ice, mud) feel like ordinary ground.",
      bodies: "a moving body set going by the page doesn't keep its place.",
      headAttachments: "notices pinned to a player's view don't show.",
      headWear: "things a player puts on their head (headphones, hats) stay in the hand.",
      bodyWear: "clothes players pick from a wardrobe don't hang on them.",
      sceneSettings: "the world can't change what a player hears or may do, such as how far voices carry.",
      billboards: "a menu that orbits its spot doesn't turn to face a viewer.",
      worldOptions: "the radial menu's options don't show.",
      panels: "boards and menus don't show.",
      panelWidgets: "panel words, buttons, toggles, sliders, bars or cards don't show.",
    },
  },
  snapshots: {
    updateMissed: (reason: string): string =>
      `Snapshot: the other players missed one update (${reason}); the next one carries it all.`,
    tooLarge: (bytes: number, limit: number): string =>
      `Snapshot: an update of ${bytes} bytes is over the app's ${limit}-byte limit for one message, so it was kept back and the other players' copies stop following the host. Split the world's snapshot into parts that each fit, or send less in it.`,
    unreadable: (field: string): string =>
      `Snapshot: the host packed a "${field}" its readers reject, so every other player's copy stops at the last good snapshot. Find what puts a value of the wrong kind in "${field}" (a NaN, a negative count, text outside its list) and fix it at its source.`,
    beatMissed: (reason: string): string =>
      `Snapshot: the other players missed one heartbeat from the host (${reason}); the next one follows shortly.`,
  },
  sessions: {
    tooLarge: (kind: string, bytes: number, limit: number): string =>
      `Session: a ${kind} message of ${bytes} bytes is over the app's ${limit}-byte limit for one message, so it was kept back and the watching pages will ask again. Keep the game's inputs small (a number or a short list).`,
    sendMissed: (reason: string): string =>
      `Session: a message to the watching pages didn't go out (${reason}); they notice the gap and ask for what they missed.`,
    tooLate: (session: string): string =>
      `Session ${session}: an input arrived for a tick older than any state this page kept, so it asks the player's page for a snapshot.`,
    diverged: (session: string, tick: number): string =>
      `Session ${session}: this page's copy differs from the player's at tick ${tick} (a game step that isn't deterministic, or a lost input), so it asks for a snapshot. If this repeats, run the game's determinism test.`,
    farBehind: (session: string, ticks: number): string =>
      `Session ${session}: this page is ${ticks} ticks behind the player (a stalled page or a slow device), so it asks for a snapshot rather than replaying them all.`,
    snapshotUnreadable: (session: string): string =>
      `Session ${session}: the player's snapshot didn't load (a page on another build of the game), so this page keeps its own copy and asks again.`,
    snapshotTooLarge: (session: string, parts: number, most: number): string =>
      `Session ${session}: the game's saved state needs ${parts} one-shot parts, over the ${most} a snapshot may take, so pages joining late can't load it. Keep the game's save small (whole numbers in a flat list).`,
  },
  stations: {
    turnedDown: (want: string, station: number, name: string): string =>
      `Station ${station}: the host turned down ${name}'s ${want} (the machine is busy, the player holds another one, or the request names a run that has moved on).`,
    freed: (station: number, name: string): string =>
      `Station ${station}: the host frees the machine ${name === "" ? "" : `${name} held `}(game over long enough, the player gone, silent or idle).`,
    submitted: (station: number, run: number): string =>
      `Station ${station}: run ${run} is over and goes to the world's score server, which replays it to count the score.`,
    capped: (station: number, run: number, ticks: number): string =>
      `Station ${station}: run ${run} reached the game's cap of ${ticks} ticks, so it ends where it stands and scores what it has, as the score server's replay does.`,
    holdsAnother: (station: number, held: number): string =>
      `Station ${station}: this player already holds machine ${held}, and the host serves one machine a player, so the claim wasn't sent. Leave that machine first.`,
    inUse: (station: number): string =>
      `Station ${station}: the machine is in use, so the claim wasn't sent. Claim it once it is free; its own player starts over with again().`,
    unannounced: (station: number, code: string): string =>
      `Station ${station}: the host's word on the machine's run didn't go out (${code}), so pages that missed it wait for the next, a few seconds on.`,
    unscored: (reason: string): string =>
      `Station: the world's score server didn't start a run (${reason}), so this one plays from a seed of the page's own and isn't sent for the board.`,
  },
  tables: {
    atTable: (name: string, table: number): string => `${name} at table ${table + 1}`,
    turnedDown: (want: string, table: number, name: string): string =>
      `Table ${table + 1}: the host turned down ${name}'s ${want} (the seat is taken, the player already sits here, it isn't their turn, or the action names a move that has passed).`,
    timeUp: (table: number, name: string, seconds: number): string =>
      `Table ${table + 1}: ${name}'s turn ran past ${seconds} s, so the table acts for them and passes the turn on.`,
    stoodUp: (table: number, name: string, turns: number): string =>
      `Table ${table + 1}: ${name} let ${turns} turns in a row run out (a stalled page, a headset taken off or a player who walked away), so the host stands them up and the table plays on. They can sit again.`,
    left: (table: number, name: string): string =>
      `Table ${table + 1}: ${name} left the world, so the host frees their seat and the table plays on.`,
  },
  sealed: {
    storedKeysUnreadable: (reason: string): string =>
      `Sealed seats: this device's saved sealing keys don't load (${reason}), so the page makes new ones; anything sealed to the old ones can't be opened here, and the dealer has to deal this seat again.`,
    notPublished: (reason: string): string =>
      `Sealed seats: the app didn't publish this page's sealing key (${reason}; SDK Play mode without local multiplayer has no user state), so no dealer can seal a hand to this player. Rejoin, or test with local multiplayer.`,
  },
  words: {
    missingRow: (key: string, language: string): string =>
      `Words: no row "${key}" in ${language} or the fallback language, so the key shows as it is. Add the row to every language's file; the world's test runs catalogProblems to catch it.`,
    missingValue: (key: string, name: string): string =>
      `Words: the row "${key}" has a {${name}} the page didn't fill, so it shows as it is. Pass ${name} with the row.`,
    noFallback: (fallback: string): string =>
      `Words: the catalog has no file for the fallback language "${fallback}", which every other language is checked against. Add it, or name a language the catalog has.`,
    notALanguage: (language: string): string =>
      `Words: "${language}" isn't a language tag (such as en, sv or pt-BR), so no player's language can match it. Rename its file to the tag.`,
    keyMissing: (language: string, key: string): string =>
      `Words: ${language} has no row "${key}", so its players read the fallback language there. Translate it.`,
    keyExtra: (language: string, key: string, fallback: string): string =>
      `Words: ${language} has a row "${key}" that ${fallback} lacks (a renamed or removed key), so nothing says it. Rename or remove it.`,
    placeholdersDiffer: (language: string, key: string, expected: readonly string[], found: readonly string[]): string =>
      `Words: ${language}'s "${key}" fills {${found.join("}, {")}} where the fallback fills {${expected.join("}, {")}}, so a value would go missing or show as braces. Use the same names.`,
    formsMissing: (language: string, key: string, forms: readonly string[]): string =>
      `Words: ${language}'s "${key}" counts things but lacks the ${forms.join(", ")} form${forms.length === 1 ? "" : "s"} the language needs, so those counts read the other form. Add them.`,
  },
  controls: {
    unknownName: (kind: string, name: string): string =>
      `Controls: the app has no ${kind} named "${name}", so that binding does nothing. Check the spelling against BS.KeyCode, BS.ButtonType and BS.HandSide on the SDK's enums page.`,
    appDesktopKeys: {
      M: "mute",
      F: "free fall, for players who turned its shortcut on",
      J: "swaying the hips",
      L: "swaying the hips",
      W: "walk",
      A: "walk",
      S: "walk",
      D: "walk",
      LeftShift: "run",
      RightShift: "run",
      Space: "jump",
      C: "crouch",
      X: "stand back up",
      Tab: "teleport",
      E: "pick up and put down",
      G: "grab with the left hand",
      H: "grab with the right hand",
      R: "raise the left hand",
      T: "raise the right hand",
      Q: "a held object's left primary button",
      Z: "a held object's left secondary button",
      Alpha1: "the left trigger",
      Alpha3: "the right trigger",
    },
    appKeys: (found: readonly { key: string; binding: string; appUse: string }[]): string =>
      `Controls: ${found.map(({ key, binding, appUse }) => `"${key}" (bound to ${binding}) is the app's own desktop key for ${appUse}`).join("; ")}, so pressing it would also do that in the app, and nothing was wired. W, A, S and D drive a ride on desktop once the page blocks the app's left stick (wireMounts does while riding, or pass leftStickBlocked); for anything else pick a key that isn't one of the app's, and press it in the app in an empty world first to see that nothing happens. The app's desktop keys: https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md`,
  },
  mounts: {
    turnedDown: (want: string, mount: number, name: string): string =>
      `Mount ${mount}: the host turned down ${name}'s ${want} (someone else rides it, the player rides another one, or the request names a ride that has moved on).`,
    taken: (mount: number, name: string): string =>
      `Mount ${mount}: ${name} is riding it, so this page didn't ask for it. Try again once they get off.`,
    ridesAnother: (mount: number, riding: number): string =>
      `Mount ${mount}: this player already rides mount ${riding}, and a player rides one mount at a time. Get off that one first.`,
    released: (mount: number, name: string): string =>
      `Mount ${mount}: the host frees it from ${name} (they left the world, or their page sent nothing for a while), so anyone can ride it.`,
    notAsked: (mount: number): string =>
      `Mount ${mount}: the room shows this player riding it from before this page loaded (a reload mid-ride), so the page stands them up and lets it go; ride it again to get back on.`,
    movedOff: (mount: number): string =>
      `Mount ${mount}: the player was teleported (a portal, a respawn or the seat's own exit), so they are off it and it is free again.`,
    leftSeat: (mount: number): string =>
      `Mount ${mount}: its graph says the rider left the seat (they jumped off, or the seat stood them up), so they are off it, the app's controls are theirs again and it is free.`,
    oneScheme: (count: number): string =>
      `Mounts: scheme is a list of ${count}, and one wireMounts takes one control scheme, as the controls it blocks and the keys it reads are that scheme's. Give mounts steered another way their own wireMounts (its own path, tag, graphs and bodies) with that scheme.`,
    bodiesPerGraph: (bodies: number, graphs: number): string =>
      `Mounts: bodies holds ${bodies} objects for ${graphs} graphs, and each mount needs its body (the root carrying its drive graph, whose Send Page Message tells the page the rider left) in the order of graphs. Find each with scene.Find or lookUp before wiring.`,
    badSendsPerSecond: (value: number): string =>
      `Mounts: sendsPerSecond is ${value}, and it must be a positive finite number of intent sends a second. Leave it out for the default of 10, or pass something like 10.`,
    notYours: (mount: number): string =>
      `Mount ${mount}: the world lets only certain players ride it (its mayRide option, such as whoever spawned it), and this player isn't one, so the page didn't ask. Ride a mount of your own.`,
    neverLetOn: (mount: number): string =>
      `Mount ${mount}: the host never let this player on (the world's mayRide may not let them ride it, or the host had not yet heard who spawned it), so the page stopped asking. Ride it again to retry.`,
    resetting: (mount: number): string =>
      `Mount ${mount}: the world is resetting its visit, so no ride starts until every mount is free and home; ride it once the reset ends.`,
    notTheirs: (mount: number, name: string): string =>
      `Mount ${mount}: the host turned down ${name}'s ride, as the world's mayRide option doesn't let them ride it (it may be someone else's).`,
    sentHome: (mount: number, seconds: number): string =>
      `Mount ${mount}: nobody has ridden it for ${seconds} s, so its graph takes it back to its home marker.`,
    newVisit: (count: number): string =>
      `Mounts: a new visit began (the room was empty), so all ${count} go back to their home markers and nobody rides them.`,
    resetUnwritten: (unwritten: readonly number[]): string =>
      `Mounts: the app turned down the free record of mount ${unwritten.join(", ")} twice during the new visit's reset, so shared state may still name the last rider and the mount may stay held until the next host's resend.`,
    resetHostless: (seconds: number): string =>
      `Mounts: no host settled in the room within ${seconds} s of the new visit's reset (the election is still running, or no page may host), so no free record was written and shared state may still name the last rider until a host frees it.`,
  },
  wheels: {
    badShape: (problems: readonly string[]): string =>
      `Steering wheels: the shape can't map a wheel's angle to steering, so nothing was wired. ${problems.join(" ")}`,
    badRange: (value: number): string =>
      `rangeDegrees is ${value}; it must be above 0 and under 180, the hinge's limit each way (135 for a wheel that turns three eighths of a turn each way).`,
    badDeadZone: (value: number): string =>
      `deadZoneDegrees is ${value}; it must be 0 or more and less than rangeDegrees (5 keeps a resting hand from steering).`,
    badSteps: (value: number): string =>
      `stepsPerUnit is ${value}; it must be a whole number above 0 (10, as the control schemes use, sends steering in tenths).`,
    notRider: (mount: number): string =>
      `Mount ${mount}: this player grabbed its steering wheel without riding it, so the page let go of it. Ride the mount first, then take the wheel.`,
  },
  environments: {
    badLabel: (preset: string, field: string): string =>
      `${preset}: ${field} must be a non-empty name. Give it a name chosen by the world, or omit it for no ${field}.`,
    listenerFailed: (reason: string): string =>
      `Environment: a subscriber could not apply the current season or weather (${reason}). The look still changes; check the world's subscription callback and resubscribe to apply the current state again.`,
    effectFailed: (effect: string, reason: string): string =>
      `Environment: the world's onEffect threw on "${effect}" (${reason}). The effect still plays in the scene; check that callback.`,
    badLooks: (problems: readonly string[]): string =>
      `Environment: the options can't be shown by the graph, so nothing was wired. ${problems.join(" ")}`,
    badNumber: (where: string, field: string, value: unknown): string =>
      `${where}: ${field} is ${JSON.stringify(value)}, which isn't a finite number (a rotation is three of them).`,
    badColour: (where: string, field: string, value: unknown): string =>
      `${where}: ${field} is ${JSON.stringify(value)}, which isn't a colour; write it as "#rrggbb" or "#rrggbbaa".`,
    badShaderName: (where: string, name: string): string =>
      `${where}: "${name}" isn't a shader property name (letters, digits and _, not starting with a digit), so no graph could set it.`,
    badSwitch: (where: string, name: string, value: unknown): string =>
      `${where}: particles "${name}" is ${JSON.stringify(value)}; give true to play it or false to stop it.`,
    badFade: (where: string, value: unknown): string =>
      `${where}: fadeSeconds is ${JSON.stringify(value)}; give 0 or more seconds.`,
    unknownName: (where: string, what: string, name: string, known: readonly string[]): string =>
      `${where}: no ${what} named "${name}" (the world has ${known.length > 0 ? known.join(", ") : "none"}). Add it to the options' list in the graph's order, or fix the name.`,
    notInBase: (preset: string, channel: string): string =>
      `${preset}: sets ${channel}, which the base look doesn't, so a page wouldn't know what to fade it back to. Give it a starting value in base.`,
    noPresets: "Environment: there are no presets, so there is nothing to switch to. Add at least one under presets.",
    badHours: (where: string, hours: readonly string[]): string =>
      `${where}: hours ${JSON.stringify(hours)} must be two "HH:MM" times from 00:00 to 24:00.`,
    emptyHours: (where: string, hours: readonly string[]): string =>
      `${where}: hours ${JSON.stringify(hours)} start and end at the same minute, so the entry never holds. Leave hours out for the whole day.`,
    badDays: (where: string, days: readonly string[]): string =>
      `${where}: days ${JSON.stringify(days)} must be two "MM-DD" dates of the year.`,
    openEntry: (where: string): string =>
      `${where}: has neither hours nor days, so it would hold at every moment and hide every entry after it. Use otherwise for that.`,
    refusals: {
      unknownPreset: "the preset isn't one this build knows",
      unknownEffect: "the effect isn't one this build knows",
      showing: "the room already shows that preset",
      notAllowed: "the player isn't the world's owner, a named switcher or one the owner granted",
      ownerOnly: "only the world's owner may change who switches",
      noGrants: "the world doesn't let its owner grant switching in play (switchers.ownerGrants)",
      tooMany: "the owner has already granted the most players a record holds",
      stale: "the request names a change the room has moved past (another switch landed first)",
    },
    turnedDown: (want: string, name: string, reason: string): string =>
      `Environment: the host turned down ${name}'s ${want}, as ${reason}.`,
    unknownPreset: (preset: string, known: readonly string[]): string =>
      `Environment: there is no preset "${preset}", so nothing was sent. The world has ${known.join(", ")}.`,
    unknownEffect: (effect: string, known: readonly string[]): string =>
      `Environment: there is no effect "${effect}", so nothing was sent. The world has ${known.length > 0 ? known.join(", ") : "none"}.`,
    showing: (preset: string): string => `Environment: the room already shows ${preset}, so there is nothing to switch.`,
    notAllowed:
      "Environment: this player may not switch the look, so nothing was sent. The world's owner can switch it, and can let others in the world's switchers options or, where the world allows it, grant them in play.",
    ownerOnly:
      "Environment: only the world's owner may change who switches the look, and the app doesn't report this player as the owner (SDK Play mode never does). Ask the owner, in the published world.",
    noGrants:
      "Environment: this world doesn't let its owner grant switching in play. Set switchers.ownerGrants in the world's environment options, or name the players in switchers.uids.",
    scheduled: (preset: string): string =>
      `Environment: the schedule has reached ${preset}, so the host switches the room to it until the next boundary.`,
    newsMissed: (reason: string): string =>
      `Environment: the other players missed an effect or a change to who may switch (${reason}). A missed effect is gone; a missed grant or revoke still holds while this host runs the room, but a page that missed it hosts next with no granted switchers, and the owner grants them again.`,
  },
  areaTravel: {
    badOptions: (problems: readonly string[]): string =>
      `Area travel: the options have ${problems.length === 1 ? "a problem" : `${problems.length} problems`}, so nothing was wired: ${problems.join(" ")}`,
    problems: {
      noPath: "path is empty; name the space-state key the room's current area is kept under.",
      noTag: "tag is empty; name the one-shot tag the host's decisions travel under.",
      noAreas: "areas is empty; name each area with its arrival point, yaw and presence zone.",
      unknownInitial: (initial: string, areas: readonly string[]): string =>
        `initial is "${initial}", which isn't one of the areas (${areas.join(", ")}); name the area whose arrival the world's spawn matches.`,
      badArrival: (area: string): string =>
        `${area}'s arrival point or yaw isn't a finite number; give its point in metres and its yaw in degrees.`,
      noZone: (area: string): string =>
        `${area} has no presence zone; find the trigger zone covering it in the scene and pass it as zone.`,
      initialOnDemand: (initial: string): string =>
        `initial is "${initial}", which loads on demand, so a player who joins would land where no floor is yet; start in an area that is part of the scene.`,
      badSettle: (value: unknown): string =>
        `settleMs is ${String(value)}, and it must be a finite number of milliseconds, 0 or more; leave it out for the room's own settle time.`,
    },
    cannotMove: (members: readonly string[]): string =>
      `Area travel: this app's page API has no ${members.join(", ")}, so the page neither moves the spawn point nor carries this player between areas; players walk or respawn on their own. An app or SDK update changed it; check the world's SDK watch report.`,
    spawnFailed: (area: string, reason: string): string =>
      `Area travel: the spawn point didn't move to ${area} (${reason}), so a respawn lands at the last arrival point that took. Rejoin; if it stays, read the app's log for the error.`,
    moveFailed: (area: string, reason: string): string =>
      `Area travel: carrying this player to ${area} failed (${reason}), so they stay where they stand. Press Respawn to land at ${area}'s arrival point, or rejoin the world; if it keeps failing, turn on "Scripts may move players" in the world's altvr.app settings.`,
    newsMissed: (area: string, reason: string): string =>
      `Area travel: the other players didn't hear the move to ${area} (${reason}), so players standing elsewhere aren't carried there; their spawn point still follows the record. Decide again to resend it.`,
  },
  hostedRecords: {
    turnedDown: (feature: string, name: string, request: string): string =>
      `${feature}: the host turned down ${name}'s request ${request}, as it came too late, was already served or isn't allowed now.`,
  },
  rounds: {
    badOptions: (problems: readonly string[]): string =>
      `Rounds: the options have a problem, so nothing was wired: ${problems.join(" ")}`,
    problems: {
      noRoles: "roles is empty; name at least one role or team.",
      badPlayers: (least: number, most: number, owner: number): string =>
        `minPlayers is ${least}, maxPlayers ${most} and ownerMinPlayers ${owner}; each must be a whole number of 1 or more, and minPlayers no more than maxPlayers.`,
      badCount: (playing: number): string =>
        `a role's count with ${playing} playing isn't a whole number of 0 or more; round it in its function.`,
      tooManyRoles: (dealt: number, playing: number): string =>
        `the counts deal ${dealt} roles when ${playing} play; raise minPlayers or lower a count.`,
      tooFewRoles: (dealt: number, playing: number): string =>
        `the counts deal only ${dealt} roles when ${playing} play; leave the count out of the role that takes everyone left.`,
      badBots: (fillTo: number, most: number): string =>
        `bots.fillTo is ${fillTo} and maxPlayers ${most}; fillTo must be a whole number from 1 to maxPlayers.`,
      sameBotName: "two bots have the same name; give each its own.",
    },
    underWay: "A round is under way. You can join now and play in the next one.",
    ownerUnknown: (needed: number): string =>
      `The app hasn't said yet whether you own this world, and only its owner may start with fewer than ${needed}. Try again in a moment, or ask more players to join.`,
    tooFew: (ready: number, needed: number): string =>
      `${ready} ready, and the round needs ${needed}. Ask more players to join; a party counts as one.`,
  },
  hostNotices: {
    answerUnheard: (reason: string): string =>
      `Notices to the host: a player's page missed the word that theirs arrived (${reason}). It sends the same one again, which counts once.`,
  },
  followers: {
    notHost: (name: string): string =>
      `Followers: "${name}" got an order from a page that doesn't run the room, so it wasn't sent. Give orders only where room.isHost() is true.`,
    badPlace: (name: string): string =>
      `Followers: "${name}" was sent to a place that isn't a whole number from 0, so it wasn't sent. Places are counted in the order of its Places variable in the scene.`,
    badSpot: (name: string): string =>
      `Followers: "${name}" was sent to a point whose x, y or z isn't a number, so it wasn't sent. Check what the point was worked out from.`,
  },
  bots: {
    eyesUnreached: (reason: string): string =>
      `Bots: the scene's bot graph wasn't asked where everyone is (${reason}), so the bots wait. The page asks again by itself; if this goes on, rejoin.`,
    eyesSilent: (seconds: number): string =>
      `Bots: the scene's bot graph hasn't answered for ${seconds} seconds, so the bots don't think. Check that the scene holds one active object made with Tools > AltspaceVR-Kit > Make selection bots, and that "eyes" is that object.`,
    bodyUnseen: (name: string): string =>
      `Bots: the scene's bot graph doesn't report "${name}", so it doesn't think. Its name under bodies must be its object's name in the scene, and the object must be active and in the Bodies list on the Bots object.`,
    thinkFailed: (name: string, reason: string): string =>
      `Bots: the world's own think or begin failed for "${name}" (${reason}). It keeps its last order and thinks again at its next turn; the other bots go on.`,
  },
  wardrobe: {
    badOptions: (name: string, problems: readonly string[]): string =>
      `Wardrobe "${name}": the options have a problem, so nothing was wired: ${problems.join(" ")}`,
    problems: {
      badSets: (sets: number): string => `sets is ${sets}; give the number of sets the scene was built with, 1 or more.`,
      badSize: (kind: string, start: number, steps: number): string =>
        `the ${kind} start at size ${start} of ${steps}; sizes are whole numbers counted from 0, so the start is below the number of steps.`,
    },
    jointMissing: (joint: string): string => `the scene has no object named "${joint}"`,
    hangsWrong: (name: string, reason: string): string =>
      `Wardrobe "${name}": this player's clothes may hang wrong (${reason}). The page tries again within two seconds; if this keeps coming, rebuild the sets in Unity and upload the scene again.`,
    graphUnreached: (name: string, reason: string): string =>
      `Wardrobe "${name}": the scene didn't hear what players wear (${reason}), so their clothes may show late. The page says it again within two seconds.`,
    refusals: {
      notReady: "The app hasn't said yet who you are, so nothing can be put on. Try again in a moment.",
      notNow: "Clothes can't be changed right now. Try again later.",
      watchOnly: "This page is out of date and only watches the room. Reload it to change clothes.",
      full: "Every set of clothes is in use. Try again when someone takes theirs off or leaves.",
      tightest: "This is the smallest size.",
      loosest: "This is the largest size. A looser garment leaves more room.",
    },
  },
  holdActions: {
    graphUnreached: (graph: string, reason: string): string =>
      `Hold actions: a message to the "${graph}" graph didn't go out (${reason}), so the bar may not follow. Check that the scene has the hold graph under that name, then rejoin.`,
    workUnheard: (reason: string): string =>
      `Hold actions: the other players missed one message about a hold (${reason}); the next follows within a second while it goes on.`,
    turnedDown: (name: string, player: string): string =>
      `Hold actions: the host turned down ${player}'s "${name}", as it was no longer there to do or the hold was shorter than it takes.`,
  },
  stopCounts: {
    unknownStep: (name: string, step: string): string =>
      `Stop counts: "${name}" has no step "${step}", so it isn't counted. Name it in steps, spelled the same.`,
  },
  items: {
    badRules: (problems: readonly string[]): string =>
      `Items: the item rules have a problem, so nothing was wired: ${problems.join(" ")}`,
    tooMuch: "The room can't keep track of more items. Use up or clear some and try again.",
    nearlyFull: (bytes: number, limit: number): string =>
      `Items: what everyone holds takes ${bytes} of the ${limit} bytes one shared record can carry, and changes past that are refused. Clear what nobody needs, use shorter names, or add a chest's contents only when it is opened.`,
    notKeptHere: "Only the page that runs the room changes items outside an action. Do it where room.isHost() is true.",
    listenerFailed: (reason: string): string =>
      `Items: a listener given to subscribe or onAction threw an error (${reason}). The items are right, but what that listener shows may not be; fix it there.`,
    startsTooLarge: (bytes: number, limit: number): string =>
      `Items: starts takes ${bytes} bytes, over the ${limit} one shared record can carry, so nothing was wired. Start with less, and add a chest's contents when it is first opened.`,
    ownerUnknown: "The app hasn't said yet whether you own this world, and only its owner may do that. Try again in a moment.",
    notReady: "The app hasn't said who you are yet. Try again in a moment.",
    watchOnly: "This page is out of date and only watches the room. Reload it to join in.",
    keptOnServer:
      "The world's server keeps these items, so no page changes them outside an action. Give what the page did as an action the world's rules allow, and let only the owner do it where that is meant.",
    waitingForServer: "Your things haven't come from the server yet. Try again in a moment.",
    serverSilent: "The server didn't answer. What you have shows again once it does.",
    unanswered: "The room didn't answer, so nothing changed. Try again.",
  },
  givingWay: {
    badTries: (names: readonly string[]): string =>
      `Giving way: ${names.join(", ")} needs a whole number of tries, 1 or more. Set tries to how often it must be tried before it opens.`,
    refusals: {
      notAllowed: "You can't do that here.",
      tooSoon: "Wait a moment before the next try.",
      resting: "It can't be closed again yet. Try in a moment.",
      alreadySo: "Someone got there first.",
    },
  },
  delayedSwitches: {
    refusals: {
      notAllowed: "You can't use this switch.",
      resting: "It has just changed. Try again in a moment.",
      alreadySo: "It is already set to that.",
    },
  },
  playerGroups: {
    settings: "the scene settings",
    respawn: "the respawn point",
    place: "the player's place",
    veil: "the veil",
    noSpots: (groups: readonly string[]): string =>
      `Player groups: ${groups.join(", ")} has no spots, so its players have nowhere to go. Give each group at least one spot with a point and a yaw.`,
    inEarshot: (first: string, second: string, gap: number, needed: number): string =>
      `Player groups: ${first} and ${second} are ${Math.round(gap)} m apart at their nearest spots, under the ${needed} m the world asks for, so their players may hear each other. Move one group farther off.`,
    stepFailed: (group: string, what: string, reason: string): string =>
      `Player groups: ${what} didn't change on the way to ${group} (${reason}). Turn on "Scripts may move players" in the world's altvr.app settings if players stay where they are, and check that no setting is locked; rejoining tries again.`,
  },
  areaScenery: {
    badAreas: (problems: readonly string[]): string =>
      `Area scenery: the areas have ${problems.length === 1 ? "a problem" : `${problems.length} problems`}, so nothing was wired: ${problems.join(" ")}`,
    zoneInside: (area: string): string =>
      `${area}'s zone sits inside scenery that gets switched off, so it could never report a player arriving; move the zone out of it in the scene.`,
    sceneryInside: (area: string): string =>
      `${area}'s scenery sits inside another area's, so it would go off with that one; move them side by side in the scene.`,
    switchFailed: (area: string, on: boolean, reason: string): string =>
      `Area scenery: ${area} didn't switch ${on ? "on, so players who go there may see nothing" : "off, so it still costs frame time"} (${reason}). Check the BS Object Id on its scenery object; the next move between areas tries again.`,
    loadFailed: (area: string, reason: string): string =>
      `Area scenery: ${area} didn't load (${reason}), so nobody should be moved there. Players stay where they are; ask for the area again to retry.`,
    removeFailed: (area: string, reason: string): string =>
      `Area scenery: ${area} wasn't taken out cleanly (${reason}), so it may still use memory. Rejoining the world clears it.`,
  },
  onDemandAreas: {
    badAreas: (problems: readonly string[]): string =>
      `Areas on demand: the areas have ${problems.length === 1 ? "a problem" : `${problems.length} problems`}, so nothing was wired: ${problems.join(" ")}`,
    noLanding: (area: string): string =>
      `${area} has no landing points, so its floor could never be checked; give the points where players arrive.`,
    badPoint: (area: string): string =>
      `${area} has a position or landing point that isn't a finite number; give each in metres.`,
    otherVersion: (area: string): string =>
      `Areas on demand: another version of ${area} is still in the world, so the new one wasn't loaded over it. Move the player out, remove the area, then load it again.`,
    missingFloor: (floor: string): string =>
      `its floor "${floor}" is missing or there more than once; the prefab needs exactly one, with a BS Object Id on it and on every object above it`,
    noFooting: (missed: number, points: number): string =>
      `${missed} of ${points} landing points don't have the area's own floor under them; check the points, the floor's collider and that it is on a layer players stand on, not one they pick things up from`,
    refused: "the app refused it; the app's log says why",
    nothingCame: (asset: string | null, marker: string): string =>
      `nothing usable came from ${asset}; check that the address opens, that its host answers range requests, and that the prefab holds one "${marker}", with a BS Object Id on it and on every object above it, the prefab's root included`,
    stalled: "the download stopped moving; check the connection and try again",
    cancelled: "it was cancelled before it finished",
    notReady: "it isn't loaded; load it first",
    switchFailed: (area: string, reason: string): string =>
      `Areas on demand: ${area} didn't switch (${reason}), so nobody should be moved there. Try again, or remove the area and load it afresh.`,
    appAnswered: (reason: string): string => `the app answered ${reason}; try again, and read the app's log if it keeps failing`,
    stillHeld: "the app still holds the objects of its last copy after the removal; rejoining the world clears them",
    listenerFailed: (area: string, reason: string): string =>
      `Areas on demand: the world's onChange failed for ${area} (${reason}), so what it shows may be out of date; the area itself goes on. Check that what onChange writes to exists before the first load.`,
  },
  visibility: {
    badOptions: (problems: readonly string[]): string =>
      `Visibility: the rules have ${problems.length === 1 ? "a problem" : `${problems.length} problems`}, so nothing was wired: ${problems.join(" ")}`,
    problems: {
      noRules: "rules is empty; list each object with who sees it and where.",
      noName: "a rule has no name; give each rule a name, which current() and warnings use.",
      sameName: (name: string): string => `two rules are named "${name}"; give each rule its own name.`,
      badWho: (name: string, who: string): string =>
        `${name}'s who is ${who}; use "owner", "roomAdmins", "granted", "everyone" or { access: "<list>" } naming a list in the server's src/world/access.ts.`,
      badWhere: (name: string, where: string): string =>
        `${name}'s where holds "${where}"; use "any", or "public", "private" and "event", alone or as a list.`,
      noPlaces: (name: string): string =>
        `${name}'s where is an empty list, so it would never show; list the instances it shows in, or use "any".`,
      oneTarget: (name: string): string =>
        `${name} needs exactly one of object (a scene object or its hierarchy path) and apply (a function given true or false).`,
      emptyPath: (name: string): string =>
        `${name}'s object is an empty path; give the object's full path, such as "Admin/Panel".`,
      badPlayMode: (value: string): string => `playMode is "${value}"; use "hidden" or "shown", or leave it out for "hidden".`,
    },
    missingObject: (name: string, path: string): string =>
      `Visibility: no object at "${path}" for ${name}, so nothing is switched for it. Check the path from the scene's top object down, and that each object on it carries a BS Object Id.`,
    switchFailed: (name: string, allowed: boolean, reason: string): string =>
      `Visibility: ${allowed ? "showing" : "hiding"} ${name} failed (${reason}), so it stays as it was until the room changes. Check the object still carries its BS Object Id; rejoin if it stays.`,
    noRoomInfo:
      "Visibility: this app's page API has no GetRoomInfo, so the page never learns which room this is or who runs it, and every rule stays hidden. Update the app; the room event alone still shows rules if the app raises it.",
    roomRefused: (error: string): string =>
      `Visibility: the app didn't say which room this is (${error}), so every rule stays hidden until the app's room event says. Rejoin if it stays.`,
    playMode: (playMode: string): string =>
      `Visibility: SDK Play mode has no room, so every rule is ${playMode === "shown" ? 'shown, as playMode "shown" asks; an app too old for room info answers the same, so drop it before publishing' : 'hidden; pass playMode "shown" while testing in the editor'}.`,
  },
  xp: {
    noKeys:
      "XP: the world named no event keys, so no XP reward was wired. List every key the world grants, as its rules on altvr.app name them.",
    badKey: (key: string): string =>
      `XP: "${key}" isn't an event key the app accepts (1 to 64 characters of lowercase letters, digits, _ . and -), so no XP reward was wired. Rename it here and in its rule on altvr.app.`,
    tooManyKeys: (count: number, most: number): string =>
      `XP: the world names ${count} event keys and the app takes at most ${most}, so no XP reward was wired. Fold near-identical rewards into fewer keys.`,
    unnamedKey: (key: string, named: readonly string[]): string =>
      `XP: "${key}" isn't one of the world's keys (${named.join(", ")}), so it wasn't sent. Add it to the list the rewards were wired with, or fix the name.`,
    holderPurpose:
      "the Grant XP component every XP reward goes through; add it in Unity with Tools > AltspaceVR-Kit > Add the XP rewards holder, so no XP reward is sent",
    noComponent: (holder: string): string =>
      `XP: "${holder}" carries no Grant XP component the page can reach, so no XP reward is sent. Run Tools > AltspaceVR-Kit > Add the XP rewards holder in Unity, which adds it with a BS Object Id, and upload the scene.`,
    statusRefused: (error: string): string =>
      `XP: the app didn't say what this player can earn (${error}), so every reward reads as not earnable until it sends a status. SDK Play mode never loads one; in the app, rejoin if it stays.`,
    grantFailed: (key: string, reason: string): string =>
      `XP: the grant of "${key}" didn't reach the scene's Grant XP component (${reason}), so it paid nothing. Check the holder still carries its BS Object Id, then rejoin.`,
  },
} as const;
