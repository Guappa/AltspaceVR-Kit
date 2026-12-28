import { type Asker, wireHostedRecord } from "../../net/hostedRecord.ts";
import type { HostedRoom } from "../../net/room.ts";
import { jsonBytes } from "../../sdk/oneShots.ts";
import { type Store, sameStoredValue } from "../../sdk/store.ts";
import { TEXT } from "../../text.ts";
import {
  checkRules,
  type HoldingsListener,
  type ItemEvent,
  type Items,
  type ItemsOptions,
  listenersOf,
  outcomeOf,
  refuse,
} from "./actions.ts";
import { itemsAfter } from "./changes.ts";
import type { Holdings } from "./holdings.ts";
import {
  DETAILS_BYTES,
  HELD_BYTES,
  heldBytes,
  isSameAsk,
  isServed,
  type ItemRequest,
  type ItemsRecord,
  type LastServed,
  lastOf,
  packItems,
  readItemRequest,
  readItems,
  type ServedAsk,
  withLast,
  withServed,
} from "./record.ts";

export interface RoomItemsOptions extends ItemsOptions {
  // the space-state key of the record, and the one-shot tag players' asks travel under
  path: string;
  tag: string;
}

const NEARLY_FULL = 0.8;

// Items the room's host keeps for everyone: every page sees them all, and two players after one item can't both get it.
export async function wireRoomItems(scene: BS.Scene, store: Store, room: HostedRoom, options: RoomItemsOptions): Promise<Items> {
  checkRules(options.rules);
  const starts = options.starts ?? {};
  const startBytes = heldBytes(starts);
  if (startBytes > HELD_BYTES) throw new Error(TEXT.items.startsTooLarge(startBytes, HELD_BYTES));
  // this player's asks the host hasn't answered yet, sent one at a time so they are served in order
  let waiting: ItemRequest[] = [];
  let visit = 0;
  let asked = 0;
  let hasWarnedSize = false;
  // a crowd can push a player's last ask out of the record before their page has seen the answer
  const servedHere = new Map<string, LastServed>();
  const holdingsHeard = listenersOf<Parameters<HoldingsListener>>();
  const actionsHeard = listenersOf<[ItemEvent]>();

  const tooMuch = (before: Holdings, after: Holdings): boolean => {
    const bytes = heldBytes(after);
    if (bytes > HELD_BYTES * NEARLY_FULL && !hasWarnedSize) {
      hasWarnedSize = true;
      console.warn(TEXT.items.nearlyFull(bytes, HELD_BYTES));
    }
    return bytes > HELD_BYTES && bytes > heldBytes(before);
  };
  const outcome = (held: Holdings, { action, details }: ItemRequest, { uid, owner }: Asker, now: number) => {
    const result = outcomeOf(options, action, { by: uid, owner, details, holdings: held, now });
    return result.ok && tooMuch(held, result.holdings)
      ? { ok: false as const, refusal: "tooMuch" as const, explanation: TEXT.items.tooMuch }
      : result;
  };

  const record = await wireHostedRecord<ItemsRecord, ItemRequest>(scene, store, room, {
    path: options.path,
    tag: options.tag,
    feature: "Items",
    initial: { held: starts, last: [], recent: [] },
    read: readItems,
    pack: packItems,
    readRequest: readItemRequest,
    answered: (request, value) => isServed(request, lastOf(value, room.me())),
    dropped(request) {
      if (waiting[0] !== request) return;
      // what was asked after it may build on it, so none of them is sent now
      const unanswered = waiting;
      waiting = [];
      show();
      for (const ask of unanswered) tell(ask, TEXT.items.unanswered);
    },
    serve(value, request, asker, now) {
      if (isServed(request, lastOf(value, asker.uid))) return value;
      const servedBefore = servedHere.get(asker.uid);
      if (servedBefore && isServed(request, servedBefore)) return withLast(value, servedBefore);
      const result = outcome(value.held, request, asker, now);
      const refused = result.ok ? null : result.explanation;
      const { visit: askVisit, number } = request;
      servedHere.set(asker.uid, { by: asker.uid, visit: askVisit, number, refused: refused !== null });
      return withServed(value, { ...request, by: asker.uid, refused }, result.ok ? result.holdings : value.held);
    },
  });

  const mine = (uid: string): Asker => ({ uid, owner: record.ownsHere() === true });
  // what the room holds once the asks on their way are done, so a press shows at once
  const foreseen = (): Holdings => {
    const uid = room.me();
    if (uid === undefined) return record.value().held;
    return waiting.reduce((held, ask) => {
      const result = outcome(held, ask, mine(uid), record.now());
      return result.ok ? result.holdings : held;
    }, record.value().held);
  };
  let shown = foreseen();
  const show = (): void => {
    const previous = shown;
    const next = foreseen();
    if (sameStoredValue(previous, next)) return;
    shown = next;
    holdingsHeard.tell(next, previous);
  };
  const tell = ({ action, details }: ItemRequest, refused: string | null, by = room.me()): void => {
    if (by !== undefined) actionsHeard.tell({ by, action, details, refused });
  };

  const refusalOf = (ask: ItemRequest, { last, recent }: ItemsRecord): string | null => {
    const uid = room.me();
    const told = recent.find((entry) => entry.by === uid && isSameAsk(entry, ask));
    if (told) return told.refused;
    const isRefused = last.some((entry) => entry.by === uid && entry.refused && isSameAsk(entry, ask));
    return isRefused ? TEXT.items.turnedDown : null;
  };
  const unsubscribe = record.subscribe((value, previous, live) => {
    const uid = room.me();
    const answered = waiting.filter((ask) => isServed(ask, lastOf(value, uid)));
    waiting = waiting.filter((ask) => !answered.includes(ask));
    show();
    for (const ask of answered) tell(ask, refusalOf(ask, value));
    const isNews = (ask: ServedAsk): boolean => {
      if (!live || previous === null || ask.refused !== null || isServed(ask, lastOf(previous, ask.by))) return false;
      return ask.by !== uid || !answered.some((mineDone) => isSameAsk(mineDone, ask));
    };
    for (const ask of value.recent.filter(isNews)) tell(ask, null, ask.by);
    if (answered.length > 0 && waiting[0]) record.ask(waiting[0]);
  });

  return {
    act(action, details = {}) {
      const uid = room.me();
      if (room.watchOnly) return refuse("watchOnly", TEXT.items.watchOnly);
      if (uid === undefined) return refuse("notReady", TEXT.items.notReady);
      const bytes = jsonBytes(details);
      if (bytes > DETAILS_BYTES) return refuse("badRequest", TEXT.items.detailsTooLong(action, bytes, DETAILS_BYTES));
      // the host sees them as JSON, so this page's own check does too
      const sent = JSON.parse(JSON.stringify(details)) as Record<string, unknown>;
      // a device whose clock is behind the player's last one still counts on from it
      if (visit === 0) visit = Math.max(Date.now(), (lastOf(record.value(), uid)?.visit ?? 0) + 1);
      const request = { visit, number: asked + 1, action, details: sent };
      const result = outcome(shown, request, mine(uid), record.now());
      if (!result.ok) {
        const mayBeOwner = result.refusal === "notAllowed" && record.ownsHere() === null;
        if (mayBeOwner && outcome(shown, request, { uid, owner: true }, record.now()).ok)
          return refuse("ownerUnknown", TEXT.items.ownerUnknown);
        return refuse(result.refusal, result.explanation);
      }
      asked += 1;
      waiting = [...waiting, request];
      show();
      if (waiting[0] === request) record.ask(request);
      return { sent: true };
    },
    holdings: () => shown,
    change(changes) {
      if (!room.isHost() || room.watchOnly) return refuse("notHost", TEXT.items.notHost);
      const { held } = record.value();
      const result = itemsAfter(options.rules, held, changes);
      if (!result.ok) return refuse(result.refusal, result.explanation);
      if (tooMuch(held, result.holdings)) return refuse("tooMuch", TEXT.items.tooMuch);
      record.change((value) => ({ ...value, held: result.holdings }));
      return { sent: true };
    },
    reset: () => record.change((value) => ({ ...value, held: starts })),
    subscribe(listener) {
      listener(shown, null);
      return holdingsHeard.add(listener);
    },
    onAction: actionsHeard.add,
    dispose() {
      unsubscribe();
      record.dispose();
      holdingsHeard.clear();
      actionsHeard.clear();
    },
  };
}
