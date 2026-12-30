import { add, length, subtract, type Vec3, vec } from "../../math/geometry.ts";
import type { HostedRoom } from "../../net/room.ts";
import { errorCode } from "../../sdk/errors.ts";
import type { Store } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import { type FollowerReached, type FollowOrder, orderText, wireFollowers } from "../followers.ts";
import { type Look, openEyes, type Sightline } from "./eyes.ts";

export interface Seen<Name extends string> {
  name: Name;
  // a player's head, a bot's feet
  at: Vec3;
  metres: number;
  // within sightMetres with nothing in the way; only the nearest few are looked for
  inSight: boolean;
}

// both lists nearest first
export interface Surroundings<Name extends string> {
  // `name` is the player's uid
  players: readonly Seen<string>[];
  // the other bots in play
  bots: readonly Seen<Name>[];
}

export interface Bot<Name extends string, Memory> {
  readonly name: Name;
  readonly at: Vec3;
  readonly order: FollowOrder | null;
  // how long it has been under that order, so one that can't get there is noticed
  readonly orderSeconds: number;
  // what it got to under that order; a player, who may walk off, only at the first turn after it got to them
  readonly reached: FollowerReached | null;
  // the world's own notes, kept by the page that runs the bots; the next host begins new ones
  readonly memory: Memory;
}

export interface BotOptions<Name extends string, Memory> {
  // the one-shot tag arrivals travel under
  tag: string;
  // the object that carries the bot graph
  eyes: BS.GameObject;
  // every bot there can be, by its object's name in the scene
  bodies: Readonly<Record<Name, BS.GameObject>>;
  // who is in play now; every page asks for itself, so work it out from what every page knows
  playing(): readonly Name[];
  // on every page, for each bot at first and then when it changes: show or put away its model
  onPlaying(name: Name, isPlaying: boolean): void;
  // the host's: the notes a bot starts with
  begin(name: Name): Memory;
  // the host's, at each of the bot's turns: what it does next; return `bot.order` to carry on
  think(bot: Bot<Name, Memory>, around: Surroundings<Name>): FollowOrder | null;
  // how often a bot thinks with a player within nearMetres, and how often otherwise
  nearSeconds?: number;
  farSeconds?: number;
  nearMetres?: number;
  // 0 looks for nobody, which saves the scene the work
  sightMetres?: number;
  // how high above its feet a bot looks from
  eyeHeight?: number;
}

export interface Bots<Name extends string> {
  // the host's: an order at once, as after a hit; false when nothing was sent
  order(name: Name, order: FollowOrder | null): boolean;
  dispose(): void;
}

interface Mind<Memory> {
  memory: Memory;
  thinksAt: number;
}

interface Errand {
  since: number;
  reached: FollowerReached | null;
}

interface Turn {
  askedAt: number;
  // whose turn it is, and whom each line asked about was from and to
  names: Set<string>;
  lines: { bot: string; other: string }[];
}

const NEAR_SECONDS = 0.25;
const FAR_SECONDS = 1;
const NEAR_METRES = 30;
const SIGHT_METRES = 25;
const EYE_HEIGHT = 1.5;
// more lines for each bot than this cost the scene more than a bot gains by them
const LOOKED_FOR = 4;
const BEAT_MS = 250;
const SILENT_SECONDS = 5;
// a slow scene gets this long before the question counts as lost and is asked again
const ANSWER_WAIT_MS = 2000;
// a host that takes over first lets the bots rest this long, as only a new order is told of again when it is reached
const TAKE_OVER_MS = 1000;
// a new point this close to the last one isn't worth telling the whole room about
const SAME_SPOT_METRES = 0.5;

// The bots a room needs so that people and bots together fill `places`; the last ones give way first as players arrive.
export const botsToFill = <Name extends string>(names: readonly Name[], places: number, people: number): Name[] =>
  names.slice(0, Math.max(0, places - people));

const isSameOrder = (one: FollowOrder | null, other: FollowOrder | null): boolean => {
  if (one && other && "spot" in one && "spot" in other) return length(subtract(one.spot, other.spot)) < SAME_SPOT_METRES;
  return orderText(one) === orderText(other);
};

const others = <Name extends string>(from: Vec3, places: Iterable<readonly [Name, Vec3]>, own: string): Seen<Name>[] =>
  [...places]
    .filter(([name]) => name !== own)
    .map(([name, at]) => ({ name, at, metres: length(subtract(at, from)), inSight: false }))
    .sort((one, other) => one.metres - other.metres);

