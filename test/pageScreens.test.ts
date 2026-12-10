import assert from "node:assert/strict";
import { it } from "node:test";
import {
  pagePointOf,
  clientPoint,
  sheetMapping,
  scaledScreen,
  pinSheet,
  screenArea,
  wireScreenClicks,
  type FaceCorners,
  type ScreenPress,
} from "../src/features/pageScreens.ts";
import { add, axisAngle, multiply, rotate, vec, type Vec3 } from "../src/math/geometry.ts";

const rectangle = { x: 80, y: 120, width: 640, height: 400 };
const rotation = multiply(axisAngle(vec(0, 1, 0), 1.2), axisAngle(vec(1, 0, 0), -0.65));
const worldPoint = (point: Vec3): Vec3 => add(vec(800, 4, 37), rotate(rotation, vec(point.x * 0.42, point.y * 0.2625, point.z)));
const corners: FaceCorners = {
  bottomLeft: worldPoint(vec(-0.5, -0.5, 0)),
  bottomRight: worldPoint(vec(0.5, -0.5, 0)),
  topLeft: worldPoint(vec(-0.5, 0.5, 0)),
};

it("maps a turned, tilted and scaled face into top-origin page pixels", () => {
  for (const [horizontal, vertical, expectedX, expectedY] of [
    [-0.5, -0.5, 80, 520],
    [0.5, -0.5, 720, 520],
    [-0.5, 0.5, 80, 120],
    [0.5, 0.5, 720, 120],
    [0, 0, 400, 320],
  ] as const) {
    const point = pagePointOf(corners, rectangle, worldPoint(vec(horizontal, vertical, 0)))!;
    assert.ok(Math.abs(point.x - expectedX) < 0.00001);
    assert.ok(Math.abs(point.y - expectedY) < 0.00001);
  }
  for (const point of [vec(-0.51, 0, 0), vec(0.51, 0, 0), vec(0, -0.51, 0), vec(0, 0.51, 0)])
    assert.equal(pagePointOf(corners, rectangle, worldPoint(point)), null);
});

it("projects skewed parent transforms and rejects a collapsed face", () => {
  const skewed = { bottomLeft: vec(0, 0, 0), bottomRight: vec(2, 0, 0), topLeft: vec(1, 2, 0) };
  assert.deepEqual(pagePointOf(skewed, rectangle, vec(1.5, 1, 0)), { x: 400, y: 320 });
  assert.equal(pagePointOf({ ...skewed, topLeft: skewed.bottomLeft }, rectangle, vec(0, 0, 0)), null);
});

