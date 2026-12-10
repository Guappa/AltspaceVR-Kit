import type { BuildStamp } from "../../src/net/index.ts";
import { advance, join, Network, type Player } from "./fakeRoom.ts";

export const BUILD: BuildStamp = { id: "a1b2c3d", builtAt: 1_799_000_000_000, compatibility: 1, version: "1.0.0" };
const SETTLE_MS = 6000;

// two-digit ids, so the room sorts its players in the order they are made and the first one hosts
export const playerOf = (index: number): Player => ({ uid: `uid-${10 + index}`, name: `Player ${index}` });

export async function arcadeRoom(count: number): Promise<Network> {
  const network = new Network(BUILD);
  await join(network, playerOf(0), BUILD);
  await advance(SETTLE_MS);
  for (let index = 1; index < count; index++) await join(network, playerOf(index), BUILD);
  await advance(SETTLE_MS);
  return network;
}
