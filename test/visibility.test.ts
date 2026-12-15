import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  type AccessListsAnswer,
  type ServerAnswer,
  type VisibilityOptions,
  type VisibilityRule,
  wireAccess,
  wireGrants,
  wireVisibility,
} from "../src/features/index.ts";
import { TEXT } from "../src/text.ts";

const sdkScene = class {
  GetRoomInfo(): void {}
  FindByPath(): void {}
};
const previousSdk = Reflect.get(globalThis, "BS");

// a scene object as the page holds it: its id, parent and name in the table, and whether it shows
function fakeObject(unityId: number, name: string, parent = "0") {
  const object = {
    unityId,
    name,
    parent,
    active: true,
    switched: 0,
    async SetActive(active: boolean): Promise<void> {
      object.active = active;
      object.switched++;
    },
  };
  return object;
}

const room = (roomKind: BS.RoomKind, isAdmin: boolean, isOwner: boolean): BS.RoomInfo => ({
  roomKind,
  isPrivateInstance: roomKind === "private",
  isEventInstance: roomKind === "event",
  key: roomKind === "public" ? null : "instance-1",
  eventsV2Id: roomKind === "event" ? 7 : 0,
  access: roomKind === "private" ? "friends" : null,
  maxOccupancy: 10,
  canOverflow: roomKind === "public",
  canCreate: true,
  isAdmin,
  world: {
    id: "world-1",
    name: "Test World",
    description: "",
    imageUrl: null,
    bannerUrl: null,
    accessLevel: 1000,
    isOwner,
  },
});

const OWNER = (kind: BS.RoomKind) => room(kind, true, true);
const CREATOR = room("private", true, false);
const VISITOR = (kind: BS.RoomKind) => room(kind, false, false);

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
};

async function fakeWorld(
  rules: (objects: ReturnType<typeof fakeObjects>) => VisibilityRule[],
  options?: VisibilityOptions,
  findByPath: () => Promise<unknown> = async () => undefined,
) {
  const objects = fakeObjects();
  let answer: (reply: BS.RoomInfoReply) => void = () => {};
  const listeners = new Map<string, Set<(event: CustomEvent<unknown>) => void>>();
  const heard = (event: string) => listeners.get(event) ?? new Set();
  const scene = {
    objects: Object.fromEntries(Object.values(objects).map((object) => [String(object.unityId), object])),
    localUser: { uid: "player-1", id: "session-1", name: "Player One" } as BS.UserData | undefined,
    users: {},
    On(event: string, handler: (event: CustomEvent<unknown>) => void): void {
      listeners.set(event, heard(event).add(handler));
    },
    Off(event: string, handler: (event: CustomEvent<unknown>) => void): void {
      heard(event).delete(handler);
    },
    GetRoomInfo: () =>
      new Promise<BS.RoomInfoReply>((resolve) => {
        answer = resolve;
      }),
    FindByPath: findByPath,
  } as unknown as BS.Scene;
  const visibility = await wireVisibility(scene, rules(objects), options);
  return {
    objects,
    visibility,
    scene,
    listening: () => [...listeners.values()].reduce((count, handlers) => count + handlers.size, 0),
    reply: async (reply: BS.RoomInfoReply) => {
      answer(reply);
      await settle();
    },
    roomEvent: async (data: unknown, evt = "room", command = "instances") => {
      for (const listener of heard("host-ext")) listener({ detail: { command, evt, data } } as CustomEvent<unknown>);
      await settle();
    },
    playerJoins: async (user: BS.UserData) => {
      for (const listener of heard("user-joined")) listener({ detail: user } as CustomEvent<unknown>);
      await settle();
    },
  };
}

function fakeObjects() {
  const admin = fakeObject(1, "Admin");
  return {
    admin,
    ownerPanel: fakeObject(2, "Panel", "1"),
    kickButton: fakeObject(3, "Kick"),
    lobbySign: fakeObject(4, "LobbySign"),
    eventStage: fakeObject(5, "Stage"),
  };
}

