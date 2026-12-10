import { isCount } from "../../math/readers.ts";
import { type Fields, fieldsOf, type ServerAnswer, type ServerLinkOptions, serverLink } from "../serverLink.ts";

export interface SeatItems {
  seat: number;
  items: string[];
  // what is left in the deal's pile
  left: number;
}

export interface ShownSeat {
  seat: number;
  items: string[];
}

export interface DealShown {
  // the seats whose holders showed them, read from the server, so no page can fake another's
  shown: ShownSeat[];
  // every seat someone holds in the deal
  held: number[];
}

export interface ServerDeals {
  // this player's own items in the deal: dealt on the first ask, the same on every later one, more when `count` grows
  items(game: string, dealId: string, seat: number, count?: number): Promise<ServerAnswer<SeatItems>>;
  // shows this player's seat to everyone, at the end of a round
  show(game: string, dealId: string): Promise<ServerAnswer<ShownSeat[]>>;
  shown(game: string, dealId: string): Promise<ServerAnswer<DealShown>>;
}

const isItems = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

function readShownSeats(value: unknown): ShownSeat[] | null {
  if (!Array.isArray(value)) return null;
  const seats = value.map(fieldsOf);
  return seats.every((seat) => seat && isCount(seat.seat) && isItems(seat.items)) ? (seats as unknown as ShownSeat[]) : null;
}

function readSeatItems(value: Fields): SeatItems | null {
  const { seat, items, left } = value;
  return isCount(seat) && isItems(items) && isCount(left) ? { seat, items, left } : null;
}

function readDealShown(value: Fields): DealShown | null {
  const shown = readShownSeats(value.shown);
  const held = Array.isArray(value.held) && value.held.every(isCount) ? value.held : null;
  return shown && held ? { shown, held } : null;
}

// Secrets the world's score server deals: each seat's items reach only the page whose role token holds the seat.
export function serverDeals(scene: Pick<BS.Scene, "GetRoleToken">, options: ServerLinkOptions): ServerDeals {
  const link = serverLink(scene, options);
  return {
    items: (game, dealId, seat, count) => link.read("/deal/items", { game, dealId, seat, count }, readSeatItems),
    show: (game, dealId) => link.read("/deal/show", { game, dealId }, (value) => readShownSeats(value.shown)),
    shown: (game, dealId) => link.read("/deal/shown", { game, dealId }, readDealShown),
  };
}
