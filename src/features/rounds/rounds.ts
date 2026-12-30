import { fairRandomInt } from "../../math/random.ts";
import { type Asker, wireHostedRecord } from "../../net/hostedRecord.ts";
import type { HostedRoom } from "../../net/room.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import {
  EMPTY_ROUND,
  isBotUid,
  type Joiner,
  type RoundPhase,
  type RoundRecord,
  type RoundRequest,
  nameIn,
  partyOf,
  readRound,
  readRoundRequest,
} from "./record.ts";
import * as rule from "./rules.ts";

export type { Joiner, RoundPhase, RoundPlayer, RoundRecord } from "./record.ts";
export { botUid } from "./record.ts";
export { lastSideStanding, type RoleBook, type RoleRule, type RoundBots, type Verdict } from "./rules.ts";

export interface RoundOptions extends Partial<rule.RoundRules> {
  // the space-state key of the round's record
  path: string;
  // the one-shot tag players' requests travel under
  tag: string;
  roles: rule.RoleBook;
  // a player gone from the room this long is out of the round, so a short dropout keeps their place
  absentSeconds?: number;
}

export interface PlayerShown extends Joiner {
  number: number;
  out: boolean;
  isBot: boolean;
  // null while this page's player isn't to know
  role: string | null;
  side: string | null;
}

export interface RoundView {
  id: number;
  phase: RoundPhase;
  seed: number;
  secondsLeft: number | null;
  joined: readonly Joiner[];
  players: readonly PlayerShown[];
  // this page's player in the round, null when they aren't in it
  me: PlayerShown | null;
  // where this page's player stands: in play, out of the round, or waiting for one
  standing: "waiting" | "playing" | "out";
  winner: string | null;
}

export type RoundRefusal = "underWay" | "tooFew" | "ownerUnknown";
export type RoundAnswer = { sent: true } | { sent: false; refusal: RoundRefusal; explanation: string };
export type RoundListener = (view: RoundView, previous: RoundView | null, live: boolean) => void;

export interface Rounds {
  // during a round this waits for the next; players who name the same party are dealt the same role
  join(party?: string): void;
  // out of the queue, and out of the round when in it
  leave(): void;
  start(): RoundAnswer;
  // these two are the host's, for the world's own rules; false on any other page and when nothing changes
  putOut(uid: string): boolean;
  finish(verdict: rule.Verdict): boolean;
  // the true role, for the rules a page runs; show players only what view() gives
  roleOf(uid: string): string | null;
  view(): RoundView;
  subscribe(listener: RoundListener): () => void;
  dispose(): void;
}

const FEATURE = "Rounds";
export const ROUND_DEFAULTS = {
  minPlayers: 2,
  maxPlayers: 12,
  gatherSeconds: 20,
  resultSeconds: 20,
  roundSeconds: null,
  bots: null,
  timeUp: { winner: null },
} as const;
const ABSENT_SECONDS = 15;
// a page that hasn't stepped for this long (another hosted, or it was frozen) no longer knows since when anyone is gone
const FORGETS_MS = 5000;

function viewOf(round: RoundRecord, rules: rule.RoundRules, uid: string | undefined, now: number): RoundView {
  const mine = rule.playerIn(round, uid);
  const lasts = {
    waiting: null,
    gathering: rules.gatherSeconds,
    playing: rules.roundSeconds,
    result: rules.resultSeconds,
  }[round.phase];
  const isKnown = (role: string, whose: string): boolean => {
    const { knownTo = "self" } = rules.roles[role]!;
    if (whose === uid || round.phase === "result" || knownTo === "everyone") return true;
    return knownTo === "side" && mine !== undefined && rule.sideOf(rules.roles, mine.role) === rule.sideOf(rules.roles, role);
  };
  const players = round.players.map(({ role, ...player }) => {
    const known = isKnown(role, player.uid);
    return {
      ...player,
      isBot: isBotUid(player.uid),
      role: known ? role : null,
      side: known ? rule.sideOf(rules.roles, role) : null,
    };
  });
  const isPlaying = round.phase === "playing" && mine !== undefined;
  return {
    id: round.id,
    phase: round.phase,
    seed: round.seed,
    secondsLeft: lasts === null ? null : Math.max(0, lasts - (now - round.since) / 1000),
    joined: round.joined,
    players,
    me: players.find((player) => player.uid === uid) ?? null,
    standing: isPlaying ? (mine.out ? "out" : "playing") : "waiting",
    winner: round.winner,
  };
}

