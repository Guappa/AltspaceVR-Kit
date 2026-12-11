import { guardOwned, type OwnedKey } from "../../net/owned.ts";
import { wireRequests } from "../../net/requests.ts";
import type { HostedRoom } from "../../net/room.ts";
import { type DeterministicGame, runEnded } from "../../net/session/game.ts";
import { type GameSession, type SessionOptions, wireSessions } from "../../net/session/sessions.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import type { RunCounted, ScoreServer } from "../scoreServer.ts";
import { freeingDue, STATION_FREEING, type StationFreeing, servedRecord } from "./host.ts";
import {
  idleStation,
  readStationRecord,
  readStationRequest,
  type StationRecord,
  type StationRequest,
  stationAnswered,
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
  // the one-shot tag; requests travel as `${tag}:ask` and the runs as `${tag}:play`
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
const sessionIdOf = (station: number, run: number): string => `${station}:${run}`;

interface Local<State, Input> {
  session: GameSession<State, Input> | null;
  // the run this page last started here and its score server id; one from an earlier visit is let go
  started: { run: number; runId: string | null } | null;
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
    started: null,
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
  const requests = wireRequests(scene, room, {
    tag: `${options.tag}:ask`,
    read: (message) => readStationRequest(message, options.count),
    answered: (request) =>
      stationAnswered(request, records[request.station]!, room.me(), holdsAnother(room.me(), request.station)),
  });

  // a run the record has moved past, or that went to someone else, is no longer this page's to submit
  const forgetPassedRun = (local: Local<State, Input>, record: StationRecord): void => {
    const { started } = local;
    if (!started || record.run < started.run) return;
    if (record.run !== started.run || record.player !== room.me()) local.started = null;
  };

  const sync = (station: number, fresh: boolean): void => {
    const record = records[station]!;
    const local = locals[station]!;
    const phaseKey = `${record.run}:${record.phase}`;
    if (phaseKey !== local.phaseKey) {
      local.phaseKey = phaseKey;
      local.phaseSeenAt = Date.now();
      local.reportedOver = false;
      local.awaySince = null;
    }
    forgetPassedRun(local, record);
    const id = sessionIdOf(station, record.run);
    if (record.phase === "idle" || (local.session && local.session.id !== id)) {
      if (local.session) sessions.close(local.session.id);
      local.session = null;
    }
    if (record.phase === "idle" || local.session || !record.player) return;
    if (record.player === room.me() && local.started?.run !== record.run) {
      requests.send({ station, want: "leave", run: record.run });
      return;
    }
    local.session = sessions.open(id, record.seed, record.player, fresh && record.phase === "playing");
  };

  const apply = (station: number, next: StationRecord): void => {
    records[station] = next;
    sync(station, true);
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
      sync(station, live);
    });
  }

  requests.serve((request, by) => {
    const next = servedRecord(records[request.station]!, request, by, holdsAnother(by, request.station));
    if (next === null) {
      console.log(TEXT.stations.turnedDown(request.want, request.station, room.nameOf(by)));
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

  const playTimer = setInterval(playOn, options.tickMs);
  const checkTimer = setInterval(() => {
    const now = Date.now();
    if (room.isHost()) freeIdleMachines(now);
    walkAway(now);
  }, CHECK_MS);

  const startRun = async (station: number, want: "claim" | "again"): Promise<void> => {
    const holding = held();
    if (want === "claim" && holding !== null && holding !== station) {
      console.log(TEXT.stations.holdsAnother(station, holding));
      return;
    }
    const run = records[station]!.run + 1;
    let seed: string = crypto.randomUUID();
    let runId: string | null = null;
    if (options.scores) {
      const started = await options.scores.server.startRun();
      if (started.ok) {
        seed = started.value.seed;
        runId = started.value.runId;
      } else console.warn(TEXT.stations.unscored(started.message));
    }
    locals[station]!.started = { run, runId };
    requests.send({ station, want, run, seed } satisfies StationRequest);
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
      clearInterval(playTimer);
      clearInterval(checkTimer);
      sessions.dispose();
      owned.dispose();
    },
  };
}
