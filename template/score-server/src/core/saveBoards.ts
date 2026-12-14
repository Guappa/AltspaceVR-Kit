import { BOARD_SIZE, type BoardEntry, compareEntries, placeOnBoard, rankOf } from "./board.ts";
import { parsedOrNull, type SaveDefinitions } from "./saves.ts";
import type { ScoreStore } from "./store.ts";
import type { BoardScore } from "../world/saveRules.ts";

// a save board's top list is rebuilt from every kept save at most this often, so a read costs no storage at all between
export const SAVE_BOARD_REFRESH_MS = 5 * 60 * 1000;

export interface TopList {
  entries: BoardEntry[];
  refreshedAt: number;
}

export interface BoardPlace {
  rank: number | null;
  score: number | null;
}

export interface SaveBoards {
  // null for a board no slot feeds
  top(board: string): TopList | null;
  // puts a just-kept save on every board its slot feeds and answers the player's place on each
  placed(slot: string, player: string, name: string, data: string, savedAt: number): Record<string, BoardPlace>;
}

interface Feed {
  slot: string;
  score: BoardScore;
}

function entryFor(feed: Feed, player: string, name: string, save: unknown, savedAt: number, at: number): BoardEntry | null {
  const score = feed.score(save, savedAt, at);
  return score === null || !Number.isFinite(score) ? null : { player, name, score, reachedAt: savedAt };
}

// Boards scored by the world's own function from each player's latest kept save, never from a number a page sends.
export function saveBoards(saves: SaveDefinitions, store: Pick<ScoreStore, "slotSaves">, now: () => number): SaveBoards {
  const feeds = new Map<string, Feed>();
  for (const [slot, definition] of Object.entries(saves))
    for (const [board, score] of Object.entries(definition.boards ?? {})) feeds.set(board, { slot, score });
  const cache = new Map<string, TopList>();

  const rebuilt = (board: string, feed: Feed, at: number): TopList => {
    const entries = store
      .slotSaves(feed.slot)
      .flatMap((kept) => entryFor(feed, kept.player, kept.name, parsedOrNull(kept.data), kept.savedAt, at) ?? [])
      .sort(compareEntries)
      .slice(0, BOARD_SIZE);
    const fresh = { entries, refreshedAt: at };
    cache.set(board, fresh);
    return fresh;
  };

  const current = (board: string, feed: Feed): TopList => {
    const at = now();
    const held = cache.get(board);
    return held && at - held.refreshedAt < SAVE_BOARD_REFRESH_MS ? held : rebuilt(board, feed, at);
  };

  // a full list knows no one past its end, so only a listed player sinking below that end lets someone unknown in
  const fallsPastKnown = (held: TopList, player: string, entry: BoardEntry | null): boolean => {
    if (held.entries.length < BOARD_SIZE || !held.entries.some((kept) => kept.player === player)) return false;
    return entry === null || compareEntries(entry, held.entries.at(-1)!) > 0;
  };

  // a score saved again unchanged keeps the time it was reached, so resaving it neither loses a tie nor forces a rebuild
  const keepingReached = (held: TopList, entry: BoardEntry | null): BoardEntry | null => {
    const listed = entry && held.entries.find((kept) => kept.player === entry.player);
    return entry && listed && listed.score === entry.score ? { ...entry, reachedAt: listed.reachedAt } : entry;
  };

  const withSave = (board: string, feed: Feed, held: TopList, player: string, saved: BoardEntry | null, savedAt: number): TopList => {
    const entry = keepingReached(held, saved);
    if (fallsPastKnown(held, player, entry)) return rebuilt(board, feed, savedAt);
    const entries = entry ? placeOnBoard(held.entries, entry) : held.entries.filter((kept) => kept.player !== player);
    const placed = { ...held, entries };
    cache.set(board, placed);
    return placed;
  };

  return {
    top(board) {
      const feed = feeds.get(board);
      return feed ? current(board, feed) : null;
    },
    placed(slot, player, name, data, savedAt) {
      const places: Record<string, BoardPlace> = {};
      for (const [board, feed] of feeds) {
        if (feed.slot !== slot) continue;
        const entry = entryFor(feed, player, name, parsedOrNull(data), savedAt, savedAt);
        const { entries } = withSave(board, feed, current(board, feed), player, entry, savedAt);
        places[board] = { rank: rankOf(entries, player), score: entry?.score ?? null };
      }
      return places;
    },
  };
}
