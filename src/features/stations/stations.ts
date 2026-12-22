import { fromRoomHost, guardOwned, type OwnedKey } from "../../net/owned.ts";
import { PRESS_KEPT_MS, wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { type DeterministicGame, runEnded } from "../../net/session/game.ts";
import { type GameSession, type SessionOptions, wireSessions } from "../../net/session/sessions.ts";
import { errorCode } from "../../sdk/errors.ts";
import { localPlayer } from "../../sdk/localPlayer.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import type { RunCounted, ScoreServer } from "../scoreServer.ts";
import { freeingDue, STATION_FREEING, type StationFreeing, servedRecord } from "./host.ts";
import {
  idleStation,
  readStationRecord,
  readStationRequest,
  readStationRun,
  type StationRecord,
  type StationRequest,
  type StationRun,
  stationAnswered,
  stationRunOf,
} from "./record.ts";

export interface StationScores {
  server: Pick<ScoreServer, "startRun" | "submitRun">;
  // the game's name on the world's score server, as its src/games.ts lists it
  game: string;
  counted?(station: number, counted: RunCounted): void;
}

export interface StationOptions<State, Input> {
  // the space-state key under which the host keeps one record per machine
  path: string;
  // the one-shot tag; requests travel as `${tag}:ask`, the runs as `${tag}:play` and the host's word on them as `${tag}:host`
  tag: string;
  count: number;
  game: DeterministicGame<State, Input>;
  tickMs: number;
  session?: Omit<SessionOptions<State, Input>, "tag" | "game" | "tickMs">;
  freeing?: Partial<StationFreeing>;
  // whether this page's player is still at the machine (a zone round it, from `presence`); away too long, the page leaves
  near?(station: number): boolean;
  // a run started through the world's score server plays the seed it issues and is submitted for it to replay
  scores?: StationScores;
}

export interface StationView<State> {
  station: number;
  record: StationRecord;
  // the run as this page plays or watches it; null while idle or while waiting for a snapshot
  state: State | null;
  mine: boolean;
  // whether this page's own copy of the run ended on the record's score; a score only the player's page reported is not
  scoreChecked: boolean;
}

export interface Stations<State, Input> {
  claim(station: number): Promise<void>;
  again(station: number): Promise<void>;
  leave(station: number): void;
  input(station: number, input: Input): boolean;
  view(station: number): StationView<State>;
  // the machine this page's player holds, if any
  held(): number | null;
  // stops the stations' timers and their sessions
  dispose(): void;
}

const FEATURE = "Station";
const CHECK_MS = 1000;
// the host says each machine's run again this often, for a page that joined since or missed the word
const ANNOUNCE_MS = 3000;
const sessionIdOf = (station: number, run: number): string => `${station}:${run}`;

interface Press {
  run: number;
  seed: string;
  runId: string | null;
  pressedAt: number;
}

interface Local<State, Input> {
  session: GameSession<State, Input> | null;
  // the run, player and seed the session was opened for
  opened: string;
  // the run this page last started here, its seed and score server id; one from an earlier visit is let go
  started: Press | null;
  // the press the host has yet to answer, held from the moment it is made so a second press waits on it
  pending: Press | null;
  // the run as the host last said it; anyone can write a record naming any player or seed, so only this word opens a session
  heard: StationRun | null;
  // the app's session id of the host page whose word `heard` is, and that word's revision
  heardFrom: string | null;
  revision: number;
  // this page's own words as host count on from here alone, so a word heard while another hosted never lowers them
  sent: number;
  phaseKey: string;
  phaseSeenAt: number;
  awaySince: number | null;
  reportedOver: boolean;
}

// Machines a player claims through the host, plays, leaves and plays again; everyone else watches the run replayed.
export async function wireStations<State, Input>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: StationOptions<State, Input>,
): Promise<Stations<State, Input>> {
  const freeing = { ...STATION_FREEING, ...options.freeing };
  const stations = [...Array(options.count).keys()];
  const records: StationRecord[] = stations.map(() => idleStation());
  const locals: Local<State, Input>[] = stations.map(() => ({
    session: null,
    opened: "",
    started: null,
    pending: null,
    heard: null,
    heardFrom: null,
    revision: 0,
    sent: 0,
    phaseKey: "",
    phaseSeenAt: Date.now(),
    awaySince: null,
    reportedOver: false,
  }));
  const sessions = wireSessions(scene, room, {
    ...options.session,
    tag: `${options.tag}:play`,
    game: options.game,
    tickMs: options.tickMs,
  });
  const keys: OwnedKey[] = stations.map((station) => ({
    path: `${options.path}.${station}`,
    feature: FEATURE,
    current: () => records[station],
  }));
  const owned = guardOwned(store, room, keys);
  const held = (): number | null => {
    const me = room.me();
    const station = records.findIndex((record) => record.phase !== "idle" && record.player === me);
    return station < 0 ? null : station;
  };
  const holdsAnother = (uid: string | undefined, station: number): boolean =>
    records.some((record, index) => index !== station && record.phase !== "idle" && record.player === uid);
  // a press no longer asked for is let go for a later one; one the record shows served waits on the host's word to start it
  const letGoPress = (request: StationRequest): void => {
    const local = locals[request.station]!;
    const { pending } = local;
    if (pending?.run !== request.run || pending.seed !== request.seed) return;
    const record = records[request.station]!;
    if (record.run === pending.run && record.player === room.me() && record.seed === pending.seed) return;
    local.pending = null;
  };
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readStationRequest(message, options.count),
    answered: (request) =>
      stationAnswered(
        request,
        records[request.station]!,
        locals[request.station]!.heard,
        room.me(),
        holdsAnother(room.me(), request.station),
      ),
    dropped: letGoPress,
  });

  // the host's word on the pressed run, or past it, settles the press; one there naming someone else or another seed refused it
  const settleClaim = (local: Local<State, Input>, run: StationRun): void => {
    const { pending, started } = local;
    if (pending && run.run >= pending.run) {
      local.pending = null;
      if (run.run === pending.run && run.player === room.me() && run.seed === pending.seed) {
        local.started = pending;
        return;
      }
    }
    if (!started || run.run < started.run) return;
    if (run.run === started.run && run.player === room.me() && run.seed === started.seed) return;
    local.started = null;
  };

  // `fresh` when the run starts as this page hears of it, so it plays from the seed
  const sync = (station: number, fresh: boolean): void => {
    const record = records[station]!;
    const local = locals[station]!;
    if (local.heard) settleClaim(local, local.heard);
    const phaseKey = `${record.run}:${record.phase}`;
    if (phaseKey !== local.phaseKey) {
      local.phaseKey = phaseKey;
      local.phaseSeenAt = Date.now();
      local.reportedOver = false;
      local.awaySince = null;
    }
    const { started, heard: run } = local;
    const opened = run?.player ? `${run.run} ${run.player} ${run.seed}` : "";
    if (local.session && local.opened !== opened) {
      sessions.close(local.session.id);
      local.session = null;
    }
    if (!run?.player || local.session) return;
    if (run.player === room.me() && started?.run !== run.run) {
      requests.send({ station, want: "leave", run: run.run });
      return;
    }
    local.session = sessions.open(sessionIdOf(station, run.run), run.seed, run.player, fresh);
    local.opened = opened;
  };

  const hostTag = `${options.tag}:host`;
  const announce = (station: number, start: boolean): void => {
    const local = locals[station]!;
    const run = stationRunOf(records[station]!);
    local.heard = run;
    local.heardFrom = localPlayer(scene)?.id ?? null;
    scene
      .OneShot({ tag: hostTag, station, ...run, start, revision: local.sent })
      .catch((error: unknown) => console.warn(TEXT.stations.unannounced(station, errorCode(error))));
  };
  let announcedAt = Number.NEGATIVE_INFINITY;
  const announceAll = (now: number): void => {
    if (now - announcedAt < ANNOUNCE_MS) return;
    announcedAt = now;
    for (const station of stations) {
      announce(station, false);
      sync(station, false);
    }
  };
  const hearHost = (event: CustomEvent<BS.OneShotDetail>): void => {
    const fromHost = fromRoomHost(scene, room, event.detail, hostTag);
    if (!fromHost) return;
    const { message, sender } = fromHost;
    const word = readStationRun(message, options.count);
    if (!word) return;
    const local = locals[word.station]!;
    // one-shots arrive out of order, so revisions count within the app-listed session; an earlier page's session finds no sender
    if (local.heardFrom === sender.id && word.revision < local.revision) return;
    local.heard = word.run;
    local.heardFrom = sender.id;
    local.revision = word.revision;
    sync(word.station, word.start);
  };
  scene.On("one-shot", hearHost);

  // the request queue keeps serving after dispose, so a disposed page must not run or announce a game
  let disposed = false;
  const apply = (station: number, next: StationRecord): void => {
    if (disposed) return;
    const start = next.phase === "playing" && next.run !== records[station]!.run;
    records[station] = next;
    locals[station]!.sent += 1;
    announce(station, start);
    sync(station, start);
    void owned.write(keys[station]!, next);
  };

  for (const station of stations) {
    const path = keys[station]!.path;
    records[station] = readStationRecord(await store.read(path, FEATURE)) ?? idleStation();
    sync(station, false);
    store.watch(path, (value, live) => {
      // the host's own record is the newest; an echo of an older write of its own would only turn it back
      if (room.isHost()) return;
      records[station] = readStationRecord(value) ?? idleStation();
      sync(station, live && records[station]!.phase === "playing");
    });
  }

  requests.serve((request, by) => {
    const next = servedRecord(records[request.station]!, request, by, holdsAnother(by, request.station));
    if (next === null) {
      console.log(TEXT.stations.turnedDown(request.want, request.station, room.nameOf(by)));
      if (by === room.me()) letGoPress(request);
      return;
    }
    apply(request.station, next);
  });

  const submit = (station: number, record: StationRecord, session: GameSession<State, Input>, score: number): void => {
    const { started } = locals[station]!;
    const runId = started?.run === record.run ? started.runId : null;
    if (!options.scores || !started || runId === null) return;
    const { server, game, counted } = options.scores;
    void server.submitRun({ game, runId, score, inputs: session.inputs() }).then((answer) => {
      if (answer.ok) counted?.(station, answer.value);
    });
    started.runId = null;
    console.log(TEXT.stations.submitted(station, record.run));
  };

  const playOn = (): void => {
    const now = Date.now();
    stations.forEach((station) => {
      const { session } = locals[station]!;
      const record = records[station]!;
      if (!session) return;
      session.advance(now);
      const state = session.state();
      const local = locals[station]!;
      if (!session.mine || !state || !runEnded(options.game, state) || local.reportedOver || record.phase !== "playing") return;
      // the record can name the next run before the host's word opens its session, and the old session's end isn't that run's
      if (local.opened !== `${record.run} ${record.player} ${record.seed}`) return;
      local.reportedOver = true;
      if (!options.game.over(state)) console.log(TEXT.stations.capped(station, record.run, options.game.mostTicks));
      const score = options.game.score(state);
      requests.send({ station, want: "over", run: record.run, score });
      submit(station, record, session, score);
    });
  };

  const freeIdleMachines = (now: number): void => {
    stations.forEach((station) => {
      const record = records[station]!;
      const local = locals[station]!;
      const facts = {
        present: record.player !== null && room.room().has(record.player),
        silentMs: local.session ? now - local.session.heardAt(now) : now - local.phaseSeenAt,
        overForMs: now - local.phaseSeenAt,
        idleMs: now - Math.max(local.session?.lastInputAt() ?? 0, local.phaseSeenAt),
      };
      if (!freeingDue(record, facts, freeing)) return;
      console.log(TEXT.stations.freed(station, record.player === null ? "" : room.nameOf(record.player)));
      apply(station, idleStation(record.run, record.seed));
    });
  };

  const walkAway = (now: number): void => {
    const station = held();
    if (station === null || !options.near) return;
    const local = locals[station]!;
    if (options.near(station)) {
      local.awaySince = null;
      return;
    }
    local.awaySince ??= now;
    if (now - local.awaySince < freeing.awayFreeAfterSeconds * 1000) return;
    local.awaySince = null;
    requests.send({ station, want: "leave", run: records[station]!.run });
  };

  // a new host may have missed the last host's words, so each run it inherits gets a session and a full silence window first
  const takeOver = (now: number): void => {
    announcedAt = Number.NEGATIVE_INFINITY;
    for (const station of stations) {
      // its count moves on so a late word from an earlier turn as host can't outrank what it says now
      locals[station]!.sent += 1;
      if (records[station]!.phase !== "playing") continue;
      locals[station]!.phaseSeenAt = now;
      announce(station, false);
      sync(station, false);
    }
  };

  let hosting = false;
  const playTimer = setInterval(playOn, options.tickMs);
  const checkTimer = setInterval(() => {
    const now = Date.now();
    const host = room.isHost();
    if (host && !hosting) takeOver(now);
    hosting = host;
    if (host) {
      freeIdleMachines(now);
      announceAll(now);
    }
    walkAway(now);
  }, CHECK_MS);

  const startRun = async (station: number, want: "claim" | "again"): Promise<void> => {
    const holding = held();
    if (want === "claim" && holding !== null && holding !== station) {
      console.log(TEXT.stations.holdsAnother(station, holding));
      return;
    }
    const local = locals[station]!;
    // anyone can write a record that shows the machine busy, so only the host's word beside it holds a claim back
    if (want === "claim" && records[station]!.phase !== "idle" && local.heard?.player) {
      console.log(TEXT.stations.inUse(station));
      return;
    }
    const run = records[station]!.run + 1;
    // a second press would replace the seed the host is about to accept; a forged record can leave a press unsettled, so it holds only as long as the queue keeps one
    if (local.pending && Date.now() - local.pending.pressedAt < PRESS_KEPT_MS) return;
    const press: Press = { run, seed: crypto.randomUUID(), runId: null, pressedAt: Date.now() };
    local.pending = press;
    if (options.scores) {
      const started = await options.scores.server.startRun().catch((error: unknown) => {
        if (local.pending === press) local.pending = null;
        throw error;
      });
      if (started.ok) {
        press.seed = started.value.seed;
        press.runId = started.value.runId;
      } else console.warn(TEXT.stations.unscored(started.message));
      // the host's word on the run came while the server answered, so the press has nothing left to ask
      if (local.pending !== press) return;
    }
    requests.send({ station, want, run, seed: press.seed } satisfies StationRequest);
  };

  return {
    claim: (station) => startRun(station, "claim"),
    again: (station) => startRun(station, "again"),
    leave(station) {
      requests.send({ station, want: "leave", run: records[station]!.run });
    },
    input(station, input) {
      const { session } = locals[station]!;
      return session?.mine === true && records[station]!.phase === "playing" ? session.input(input) : false;
    },
    view(station) {
      const record = records[station]!;
      const session = locals[station]!.session;
      const state = session?.state() ?? null;
      const scoreChecked =
        record.phase === "over" && state !== null && runEnded(options.game, state) && options.game.score(state) === record.score;
      return { station, record, state, mine: session?.mine === true, scoreChecked };
    },
    held,
    dispose() {
      disposed = true;
      clearInterval(playTimer);
      clearInterval(checkTimer);
      scene.Off("one-shot", hearHost);
      sessions.dispose();
      owned.dispose();
    },
  };
}
