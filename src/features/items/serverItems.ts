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
import { MOST_SAVE_AGAIN_MS, RUN_AGAIN_MS, SAVE_AGAIN_MS } from "../scoreServer.ts";
import { askedAgain, type Fields, mayPass, type ServerAnswer, type ServerLinkOptions, serverLink } from "../serverLink.ts";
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
  let refreshAfterMs = SAVE_AGAIN_MS;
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
    aheadMs = Date.now() - answer.now;
    refreshAfterMs = SAVE_AGAIN_MS;
    waiting = waiting.filter((ask) => !batch.includes(ask));
    show();
    for (const ask of batch) tell(ask, answer.turnedDown.get(ask.number) ?? null);
  };
  const giveUp = (willPass: boolean): void => {
    isCurrent = false;
    const unanswered = waiting;
    waiting = [];
    show();
    for (const ask of unanswered) tell(ask, TEXT.items.serverSilent);
    if (!willPass) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refresh(), refreshAfterMs);
    refreshAfterMs = Math.min(2 * refreshAfterMs, MOST_SAVE_AGAIN_MS);
  };

  const askOnce = async (): Promise<void> => {
    const batch = waiting.slice(0, MOST_ASKS_AT_ONCE);
    const told = refreshers;
    refreshers = [];
    // asks up to here are answered or given up, so the server turns away a late copy of one
    const settled = (batch[0]?.number ?? asked + 1) - 1;
    const answer = await askedAgain(RUN_AGAIN_MS, () =>
      link.read("/items", { items: options.name, visit, settled, asks: batch }, readServed),
    );
    if (!isDisposed) {
      if (answer.ok) settle(batch, answer.value);
      else giveUp(mayPass(answer));
    }
    for (const hear of told) hear(answer.ok ? { ok: true, value: shown ?? answer.value.held } : answer);
  };
  // one request at a time, so answers arrive in order and whatever was asked meanwhile goes up together
  const askAll = async (): Promise<void> => {
    if (isAsking) return;
    isAsking = true;
    while (waiting.length > 0 || refreshers.length > 0) await askOnce();
    isAsking = false;
  };
  const refresh = (): Promise<ServerAnswer<Holdings>> =>
    new Promise((resolve) => {
      refreshers.push(resolve);
      void askAll();
    });
  void refresh();

  const keptOnServer = refuse("notKeptHere", TEXT.items.keptOnServer);
  return {
    act(action, details = {}) {
      if (!isCurrent || !shown) return refuse("notReady", TEXT.items.waitingForServer);
      const sent = sendable(action, details);
      if (!sent.ok) return refuse("badRequest", sent.explanation);
      const ask = { number: asked + 1, action, details: sent.details };
      if (isForeseen(action)) {
        const result = outcome(shown, ask);
        if (!result.ok) return refuse(result.refusal, result.explanation);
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
    dispose() {
      isDisposed = true;
      waiting = [];
      clearTimeout(refreshTimer);
      holdingsHeard.clear();
      actionsHeard.clear();
    },
  };
}
