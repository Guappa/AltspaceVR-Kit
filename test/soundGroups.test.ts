import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { wireSoundGroups, type SoundGroups } from "../src/features/soundGroups/soundGroups.ts";
import { readSoundGroupRecord, readSoundGroupRequest, switchSoundGroup } from "../src/features/soundGroups/record.ts";
import { arcadeRoom, BUILD, playerOf } from "./support/arcadeRoom.ts";
import { advance, closeRooms, join, leave, type Network, runAs, type FakePage } from "./support/fakeRoom.ts";

afterEach(closeRooms);

it("rejects unknown groups, malformed records and repeated or stale changes", () => {
  const groups = ["bed", "cues"];
  assert.equal(readSoundGroupRecord({ serial: 0, muted: ["bed", "bed"] }, groups), null);
  assert.equal(readSoundGroupRecord({ serial: -1, muted: [] }, groups), null);
  assert.equal(readSoundGroupRequest({ serial: 1, group: "missing", muted: true }, groups), null);
  const record = { serial: 1, muted: ["bed"] };
  assert.equal(switchSoundGroup(record, { serial: 0, group: "bed", muted: false }), null);
  assert.equal(switchSoundGroup(record, { serial: 1, group: "bed", muted: true }), null);
  assert.deepEqual(switchSoundGroup(record, { serial: 1, group: "bed", muted: false }), { serial: 2, muted: [] });
});

const wireOn = (network: Network, page: FakePage, groups = ["bed", "cues"]): Promise<SoundGroups> =>
  runAs(page, () =>
    wireSoundGroups(page.scene as unknown as BS.Scene, page.store, page.game, {
      path: "test.sounds",
      tag: "test-sounds",
      groups,
      mayChange: (_uid, owner) => owner,
      ownership: Promise.resolve(page.uid === network.owner),
      resendMs: 1000,
    }),
  );

it("checks owner proof on the host, restores late joiners and survives a host handover", async () => {
  const network = await arcadeRoom(2);
  network.owner = playerOf(1).uid;
  const wired: SoundGroups[] = [];
  const wire = async (page: FakePage): Promise<SoundGroups> => {
    const groups = await wireOn(network, page);
    wired.push(groups);
    return groups;
  };
  const host = network.page(playerOf(0).uid);
  const owner = network.page(playerOf(1).uid);
  const hostGroups = await wire(host);
  const ownerGroups = await wire(owner);
  assert.equal(hostGroups.setMuted("bed", true), false);
  await runAs(owner, () => assert.equal(ownerGroups.setMuted("bed", true), true));
  await advance(2000);
  assert.equal(hostGroups.muted("bed"), true);
  assert.equal(ownerGroups.muted("bed"), true);
  const late = await join(network, playerOf(2), BUILD);
  const lateGroups = await wire(late);
  assert.equal(lateGroups.muted("bed"), true);
  await runAs(late, () => late.scene.OneShot({ tag: "test-sounds", serial: 1, group: "bed", muted: false }));
  await advance(1000);
  assert.equal(ownerGroups.muted("bed"), true);
  await leave(network, host.uid);
  await advance(6000);
  await runAs(owner, () => ownerGroups.setMuted("bed", false));
  await advance(2000);
  assert.equal(lateGroups.muted("bed"), false);
  const copy = ownerGroups.view().record;
  copy.muted.push("cues");
  assert.equal(ownerGroups.muted("cues"), false);
  for (const groups of wired) groups.dispose();
  assert.equal(ownerGroups.setMuted("cues", true), false);
});

it("follows the host's record again after someone writes one with a higher serial", async () => {
  const network = await arcadeRoom(3);
  network.owner = playerOf(0).uid;
  const pages = [0, 1, 2].map((index) => network.page(playerOf(index).uid));
  const wired: SoundGroups[] = [];
  for (const page of pages) wired.push(await wireOn(network, page));
  await advance(10_000);
  await runAs(pages[2]!, () => pages[2]!.scene.SpaceStateSet("test.sounds", { serial: 99, muted: ["bed", "cues"] }));
  await advance(2000);
  await runAs(pages[0]!, () => wired[0]!.setMuted("cues", true));
  await advance(2000);
  assert.deepEqual(
    wired.map((groups) => groups.view().record),
    wired.map(() => ({ serial: 1, muted: ["cues"] })),
  );
});

it("applies every group a player changes at once, and the last wish for each", async () => {
  for (const owner of [0, 1]) {
    const network = await arcadeRoom(2);
    network.owner = playerOf(owner).uid;
    const names = ["bed", "cues", "music"];
    const pages = [0, 1].map((index) => network.page(playerOf(index).uid));
    const wired: SoundGroups[] = [];
    for (const page of pages) wired.push(await wireOn(network, page, names));
    await advance(1000);
    await runAs(pages[owner]!, () => {
      for (const name of names) assert.equal(wired[owner]!.setMuted(name, true), true);
      assert.equal(wired[owner]!.setMuted("bed", false), true);
      assert.equal(wired[owner]!.setMuted("bed", false), false, "already asked for");
    });
    await advance(2000);
    for (const groups of wired) assert.deepEqual(groups.view().record.muted, ["cues", "music"]);
    closeRooms();
  }
});
