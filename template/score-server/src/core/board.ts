export const BOARD_SIZE = 100;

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

export function rankOf(board: readonly BoardEntry[], player: string): number | null {
  const index = board.findIndex((entry) => entry.player === player);
  return index === -1 ? null : index + 1;
}
