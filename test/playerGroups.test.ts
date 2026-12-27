import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { groupsInEarshot, type PlayerGroup, wirePlayerGroups } from "../src/features/index.ts";
import { type Vec3, vec } from "../src/math/index.ts";

const spots = (east: number, count = 3) => [...Array(count).keys()].map((index) => ({ point: vec(east + index, 0, 0), yaw: 90 }));
const TEAM_ROOMS = {
  lounge: { spots: spots(0), settings: { EnableTeleport: true } },
  red: { spots: spots(200), settings: { EnableTeleport: false } },
  blue: { spots: spots(400), settings: { EnableTeleport: false } },
} satisfies Record<string, PlayerGroup>;

const previousSdk = Reflect.get(globalThis, "BS");
const realWarn = console.warn;
let warnings: string[] = [];
beforeEach(() => {
  Reflect.set(globalThis, "BS", {
    Vector3: function Vector3(east: number, up: number, north: number): Vec3 {
      return { x: east, y: up, z: north };
    },
  });
  warnings = [];
  console.warn = (line: string) => warnings.push(line);
});
afterEach(() => {
  Reflect.set(globalThis, "BS", previousSdk);
  console.warn = realWarn;
});

function fakeScene(uids = ["uid-b", "uid-a"], me = "uid-b") {
  const calls: string[] = [];
  const users = Object.fromEntries(uids.map((uid) => [uid, { uid, id: uid, name: uid, isLocal: uid === me }]));
  const said = (call: string): Promise<void> => {
    calls.push(call);
    return Promise.resolve();
  };
  const scene = {
    users,
    localUser: users[me],
    TeleportTo: ({ x }: Vec3) => said(`to ${x}`),
    SetSpawnPoint: (east: number) => said(`respawn ${east}`),
    SetSomeSettings: (settings: object) => said(JSON.stringify(settings)),
  };
  return { scene: scene as unknown as BS.Scene, calls, raw: scene };
}

describe("player groups", () => {
  it("move the player with their respawn point and settings, each player to a spot of their own", async () => {
    const [first, second] = [fakeScene(), fakeScene(undefined, "uid-a")];
    await wirePlayerGroups(first.scene, { groups: TEAM_ROOMS }).put("red");
    await wirePlayerGroups(second.scene, { groups: TEAM_ROOMS }).put("red");
    assert.deepEqual(first.calls, ['{"EnableTeleport":false}', "respawn 201", "to 201"]);
    assert.equal(second.calls.at(-1), "to 200");
  });

  it("leave a player who arrives in the first group where they are, and do nothing for the group they are in", async () => {
    const { scene, calls } = fakeScene();
    const groups = wirePlayerGroups(scene, { groups: TEAM_ROOMS, arrivesIn: "lounge" });
    await groups.put("lounge");
    assert.ok(!calls.some((call) => call.startsWith("to ")));
    const before = calls.length;
    await groups.put("lounge");
    assert.equal(calls.length, before);
    await groups.put("blue", 2);
    assert.equal(calls.at(-1), "to 402");
    await groups.put("lounge", 0);
    assert.equal(calls.at(-1), "to 0");
  });

  it("carry out only the last of several quick moves", async () => {
    const { scene, calls } = fakeScene();
    const groups = wirePlayerGroups(scene, { groups: TEAM_ROOMS });
    void groups.put("red");
    await groups.put("blue", 0);
    assert.deepEqual(
      calls.filter((call) => call.startsWith("to ")),
      ["to 400"],
    );
    assert.equal(groups.current(), "blue");
  });

  it("still move the player when a setting is turned down, and say what failed", async () => {
    const { scene, calls, raw } = fakeScene();
    raw.SetSomeSettings = () => Promise.reject({ code: "denied" });
    await wirePlayerGroups(scene, { groups: TEAM_ROOMS }).put("red", 0);
    assert.equal(calls.at(-1), "to 200");
    assert.match(warnings[0]!, /red.*denied/);
  });

  it("go on moving the player after a veil that failed", async () => {
    const { scene, calls } = fakeScene();
    const veil = { carry: () => Promise.reject({ code: "no veil" }) };
    const look = { tint: { r: 0, g: 0, b: 0 }, glow: { r: 1, g: 1, b: 1 } };
    const groups = wirePlayerGroups(scene, { groups: { red: { ...TEAM_ROOMS.red, veil: look }, blue: TEAM_ROOMS.blue }, veil });
    await groups.put("red", 0);
    assert.equal(calls.at(-1), "to 200");
    await groups.put("blue", 0);
    assert.equal(calls.at(-1), "to 400");
    assert.match(warnings[0]!, /no veil/);
  });

  it("name the groups whose players could hear each other", () => {
    assert.deepEqual(groupsInEarshot(TEAM_ROOMS, 100), []);
    assert.deepEqual(groupsInEarshot(TEAM_ROOMS, 199), [
      ["lounge", "red", 198],
      ["red", "blue", 198],
    ]);
    wirePlayerGroups(fakeScene().scene, { groups: TEAM_ROOMS, earshotMetres: 199 });
    assert.equal(warnings.length, 2);
    assert.throws(() => wirePlayerGroups(fakeScene().scene, { groups: { stands: { spots: [] } } }), /stands/);
  });
});
