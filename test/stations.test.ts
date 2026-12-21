import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  type DropAndMergeState,
  type RunSubmission,
  type ServerAnswer,
  type StationOptions,
  type Stations,
  stationAnswered,
  wireStations,
} from "../src/features/index.ts";
import { PRESS_KEPT_MS, replayRun } from "../src/net/index.ts";
import { countRun, emptyRecord, type GameDefinition } from "../template/score-server/src/core/runs.ts";
import { GAME, stateAt, TICK_MS } from "./support/arcade.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import {
  advance,
  closeRooms,
  crash,
  cutOff,
  elapsed,
  type FakePage,
  join,
  linesSince,
  type Network,
  type Player,
  reconnect,
  runAs,
} from "./support/fakeRoom.ts";

type Machines = Stations<DropAndMergeState, number>;
const FREEING = { overFreeAfterSeconds: 5, silentFreeAfterSeconds: 6, awayFreeAfterSeconds: 4, idleFreeAfterSeconds: null };
// drops at the two sides fill the test container to its line within a few hundred ticks
const SIDES = [40, 200];

afterEach(closeRooms);

interface Arcade {
  network: Network;
  pages: FakePage[];
  machines: Machines[];
  near: Map<string, boolean>;
}

async function arcade(count: number, extra: Partial<StationOptions<DropAndMergeState, number>> = {}): Promise<Arcade> {
  const network = await arcadeRoom(count);
  const pages = [...Array(count).keys()].map((index) => network.page(playerOf(index).uid));
  const near = new Map<string, boolean>();
  const machines: Machines[] = [];
  for (const page of pages) machines.push(await wire(page, near, extra));
  await advance(1000);
  return { network, pages, machines, near };
}

function wire(
  page: FakePage,
  near: Map<string, boolean>,
  extra: Partial<StationOptions<DropAndMergeState, number>> = {},
): Promise<Machines> {
  const options: StationOptions<DropAndMergeState, number> = {
    path: "arcade.machines",
    tag: "arcade",
    count: 2,
    game: GAME,
    tickMs: TICK_MS,
    freeing: FREEING,
    near: () => near.get(page.uid) ?? true,
    ...extra,
  };
  return runAs(page, () => wireStations(page.scene as unknown as BS.Scene, page.store, page.game, options));
}

// the player's page loads again while they stay in the world, as a reload does
async function reload(
  { network, pages, machines, near }: Arcade,
  index: number,
  player: Player = playerOf(index),
): Promise<FakePage> {
  const old = pages[index]!;
  old.dead = true;
  network.members = network.members.filter((member) => member.uid !== old.uid);
  const page = await join(network, player, BUILD);
  pages[index] = page;
  machines[index] = await wire(page, near);
  return page;
}

const act = (page: FakePage, work: () => unknown): Promise<unknown> => runAs(page, work);

// the player keeps dropping at the sides until the machine shows the game over
async function playToTheEnd(page: FakePage, machines: Machines, station: number): Promise<void> {
  await advance(2000);
  assert.equal(machines.view(station).record.phase, "playing");
  let drops = 0;
  const run = machines.view(station).record.run;
  const dropping = await act(page, () =>
    setInterval(() => {
      if (machines.view(station).record.phase === "playing") machines.input(station, SIDES[drops++ % 2]!);
    }, 350),
  );
  for (let waited = 0; waited < 60 && machines.view(station).record.phase === "playing"; waited++) await advance(500);
  clearInterval(dropping as ReturnType<typeof setInterval>);
  assert.deepEqual([machines.view(station).record.phase, machines.view(station).record.run], ["over", run]);
}

interface ForgedClaim {
  network: Network;
  machines: Machines[];
  holder: FakePage;
  victim: FakePage;
  // the claims the attacker's page hears broadcast
  heard: Record<string, unknown>[];
}

// the victim claims the holder's machine before the host's word on it arrives, and the attacker writes a record matching the claim it heard
async function forgeRefusedClaim(): Promise<ForgedClaim> {
  const { network, pages, machines } = await arcade(4);
  const [, holder, victim, attacker] = pages as [FakePage, FakePage, FakePage, FakePage];
  network.drops = ({ to, message }) => to === victim && message.tag === "arcade:host";
  await act(holder, () => machines[1]!.claim(0));
  await advance(3000);
  const heard: Record<string, unknown>[] = [];
  network.delays = ({ to, message }) => {
    if (to === attacker && message.tag === "arcade:ask" && message.want === "claim") heard.push(message);
    return 0;
  };
  await act(victim, () => machines[2]!.claim(0));
  network.drops = () => false;
  await advance(200);
  const [claim] = heard as [Record<string, unknown>];
  const forged = { run: claim.run, phase: "playing", player: victim.uid, seed: claim.seed, score: 0 };
  await act(attacker, () => attacker.scene.SpaceStateSet("arcade.machines.0", forged));
  return { network, machines, holder, victim, heard };
}

