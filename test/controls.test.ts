import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import {
  APP_DESKTOP_KEYS,
  appKeyBindings,
  CONTROL_SCHEMES,
  type ControlEvent,
  type ControlIntents,
  type ControlScheme,
  createIntentMapper,
  DEFAULT_CONTROL_SCHEME,
  type InputNames,
  NEUTRAL_INTENTS,
  rebindControls,
  takenControls,
  watchControls,
} from "../src/features/index.ts";
import { TEXT } from "../src/text.ts";

// the app's numbers for the names the schemes use, as the SDK's enums page gives them (Unity's KeyCode for keys)
const KEYS: Record<string, number> = {
  W: 119,
  S: 115,
  A: 97,
  D: 100,
  F: 102,
  O: 111,
  U: 117,
  Alpha4: 52,
  I: 105,
  J: 106,
  K: 107,
  L: 108,
  X: 120,
  Space: 32,
  Return: 13,
  Backspace: 8,
};
const BUTTONS: Record<string, number> = {
  TRIGGER: 0,
  GRIP: 1,
  PRIMARY: 2,
  SECONDARY: 3,
  THUMBSTICKCLICK: 4,
  GRAB_ACTION: 5,
  TRIGGER_ACTION: 6,
};
const LEFT = 0;
const RIGHT = 1;
const NAMES: InputNames = {
  key: (name) => KEYS[name],
  button: (name) => BUTTONS[name],
  hand: (name) => ({ LEFT, RIGHT })[name],
};

const stick = (hand: number, across: number, forward: number): ControlEvent => ({ kind: "stick", hand, x: across, y: forward });
const press = (name: string, side: number, down = true): ControlEvent => ({ kind: "button", button: BUTTONS[name]!, side, down });
const key = (name: string, down = true): ControlEvent => ({ kind: "key", key: KEYS[name]!, down });

// the intents after every event in turn, as the mapper reports them while a ride blocks the left stick
function intentsAfter(scheme: ControlScheme, events: readonly ControlEvent[]): ControlIntents {
  const mapper = createIntentMapper(scheme, NAMES, true);
  for (const event of events) mapper.input(event);
  return mapper.current();
}

describe("the steer scheme, the default", () => {
  const steer = CONTROL_SCHEMES[DEFAULT_CONTROL_SCHEME];

  it("drives with the left stick's forward and turns with its sideways, and ignores the right stick", () => {
    assert.deepEqual(intentsAfter(steer, [stick(LEFT, 0.5, 0.8), stick(RIGHT, 1, 1)]), {
      ...NEUTRAL_INTENTS,
      moveY: 0.8,
      turn: 0.5,
    });
  });

  it("reads a stick resting off-centre as still, and a tremor inside one step as no change", () => {
    const mapper = createIntentMapper(steer, NAMES, true);
    assert.equal(mapper.input(stick(LEFT, 0.1, -0.12)), null);
    assert.deepEqual(mapper.input(stick(LEFT, 0, 0.8)), { ...NEUTRAL_INTENTS, moveY: 0.8 });
    assert.equal(mapper.input(stick(LEFT, 0.02, 0.81)), null);
    assert.equal(mapper.input(stick(LEFT, 0, 0.79)), null);
  });

  it("maps the desktop keys: W and S drive, A and D turn, Return jumps, 4 acts, Backspace gets off", () => {
    assert.deepEqual(intentsAfter(steer, [key("W"), key("D"), key("Return"), key("Alpha4"), key("Backspace")]), {
      moveX: 0,
      moveY: 1,
      turn: 1,
      jump: true,
      action: true,
      exit: true,
    });
    assert.equal(intentsAfter(steer, [key("W"), key("S")]).moveY, 0, "both ways at once cancel");
    assert.equal(intentsAfter(steer, [key("W"), key("S"), key("W", false)]).moveY, -1);
    assert.equal(intentsAfter(steer, [key("A")]).turn, -1);
  });

  it("jumps on the right A only, acts on either hand's device-neutral trigger, gets off on either B or Y", () => {
    assert.equal(intentsAfter(steer, [press("PRIMARY", LEFT)]).jump, false);
    assert.equal(intentsAfter(steer, [press("PRIMARY", RIGHT)]).jump, true);
    assert.equal(intentsAfter(steer, [press("TRIGGER_ACTION", LEFT)]).action, true);
    assert.equal(intentsAfter(steer, [press("SECONDARY", LEFT)]).exit, true);
    assert.equal(intentsAfter(steer, [press("SECONDARY", RIGHT), press("SECONDARY", RIGHT, false)]).exit, false);
  });

  it("adds keys and stick together, never past full", () => {
    assert.equal(intentsAfter(steer, [stick(LEFT, 0, 0.6), key("W")]).moveY, 1);
    assert.equal(intentsAfter(steer, [stick(LEFT, 0, 0.6), key("S")]).moveY, -0.4);
  });
});

