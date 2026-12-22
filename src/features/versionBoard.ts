import type { UpdateNotice } from "../net/updates.ts";
import { TEXT } from "../text.ts";
import { type BoardPanel, board } from "../ui/board.ts";
import type { BoardPart, BoardValues } from "../ui/boardLayout.ts";
import type { Theme } from "../ui/theme.ts";
import type { CardLayout } from "../ui/card.ts";
import { pageReleaseStatus } from "../ui/pageBoards/release.ts";

export interface ReleaseNotes {
  // what players see or can do since the minor before, in their words
  notes: readonly string[];
  // a patch keeps its minor's notes and adds at most one line of its own, keyed by its patch number
  patches?: Readonly<Record<number, string>>;
}

// a world's hand-written notes, keyed by minor version ("0.1")
export type NotesByMinor = Readonly<Record<string, ReleaseNotes>>;

// what a board of about 380 x 400 px holds: this many notes, each short enough to wrap onto two rows at most
export const NOTES_FIT: NotesFit = { lines: 6, characters: 70 };

interface ParsedVersion {
  minor: string;
  patch: number;
  // a pre-release (anything after a "-") is a test build of the release it leads up to
  preview: boolean;
}

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/;

function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION_PATTERN.exec(version);
  if (!match) return null;
  return { minor: `${match[1]}.${match[2]}`, patch: Number(match[3]), preview: match[4] !== undefined };
}

const minorOrder = (minor: string): number[] => minor.split(".").map(Number);

function newestMinor(notes: NotesByMinor): string | null {
  const newestFirst = Object.keys(notes).sort((left, right) => {
    const [leftMajor = 0, leftMinor = 0] = minorOrder(left);
    const [rightMajor = 0, rightMinor = 0] = minorOrder(right);
    return rightMajor - leftMajor || rightMinor - leftMinor;
  });
  return newestFirst[0] ?? null;
}

// The version a player reads: a test build names the release whose notes it previews, never its build id.
export function shownVersion(notes: NotesByMinor, version: string): string {
  const parsed = parseVersion(version);
  return parsed?.preview ? (newestMinor(notes) ?? version) : version;
}

// The minor's notes and the newest patch line up to this patch; a test build previews the newest notes, the draft of its release.
export function notesFor(notes: NotesByMinor, version: string): readonly string[] {
  const parsed = parseVersion(version);
  if (!parsed) return [];
  const minor = parsed.preview ? newestMinor(notes) : parsed.minor;
  const entry = minor === null ? undefined : notes[minor];
  if (!entry) return [];
  const upTo = parsed.preview ? Number.POSITIVE_INFINITY : parsed.patch;
  const patches = entry.patches ?? {};
  const newestPatch = Object.keys(patches)
    .map(Number)
    .filter((patch) => patch <= upTo)
    .sort((left, right) => right - left)[0];
  return newestPatch === undefined ? entry.notes : [...entry.notes, patches[newestPatch]!];
}

export interface NotesFit {
  lines: number;
  characters: number;
}

// What keeps a version's notes off its board, for the world's build to stop on, which runs no typecheck; null when they show and fit.
export function notesProblem(notes: NotesByMinor, version: string, fit: NotesFit = NOTES_FIT): string | null {
  const lines: unknown = notesFor(notes, version);
  if (!Array.isArray(lines) || lines.some((line) => typeof line !== "string" || line.includes("\n")))
    return TEXT.versions.notLines(version);
  if (lines.length === 0) return TEXT.versions.noNotes(version);
  if (lines.length > fit.lines) return TEXT.versions.tooManyNotes(version, lines.length, fit.lines);
  const long = (lines as string[]).find((line) => line.length > fit.characters);
  return long === undefined ? null : TEXT.versions.noteTooLong(long, fit.characters);
}

export type VersionStanding =
  | { kind: "current" }
  // a newer build the page plays on beside until its player rejoins, or one it can't follow, so it only watches
  | { kind: "newer" | "rejoin"; version: string }
  // the loaded scene isn't the one the page was built with, so the page holds the game
  | { kind: "sceneBehind" };

// the world's own words; a version comes empty when the newer build's isn't known
export interface VersionWords {
  title(version: string): string;
  note(line: string): string;
  // a newer build the page plays on beside while a game is under way, as a rejoin now would end the game
  afterGame(version: string): string;
  rejoin(version: string): string;
  sceneBehind: string;
}

export interface VersionStatus {
  standing(): VersionStanding;
  // what a stale page says in place of its notes, null while it is current
  message(): string | null;
  // whether this page still plays: a notice offers to keep playing only then, and otherwise only to rejoin
  playsOn(): boolean;
  // `playing` says whether a game is under way, which a rejoin to a compatible build waits for
  follow(notice: UpdateNotice, playing?: () => boolean): void;
  holdForScene(): void;
  onChange(listener: () => void): () => void;
  dispose(): void;
}

// a game's end shows on a board only through the status, so it looks this often while a newer build waits on one
const GAME_CHECK_MS = 1000;