it("finds the nearest action ancestor and measures across its own bounds after a move", async (context) => {
  const presses: ScreenPress[] = [];
  let click: (event: CustomEvent<{ point: Vec3 }>) => Promise<void> = async () => {};
  let shifted = vec(0, 0, 0);
  let action: string | null = "volume";
  let width = 400;
  const region = scaledScreen(rectangle, 0.75);
  const size = { width: 2880, height: 1440 };
  let visible = { width: size.width, height: size.height, pageLeft: 0, pageTop: 0 };
  const expected = () => ({
    x: (300 * visible.width) / size.width + visible.pageLeft,
    y: (240 * visible.height) / size.height + visible.pageTop,
  });
  const hit = {
    closest: (selector: string) => {
      assert.equal(selector, "[data-act]");
      return action === null
        ? null
        : { dataset: { act: action }, getBoundingClientRect: () => ({ left: expected().x - width / 2, width }) };
    },
  };
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const oldSdk = Object.getOwnPropertyDescriptor(globalThis, "BS");
  context.after(() => {
    for (const [name, descriptor] of [
      ["document", oldDocument],
      ["BS", oldSdk],
    ] as const) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      elementFromPoint: (horizontal: number, vertical: number) => {
        assert.ok(Math.abs(horizontal - expected().x) < 0.001);
        assert.ok(Math.abs(vertical - expected().y) < 0.001);
        return hit;
      },
    },
  });
  Object.defineProperty(globalThis, "BS", {
    configurable: true,
    value: {
      Unity: { Transform: class {} },
      PN: { position: "position", rotation: "rotation", localScale: "localScale" },
      Vector3: class {
        x: number;
        y: number;
        z: number;
        constructor(east: number, height: number, north: number) {
          this.x = east;
          this.y = height;
          this.z = north;
        }
      },
    },
  });
  const face = {
    GetComponentAsync: async () => ({ TransformPoint: async (point: Vec3) => add(shifted, worldPoint(point)) }),
    WatchTransform: () => {},
    On: (_event: string, handler: typeof click) => {
      click = handler;
    },
  } as unknown as BS.GameObject;
  wireScreenClicks(face, region, (press) => presses.push(press), {
    toClient: (point) => clientPoint(point, sheetMapping(size, visible), { x: 0, y: 0 }),
  });
  const press = async (): Promise<void> =>
    click({ detail: { point: add(shifted, worldPoint(vec(0, 0, 0))) } } as CustomEvent<{ point: Vec3 }>);
  for (const zoom of [1, 0.5]) {
    for (const offset of [0, 0.375]) {
      visible = { width: size.width / zoom, height: size.height / zoom, pageLeft: offset, pageTop: offset };
      await press();
      shifted = vec(-780, 10, 90);
      action = "toggle";
      await press();
      action = "volume";
    }
  }
  width = 0;
  await press();
  assert.equal(presses.pop()!.across, 0);
  action = null;
  await press();
  assert.equal(presses.length, 8);
  assert.deepEqual(
    presses.map((press) => press.action),
    ["volume", "toggle", "volume", "toggle", "volume", "toggle", "volume", "toggle"],
  );
  for (const press of presses) assert.ok(Math.abs(press.across - 0.5) < 0.00001);
});

it("pins viewport density again on resize, places screen rectangles and gives the page back on dispose", (context) => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const removed: unknown[] = [];
  const node = (): { style: Record<string, string>; append(): void; remove(): void; name: string; content: string } => {
    const made = {
      style: {},
      append: () => {},
      remove: () => {
        removed.push(made);
      },
      name: "",
      content: "",
    };
    return made;
  };
  const viewport = node();
  const body = node();
  body.style.margin = "8px";
  const page = node();
  let resize = (): void => {};
  const scrolls: number[][] = [];
  const fakeWindow = {
    devicePixelRatio: 2,
    innerWidth: 1024,
    innerHeight: 768,
    scrollX: 0,
    scrollY: 0,
    scrollTo: (...point: number[]) => scrolls.push(point),
    addEventListener: (_name: string, handler: () => void) => {
      resize = handler;
    },
    removeEventListener: () => {},
  };
  const descriptors = ["document", "window"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  context.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { querySelector: () => viewport, createElement: node, head: node(), body, documentElement: page },
  });
  const messages: string[] = [];
  const sheet = pinSheet(
    { width: 1024, height: 768 },
    {
      scene: {
        SendToVisualScripting: async (name: string) => {
          messages.push(name);
        },
      },
      name: "sheet",
    },
  );
  assert.deepEqual(messages, ["sheet"]);
  assert.equal(page.style.textSizeAdjust, "none");
  assert.equal(page.style.webkitTextSizeAdjust, "none");
  assert.match(viewport.content, /width=1024,height=768,initial-scale=0.5/);
  fakeWindow.devicePixelRatio = 3;
  resize();
  assert.match(viewport.content, /initial-scale=0.3333333333333333/);
  assert.deepEqual(scrolls, [
    [0, 0],
    [0, 0],
  ]);
  const area = screenArea(sheet.root, rectangle);
  assert.equal(area.style.left, "80px");
  assert.equal(area.style.top, "120px");
  assert.equal(area.style.width, "640px");
  assert.equal(area.style.height, "400px");
  sheet.dispose();
  assert.deepEqual(removed, [sheet.root]);
  assert.equal(body.style.margin, "8px");
  assert.equal(body.style.transform, "");
  assert.equal(page.style.textSizeAdjust, "");
  assert.equal(viewport.content, "");
});