describe("the other schemes", () => {
  it("twin-stick moves on the left stick both ways and turns on the right, with W, A, S and D moving and U and O turning", () => {
    const twin = CONTROL_SCHEMES["twin-stick"];
    assert.deepEqual(intentsAfter(twin, [stick(LEFT, -0.5, 0.7), stick(RIGHT, 0.9, -1)]), {
      ...NEUTRAL_INTENTS,
      moveX: -0.5,
      moveY: 0.7,
      turn: 0.9,
    });
    assert.deepEqual(intentsAfter(twin, [key("A"), key("W"), key("O")]), {
      ...NEUTRAL_INTENTS,
      moveX: -1,
      moveY: 1,
      turn: 1,
    });
  });

  it("throttle drives forward as far as the left trigger is pulled, the stick backing and steering", () => {
    const throttle = CONTROL_SCHEMES.throttle;
    assert.equal(intentsAfter(throttle, [{ kind: "trigger", hand: LEFT, value: 0.6 }]).moveY, 0.6);
    assert.equal(intentsAfter(throttle, [{ kind: "trigger", hand: RIGHT, value: 0.6 }]).moveY, 0);
    assert.deepEqual(intentsAfter(throttle, [{ kind: "trigger", hand: LEFT, value: 0.2 }, stick(LEFT, 0.3, -1)]), {
      ...NEUTRAL_INTENTS,
      moveY: -0.8,
      turn: 0.3,
    });
  });

  it("throttle acts on the right trigger only, so the left one drives and nothing else", () => {
    const throttle = CONTROL_SCHEMES.throttle;
    assert.equal(intentsAfter(throttle, [press("TRIGGER_ACTION", LEFT)]).action, false);
    assert.equal(intentsAfter(throttle, [press("TRIGGER_ACTION", RIGHT)]).action, true);
  });

  it("names the app's own controls each scheme takes over, so a rider's app stops using them", () => {
    const steer = ["LeftThumbstick", "RightPrimary", "RightSecondary"];
    assert.deepEqual(takenControls(CONTROL_SCHEMES.steer).sort(), steer);
    assert.deepEqual(takenControls(CONTROL_SCHEMES["twin-stick"]).sort(), [...steer, "RightThumbstick"].sort());
    assert.deepEqual(takenControls(CONTROL_SCHEMES.throttle).sort(), ["LeftTrigger", ...steer].sort());
  });

  it("leaves the right A to the app when jump is unbound, so jumping still gets a rider off the seat", () => {
    const unbound = rebindControls(CONTROL_SCHEMES.steer, { buttons: { jump: [] }, keyButtons: { jump: [] } });
    assert.deepEqual(takenControls(unbound).sort(), ["LeftThumbstick", "RightSecondary"]);
    assert.deepEqual(intentsAfter(unbound, [press("PRIMARY", RIGHT), key("Return")]), NEUTRAL_INTENTS);
  });

  it("leaves the right B to the app when exit is on the left hand alone, so a rider can still teleport off", () => {
    const leftExit = rebindControls(CONTROL_SCHEMES.steer, { buttons: { exit: [{ button: "SECONDARY", hand: "LEFT" }] } });
    assert.ok(!takenControls(leftExit).includes("RightSecondary"));
    assert.equal(intentsAfter(leftExit, [press("SECONDARY", LEFT)]).exit, true);
  });

  it("takes a stick click a rebinding uses on its hand, or both with no hand named, since the app runs and recentres on them", () => {
    const steer = CONTROL_SCHEMES.steer;
    const onLeft = rebindControls(steer, { buttons: { exit: [{ button: "THUMBSTICKCLICK", hand: "LEFT" }] } });
    const onEither = rebindControls(steer, { buttons: { exit: [{ button: "THUMBSTICKCLICK" }] } });
    assert.ok(takenControls(onLeft).includes("LeftThumbstickClick"));
    assert.ok(!takenControls(onLeft).includes("RightThumbstickClick"));
    assert.ok(takenControls(onEither).includes("LeftThumbstickClick"));
    assert.ok(takenControls(onEither).includes("RightThumbstickClick"));
  });
});