function messageFor(standing: VersionStanding, words: VersionWords, playing: boolean): string | null {
  switch (standing.kind) {
    case "current":
      return null;
    case "newer":
      return playing ? words.afterGame(standing.version) : words.rejoin(standing.version);
    case "rejoin":
      return words.rejoin(standing.version);
    case "sceneBehind":
      return words.sceneBehind;
  }
}

// One standing for everything that tells the player about versions, so the board and any notice always agree.
export function versionStatus(words: VersionWords): VersionStatus {
  let disposed = false;
  let standing: VersionStanding = { kind: "current" };
  let playing = (): boolean => false;
  let watchingGame: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of listeners) listener();
  };
  const become = (next: VersionStanding): void => {
    if (disposed) return;
    standing = next;
    tell();
  };
  // the message turns from "after this game" to "now" as the game ends, and back if another starts on this build
  const watchGame = (): void => {
    if (disposed || watchingGame !== null) return;
    let wasPlaying = playing();
    watchingGame = setInterval(() => {
      if (standing.kind !== "newer") {
        clearInterval(watchingGame!);
        watchingGame = null;
        return;
      }
      if (playing() === wasPlaying) return;
      wasPlaying = !wasPlaying;
      tell();
    }, GAME_CHECK_MS);
  };
  return {
    standing: () => standing,
    message: () => messageFor(standing, words, playing()),
    playsOn: () => standing.kind === "current" || standing.kind === "newer",
    follow(notice, gameUnderWay = () => false) {
      if (standing.kind === "rejoin" || standing.kind === "sceneBehind") return;
      if (notice.kind === "incompatible") {
        become({ kind: "rejoin", version: notice.version });
        return;
      }
      playing = gameUnderWay;
      become({ kind: "newer", version: notice.version });
      watchGame();
    },
    holdForScene: () => become({ kind: "sceneBehind" }),
    onChange(listener) {
      if (!disposed) listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      disposed = true;
      if (watchingGame !== null) clearInterval(watchingGame);
      watchingGame = null;
      listeners.clear();
    },
  };
}

export function releaseStatusDisplay(setup: VersionBoardSetup): { root: HTMLElement; dispose(): void } {
  const display = pageReleaseStatus();
  const refresh = (): void =>
    display.set({
      title: setup.words.title(shownVersion(setup.notes, setup.version)),
      notes: notesFor(setup.notes, setup.version).map(setup.words.note),
      message: setup.status.message(),
    });
  refresh();
  const stop = setup.status.onChange(refresh);
  return { root: display.root, dispose: stop };
}

export interface VersionBoardSetup {
  version: string;
  notes: NotesByMinor;
  words: VersionWords;
  status: VersionStatus;
  fit?: CardLayout["fit"];
}

const noteKey = (index: number): string => `note ${index}`;

// The notes side and the message side of a version board, each under the version, for a world's check of how they fit.
export function versionBoardParts(theme: Theme, noteCount: number): { notes: BoardPart[]; message: BoardPart[] } {
  // a test build's version carries its build id, long enough to need a second row
  const titled = { kind: "line", key: "title", variant: theme.type.title } as const;
  const notes = Array.from({ length: noteCount }, (_unused, index) => ({
    kind: "line" as const,
    key: noteKey(index),
    variant: theme.type.note,
    gapAbove: theme.spacing.section,
  }));
  // a later message lands unseen, as every change on a showing board does
  const message = {
    kind: "line",
    key: "message",
    variant: theme.type.notice,
    gapAbove: theme.spacing.section,
    fadeChanges: true,
  } as const;
  return { notes: [titled, ...notes], message: [titled, message] };
}

export const versionNotesValues = (title: string, lines: readonly string[], words: VersionWords): BoardValues => ({
  lines: Object.fromEntries([["title", title], ...lines.map((line, index) => [noteKey(index), words.note(line)])]),
});

export const versionMessageValues = (title: string, message: string): BoardValues => ({ lines: { title, message } });

// The page's version over its notes on a paper board, which fade out for the status's message once the page is stale and never come back.
export function versionBoard(opened: BoardPanel, theme: Theme, { version, notes, words, status, fit }: VersionBoardSetup): void {
  const lines = notesFor(notes, version);
  const parts = versionBoardParts(theme, lines.length);
  const slowly = { face: "paper", shownAtStart: false, fade: theme.fades.slow, fit } as const;
  const notesBoard = board(opened, theme, { ...slowly, layout: parts.notes });
  const messageBoard = board(opened, theme, { ...slowly, layout: parts.message });
  const title = words.title(shownVersion(notes, version));
  notesBoard.set(versionNotesValues(title, lines, words));
  let stale = false;
  const show = (): void => {
    const said = status.message();
    if (said === null) {
      notesBoard.show(true);
      return;
    }
    messageBoard.set(versionMessageValues(title, said));
    if (stale) return;
    stale = true;
    notesBoard.show(false, () => messageBoard.show(true));
  };
  show();
  status.onChange(show);
}
