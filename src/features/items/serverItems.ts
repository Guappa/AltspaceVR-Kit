import { outcomeOf } from "../../math/items/actions.ts";
import { type Holdings, readHoldings } from "../../math/items/holdings.ts";
import {
  MOST_ASKS_AT_ONCE,
  OWN_HOLDER,
  partnerDetail,
  type ServerKept,
  serverKeptProblems,
  sharedHolders,
} from "../../math/items/serverKept.ts";
import { MATH_TEXT } from "../../math/messages.ts";
import { sameStoredValue } from "../../math/plainData.ts";
import { isCount, isNumber } from "../../math/readers.ts";
import { TEXT } from "../../text.ts";
import { askedAgain, type Fields, type ServerAnswer, type ServerLinkOptions, serverLink } from "../serverLink.ts";
import { type HoldingsListener, type ItemEvent, type Items, listenersOf, refuse, sendable } from "./actions.ts";

export interface ServerItemsOptions extends ServerLinkOptions, ServerKept {
  // what the server's src/world/items.ts calls them
  name: string;
}

export interface ServerItems extends Items {
  // asks the server what is held now, after another player gave something or this one played on another device
  refresh(): Promise<ServerAnswer<Holdings>>;
  // the account another player names to give this one something; null until the server's first answer
  account(): string | null;
}

// what a player does meanwhile goes up together, so steady pressing stays inside the server's limit for one address
export const ASK_EVERY_MS = 2_000;
// the last one outlasts the minute that limit counts over
export const ITEMS_AGAIN_MS: readonly number[] = [3_000, 15_000, 45_000];
// after a failure the page asks for a fresh copy by itself after this, twice as long each time up to the most
export const REFRESH_AGAIN_MS = 5_000;
const MOST_REFRESH_AGAIN_MS = 5 * 60_000;
// a refusal from an older copy than this may be out of date, so the page fetches a new one
export const STALE_AFTER_MS = 5_000;

interface Ask {
  number: number;
  action: string;
  details: Record<string, unknown>;
}

interface Served {
  held: Holdings;
  turnedDown: ReadonlyMap<number, string>;
  account: string;
  owner: boolean;
  now: number;
}

function readTurnedDown(value: unknown): Map<number, string> | null {
  if (!Array.isArray(value)) return null;
  const entries = value as [unknown, unknown][];
  const isReadable = entries.every((entry) => Array.isArray(entry) && isCount(entry[0]) && typeof entry[1] === "string");
  return isReadable ? new Map(entries as [number, string][]) : null;
}

function readServed({ held: packed, turnedDown: down, account, owner, now }: Fields): Served | null {
  const held = readHoldings(packed);
  const turnedDown = readTurnedDown(down);
  if (!held || !turnedDown || typeof account !== "string" || typeof owner !== "boolean" || !isNumber(now)) return null;
  return { held, turnedDown, account, owner, now };
}

