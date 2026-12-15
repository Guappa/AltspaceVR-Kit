export const BOARD_SIZE = 100;

// a world's `shown` for a board: how many of its top rows any read answers, whatever limit the caller asks
export const isShown = (shown: unknown): boolean =>
  shown === undefined || (Number.isInteger(shown) && (shown as number) >= 1 && (shown as number) <= BOARD_SIZE);

export const shownRows = (shown: number | undefined, limit: number): number => Math.min(limit, shown ?? BOARD_SIZE);

export interface BoardEntry {
  player: string;
  name: string;
  score: number;
  reachedAt: number;
}

// a higher score first; of two equal scores, whoever reached it first; the player id settles the rest so every read agrees
export const compareEntries = (first: BoardEntry, second: BoardEntry): number =>
  second.score - first.score || first.reachedAt - second.reachedAt || first.player.localeCompare(second.player);

export function placeOnBoard(board: readonly BoardEntry[], entry: BoardEntry, size = BOARD_SIZE): BoardEntry[] {
  return [...board.filter((held) => held.player !== entry.player), entry].sort(compareEntries).slice(0, size);
}

// the best `size` of entries read one at a time, so a long source never sits in memory whole
export function topOf(entries: Iterable<BoardEntry>, size = BOARD_SIZE): BoardEntry[] {
  const top: BoardEntry[] = [];
  for (const entry of entries) {
    if (top.length === size && compareEntries(entry, top.at(-1)!) >= 0) continue;
    const after = top.findIndex((held) => compareEntries(entry, held) < 0);
    top.splice(after === -1 ? top.length : after, 0, entry);
    if (top.length > size) top.pop();
  }
  return top;
}

export function rankOf(board: readonly BoardEntry[], player: string): number | null {
  const index = board.findIndex((entry) => entry.player === player);
  return index === -1 ? null : index + 1;
}
