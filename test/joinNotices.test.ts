import assert from "node:assert/strict";
import { it } from "node:test";
import { watchJoins } from "../src/features/joinNotices.ts";

function fakeScene() {
  const handlers: Record<string, ((event: CustomEvent<BS.UserData>) => void)[]> = {};
  const sent: [string, unknown][] = [];
  const scene = {
    On(event: string, handler: (event: CustomEvent<BS.UserData>) => void): void {
      handlers[event] = [...(handlers[event] ?? []), handler];
    },
    SendToVisualScripting: async (name: string, data: unknown) => {
      sent.push([name, data]);
    },
  };
  const join = (name: string, uid: string, isLocal = false): void => {
    for (const handler of handlers["user-joined"] ?? [])
      handler({ detail: { uid, id: `session-${uid}`, name, isLocal } } as CustomEvent<BS.UserData>);
  };
  return { scene: scene as unknown as Pick<BS.Scene, "On" | "SendToVisualScripting" | "ShowToast">, sent, join };
}

it("toasts and chimes for a player arriving after the room settled, never for oneself or those already in", () => {
  const { scene, sent, join } = fakeScene();
  let now = 0;
  let chimes = 0;
  watchJoins({
    scene,
    message: "join-toast",
    words: (name) => `${name} joined`,
    chime: {
      PlayOneShot: () => {
        chimes += 1;
      },
    } as unknown as BS.AudioSource,
    clock: () => now,
  });
  join("Already Here", "early");
  now = 20_000;
  join("Me", "me", true);
  join("Nadja", "nadja");
  assert.deepEqual(sent, [["join-toast", "Nadja joined"]]);
  assert.equal(chimes, 1);
});

it("shows the app's own toast where the app has one, and sends nothing to the scene's graph", () => {
  const { scene, sent, join } = fakeScene();
  const toasts: string[] = [];
  scene.ShowToast = async (text: string) => {
    toasts.push(text);
  };
  let now = 0;
  watchJoins({ scene, message: "join-toast", words: (name) => `${name} joined`, clock: () => now });
  now = 20_000;
  join("Nadja", "nadja");
  assert.deepEqual(toasts, ["Nadja joined"]);
  assert.deepEqual(sent, []);
});

it("stays quiet without the app's toast or a graph to show one, and still chimes", () => {
  const { scene, sent, join } = fakeScene();
  let now = 0;
  let chimes = 0;
  const chime = { PlayOneShot: () => (chimes += 1) } as unknown as BS.AudioSource;
  watchJoins({ scene, words: (name) => name, chime, clock: () => now });
  now = 20_000;
  join("Nadja", "nadja");
  assert.deepEqual(sent, []);
  assert.equal(chimes, 1);
});

it("lets a player who drops and rejoins at once raise one notice, and the next after a while", () => {
  const { scene, sent, join } = fakeScene();
  let now = 0;
  watchJoins({ scene, message: "join-toast", words: (name) => `${name} joined`, clock: () => now });
  now = 20_000;
  join("Nadja", "nadja");
  now += 5_000;
  join("Nadja", "nadja");
  now += 60_000;
  join("Nadja", "nadja");
  assert.equal(sent.length, 2);
});

it("keeps a notice short whatever name a player chose", () => {
  const { scene, sent, join } = fakeScene();
  let now = 0;
  watchJoins({ scene, message: "join-toast", words: (name) => `${name} joined`, clock: () => now });
  now = 20_000;
  join("x".repeat(200), "long");
  assert.ok(String(sent[0]![1]).length <= 48);
});

it("shortens a notice between whole characters, never through an emoji", () => {
  const { scene, sent, join } = fakeScene();
  let now = 0;
  watchJoins({ scene, message: "join-toast", words: (name) => name, clock: () => now });
  now = 20_000;
  join(`${"x".repeat(46)}🙂🙂🙂`, "emoji");
  assert.equal(sent[0]![1], `${"x".repeat(46)}🙂…`);
});
