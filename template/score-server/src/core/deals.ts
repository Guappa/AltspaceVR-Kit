import { type RandomBelow, shuffled } from "../kit/math/shuffle.ts";
import { type Refused, refuse } from "./refusals.ts";

const NAME = /^[A-Za-z0-9_-]{1,40}$/;
const LONGEST_ITEM = 40;

// A pile the server shuffles for each deal and hands out a seat at a time, so no page sees another seat's items.
export interface DealDefinition {
  // every item in the pile, each a short id the page knows how to draw
  pile: readonly string[];
  // what a seat is dealt when it first asks
  hand: number;
  // the most a seat may hold, draws included
  mostItems: number;
  seats: number;
}

export interface DealSeat {
  // the account holding the seat, from its role token
  player: string;
  items: string[];
  // the holder showed it, so every page may read it from the server
  shown: boolean;
}

export interface Deal {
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
  const { pile, hand, mostItems, seats } = definition;
  if (!NAME.test(name)) return `the deal name "${name}" must be 1 to 40 letters, digits, - or _`;
  if (pile.length === 0 || pile.some((item) => item.length === 0 || item.length > LONGEST_ITEM))
    return `${name}: the pile needs items, each 1 to ${LONGEST_ITEM} characters`;
  if (!isWhole(seats, 1) || !isWhole(hand, 0) || !isWhole(mostItems, hand))
    return `${name}: seats must be at least 1, hand 0 or more, and mostItems no less than hand`;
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

export const newDeal = (definition: DealDefinition, randomBelow: RandomBelow): Deal => ({
  order: shuffled(definition.pile, randomBelow),
  next: 0,
  seats: Array<DealSeat | null>(definition.seats).fill(null),
});

// The seat goes to the first account that asks for it, one seat an account, and holds `count` items once dealt.
export function seatDealt(
  definition: DealDefinition,
  deal: Deal,
  request: { seat: number; player: string; count?: number },
): Deal | Refused {
  const { seat, player } = request;
  if (seat >= definition.seats) return refuse("bad-request", "seat");
  const held = deal.seats[seat];
  if (held && held.player !== player) return refuse("seat-taken");
  if (!held && deal.seats.some((other) => other?.player === player)) return refuse("holds-another-seat");
  const count = request.count ?? Math.max(definition.hand, held?.items.length ?? 0);
  if (count < (held?.items.length ?? 0) || count > definition.mostItems) return refuse("too-many-items");
  const drawn = count - (held?.items.length ?? 0);
  if (deal.next + drawn > deal.order.length) return refuse("pile-empty");
  const items = [...(held?.items ?? []), ...deal.order.slice(deal.next, deal.next + drawn)];
  const seats = deal.seats.map((kept, index) => (index === seat ? { player, items, shown: held?.shown ?? false } : kept));
  return { ...deal, next: deal.next + drawn, seats };
}

export function seatShown(deal: Deal, player: string): Deal | Refused {
  if (!deal.seats.some((seat) => seat?.player === player)) return refuse("not-in-deal");
  return { ...deal, seats: deal.seats.map((seat) => (seat?.player === player ? { ...seat, shown: true } : seat)) };
}

export const shownSeats = (deal: Deal): ShownSeat[] =>
  deal.seats.flatMap((seat, index) => (seat?.shown ? [{ seat: index, items: seat.items }] : []));
