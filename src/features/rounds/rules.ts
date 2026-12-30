import { type RandomBelow, shuffled } from "../../math/random.ts";
import { TEXT } from "../../text.ts";
import { botUid, EMPTY_ROUND, isBotUid, type Joiner, type RoundPlayer, type RoundRecord } from "./record.ts";

export interface RoleRule {
  // the side the role wins with; its own name when left out
  side?: string;
  // how many get it, fixed or worked out from how many play, a party counting as one; roles without a count share the rest evenly
  count?: number | ((playing: number) => number);
  // who else is told a player has it before the result; only the player when left out
  knownTo?: "self" | "side" | "everyone";
}

export type RoleBook = Readonly<Record<string, RoleRule>>;

// a round's end; `winner` is a side, or null when nobody won
export interface Verdict {
  winner: string | null;
}

// bots take the places left over as a round begins, up to `fillTo` players in all
export interface RoundBots {
  names: readonly string[];
  fillTo: number;
}

export interface RoundRules {
  roles: RoleBook;
  // a party counts as one, as it takes one role between them
  minPlayers: number;
  maxPlayers: number;
  // the world's owner may start with this many, for trying the game alone
  ownerMinPlayers: number;
  // how long the room waits for more once enough have joined; null waits for someone to press start
  gatherSeconds: number | null;
  resultSeconds: number;
  // they count toward neither minPlayers nor keeping a round open; null plays with people only
  bots: RoundBots | null;
  // null plays on until the round is decided
  roundSeconds: number | null;
  // what the round comes to when its time is up
  timeUp: Verdict;
  // asked after every change and twice a second; null plays on
  decide(round: RoundRecord): Verdict | null;
}

const SEEDS = 2 ** 31;
const QUEUE_LIMIT = 64;

export const sideOf = (roles: RoleBook, role: string): string => roles[role]?.side ?? role;
export const playerIn = (round: RoundRecord, uid: string | undefined): RoundPlayer | undefined =>
  round.players.find((player) => player.uid === uid);

const countOf = ({ count }: RoleRule, players: number): number | undefined =>
  typeof count === "function" ? count(players) : count;

// The rule most games of sides want: the round is over once at most one of the sides it began with has anyone left.
export const lastSideStanding =
  (roles: RoleBook) =>
  (round: RoundRecord): Verdict | null => {
    const sidesOf = (players: readonly RoundPlayer[]): Set<string> => new Set(players.map(({ role }) => sideOf(roles, role)));
    const standing = [...sidesOf(round.players.filter(({ out }) => !out))];
    if (standing.length === 0) return { winner: null };
    return standing.length === 1 && sidesOf(round.players).size > 1 ? { winner: standing[0]! } : null;
  };

export function roundProblems(rules: RoundRules): string[] {
  const problems = TEXT.rounds.problems;
  const { minPlayers, maxPlayers, ownerMinPlayers } = rules;
  const roles = Object.values(rules.roles);
  if (roles.length === 0) return [problems.noRoles];
  const areCounts = [minPlayers, maxPlayers, ownerMinPlayers].every((count) => Number.isInteger(count) && count >= 1);
  if (!areCounts || minPlayers > maxPlayers) return [problems.badPlayers(minPlayers, maxPlayers, ownerMinPlayers)];
  const { bots } = rules;
  if (bots && !(Number.isInteger(bots.fillTo) && bots.fillTo >= 1 && bots.fillTo <= maxPlayers))
    return [problems.badBots(bots.fillTo, maxPlayers)];
  if (bots && new Set(bots.names).size < bots.names.length) return [problems.sameBotName];
  const sharesTheRest = roles.some(({ count }) => count === undefined);
  for (let players = minPlayers; players <= maxPlayers; players++) {
    const counts = roles.map((role) => countOf(role, players) ?? 0);
    if (!counts.every((count) => Number.isInteger(count) && count >= 0)) return [problems.badCount(players)];
    const dealt = counts.reduce((sum, count) => sum + count, 0);
    if (dealt > players) return [problems.tooManyRoles(dealt, players)];
    if (dealt < players && !sharesTheRest) return [problems.tooFewRoles(dealt, players)];
  }
  return [];
}

const unitOf = ({ uid, party }: Joiner): string => (party === null ? `player:${uid}` : `party:${party}`);
export const unitsIn = (joined: readonly Joiner[]): string[] => [...new Set(joined.map(unitOf))];

function rolesFor(roles: RoleBook, units: number, below: RandomBelow): string[] {
  const names = Object.keys(roles);
  // the owner may start with fewer than the roles were checked for, so a count can come out below zero or fill nothing
  const counted = names.flatMap((name) => Array<string>(Math.max(0, countOf(roles[name]!, units) ?? 0)).fill(name));
  const sharing = shuffled(
    names.filter((name) => roles[name]!.count === undefined),
    below,
  );
  return [...Array(units).keys()].map(
    (index) => counted[index] ?? sharing[(index - counted.length) % sharing.length] ?? names[0]!,
  );
}