// Characters that act by the world's own rules: the host's page thinks for all of them, and the follower graph walks them.
export function wireBots<Name extends string, Memory>(
  scene: BS.Scene,
  store: Store,
  room: HostedRoom,
  options: BotOptions<Name, Memory>,
): Bots<Name> {
  const { nearSeconds = NEAR_SECONDS, farSeconds = FAR_SECONDS, nearMetres = NEAR_METRES } = options;
  const { sightMetres = SIGHT_METRES, eyeHeight = EYE_HEIGHT } = options;
  const names = Object.keys(options.bodies) as Name[];
  const minds = new Map<Name, Mind<Memory>>();
  // what each got to under the order this page gave it as host; none for an order left by the host before it
  const errands = new Map<Name, Errand>();
  const unseen = new Set<Name>();
  let shown: ReadonlySet<Name> | null = null;
  let places: Look | null = null;
  let turn: Turn = { askedAt: 0, names: new Set(), lines: [] };
  let askedSince: number | null = null;
  let isReported = false;
  const eyesOf = (feet: Vec3): Vec3 => add(feet, vec(0, eyeHeight, 0));

  const followers = wireFollowers(scene, store, room, {
    tag: options.tag,
    followers: options.bodies,
    onReached(name, reached) {
      const [errand, mind] = [errands.get(name), minds.get(name)];
      if (errand) errand.reached = reached;
      if (mind) mind.thinksAt = 0;
    },
  });
  const give = (name: Name, order: FollowOrder | null): boolean => {
    const before = orderText(followers.orderOf(name));
    if (!followers.order(name, order)) return false;
    // the graph passes over an order it is under already, so an arrival under it still stands
    if (orderText(order) !== before) errands.set(name, { since: Date.now(), reached: null });
    return true;
  };

  const showChanges = (): void => {
    const playing = new Set(options.playing());
    for (const name of names) if (shown?.has(name) !== playing.has(name)) options.onPlaying(name, playing.has(name));
    shown = playing;
  };
  const isRunning = (): boolean => room.isHost() && !room.watchOnly;
  const inPlay = (look: Look): [Name, Vec3][] =>
    names.flatMap((name) => {
      const at = look.bodies.get(name);
      return shown?.has(name) && at ? [[name, at]] : [];
    });
  const isWithinSight = ({ metres }: Seen<string>): boolean => metres < sightMetres;

  const surroundingsOf = (name: Name, at: Vec3, look: Look): Surroundings<Name> => ({
    players: others(eyesOf(at), look.players, name),
    bots: others(at, inPlay(look), name),
  });
  const nearestOf = ({ players, bots }: Surroundings<Name>): Seen<string>[] =>
    [...players, ...bots]
      .filter(isWithinSight)
      .sort((one, other) => one.metres - other.metres)
      .slice(0, LOOKED_FOR);
  // the world's own code: one bot's fault must not stop the others
  const guarded = (name: Name, work: () => void): void => {
    try {
      work();
    } catch (error) {
      console.warn(TEXT.bots.thinkFailed(name, errorCode(error)));
    }
  };
  const start = (name: Name, now: number): void => {
    const isTakenOver = !errands.has(name) && followers.orderOf(name) !== null;
    if (isTakenOver) followers.order(name, null);
    if (!errands.has(name)) errands.set(name, { since: now, reached: null });
    // spread over a far turn, so a room full of bots never thinks all at once
    const wait = (names.indexOf(name) / names.length) * farSeconds * 1000 + (isTakenOver ? TAKE_OVER_MS : 0);
    guarded(name, () => minds.set(name, { memory: options.begin(name), thinksAt: now + wait }));
  };
  // asks with the lines for the bots whose turn it is, from where everyone was a beat ago
  const ask = (look: Look | null, now: number): void => {
    const lines: Sightline[] = [];
    turn = { askedAt: now, names: new Set(), lines: [] };
    for (const [name, at] of look ? inPlay(look) : []) {
      const mind = minds.get(name);
      if (!mind) start(name, now);
      if (!mind || mind.thinksAt > now + BEAT_MS / 2) continue;
      turn.names.add(name);
      const around = surroundingsOf(name, at, look!);
      for (const other of nearestOf(around)) {
        turn.lines.push({ bot: name, other: other.name });
        lines.push({ from: eyesOf(at), to: around.players.includes(other) ? other.at : eyesOf(other.at) });
      }
    }
    eyes.look(lines);
  };
  const think = (name: Name, at: Vec3, mind: Mind<Memory>, look: Look): void => {
    const { players, bots } = surroundingsOf(name, at, look);
    const clear = new Set(turn.lines.flatMap(({ bot, other }, index) => (bot === name && look.clear[index] ? [other] : [])));
    const mark = <Other extends string>(other: Seen<Other>): Seen<Other> => ({ ...other, inSight: clear.has(other.name) });
    const isNear = players[0] !== undefined && players[0].metres <= nearMetres;
    mind.thinksAt = turn.askedAt + (isNear ? nearSeconds : farSeconds) * 1000;
    const errand = errands.get(name)!;
    const { reached } = errand;
    if (reached !== null && "uid" in reached) errand.reached = null;
    const order = followers.orderOf(name);
    const bot = { name, at, order, orderSeconds: (Date.now() - errand.since) / 1000, reached, memory: mind.memory };
    const next = options.think(bot, { players: players.map(mark), bots: bots.map(mark) });
    if (!isSameOrder(order, next)) give(name, next);
  };

  const eyes = openEyes(scene, options.eyes, (look) => {
    askedSince = null;
    isReported = false;
    if (!isRunning()) return;
    places = look;
    for (const name of names) {
      const at = look.bodies.get(name);
      if (!shown?.has(name)) continue;
      if (at === undefined && !unseen.has(name)) {
        unseen.add(name);
        console.warn(TEXT.bots.bodyUnseen(name));
      }
      const mind = minds.get(name);
      if (at && mind && turn.names.has(name)) guarded(name, () => think(name, at, mind, look));
    }
  });

  const beat = (): void => {
    showChanges();
    if (!isRunning()) {
      minds.clear();
      errands.clear();
      places = null;
      askedSince = null;
      return;
    }
    for (const name of names) {
      if (shown?.has(name)) continue;
      minds.delete(name);
      errands.delete(name);
      if (followers.orderOf(name) !== null) followers.order(name, null);
    }
    if (shown?.size === 0) {
      askedSince = null;
      return;
    }
    const now = Date.now();
    const isWaiting = askedSince !== null && now - turn.askedAt < ANSWER_WAIT_MS;
    askedSince ??= now;
    if (!isReported && now - askedSince >= SILENT_SECONDS * 1000) {
      isReported = true;
      console.warn(TEXT.bots.eyesSilent(SILENT_SECONDS));
    }
    if (!isWaiting) ask(places, now);
  };
  const timer = setInterval(beat, BEAT_MS);
  showChanges();
  return {
    order: give,
    dispose() {
      clearInterval(timer);
      eyes.dispose();
      followers.dispose();
    },
  };
}