describe("an arcade machine", () => {
  it("is claimed through the host, played on the claimer's page and watched on every other", async () => {
    const { pages, machines } = await arcade(3);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(3000);
    for (const [index, page] of pages.entries()) {
      const view = machines[index]!.view(0);
      assert.equal(view.record.phase, "playing", `${page.label} sees the machine busy`);
      assert.equal(view.record.player, pages[1]!.uid);
      assert.equal(view.mine, index === 1);
      assert.ok(view.state && view.state.tick > 100, `${page.label} plays or watches the run`);
    }
    assert.equal(machines[1]!.held(), 0);
    assert.equal(machines[0]!.held(), null);
  });

  it("plays the host's run, not a record someone wrote just before it naming another player or seed", async () => {
    for (const forged of [{ player: "attacker" }, { player: "victim", seed: "forged" }]) {
      const { pages, machines } = await arcade(4);
      const [, victim, watcher, attacker] = pages as [FakePage, FakePage, FakePage, FakePage];
      const named = forged.player === "victim" ? victim.uid : attacker.uid;
      const record = { run: 1, phase: "playing", player: named, seed: forged.seed ?? "forged-seed", score: 0 };
      await act(attacker, () => attacker.scene.SpaceStateSet("arcade.machines.0", record));
      await advance(100);
      await act(victim, () => machines[1]!.claim(0));
      await advance(5000);
      assert.equal(machines[0]!.view(0).record.player, victim.uid);
      assert.equal(machines[1]!.view(0).mine, true, `${forged.player}: the victim plays the run`);
      assert.equal(await act(victim, () => machines[1]!.input(0, 100)), true);
      await advance(3000);
      const tick = (index: number): number => machines[index]!.view(0).state?.tick ?? -1;
      assert.ok(Math.abs(tick(2) - tick(1)) < 60, `${forged.player}: ${watcher.label} watches the victim's run`);
      closeRooms();
    }
  });

  it("plays on through a record someone writes mid-run naming another player or seed for the run", async () => {
    for (const forged of ["player", "seed"]) {
      const { pages, machines } = await arcade(4);
      const [, victim, , attacker] = pages as [FakePage, FakePage, FakePage, FakePage];
      await act(victim, () => machines[1]!.claim(0));
      await advance(3000);
      assert.equal(await act(victim, () => machines[1]!.input(0, 100)), true);
      await advance(500);
      const record = machines[0]!.view(0).record;
      const written = { ...record, player: forged === "player" ? attacker.uid : victim.uid, seed: "forged-seed" };
      const tick = (index: number): number => machines[index]!.view(0).state?.tick ?? -1;
      const seen = [tick(1), tick(2)];
      await act(attacker, () => attacker.scene.SpaceStateSet("arcade.machines.0", written));
      for (let step = 0; step < 30; step++) {
        await advance(50);
        for (const [at, index] of [1, 2].entries()) {
          assert.ok(tick(index) >= seen[at]!, `${forged}: ${pages[index]!.label} went from tick ${seen[at]} to ${tick(index)}`);
          seen[at] = tick(index);
        }
      }
      assert.equal(machines[1]!.view(0).mine, true, `${forged}: the victim still plays the run`);
      closeRooms();
    }
  });

  it("plays no claim the host refused, though someone writes a record matching the broadcast request", async () => {
    const { machines, holder, victim } = await forgeRefusedClaim();
    for (let step = 0; step < 10; step++) {
      await advance(1000);
      assert.equal(machines[2]!.view(0).mine, false, `${victim.label} plays no refused claim`);
    }
    assert.equal(machines[0]!.view(0).record.player, holder.uid);
    assert.equal(machines[1]!.view(0).mine, true, `${holder.label} plays on`);
  });

  it("takes a claim again once a refused one, settled by a record someone wrote, is past the time a press is kept", async () => {
    const { network, machines, holder, victim, heard } = await forgeRefusedClaim();
    network.stateDelays = (page) => (page === victim ? 1500 : 0);
    await advance(1000);
    network.stateDelays = () => 0;
    await advance(2000);
    assert.equal(machines[2]!.view(0).record.player, holder.uid, "the host puts the real record back");
    await act(holder, () => machines[1]!.leave(0));
    await advance(PRESS_KEPT_MS);
    assert.equal(machines[2]!.view(0).record.phase, "idle");
    heard.length = 0;
    await act(victim, () => machines[2]!.claim(0));
    await advance(3000);
    assert.ok(heard.length > 0, `${victim.label} sends the claim`);
    const view = machines[2]!.view(0);
    assert.deepEqual([view.record.phase, view.record.player, view.mine], ["playing", victim.uid, true]);
  });

  it("sends no claim for a machine in use, and is claimed the moment it is free", async () => {
    const { network, pages, machines } = await arcade(3);
    const [, holder, waiting] = pages as [FakePage, FakePage, FakePage];
    await act(holder, () => machines[1]!.claim(0));
    await advance(3000);
    const from = elapsed();
    await act(waiting, () => machines[2]!.claim(0));
    await advance(1000);
    assert.equal(network.oneShots.filter((shot) => shot.from === waiting.uid && shot.tag === "arcade:ask").length, 0);
    assert.equal(linesSince(from, "Station 0: the machine is in use").length, 1);
    await act(holder, () => machines[1]!.leave(0));
    await advance(1000);
    await act(waiting, () => machines[2]!.claim(0));
    await advance(1000);
    assert.equal(machines[2]!.view(0).mine, true);
  });

  it("follows a host whose page reloads, and not the words its old page sent late", async () => {
    const world = await arcade(3);
    const { network, pages, machines } = world;
    const player = pages[2]!;
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0), () => machines[2]!.claim(0)]) {
      await act(player, step);
      await advance(2000);
    }
    const old = pages[0]!;
    let late = "";
    network.delays = ({ from, message }) => {
      if (from === old && message.tag === "arcade:host" && message.station === 0) late = JSON.stringify(message);
      return 0;
    };
    await advance(3000);
    const host = await reload(world, 0);
    await advance(2000);
    assert.equal(host.game.host, host.uid, "the reloaded page keeps the role");
    await act(player, () => machines[2]!.again(0));
    await advance(500);
    // a word the old page sent before it closed, arriving once the room lists the player's new session
    for (const page of [pages[1]!, player]) {
      await act(page, () => page.scene.emit("one-shot", { data: late, fromId: old.sessionId, fromAdmin: false }));
    }
    for (let step = 0; step < 40; step++) {
      await advance(100);
      assert.equal(machines[2]!.view(0).mine, true, `${player.label} plays the new run`);
      assert.ok(machines[1]!.view(0).state !== null, `${pages[1]!.label} watches the new run`);
    }
    await act(player, () => machines[2]!.leave(0));
    await advance(1000);
    for (const index of [1, 2]) {
      const view = machines[index]!.view(0);
      assert.deepEqual([view.record.phase, view.state], ["idle", null], `${pages[index]!.label} drops the run`);
    }
  });

  it("follows a host that comes back on a device whose clock is behind", async () => {
    const world = await arcade(3);
    const { pages, machines } = world;
    const player = pages[2]!;
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0)]) {
      await act(player, step);
      await advance(2000);
    }
    const host = await reload(world, 0, { ...playerOf(0), skew: -600_000 });
    await advance(2000);
    assert.equal(host.game.host, host.uid, "the returning page keeps the role");
    await act(player, () => machines[2]!.claim(0));
    await advance(3000);
    assert.equal(machines[2]!.view(0).mine, true, `${player.label} plays the new run`);
    assert.ok(machines[1]!.view(0).state !== null, `${pages[1]!.label} watches the new run`);
  });

  it("keeps following a reloaded host whose old page's word it never heard arrives late", async () => {
    const world = await arcade(3);
    const { network, pages, machines } = world;
    const [old, , player] = pages as [FakePage, FakePage, FakePage];
    const watcherUid = pages[1]!.uid;
    let late = "";
    network.drops = ({ from, to, message }) => {
      if (from !== old || to.uid !== watcherUid || message.tag !== "arcade:host") return false;
      if (message.station === 0) late = JSON.stringify(message);
      return true;
    };
    const watcher = await reload(world, 1);
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0), () => machines[2]!.claim(0)]) {
      await act(player, step);
      await advance(2000);
    }
    const host = await reload(world, 0);
    network.drops = () => false;
    await advance(4000);
    await act(player, () => machines[2]!.leave(0));
    await advance(1000);
    await act(watcher, () => watcher.scene.emit("one-shot", { data: late, fromId: old.sessionId, fromAdmin: false }));
    await act(player, () => machines[2]!.claim(0));
    await advance(3000);
    const tick = (index: number): number => machines[index]!.view(0).state?.tick ?? -1;
    assert.ok(Math.abs(tick(1) - tick(2)) < 60, `${watcher.label} watches the new run`);
    await act(player, () => machines[2]!.leave(0));
    await advance(1000);
    const view = machines[1]!.view(0);
    assert.deepEqual([view.record.phase, view.state], ["idle", null], `${watcher.label} drops the run`);
  });

  it("serves one machine a player, and a busy machine to nobody else", async () => {
    const { pages, machines } = await arcade(3);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(2000);
    await act(pages[1]!, () => machines[1]!.claim(1));
    await act(pages[2]!, () => machines[2]!.claim(0));
    await advance(8000);
    assert.equal(machines[0]!.view(1).record.phase, "idle");
    assert.equal(machines[0]!.view(0).record.player, pages[1]!.uid);
  });

  it("sends no claim for a second machine, so nothing waits on a refusal", async () => {
    const { network, pages, machines } = await arcade(3);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(2000);
    const sent = network.oneShots.length;
    await act(pages[1]!, () => machines[1]!.claim(1));
    await advance(10_000);
    const claims = network.oneShots.slice(sent).filter((shot) => shot.from === pages[1]!.uid && shot.tag === "arcade:ask");
    assert.equal(claims.length, 0);
    const record = machines[1]!.view(1).record;
    const claim = { station: 1, want: "claim", run: record.run + 1, seed: "s" } as const;
    assert.ok(stationAnswered(claim, record, null, pages[1]!.uid, true), "a claim the host would refuse is settled");
    assert.ok(!stationAnswered(claim, record, null, pages[1]!.uid, false));
  });

  it("stops playing its runs once disposed", async () => {
    const { pages, machines } = await arcade(2);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(2000);
    await act(pages[0]!, () => machines[0]!.dispose());
    const tick = machines[0]!.view(0).state!.tick;
    await advance(2000);
    assert.equal(machines[0]!.view(0).state!.tick, tick);
    assert.ok(machines[1]!.view(0).state!.tick > tick + 60);
  });

  it("puts back no record once the host's page disposes its machines", async () => {
    const { network, pages, machines } = await arcade(2);
    await act(pages[0]!, () => machines[0]!.dispose());
    const written = { phase: "idle", run: 7 };
    await act(pages[1]!, () => pages[1]!.scene.SpaceStateSet("arcade.machines.0", written));
    await advance(1000);
    assert.deepEqual(network.valueAt("arcade.machines.0"), written);
  });

  it("starts no run for a claim once the host's page disposes its machines", async () => {
    const { network, pages, machines } = await arcade(2);
    await act(pages[0]!, () => machines[0]!.dispose());
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(2000);
    const view = machines[1]!.view(0);
    assert.deepEqual([view.record.phase, view.mine, view.state], ["idle", false, null]);
    assert.notEqual((network.valueAt("arcade.machines.0") as { phase?: string } | undefined)?.phase, "playing");
  });

  it("lets the player leave, and every page drops its copy of the run", async () => {
    const { pages, machines } = await arcade(2);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(2000);
    await act(pages[1]!, () => machines[1]!.leave(0));
    await advance(2000);
    for (const machine of machines) assert.deepEqual([machine.view(0).record.phase, machine.view(0).state], ["idle", null]);
  });

  it("keeps a closed run closed when the host's word on its start arrives after the release", async () => {
    const { network, pages, machines } = await arcade(3);
    network.delays = ({ message }) => (message.tag === "arcade:host" && message.start === true ? 1500 : 0);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(500);
    await act(pages[1]!, () => machines[1]!.leave(0));
    await advance(200);
    for (let step = 0; step < 30; step++) {
      await advance(100);
      for (const [index, machine] of machines.entries()) {
        const view = machine.view(0);
        assert.deepEqual([view.record.phase, view.state, view.mine], ["idle", null, false], `${pages[index]!.label}`);
      }
    }
  });

  it("follows the next host's word on a machine though it missed the last host's", async () => {
    const { network, pages, machines } = await arcade(4);
    const [first, next, player, watcher] = pages as [FakePage, FakePage, FakePage, FakePage];
    network.drops = ({ to, message }) => to === next && message.tag === "arcade:host";
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0), () => machines[2]!.claim(0)]) {
      await act(player, step);
      await advance(2000);
    }
    assert.equal(machines[3]!.view(0).state !== null, true, `${watcher.label} watches the run`);
    network.drops = () => false;
    crash(network, first.uid);
    await advance(12_000);
    assert.equal(next.game.host, next.uid);
    await act(player, () => machines[2]!.leave(0));
    await advance(2000);
    for (const index of [1, 2, 3]) {
      const view = machines[index]!.view(0);
      assert.deepEqual([view.record.phase, view.state], ["idle", null], `${pages[index]!.label} drops the run`);
    }
  });

  it("follows a host that hosts again after another did, though it heard that host's lower count", async () => {
    const { network, pages, machines } = await arcade(3);
    const [first, next, player] = pages as [FakePage, FakePage, FakePage];
    network.drops = ({ to, message }) => to === next && message.tag === "arcade:host";
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0), () => machines[2]!.claim(0)]) {
      await act(player, step);
      await advance(2000);
    }
    await act(player, () => machines[2]!.leave(0));
    await advance(2000);
    network.drops = ({ to, from, message }) => to === player && from === next && message.tag === "arcade:host";
    cutOff(first);
    await advance(8000);
    reconnect(network, first);
    await advance(10_000);
    assert.equal(first.game.host, next.uid, `${next.label} hosts and ${first.label} hears its words`);
    crash(network, next.uid);
    await advance(12_000);
    assert.equal(first.game.host, first.uid, `${first.label} hosts again`);
    await act(player, () => machines[2]!.claim(0));
    await advance(3000);
    assert.equal(machines[0]!.view(0).record.player, player.uid);
    assert.equal(machines[2]!.view(0).mine, true, `${player.label} plays the run`);
    assert.ok(machines[2]!.view(0).state !== null, `${player.label} has a session`);
  });

  it("plays on through a word the host sent in an earlier turn as host that arrives once it hosts again", async () => {
    const { network, pages, machines } = await arcade(3);
    const [first, next, player] = pages as [FakePage, FakePage, FakePage];
    for (const step of [() => machines[2]!.claim(0), () => machines[2]!.leave(0)]) {
      await act(player, step);
      await advance(2000);
    }
    let late = "";
    network.delays = ({ from, to, message }) => {
      if (from === first && to === player && message.tag === "arcade:host" && message.station === 0)
        late = JSON.stringify(message);
      return 0;
    };
    await advance(3500);
    network.delays = () => 0;
    cutOff(first);
    await advance(8000);
    reconnect(network, first);
    await advance(10_000);
    assert.equal(first.game.host, next.uid, `${next.label} hosts`);
    await act(player, () => machines[2]!.claim(0));
    await advance(3000);
    crash(network, next.uid);
    await advance(12_000);
    assert.equal(first.game.host, first.uid, `${first.label} hosts again`);
    assert.equal(machines[2]!.view(0).record.run, 2);
    const tick = (): number => machines[2]!.view(0).state?.tick ?? -1;
    let seen = tick();
    assert.ok(seen > 0, `${player.label} plays the run`);
    await act(player, () => player.scene.emit("one-shot", { data: late, fromId: first.sessionId, fromAdmin: false }));
    for (let step = 0; step < 30; step++) {
      await advance(100);
      assert.ok(tick() >= seen, `${player.label} went from tick ${seen} to ${tick()}`);
      seen = tick();
    }
    assert.equal(machines[2]!.view(0).mine, true, `${player.label} still plays the run`);
  });

  it("shows the game over with the run's score on every page, plays again, then frees after the over time", async () => {
    const { pages, machines } = await arcade(3);
    await act(pages[2]!, () => machines[2]!.claim(1));
    await playToTheEnd(pages[2]!, machines[2]!, 1);
    const played = machines[2]!.view(1).state!;
    assert.ok(played.over);
    await advance(1000);
    for (const machine of machines) {
      const view = machine.view(1);
      assert.deepEqual([view.record.phase, view.record.score, view.scoreChecked], ["over", played.score, true]);
    }
    await act(pages[2]!, () => machines[2]!.again(1));
    await advance(1000);
    assert.deepEqual([machines[0]!.view(1).record.phase, machines[0]!.view(1).record.run], ["playing", 2]);
    await playToTheEnd(pages[2]!, machines[2]!, 1);
    await advance((FREEING.overFreeAfterSeconds + 2) * 1000);
    assert.equal(machines[1]!.view(1).record.phase, "idle");
  });

  it("plays again when the record of the next run arrives before the host's word on it", async () => {
    const { network, pages, machines } = await arcade(3);
    const player = pages[2]!;
    await act(player, () => machines[2]!.claim(1));
    await playToTheEnd(player, machines[2]!, 1);
    await advance(1000);
    network.delays = ({ message }) => (message.tag === "arcade:host" ? 1500 : 0);
    await act(player, () => machines[2]!.again(1));
    await advance(3000);
    for (const [index, machine] of machines.entries()) {
      const view = machine.view(1);
      assert.deepEqual([view.record.phase, view.record.run], ["playing", 2], `${pages[index]!.label}`);
    }
  });

  it("plays the first of two quick presses of claim or again, and sends no leave", async () => {
    const { network, pages, machines } = await arcade(3);
    const player = pages[1]!;
    const leaves: unknown[] = [];
    network.delays = ({ from, message }) => {
      if (from === player && message.tag === "arcade:ask" && message.want === "leave") leaves.push(message);
      return 0;
    };
    for (const press of [() => machines[1]!.claim(0), () => machines[1]!.again(0)]) {
      await act(player, () => Promise.all([press(), press()]));
      await advance(3000);
      const view = machines[1]!.view(0);
      assert.deepEqual([view.record.phase, view.record.player, view.mine], ["playing", player.uid, true]);
      assert.ok(view.state !== null, `${player.label} has a session`);
      assert.deepEqual(leaves, []);
      await playToTheEnd(player, machines[1]!, 0);
    }
  });

  it("plays the first claim when the record of it arrives before the host's word and claim is pressed again", async () => {
    const { network, pages, machines } = await arcade(3);
    const player = pages[1]!;
    const asks: Record<string, unknown>[] = [];
    network.delays = ({ from, message }) => {
      if (from === player && message.tag === "arcade:ask") asks.push(message);
      return message.tag === "arcade:host" ? 1500 : 0;
    };
    await act(player, () => machines[1]!.claim(0));
    await advance(300);
    assert.equal(machines[1]!.view(0).record.player, player.uid, "the record arrives first");
    await act(player, () => machines[1]!.claim(0));
    await advance(3000);
    const view = machines[1]!.view(0);
    assert.deepEqual([view.record.phase, view.record.run, view.record.player, view.mine], ["playing", 1, player.uid, true]);
    assert.ok(view.state !== null, `${player.label} has a session`);
    const sent = new Set(asks.map((ask) => `${ask.want} ${ask.run} ${ask.seed}`));
    assert.deepEqual([...sent], [`claim 1 ${view.record.seed}`], "every ask is the first press, and none a leave");
  });

  it("takes a claim straight away when again reached the host just after the machine freed itself", async () => {
    const { network, pages, machines } = await arcade(3);
    const player = pages[1]!;
    await act(player, () => machines[1]!.claim(0));
    await playToTheEnd(player, machines[1]!, 0);
    const run = machines[1]!.view(0).record.run;
    network.delays = ({ to, message }) => (to === player && message.tag === "arcade:host" ? 4000 : 0);
    network.stateDelays = (page) => (page === player ? 4000 : 0);
    await advance((FREEING.overFreeAfterSeconds + 1) * 1000);
    assert.equal(machines[0]!.view(0).record.phase, "idle", "the host freed the machine");
    assert.equal(machines[1]!.view(0).record.phase, "over", `${player.label} has yet to hear it`);
    await act(player, () => machines[1]!.again(0));
    await advance(5000);
    network.delays = () => 0;
    network.stateDelays = () => 0;
    assert.deepEqual([machines[1]!.view(0).record.phase, machines[1]!.view(0).record.run], ["idle", run]);
    await act(player, () => machines[1]!.claim(0));
    await advance(3000);
    const view = machines[1]!.view(0);
    assert.deepEqual([view.record.phase, view.record.run, view.mine], ["playing", run + 1, true]);
  });

  it("takes a claim on a machine whose earlier claim the host refused for holding another", async () => {
    const { pages, machines } = await arcade(3);
    const player = pages[1]!;
    await act(player, () => Promise.all([machines[1]!.claim(0), machines[1]!.claim(1)]));
    await advance(3000);
    assert.equal(machines[1]!.held(), 0);
    assert.equal(machines[0]!.view(1).record.phase, "idle");
    await act(player, () => machines[1]!.leave(0));
    await advance(2000);
    await act(player, () => machines[1]!.claim(1));
    await advance(3000);
    const view = machines[1]!.view(1);
    assert.deepEqual([view.record.phase, view.record.player, view.mine], ["playing", player.uid, true]);
  });

  it("takes a claim again once one the host refused for a busy machine has given up", async () => {
    for (const claimer of [2, 0]) {
      const { pages, machines } = await arcade(3);
      const holder = pages[1]!;
      const player = pages[claimer]!;
      await act(holder, () => machines[1]!.claim(0));
      await advance(2000);
      await act(player, () => machines[claimer]!.claim(0));
      await advance(35_000);
      await act(holder, () => machines[1]!.leave(0));
      await advance(2000);
      assert.equal(machines[claimer]!.view(0).record.phase, "idle");
      await act(player, () => machines[claimer]!.claim(0));
      await advance(3000);
      const view = machines[claimer]!.view(0);
      assert.deepEqual([view.record.phase, view.record.player, view.mine], ["playing", player.uid, true], player.label);
      closeRooms();
    }
  });

  it("plays the first of two quick presses that each ask the score server for a seed", async () => {
    let issued = 0;
    const server = {
      startRun: (): Promise<ServerAnswer<{ runId: string; seed: string }>> => {
        issued += 1;
        return Promise.resolve({ ok: true, value: { runId: `run-${issued}`, seed: `seed-${issued}` } });
      },
      submitRun: () => Promise.resolve({ ok: false, reason: "test", message: "kept by the test" } as const),
    };
    const { network, pages, machines } = await arcade(3, { scores: { server, game: "jar" } });
    const player = pages[1]!;
    const leaves: unknown[] = [];
    network.delays = ({ from, message }) => {
      if (from === player && message.tag === "arcade:ask" && message.want === "leave") leaves.push(message);
      return 0;
    };
    await act(player, () => Promise.all([machines[1]!.claim(0), machines[1]!.claim(0)]));
    await advance(3000);
    const view = machines[1]!.view(0);
    process.stderr.write(`END ${JSON.stringify(view.record)} ${view.state?.tick}
`);
    assert.deepEqual([view.record.phase, view.record.seed, view.mine], ["playing", "seed-1", true]);
    assert.equal(issued, 1);
    assert.deepEqual(leaves, []);
  });

  it("marks a game-over score the page's own copy of the run didn't reach as unchecked", async () => {
    const { pages, machines } = await arcade(3);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(3000);
    const run = machines[1]!.view(0).record.run;
    await act(pages[1]!, () =>
      pages[1]!.scene.OneShot({ tag: "arcade:ask", station: 0, want: "over", run, score: 99_999, pressId: "forged" }),
    );
    await advance(1000);
    for (const machine of machines) {
      const view = machine.view(0);
      assert.deepEqual([view.record.phase, view.record.score, view.scoreChecked], ["over", 99_999, false]);
    }
  });

  it("ends a run at the game's tick cap, says so, and reports the score it reached", async () => {
    const capped = { ...GAME, mostTicks: 600 };
    const { pages, machines } = await arcade(2, { game: capped });
    const from = elapsed();
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(15_000);
    const view = machines[0]!.view(0);
    assert.deepEqual([view.record.phase, view.state?.tick, view.scoreChecked], ["over", 600, true]);
    assert.equal(linesSince(from, "reached the game's cap of 600 ticks").length, 1);
  });

  it("frees a machine whose player's page went quiet", async () => {
    const { pages, machines } = await arcade(2);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(3000);
    pages[1]!.stalled = true;
    await advance((FREEING.silentFreeAfterSeconds + 2) * 1000);
    assert.equal(machines[0]!.view(0).record.phase, "idle");
  });

  it("frees a machine whose player left the world", async () => {
    const { network, pages, machines } = await arcade(3);
    await act(pages[2]!, () => machines[2]!.claim(0));
    await advance(3000);
    crash(network, pages[2]!.uid);
    await advance(5000);
    assert.equal(machines[0]!.view(0).record.phase, "idle");
  });

  it("keeps a machine playing when the host leaves, and the next host frees it later", async () => {
    const { network, pages, machines } = await arcade(3);
    await act(pages[2]!, () => machines[2]!.claim(0));
    await advance(3000);
    crash(network, pages[0]!.uid);
    await advance(12_000);
    assert.equal(pages[1]!.game.host, pages[1]!.uid, "the next in line hosts");
    const view = machines[1]!.view(0);
    process.stderr.write(`END ${JSON.stringify(view.record)} ${view.state?.tick}
`);
    assert.deepEqual([view.record.phase, view.record.player], ["playing", pages[2]!.uid]);
    assert.ok(view.state && view.state.tick > 600, "the watching page plays on through the handover");
    pages[2]!.stalled = true;
    await advance((FREEING.silentFreeAfterSeconds + 2) * 1000);
    assert.equal(machines[1]!.view(0).record.phase, "idle");
  });

  it("keeps a run going through a handover to a host that missed the last host's words on it", async () => {
    const { network, pages, machines } = await arcade(3);
    const [first, next, player] = pages as [FakePage, FakePage, FakePage];
    network.drops = ({ to, message }) => to === next && message.tag === "arcade:host";
    await act(player, () => machines[2]!.claim(0));
    await advance((FREEING.silentFreeAfterSeconds + 2) * 1000);
    assert.equal(machines[1]!.view(0).state, null, `${next.label} has no session for the run`);
    network.drops = () => false;
    crash(network, first.uid);
    await advance(12_000);
    assert.equal(next.game.host, next.uid);
    await advance((FREEING.silentFreeAfterSeconds + 2) * 1000);
    for (const index of [1, 2]) {
      const view = machines[index]!.view(0);
      assert.deepEqual([view.record.phase, view.record.player], ["playing", player.uid], `${pages[index]!.label}`);
    }
    assert.ok(machines[1]!.view(0).state !== null, `${next.label} watches the run`);
  });

  it("lets go for a player who walked away from the machine", async () => {
    const { pages, machines, near } = await arcade(2);
    await act(pages[1]!, () => machines[1]!.claim(0));
    await advance(3000);
    near.set(pages[1]!.uid, false);
    await advance((FREEING.awayFreeAfterSeconds - 1) * 1000);
    assert.equal(machines[0]!.view(0).record.phase, "playing", "a step away is not leaving");
    await advance(4000);
    assert.equal(machines[0]!.view(0).record.phase, "idle");
  });

  it("plays the score server's seed and submits the run, which the server's replay scores the same", async () => {
    const submitted: RunSubmission[] = [];
    const server = {
      startRun: (): Promise<ServerAnswer<{ runId: string; seed: string }>> =>
        Promise.resolve({ ok: true, value: { runId: "run-from-server", seed: "seed-from-server" } }),
      submitRun(run: RunSubmission) {
        submitted.push(run);
        return Promise.resolve({ ok: false, reason: "test", message: "kept by the test" } as const);
      },
    };
    const { pages, machines } = await arcade(2, { scores: { server, game: "jar" } });
    await act(pages[1]!, () => machines[1]!.claim(0));
    await playToTheEnd(pages[1]!, machines[1]!, 0);
    assert.equal(machines[0]!.view(0).record.seed, "seed-from-server");
    assert.equal(submitted.length, 1);
    const [run] = submitted as [RunSubmission];
    assert.deepEqual([run.game, run.runId], ["jar", "run-from-server"]);
    const definition: GameDefinition = {
      bounds: { maxScorePerRun: 100_000, maxRunsPerMinute: 5, maxGainPerDay: 1_000_000 },
      ranking: "best",
      replay: (seed, inputs) => replayRun(GAME, seed, inputs),
    };
    const counted = countRun(
      definition,
      emptyRecord("Player 1"),
      { runId: run.runId, seed: "seed-from-server", inputs: run.inputs },
      0,
    );
    assert.ok(!("refused" in counted));
    assert.equal(counted.score, machines[1]!.view(0).record.score);
    assert.equal(counted.score, stateAt("seed-from-server", run.inputs as [number, number][], GAME.mostTicks).score);
  });
});