// Rounds the host runs: players join, roles or teams are dealt, players go out, a side wins and the next round opens.
export async function wireRounds(scene: BS.Scene, store: Store, room: HostedRoom, options: RoundOptions): Promise<Rounds> {
  const { path, tag, absentSeconds = ABSENT_SECONDS, ...given } = options;
  const minPlayers = given.minPlayers ?? ROUND_DEFAULTS.minPlayers;
  const rules: rule.RoundRules = {
    ...ROUND_DEFAULTS,
    ownerMinPlayers: minPlayers,
    decide: rule.lastSideStanding(options.roles),
    ...given,
  };
  const problems = rule.roundProblems(rules);
  if (problems.length > 0) throw new Error(TEXT.rounds.badOptions(problems));
  const roles = new Set(Object.keys(rules.roles));
  // a join sent again after the player changed their mind would undo it, so only the last wish is kept alive
  let wish: RoundRequest | null = null;
  const missingSince = new Map<string, number>();

  let steppedAt = 0;

  const stillAround = (round: RoundRecord, now: number): Set<string> => {
    if (now - steppedAt > FORGETS_MS) missingSince.clear();
    steppedAt = now;
    const present = room.room();
    const uids = [...round.joined, ...round.players].map(({ uid }) => uid);
    return new Set(
      uids.filter((uid) => {
        if (isBotUid(uid)) return true;
        if (present.has(uid)) missingSince.delete(uid);
        else if (!missingSince.has(uid)) missingSince.set(uid, now);
        return present.has(uid) || now - missingSince.get(uid)! < absentSeconds * 1000;
      }),
    );
  };
  const step = (round: RoundRecord, now: number): RoundRecord => {
    const around = stillAround(round, now);
    const gone = [...round.joined, ...round.players].filter(({ uid }) => !around.has(uid));
    const kept = gone.reduce((left, { uid }) => rule.leave(left, uid, rules, now), round);
    return rule.pass(kept, rules, { present: room.room(), around }, now, fairRandomInt);
  };
  const leastFor = (isOwner: boolean): number => (isOwner ? rules.ownerMinPlayers : rules.minPlayers);
  const isDealtIn = (round: RoundRecord, id: number, uid: string | undefined): boolean =>
    round.id === id && rule.playerIn(round, uid) !== undefined;
  const joinedAs = (round: RoundRecord): Joiner | undefined => round.joined.find(({ uid }) => uid === room.me());
  const isInPlay = (round: RoundRecord): boolean => round.phase === "playing" && rule.playerIn(round, room.me())?.out === false;

  const serve = (round: RoundRecord, request: RoundRequest, { uid, owner }: Asker, now: number): RoundRecord => {
    if (request.want === "join")
      return isDealtIn(round, request.round, uid)
        ? round
        : rule.join(round, { uid, name: nameIn(room.nameOf(uid)), party: request.party });
    if (request.want === "leave") return rule.leave(round, uid, rules, now);
    return request.round === round.id ? rule.begin(round, rules, room.room(), leastFor(owner), now, fairRandomInt) : round;
  };

  const record = await wireHostedRecord<RoundRecord, RoundRequest>(scene, store, room, {
    path,
    tag,
    feature: FEATURE,
    initial: EMPTY_ROUND,
    read: (stored) => readRound(stored, roles),
    readRequest: readRoundRequest,
    answered(request, round) {
      if (request.want === "start") return round.id !== request.round || round.phase === "playing" || round.phase === "result";
      if (request !== wish) return true;
      const joined = joinedAs(round);
      if (request.want === "leave") return joined === undefined && !isInPlay(round);
      return joined?.party === request.party || isDealtIn(round, request.round, room.me());
    },
    serve,
    step,
  });

  const shown = (round: RoundRecord): RoundView => viewOf(round, rules, room.me(), record.now());
  const refuse = (refusal: RoundRefusal, explanation: string): RoundAnswer => ({ sent: false, refusal, explanation });
  const askTo = (request: RoundRequest): void => {
    wish = request;
    record.ask(request);
  };
  return {
    join(party) {
      const { id, phase } = record.value();
      // a press during a round is for the next one
      const round = phase === "playing" || phase === "result" ? id + 1 : id;
      askTo({ want: "join", round, party: partyOf(party) });
    },
    leave: () => askTo({ want: "leave" }),
    start() {
      const round = record.value();
      const { id, phase } = round;
      if (phase === "playing" || phase === "result") return refuse("underWay", TEXT.rounds.underWay);
      const owns = record.ownsHere();
      const needed = leastFor(owns === true);
      const readyFor = (least: number): number => rule.unitsIn(rule.seated(round, rules, room.room(), least)).length;
      const ready = readyFor(needed);
      if (ready < needed) {
        const isEnoughForOwner = readyFor(rules.ownerMinPlayers) >= rules.ownerMinPlayers;
        if (owns === null && isEnoughForOwner) return refuse("ownerUnknown", TEXT.rounds.ownerUnknown(needed));
        return refuse("tooFew", TEXT.rounds.tooFew(ready, needed));
      }
      record.ask({ want: "start", round: id });
      return { sent: true };
    },
    putOut: (uid) => record.change((round, now) => rule.putOut(round, uid, rules, now)),
    finish: (verdict) => record.change((round, now) => rule.finish(round, verdict, now)),
    roleOf: (uid) => rule.playerIn(record.value(), uid)?.role ?? null,
    view: () => shown(record.value()),
    subscribe: (listener) =>
      record.subscribe((round, previous, live) => listener(shown(round), previous && shown(previous), live)),
    dispose: () => record.dispose(),
  };
}
