import { type RandomBelow, shuffled } from "../kit/math/shuffle.ts";
import { type Refused, refuse } from "./refusals.ts";

const NAME = /^[A-Za-z0-9_-]{1,40}$/;
const LONGEST_ITEM = 40;
const LONGEST_ACCOUNT = 200;

// A pile the server shuffles for each deal and hands out a seat at a time, so no page sees another seat's items.
export interface DealDefinition {
  // every item in the pile, each a short id the page knows how to draw
  pile: readonly string[];
  // what a seat is dealt when it first asks
  hand: number;
  // the most items one ask adds past the hand; which turn may draw is the game's to decide
  mostDraw: number;
  // the most a seat may hold, draws included
  mostItems: number;
  seats: number;
}

// one entry a seat: the account its items go to, or null for a seat nobody holds this deal
export type Roster = ReadonlyArray<string | null>;

export interface DealSeat {
  items: string[];
  // the holder showed it, so every page may read it from the server
  shown: boolean;
}

export interface Deal {
  // the account that started the deal
  dealer: string;
  roster: Roster;
  order: string[];
  // where the next draw comes from in `order`
  next: number;
  seats: Array<DealSeat | null>;
}

export interface ShownSeat {
  seat: number;
  items: string[];
}

const isWhole = (value: number, least: number): boolean => Number.isSafeInteger(value) && value >= least;

function definitionProblem(name: string, definition: DealDefinition): string | null {
  const { pile, hand, mostDraw, mostItems, seats } = definition;
  if (!NAME.test(name)) return `the deal name "${name}" must be 1 to 40 letters, digits, - or _`;
  if (pile.length === 0 || pile.some((item) => item.length === 0 || item.length > LONGEST_ITEM))
    return `${name}: the pile needs items, each 1 to ${LONGEST_ITEM} characters`;
  if (!isWhole(seats, 1) || !isWhole(hand, 0) || !isWhole(mostDraw, 0) || !isWhole(mostItems, hand))
    return `${name}: seats must be at least 1, hand and mostDraw 0 or more, and mostItems no less than hand`;
  if (hand * seats > pile.length) return `${name}: the pile holds ${pile.length} items, too few to deal ${hand} to ${seats} seats`;
  return null;
}

// What's wrong with a world's deals, for the host to stop on before it deals a single hand.
export function dealsProblem(deals: Readonly<Record<string, DealDefinition>>): string | null {
  for (const [name, definition] of Object.entries(deals)) {
    const problem = definitionProblem(name, definition);
    if (problem) return problem;
  }
  return null;
}

const isAccount = (entry: unknown): entry is string =>
  typeof entry === "string" && entry.length > 0 && entry.length <= LONGEST_ACCOUNT;

// one entry a seat, at least one account, and no account in two seats
export function isRoster(definition: DealDefinition, roster: readonly unknown[]): roster is Roster {
  const accounts = roster.filter((entry) => entry !== null);
  return (
    roster.length === definition.seats &&
    accounts.length > 0 &&
    accounts.every(isAccount) &&
    new Set(accounts).size === accounts.length
  );
}

export const newDeal = (definition: DealDefinition, randomBelow: RandomBelow, seated: { dealer: string; roster: Roster }): Deal => ({
  dealer: seated.dealer,
  roster: seated.roster,
  order: shuffled(definition.pile, randomBelow),
  next: 0,
  seats: Array<DealSeat | null>(definition.seats).fill(null),
});

// A seat is dealt only to the account its roster names, and holds `count` items once dealt.
export function seatDealt(
  definition: DealDefinition,
  deal: Deal,
  request: { seat: number; player: string; count?: number },
): Deal | Refused {
  const { seat, player } = request;
  if (seat >= definition.seats) return refuse("bad-request", "seat");
  if (deal.roster[seat] !== player) return refuse("not-your-seat");
  const held = deal.seats[seat];
  const holding = held?.items.length ?? 0;
  const count = request.count ?? Math.max(definition.hand, holding);
  if (count < holding || count > definition.mostItems) return refuse("too-many-items");
  const drawn = count - holding;
  if (drawn > (held ? 0 : definition.hand) + definition.mostDraw) return refuse("draw-too-large");
  if (deal.next + drawn > deal.order.length) return refuse("pile-empty");
  const items = [...(held?.items ?? []), ...deal.order.slice(deal.next, deal.next + drawn)];
  const seats = deal.seats.map((kept, index) => (index === seat ? { items, shown: held?.shown ?? false } : kept));
  return { ...deal, next: deal.next + drawn, seats };
}

export function seatShown(deal: Deal, player: string): Deal | Refused {
  const seat = deal.roster.indexOf(player);
  if (seat < 0 || !deal.seats[seat]) return refuse("not-in-deal");
  return { ...deal, seats: deal.seats.map((kept, index) => (index === seat && kept ? { ...kept, shown: true } : kept)) };
}

export const shownSeats = (deal: Deal): ShownSeat[] =>
  deal.seats.flatMap((seat, index) => (seat?.shown ? [{ seat: index, items: seat.items }] : []));
