import { type ItemPlace, type ServerKept, slotsOf } from "../../src/math/index.ts";

const HAT_PRICE = 50;
const DAILY_COINS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
const SHELF: ItemPlace = { holder: "shop", container: "shelf" };

const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
const diary = (holder: string): ItemPlace => ({ holder, container: "diary" });

// The README's example, as a world would list it in src/world/items.ts.
export const EXAMPLE_ITEMS: Readonly<Record<string, ServerKept>> = {
  keepsakes: {
    rules: {
      kinds: { coin: {}, straw_hat: { most: 1, categories: ["head"] }, daily: {} },
      containers: { bag: { slots: 2 }, head: { slots: 1, accepts: ["head"] }, purse: {}, diary: { slots: 1 }, shelf: {} },
    },
    shared: ["shop"],
    starts: {
      me: { purse: [{ kind: "coin", count: 60 }] },
      shop: { shelf: [{ kind: "straw_hat", count: 1 }] },
    },
    partners: { give: "to" },
    actions: {
      buyHat: ({ by }) => [
        { do: "take", from: purse(by), kind: "coin", count: HAT_PRICE },
        { do: "move", from: SHELF, kind: "straw_hat", count: 1, to: bag(by) },
      ],
      wear: ({ by, details }) => [
        { do: "swap", from: bag(by), slot: Number(details.slot), to: { holder: by, container: "head" }, toSlot: 0 },
      ],
      daily: ({ by, holdings, now }) => {
        const last = slotsOf(holdings, diary(by))[0]?.data as { at: number } | undefined;
        if (last && now - last.at < DAY_MS) return { refuse: "Come back tomorrow for more." };
        const data = { at: now };
        return [
          last ? { do: "alter", at: diary(by), slot: 0, data } : { do: "add", to: diary(by), kind: "daily", count: 1, data },
          { do: "add", to: purse(by), kind: "coin", count: DAILY_COINS },
        ];
      },
      give: ({ by, details }) => [{ do: "move", from: bag(by), slot: Number(details.slot), to: bag(String(details.to)) }],
      restock: ({ owner }) =>
        owner ? [{ do: "add", to: SHELF, kind: "straw_hat", count: 1 }] : { refuse: "Only the shop's owner restocks it." },
    },
  },
};