// Items the world's own server keeps between visits: it runs every action itself, so a changed page gets nothing by asking.
export function wireServerItems(scene: Pick<BS.Scene, "GetRoleToken">, options: ServerItemsOptions): ServerItems {
  const problems = serverKeptProblems(options);
  if (problems.length > 0) throw new Error(TEXT.items.badRules(problems));
  const link = serverLink(scene, options);
  const visit = crypto.randomUUID();
  const visible = [OWN_HOLDER, ...sharedHolders(options)];
  let served: Served | null = null;
  // false until the server's first answer, and again after it fell silent, when what it did last isn't known
  let isCurrent = false;
  // how far this device's clock is ahead of the server's
  let aheadMs = 0;
  let waiting: Ask[] = [];
  let asked = 0;
  let shown: Holdings | null = null;
  let refreshers: ((answer: ServerAnswer<Holdings>) => void)[] = [];
  let isAsking = false;
  let isDisposed = false;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let refreshAfterMs = REFRESH_AGAIN_MS;
  let lastAskedAt = 0;
  let answeredAt = 0;
  const holdingsHeard = listenersOf<Parameters<HoldingsListener>>();
  const actionsHeard = listenersOf<[ItemEvent]>();

  const outcome = (holdings: Holdings, { action, details }: Omit<Ask, "number">) =>
    outcomeOf(options, action, {
      by: OWN_HOLDER,
      owner: served?.owner === true,
      details,
      holdings,
      now: Date.now() - aheadMs,
    });
  // this page can't see what a partner holds, so only the server works out an action with one
  const isForeseen = (action: string): boolean => partnerDetail(options, action) === undefined;
  const foreseen = (held: Holdings): Holdings =>
    waiting
      .filter(({ action }) => isForeseen(action))
      .reduce((holdings, ask) => {
        const result = outcome(holdings, ask);
        return result.ok ? result.holdings : holdings;
      }, held);
  const show = (): void => {
    if (!served) return;
    const previous = shown;
    const next = foreseen(served.held);
    if (previous && sameStoredValue(previous, next)) return;
    shown = next;
    holdingsHeard.tell(next, previous);
  };
  const tell = ({ action, details }: Ask, refused: string | null): void =>
    actionsHeard.tell({ by: OWN_HOLDER, action, details, refused });

  const settle = (batch: readonly Ask[], answer: Served): void => {
    served = answer;
    isCurrent = true;
    answeredAt = Date.now();
    aheadMs = answeredAt - answer.now;
    refreshAfterMs = REFRESH_AGAIN_MS;
    waiting = waiting.filter((ask) => !batch.includes(ask));
    show();
    for (const ask of batch) tell(ask, answer.turnedDown.get(ask.number) ?? null);
  };
  const giveUp = (reason: string): void => {
    isCurrent = false;
    const unanswered = waiting;
    waiting = [];
    show();
    for (const ask of unanswered) tell(ask, TEXT.items.serverSilent);
    if (isDisposed || reason === "play-mode") return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refresh(), refreshAfterMs);
    refreshAfterMs = Math.min(2 * refreshAfterMs, MOST_REFRESH_AGAIN_MS);
  };

  const askOnce = async (): Promise<void> => {
    const batch = waiting.slice(0, MOST_ASKS_AT_ONCE);
    const told = refreshers;
    refreshers = [];
    // asks up to here are answered or given up, so the server turns away a late copy of one
    const settled = (batch[0]?.number ?? asked + 1) - 1;
    const answer = await askedAgain(ITEMS_AGAIN_MS, () =>
      link.read("/items", { items: options.name, visit, settled, asks: batch }, readServed),
    );
    if (answer.ok) settle(batch, answer.value);
    else giveUp(answer.reason);
    for (const hear of told) hear(answer.ok ? { ok: true, value: shown ?? answer.value.held } : answer);
  };
  // one request at a time, so answers arrive in order and whatever was asked meanwhile goes up together
  const askAll = async (): Promise<void> => {
    if (isAsking) return;
    isAsking = true;
    while (waiting.length > 0 || refreshers.length > 0) {
      const early = lastAskedAt + ASK_EVERY_MS - Date.now();
      if (early > 0) await new Promise((resolve) => setTimeout(resolve, early));
      lastAskedAt = Date.now();
      await askOnce();
    }
    isAsking = false;
  };
  const refresh = (): Promise<ServerAnswer<Holdings>> =>
    new Promise((resolve) => {
      refreshers.push(resolve);
      void askAll();
    });
  void refresh();
  const refreshIfStale = (): void => {
    if (Date.now() - answeredAt > STALE_AFTER_MS && refreshers.length === 0) void refresh();
  };

  const keptOnServer = refuse("notKeptHere", TEXT.items.keptOnServer);
  return {
    act(action, details = {}) {
      if (isDisposed || !isCurrent || !shown) return refuse("notReady", TEXT.items.waitingForServer);
      const sent = sendable(action, details);
      if (!sent.ok) return refuse("badRequest", sent.explanation);
      const ask = { number: asked + 1, action, details: sent.details };
      if (isForeseen(action)) {
        const result = outcome(shown, ask);
        if (!result.ok) {
          refreshIfStale();
          return refuse(result.refusal, result.explanation);
        }
        if (Object.keys(result.holdings).some((holder) => !visible.includes(holder)))
          return refuse("badRequest", MATH_TEXT.items.outOfReach(action));
      }
      asked += 1;
      waiting = [...waiting, ask];
      show();
      void askAll();
      return { sent: true };
    },
    holdings: () => shown ?? {},
    change: () => keptOnServer,
    reset: () => false,
    subscribe(listener) {
      if (shown) listener(shown, null);
      return holdingsHeard.add(listener);
    },
    onAction: actionsHeard.add,
    refresh,
    account: () => served?.account ?? null,
    // what the player was already shown as done still goes up
    dispose() {
      isDisposed = true;
      clearTimeout(refreshTimer);
      holdingsHeard.clear();
      actionsHeard.clear();
    },
  };
}