const ownerAndAdminRules = (objects: ReturnType<typeof fakeObjects>): VisibilityRule[] => [
  { name: "ownerPanel", object: "Admin/Panel", who: "owner" },
  { name: "kickButton", object: objects.kickButton as unknown as BS.GameObject, who: "roomAdmins" },
  { name: "lobbySign", object: objects.lobbySign as unknown as BS.GameObject, who: "everyone", where: "public" },
  { name: "eventStage", object: objects.eventStage as unknown as BS.GameObject, who: "roomAdmins", where: ["event"] },
];

const shown = (objects: ReturnType<typeof fakeObjects>) => ({
  ownerPanel: objects.ownerPanel.active,
  kickButton: objects.kickButton.active,
  lobbySign: objects.lobbySign.active,
  eventStage: objects.eventStage.active,
});

describe("visibility by who and where", () => {
  let warned: string[];
  let logged: string[];
  beforeEach(() => {
    Reflect.set(globalThis, "BS", { Scene: sdkScene });
    warned = [];
    logged = [];
    mock.method(console, "warn", (line: string) => warned.push(line));
    mock.method(console, "log", (line: string) => logged.push(line));
  });
  afterEach(() => {
    mock.restoreAll();
    Reflect.set(globalThis, "BS", previousSdk);
  });

  it("hides everything until the room is known, a path found in the scene's table", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    assert.deepEqual(shown(world.objects), { ownerPanel: false, kickButton: false, lobbySign: false, eventStage: false });
    await world.reply({ ok: true, ...OWNER("") });
    assert.equal(world.visibility.current().room.kind, "unknown");
    assert.equal(world.objects.ownerPanel.active, false, "a room not yet joined shows nothing");
    assert.deepEqual(warned, []);
  });

  it("shows the owner's panel to the world's owner in the public instance and in a private one", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    await world.reply({ ok: true, ...OWNER("public") });
    assert.deepEqual(shown(world.objects), { ownerPanel: true, kickButton: true, lobbySign: true, eventStage: false });
    await world.roomEvent(OWNER("private"));
    assert.deepEqual(shown(world.objects), { ownerPanel: true, kickButton: true, lobbySign: false, eventStage: false });
  });

  it("gives a private instance's creator the room admin's button but never the owner's panel", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    await world.reply({ ok: true, ...CREATOR });
    assert.deepEqual(shown(world.objects), { ownerPanel: false, kickButton: true, lobbySign: false, eventStage: false });
    assert.deepEqual(world.visibility.current().room, { kind: "private", owner: false, roomAdmin: true });
  });

  it("shows a visitor only what everyone sees, in the instances it names", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    await world.reply({ ok: true, ...VISITOR("public") });
    assert.deepEqual(shown(world.objects), { ownerPanel: false, kickButton: false, lobbySign: true, eventStage: false });
    await world.roomEvent(room("event", true, false));
    assert.deepEqual(shown(world.objects), { ownerPanel: false, kickButton: true, lobbySign: false, eventStage: true });
  });

  it("follows the room event over an older reply, and tells each change once", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    const changes: string[] = [];
    world.visibility.onChange((view) => changes.push(view.room.kind));
    await world.roomEvent(CREATOR);
    await world.reply({ ok: true, ...OWNER("public") });
    assert.equal(world.objects.ownerPanel.active, false, "the reply to the first ask is older than the event");
    await world.roomEvent(CREATOR);
    await world.roomEvent({ isAdmin: true }, "created");
    await world.roomEvent(VISITOR("private"));
    assert.deepEqual(changes, ["private", "private"]);
    assert.equal(world.objects.kickButton.active, false, "a reconnect as a visitor takes the button away");
    assert.equal(world.objects.kickButton.switched, 3, "each object is switched only when its answer changes");
  });

  it("hides every rule in SDK Play mode, and shows them all when the editor asks", async () => {
    const hidden = await fakeWorld(ownerAndAdminRules);
    await hidden.reply({ ok: false, error: "app_unavailable" });
    assert.deepEqual(shown(hidden.objects), { ownerPanel: false, kickButton: false, lobbySign: false, eventStage: false });
    assert.equal(hidden.visibility.current().room.kind, "play-mode");
    const testing = await fakeWorld(ownerAndAdminRules, { playMode: "shown" });
    await testing.reply({ ok: false, error: "app_unavailable" });
    assert.deepEqual(shown(testing.objects), { ownerPanel: true, kickButton: true, lobbySign: true, eventStage: true });
    assert.deepEqual(logged, [TEXT.visibility.playMode("hidden"), TEXT.visibility.playMode("shown")]);
  });

  it("shows a granted rule to the owner, and to another player only while the owner's list names them", async () => {
    const grantedRule = (objects: ReturnType<typeof fakeObjects>): VisibilityRule[] => [
      { name: "djDesk", object: objects.eventStage as unknown as BS.GameObject, who: "granted" },
    ];
    const visitor = await fakeWorld(grantedRule);
    assert.equal(visitor.objects.eventStage.active, false, "hidden at start, before the room or any grant");
    await visitor.reply({ ok: true, ...VISITOR("public") });
    assert.equal(visitor.objects.eventStage.active, false, "hidden until a grant names this player");
    visitor.visibility.setGranted(["player-2"]);
    await settle();
    assert.equal(visitor.objects.eventStage.active, false, "a grant to someone else shows nothing here");
    visitor.visibility.setGranted(["player-2", "player-1"]);
    await settle();
    assert.equal(visitor.objects.eventStage.active, true);
    visitor.visibility.setGranted(["player-2"]);
    await settle();
    assert.equal(visitor.objects.eventStage.active, false, "a revoked grant hides it again");
    const owner = await fakeWorld(grantedRule);
    await owner.reply({ ok: true, ...OWNER("public") });
    assert.equal(owner.objects.eventStage.active, true, "the owner who grants always sees it");
  });

  it("shows a granted rule once the local player it names joins after the grant arrived", async () => {
    const world = await fakeWorld((objects) => [
      { name: "djDesk", object: objects.eventStage as unknown as BS.GameObject, who: "granted" },
    ]);
    const player = { uid: "player-1", id: "session-1", name: "Player One", isLocal: true } as BS.UserData;
    world.scene.localUser = undefined;
    await world.reply({ ok: true, ...VISITOR("public") });
    world.visibility.setGranted(["player-1"]);
    await settle();
    assert.equal(world.objects.eventStage.active, false, "no uid yet, so no grant names this player");
    world.scene.localUser = player;
    await world.playerJoins(player);
    assert.equal(world.objects.eventStage.active, true);
  });

  it("takes the granted list already in state, and a watched change over a read that lands late", async () => {
    const watchers: ((value: unknown, live: boolean) => void)[] = [];
    let readBack: (value: unknown) => void = () => {};
    const store = {
      watch: (_path: string, onChange: (value: unknown, live: boolean) => void) => watchers.push(onChange),
      read: () =>
        new Promise<unknown>((resolve) => {
          readBack = resolve;
        }),
    };
    const lists: (readonly string[])[] = [];
    const visibility = { setGranted: (uids: readonly string[]) => lists.push(uids) };
    wireGrants(store, "world.granted", visibility);
    readBack(["player-1", 7, "player-2"]);
    await settle();
    assert.deepEqual(lists, [["player-1", "player-2"]], "the list set before wiring, with only its uids");
    wireGrants(store, "world.granted", visibility);
    for (const watcher of watchers.slice(1)) watcher(["player-3"], true);
    readBack(["player-1"]);
    await settle();
    assert.deepEqual(lists.at(-1), ["player-3"], "a read answering after a newer change leaves the change");
    assert.equal(lists.length, 2);
  });

  it("stays hidden and says so when the app refuses the room", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    await world.reply({ ok: false, error: "timeout" });
    assert.equal(world.objects.kickButton.active, false);
    assert.deepEqual(warned, [TEXT.visibility.roomRefused("timeout")]);
  });

  it("calls apply for what isn't switched by SetActive", async () => {
    const calls: boolean[] = [];
    const world = await fakeWorld(() => [{ name: "resetEnabled", who: "owner", apply: (allowed) => void calls.push(allowed) }]);
    await world.reply({ ok: true, ...OWNER("event") });
    assert.deepEqual(calls, [false, true]);
    assert.deepEqual(world.visibility.current().allowed, { resetEnabled: true });
  });

  it("applies a rule's changes one at a time, so the latest answer is the one left", async () => {
    let enabled: boolean | null = null;
    let finishFirst = (): void => {};
    const calls: boolean[] = [];
    const apply = (allowed: boolean): Promise<void> => {
      calls.push(allowed);
      return new Promise<void>((resolve) => {
        const finish = (): void => {
          enabled = allowed;
          resolve();
        };
        if (calls.length === 1) finishFirst = finish;
        else finish();
      });
    };
    const world = await fakeWorld(() => [{ name: "resetEnabled", who: "owner", apply }]);
    await world.reply({ ok: true, ...OWNER("public") });
    finishFirst();
    await settle();
    assert.deepEqual(calls, [false, true]);
    assert.equal(enabled, true, "a slow hide finishing late doesn't undo the show after it");
    assert.deepEqual(world.visibility.current().allowed, { resetEnabled: true });
  });

  it("retries a failed switch on the next room update, never straight away", async () => {
    let enabled: boolean | null = null;
    let failHide = false;
    const calls: boolean[] = [];
    const apply = async (allowed: boolean): Promise<void> => {
      calls.push(allowed);
      if (failHide && !allowed) throw new Error("bridge_busy");
      enabled = allowed;
    };
    const world = await fakeWorld(() => [{ name: "ownerPanel", who: "owner", apply }]);
    await world.reply({ ok: true, ...OWNER("public") });
    failHide = true;
    await world.roomEvent(VISITOR("public"));
    assert.deepEqual(calls, [false, true, false], "a failed hide is not retried in a loop");
    assert.equal(enabled, true);
    assert.equal(warned.length, 1);
    failHide = false;
    await world.roomEvent(VISITOR("public"));
    assert.equal(enabled, false, "the next room update hides the panel the failed switch left showing");
    await world.roomEvent(VISITOR("public"));
    assert.equal(calls.length, 4, "a switch that took is not repeated");
  });

  it("drops a switch queued behind a pending one when disposed", async () => {
    let finishFirst = (): void => {};
    const calls: boolean[] = [];
    const apply = (allowed: boolean): Promise<void> => {
      calls.push(allowed);
      return new Promise<void>((resolve) => {
        finishFirst = resolve;
      });
    };
    const world = await fakeWorld(() => [{ name: "resetEnabled", who: "owner", apply }]);
    await world.reply({ ok: true, ...OWNER("public") });
    world.visibility.dispose();
    finishFirst();
    await settle();
    assert.deepEqual(calls, [false], "no show runs after dispose");
  });

  it("hides each object as soon as it has it, without waiting on another rule's slow path lookup", async () => {
    let found: (object: unknown) => void = () => {};
    let held: ReturnType<typeof fakeObjects> | undefined;
    const wiring = fakeWorld(
      (objects) => {
        held = objects;
        return [
          { name: "late", object: "Far/Away", who: "owner" },
          { name: "kickButton", object: objects.kickButton as unknown as BS.GameObject, who: "roomAdmins" },
        ];
      },
      undefined,
      () =>
        new Promise((resolve) => {
          found = resolve;
        }),
    );
    await settle();
    assert.equal(held?.kickButton.active, false, "hidden while the path is still being looked up");
    found(held?.eventStage);
    const world = await wiring;
    assert.equal(world.objects.eventStage.active, false);
  });

  it("stops listening once disposed", async () => {
    const world = await fakeWorld(ownerAndAdminRules);
    const changes: string[] = [];
    world.visibility.onChange((view) => changes.push(view.room.kind));
    world.visibility.dispose();
    assert.equal(world.listening(), 0);
    await world.reply({ ok: true, ...OWNER("public") });
    assert.equal(world.objects.ownerPanel.active, false);
    assert.deepEqual(changes, []);
  });

  it("names every problem in the rules at once and wires nothing", async () => {
    const rules = [
      { name: "panel", who: "owners", where: ["lobby"], object: "Admin/Panel" },
      { name: "panel", who: "everyone", where: [] },
    ] as unknown as VisibilityRule[];
    await assert.rejects(
      fakeWorld(() => rules, { playMode: "visible" } as unknown as VisibilityOptions),
      new Error(
        TEXT.visibility.badOptions([
          TEXT.visibility.problems.badWho("panel", '"owners"'),
          TEXT.visibility.problems.badWhere("panel", "lobby"),
          TEXT.visibility.problems.sameName("panel"),
          TEXT.visibility.problems.noPlaces("panel"),
          TEXT.visibility.problems.oneTarget("panel"),
          TEXT.visibility.problems.badPlayMode("visible"),
        ]),
      ),
    );
  });

  it("shows an access rule only while the server's answer holds the local player on its list, owner or not", async () => {
    const grip = { layers: [] as boolean[] };
    const accessRules = (objects: ReturnType<typeof fakeObjects>): VisibilityRule[] => [
      { name: "vipDoor", object: objects.eventStage as unknown as BS.GameObject, who: { access: "vip" } },
      { name: "vipGrip", apply: (allowed) => void grip.layers.push(allowed), who: { access: "vip" } },
    ];
    const owner = await fakeWorld(accessRules);
    await owner.reply({ ok: true, ...OWNER("public") });
    assert.equal(owner.objects.eventStage.active, false, "the owner too waits for the server's answer");
    owner.visibility.setAccess(["supporters"]);
    await settle();
    assert.equal(owner.objects.eventStage.active, false, "another list shows nothing");
    owner.visibility.setAccess(["supporters", "vip"]);
    await settle();
    assert.deepEqual([owner.objects.eventStage.active, grip.layers.at(-1)], [true, true]);
    owner.visibility.setAccess([]);
    await settle();
    assert.deepEqual([owner.objects.eventStage.active, grip.layers.at(-1)], [false, false], "a lapsed place hides it again");
  });

  // a wireAccess on a scene whose server answers each ask with the next of answers
  function accessRig(answers: ServerAnswer<AccessListsAnswer>[], everyMs: number) {
    const server = { accessLists: async () => answers.shift() ?? { ok: true as const, value: { lists: {}, now: 0 } } };
    const handlers = new Set<(event: CustomEvent<BS.UserData>) => void>();
    const scene = {
      On: (_event: string, handler: (event: CustomEvent<BS.UserData>) => void) => handlers.add(handler),
      Off: (_event: string, handler: (event: CustomEvent<BS.UserData>) => void) => handlers.delete(handler),
    } as unknown as BS.Scene;
    const lists: (readonly string[])[] = [];
    const join = async (isLocal: boolean): Promise<void> => {
      for (const handler of handlers) handler({ detail: { isLocal } } as CustomEvent<BS.UserData>);
      await settle();
    };
    const wiring = wireAccess(scene, server, { setAccess: (names) => lists.push(names) }, { everyMs });
    return { handlers, lists, join, wiring };
  }

  // performance.now, which mock.timers leaves on the real clock, moved only by the returned advance
  function monotonicClock(): (ms: number) => void {
    let elapsed = 0;
    mock.method(performance, "now", () => elapsed);
    return (ms) => {
      elapsed += ms;
    };
  }

  it("applies the newest answer when asks overlap because each takes longer than the interval", async () => {
    const release: (() => void)[] = [];
    const server = {
      accessLists: () =>
        new Promise<ServerAnswer<AccessListsAnswer>>((resolve) => {
          release.push(() => resolve({ ok: true, value: { lists: { vip: { until: null } }, now: 0 } }));
        }),
    };
    const scene = { On: () => undefined, Off: () => undefined } as unknown as BS.Scene;
    const lists: (readonly string[])[] = [];
    mock.timers.enable({ apis: ["setInterval"] });
    const wiring = wireAccess(scene, server, { setAccess: (names) => lists.push(names) }, { everyMs: 10 });
    // each answer lands only after the next ask has gone out
    for (let round = 0; round < 3; round += 1) {
      mock.timers.tick(10);
      release.shift()?.();
      await settle();
    }
    assert.deepEqual(lists.at(-1), ["vip"]);
    wiring.dispose();
    mock.timers.reset();
  });

  it("passes the lists the server answers to setAccess now, on the local player's join and on its interval, until disposed", async () => {
    mock.timers.enable({ apis: ["setInterval"] });
    const answers: ServerAnswer<AccessListsAnswer>[] = [
      { ok: true, value: { lists: { vip: { until: null } }, now: 0 } },
      { ok: false, reason: "unreachable", message: "down" },
      { ok: true, value: { lists: {}, now: 0 } },
      { ok: true, value: { lists: { vip: { until: null } }, now: 0 } },
    ];
    const { handlers, lists, join, wiring } = accessRig(answers, 1_000);
    await settle();
    assert.deepEqual(lists, [["vip"]]);
    await join(false);
    assert.equal(answers.length, 3, "another player joining asks nothing");
    await join(true);
    assert.deepEqual(lists, [["vip"]], "a failed ask leaves an untimed place standing");
    mock.timers.tick(1_000);
    await settle();
    assert.deepEqual(lists.at(-1), []);
    wiring.dispose();
    mock.timers.tick(5_000);
    await join(true);
    assert.equal(answers.length, 1, "nothing is asked once disposed");
    assert.equal(handlers.size, 0);
    mock.timers.reset();
  });

  it("closes a timed place at its until by the server's clock while the server can't renew it", async () => {
    mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000 });
    const serverNow = 50_000;
    const answers: ServerAnswer<AccessListsAnswer>[] = [
      { ok: true, value: { lists: { vip: { until: null }, members: { until: serverNow + 500 } }, now: serverNow } },
      { ok: false, reason: "unreachable", message: "down" },
      { ok: false, reason: "unreachable", message: "down" },
    ];
    const advance = monotonicClock();
    const pass = (ms: number): void => {
      advance(ms);
      mock.timers.tick(ms);
    };
    const { lists, join, wiring } = accessRig(answers, 60_000);
    await settle();
    assert.deepEqual(lists, [["vip", "members"]]);
    pass(400);
    await join(true);
    assert.deepEqual(lists.at(-1), ["vip", "members"], "the place holds until its time");
    pass(100);
    await settle();
    assert.deepEqual(lists.at(-1), ["vip"], "the lapsed place closes though the device clock is far behind the server's");
    await join(true);
    assert.deepEqual(lists.at(-1), ["vip"], "a failed ask never reopens it");
    wiring.dispose();
    mock.timers.reset();
    mock.restoreAll();
  });

  it("closes a timed place at its until though the device clock is set back meanwhile", async () => {
    mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
    const advance = monotonicClock();
    const deviceNow = mock.method(Date, "now", () => 1_000);
    const serverNow = 50_000;
    const { lists, wiring } = accessRig(
      [{ ok: true, value: { lists: { members: { until: serverNow + 500 } }, now: serverNow } }],
      60_000,
    );
    await settle();
    assert.deepEqual(lists, [["members"]]);
    deviceNow.mock.mockImplementation(() => 1_000 + 500 - 60 * 60_000);
    advance(500);
    mock.timers.tick(500);
    await settle();
    assert.deepEqual(lists.at(-1), [], "an hour taken off the device clock keeps the place open no longer");
    wiring.dispose();
    mock.timers.reset();
    mock.restoreAll();
  });

  it("counts the time a slow answer takes against a timed place, so the place is closed on arrival", async () => {
    mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
    const advance = monotonicClock();
    const serverNow = 50_000;
    const scene = { On: () => {}, Off: () => {} } as unknown as BS.Scene;
    const lists: (readonly string[])[] = [];
    const server = {
      accessLists: async (): Promise<ServerAnswer<AccessListsAnswer>> => {
        advance(100);
        return { ok: true, value: { lists: { members: { until: serverNow + 50 } }, now: serverNow } };
      },
    };
    const wiring = wireAccess(scene, server, { setAccess: (names) => lists.push(names) }, { everyMs: 60_000 });
    await settle();
    assert.deepEqual(lists, [[]], "the server's now was already 100 ms old, past the place's until");
    wiring.dispose();
    mock.timers.reset();
    mock.restoreAll();
  });

  it("warns once for a path the scene doesn't hold", async () => {
    await fakeWorld(() => [{ name: "ghost", object: "Admin/Missing", who: "owner" }]);
    assert.deepEqual(warned, [TEXT.visibility.missingObject("ghost", "Admin/Missing")]);
  });
});