describe("rebinding", () => {
  it("replaces only the bindings named and leaves the scheme it started from as it was", () => {
    const steer = CONTROL_SCHEMES.steer;
    const rebound = rebindControls(steer, {
      keyButtons: { jump: ["U"] },
      buttons: { exit: [{ button: "THUMBSTICKCLICK", hand: "LEFT" }] },
      sticks: { turn: { hand: "RIGHT", along: "x" } },
    });
    assert.equal(intentsAfter(rebound, [key("Return")]).jump, false);
    assert.equal(intentsAfter(rebound, [key("U")]).jump, true);
    assert.equal(intentsAfter(rebound, [press("SECONDARY", LEFT)]).exit, false);
    assert.equal(intentsAfter(rebound, [press("THUMBSTICKCLICK", LEFT)]).exit, true);
    assert.deepEqual(intentsAfter(rebound, [stick(LEFT, 0.5, 0.5), stick(RIGHT, -0.5, 0)]), {
      ...NEUTRAL_INTENTS,
      moveY: 0.5,
      turn: -0.5,
    });
    assert.equal(intentsAfter(rebound, [key("Alpha4")]).action, true, "a binding not named stays");
    assert.equal(intentsAfter(steer, [key("Return")]).jump, true, "the scheme rebound from keeps Return");
  });

  it("refuses the app's own desktop keys, naming each key, its binding and the app's use", () => {
    const onAppKeys = rebindControls(CONTROL_SCHEMES.steer, {
      keyAxes: { moveY: { less: ["S"], more: ["Y"] }, turn: { less: ["U"], more: ["O"] } },
      keyButtons: { jump: ["Space"] },
    });
    const found = [
      { key: "S", binding: "moveY", appUse: "walk" },
      { key: "Space", binding: "jump", appUse: "jump" },
    ];
    assert.deepEqual(appKeyBindings(onAppKeys), found);
    assert.throws(() => createIntentMapper(onAppKeys, NAMES), new Error(TEXT.controls.appKeys(found)));
    assert.match(TEXT.controls.appKeys(found), /"Space" \(bound to jump\) is the app's own desktop key for jump/);
    assert.deepEqual(appKeyBindings(onAppKeys, true), [found[1]], "a blocked left stick frees only the walk keys");
    assert.doesNotThrow(() => createIntentMapper(CONTROL_SCHEMES.steer, NAMES, true));
  });

  it("refuses F, which drops a player into free fall once they turn its shortcut on", () => {
    const onFreeFall = rebindControls(CONTROL_SCHEMES.steer, { keyButtons: { action: ["F"] } });
    assert.throws(
      () => createIntentMapper(onFreeFall, NAMES, true),
      /"F" \(bound to action\) is the app's own desktop key for free fall/,
    );
  });

  it("keeps every scheme the kit ships off the app's desktop keys", () => {
    for (const scheme of Object.values(CONTROL_SCHEMES)) {
      assert.deepEqual(appKeyBindings(scheme, true), [], "every scheme drives on W, A, S and D with the left stick blocked");
      assert.ok(appKeyBindings(scheme).every(({ appUse }) => appUse === "walk"));
    }
    assert.ok(
      Object.keys(APP_DESKTOP_KEYS).every((name) => /^(?:[A-Z]|Alpha\d|LeftShift|RightShift|Space|Tab|Escape|F5)$/.test(name)),
    );
  });
});

type Handler = (event: { detail: unknown }) => void;

// the scene's side of the input events: what the page listens to, and the app sending one
function inputScene(): {
  scene: { On(event: string, handler: Handler): void; Off(event: string, handler: Handler): void };
  emit(event: string, detail: unknown): void;
} {
  const handlers = new Map<string, Handler[]>();
  return {
    scene: {
      On: (event, handler) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
      Off: (event, handler) =>
        handlers.set(
          event,
          (handlers.get(event) ?? []).filter((kept) => kept !== handler),
        ),
    },
    emit: (event, detail) => {
      for (const handler of handlers.get(event) ?? []) handler({ detail });
    },
  };
}

describe("watching the player's controls", () => {
  let warned: string[];
  beforeEach(() => {
    warned = [];
    mock.method(console, "warn", (line: string) => warned.push(line));
  });
  afterEach(() => mock.restoreAll());

  it("tells the world each change of intent from the app's events, once, and nothing after dispose", () => {
    const { scene, emit } = inputScene();
    const seen: ControlIntents[] = [];
    const controls = watchControls(scene as unknown as Pick<BS.Scene, "On" | "Off">, {
      names: NAMES,
      leftStickBlocked: true,
      onChange: (intents) => seen.push(intents),
    });
    emit("controller-axis-update", { hand: LEFT, x: 0, y: 0.5 });
    emit("controller-axis-update", { hand: LEFT, x: 0.01, y: 0.5 });
    emit("key-press", { key: KEYS.Return });
    emit("button-pressed", { button: BUTTONS.SECONDARY, side: RIGHT });
    emit("trigger-axis-update", { hand: LEFT, value: 1 });
    assert.deepEqual(seen, [
      { ...NEUTRAL_INTENTS, moveY: 0.5 },
      { ...NEUTRAL_INTENTS, moveY: 0.5, jump: true },
      { ...NEUTRAL_INTENTS, moveY: 0.5, jump: true, exit: true },
    ]);
    assert.deepEqual(controls.current(), seen.at(-1));
    controls.dispose();
    emit("key-release", { key: KEYS.Return });
    assert.equal(seen.length, 3);
    assert.deepEqual(warned, []);
  });

  it("hears only the desktop keys when watching the keyboard alone", () => {
    const { scene, emit } = inputScene();
    const seen: ControlIntents[] = [];
    watchControls(scene as unknown as Pick<BS.Scene, "On" | "Off">, {
      names: NAMES,
      devices: "keyboard",
      leftStickBlocked: true,
      onChange: (intents) => seen.push(intents),
    });
    emit("controller-axis-update", { hand: LEFT, x: 0, y: 0.5 });
    emit("button-pressed", { button: BUTTONS.SECONDARY, side: RIGHT });
    emit("trigger-axis-update", { hand: LEFT, value: 1 });
    emit("key-press", { key: KEYS.Return });
    assert.deepEqual(seen, [{ ...NEUTRAL_INTENTS, jump: true }]);
  });

  it("warns once for each name the app doesn't know, and the rest of the scheme still works", () => {
    const { scene, emit } = inputScene();
    const seen: ControlIntents[] = [];
    const scheme = rebindControls(CONTROL_SCHEMES.steer, { keyButtons: { jump: ["Enter", "Enter"] } });
    watchControls(scene as unknown as Pick<BS.Scene, "On" | "Off">, {
      scheme,
      names: NAMES,
      leftStickBlocked: true,
      onChange: (intents) => seen.push(intents),
    });
    assert.equal(warned.length, 1);
    assert.match(warned[0]!, /no key named "Enter"/);
    emit("key-press", { key: KEYS.Alpha4 });
    assert.equal(seen.at(-1)?.action, true);
  });

  it("works without key names on an app that lacks BS.KeyCode, warning once, and buttons still steer", () => {
    const previous = Reflect.get(globalThis, "BS");
    Reflect.set(globalThis, "BS", { ButtonType: BUTTONS, HandSide: { LEFT, RIGHT } });
    try {
      const { scene, emit } = inputScene();
      const seen: ControlIntents[] = [];
      watchControls(scene as unknown as Pick<BS.Scene, "On" | "Off">, {
        leftStickBlocked: true,
        onChange: (intents) => seen.push(intents),
      });
      assert.equal(warned.length, 1);
      assert.match(warned[0]!, /inputNames.*KeyCode/);
      emit("key-press", { key: KEYS.Return });
      emit("button-pressed", { button: BUTTONS.PRIMARY, side: RIGHT });
      assert.deepEqual(seen, [{ ...NEUTRAL_INTENTS, jump: true }]);
    } finally {
      Reflect.set(globalThis, "BS", previous);
    }
  });
});