// Who a round starting now takes: parties whole, keeping a place for each player still needed so one party can't fill it.
export function seated(
  { joined }: RoundRecord,
  { maxPlayers }: RoundRules,
  present: ReadonlySet<string>,
  least: number,
): Joiner[] {
  const here = joined.filter(({ uid }) => present.has(uid));
  const taken: Joiner[] = [];
  for (const unit of unitsIn(here)) {
    const members = here.filter((joiner) => unitOf(joiner) === unit);
    const stillNeeded = Math.max(0, least - unitsIn(taken).length - 1);
    if (taken.length + members.length + stillNeeded <= maxPlayers) taken.push(...members);
  }
  return taken;
}

const botJoiners = ({ bots }: RoundRules, taken: number): Joiner[] =>
  (bots?.names ?? [])
    .slice(0, Math.max(0, (bots?.fillTo ?? 0) - taken))
    .map((name) => ({ uid: botUid(name), name, party: null }));

// Each rule returns the same round when it has nothing to change, which is how the host knows a request was turned down.

export function begin(
  round: RoundRecord,
  rules: RoundRules,
  present: ReadonlySet<string>,
  least: number,
  now: number,
  below: RandomBelow,
): RoundRecord {
  const isOpen = round.phase === "waiting" || round.phase === "gathering";
  const people = seated(round, rules, present, least);
  if (!isOpen || unitsIn(people).length < least) return round;
  const playing = [...people, ...botJoiners(rules, people.length)];
  const units = shuffled(unitsIn(playing), below);
  const roles = rolesFor(rules.roles, units.length, below);
  const numbers = shuffled(
    [...Array(playing.length).keys()].map((index) => index + 1),
    below,
  );
  const players = playing.map((joiner, index) => ({
    ...joiner,
    number: numbers[index]!,
    role: roles[units.indexOf(unitOf(joiner))]!,
    out: false,
  }));
  return {
    ...round,
    phase: "playing",
    since: now,
    seed: below(SEEDS),
    joined: round.joined.filter((joiner) => !playing.includes(joiner)),
    // in the order of their numbers, so a player's place in the list says nothing about their role
    players: players.sort((first, second) => first.number - second.number),
  };
}

export function finish(round: RoundRecord, { winner }: Verdict, now: number): RoundRecord {
  return round.phase === "playing" ? { ...round, phase: "result", since: now, winner } : round;
}

// people who are out would otherwise wait for bots to finish among themselves
const isLeftToBots = ({ players }: RoundRecord): boolean => {
  const standing = players.filter(({ out }) => !out);
  return standing.length > 0 && standing.every(({ uid }) => isBotUid(uid));
};

function judged(round: RoundRecord, rules: RoundRules, now: number): RoundRecord {
  const verdict = round.phase === "playing" ? (rules.decide(round) ?? (isLeftToBots(round) ? rules.timeUp : null)) : null;
  return verdict ? finish(round, verdict, now) : round;
}

export function putOut(round: RoundRecord, uid: string, rules: RoundRules, now: number): RoundRecord {
  const player = playerIn(round, uid);
  if (round.phase !== "playing" || !player || player.out) return round;
  const players = round.players.map((one) => (one === player ? { ...one, out: true } : one));
  return judged({ ...round, players }, rules, now);
}

export function join(round: RoundRecord, joiner: Joiner): RoundRecord {
  const before = round.joined.find(({ uid }) => uid === joiner.uid);
  if (before)
    return before.party === joiner.party
      ? round
      : { ...round, joined: round.joined.map((one) => (one === before ? joiner : one)) };
  return round.joined.length >= QUEUE_LIMIT ? round : { ...round, joined: [...round.joined, joiner] };
}

export function leave(round: RoundRecord, uid: string, rules: RoundRules, now: number): RoundRecord {
  const joined = round.joined.filter((joiner) => joiner.uid !== uid);
  return putOut(joined.length === round.joined.length ? round : { ...round, joined }, uid, rules, now);
}

const nextRound = (round: RoundRecord, now: number): RoundRecord => ({
  ...EMPTY_ROUND,
  id: round.id + 1,
  since: now,
  joined: round.joined,
});

// what time alone changes; `present` is who is in the room, `around` counts those gone only a moment too
export function pass(
  round: RoundRecord,
  rules: RoundRules,
  { present, around }: { present: ReadonlySet<string>; around: ReadonlySet<string> },
  now: number,
  below: RandomBelow,
): RoundRecord {
  const isUp = (seconds: number | null): boolean => seconds !== null && now - round.since >= seconds * 1000;
  if (round.phase === "waiting" || round.phase === "gathering") {
    const ready = seated(round, rules, present, rules.minPlayers);
    const isEnough = unitsIn(ready).length >= rules.minPlayers;
    if (isEnough !== (round.phase === "gathering")) return { ...round, phase: isEnough ? "gathering" : "waiting", since: now };
    const isFull = rules.gatherSeconds !== null && ready.length >= rules.maxPlayers;
    return isEnough && (isFull || isUp(rules.gatherSeconds)) ? begin(round, rules, present, rules.minPlayers, now, below) : round;
  }
  // a round left behind by players who are all gone would keep the next visitors waiting
  if (!round.players.some(({ uid }) => !isBotUid(uid) && around.has(uid))) return nextRound(round, now);
  if (round.phase === "result") return isUp(rules.resultSeconds) ? nextRound(round, now) : round;
  const decided = judged(round, rules, now);
  return decided === round && isUp(rules.roundSeconds) ? finish(round, rules.timeUp, now) : decided;
}
