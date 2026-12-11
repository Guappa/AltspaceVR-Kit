import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  assumptionProblems,
  capabilityPaths,
  checkPackage,
  compareWithSdk,
  declarationsOf,
  kitExpectations,
  readFolder,
  sdkShapeOf,
  shapeChanges,
  skipBalanced,
} from "../scripts/sdk-shape.mjs";

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

// a page API in the shape the kit writes bs.ts
const DECLARED = `
declare global {
  namespace BS {
    interface UserData {
      uid: string;
      name: string;
    }
    class Scene {
      static GetInstance(): Scene;
      users: Record<string, UserData | undefined>;
      // a comment; with a semicolon
      Find(name: string): Promise<GameObject | null>;
      ShowToast?(text: string, options?: { timeout?: number }): Promise<void>;
      On(event: "user-joined" | "user-left", handler: (event: CustomEvent<UserData>) => void): void;
    }
    class GameObject {
      SetActive(active: boolean): void;
      GetAsync<Kind>(type: abstract new () => Kind): Promise<Kind | null>;
    }
    const HandSide: { readonly LEFT: number; readonly RIGHT: number };
    namespace Unity {
      class Renderer {
        SetColor(name: string, colour: { r: number }): Promise<void>;
      }
    }
  }
}
export {};
`;

// a package's minified page script, laid out as webpack lays out the SDK's
const script = ({ findParams = "t", right = 1, joined = "user-joined", toast = true, asyncActive = false } = {}): string =>
  [
    "var i={};(()=>{s.r(i),s.d(i,{Scene:()=>jn,GameObject:()=>xs,HandSide:()=>h,Unity:()=>n});",
    "var n={};s.r(n),s.d(n,{Renderer:()=>Rr});",
    "class v{On(t,e,s=0){this.listeners=new Map}Off(t,e){}}",
    `class jn extends v{constructor(){super(),this.users={}}static GetInstance(){return jn.instance}`,
    `Find(${findParams}){return bn(this,void 0,void 0,(function*(){return "}{"}))}`,
    toast ? "ShowToast(t,e){var s;return bn(this,void 0,void 0,(function*(){}))}" : "",
    `Fire(){this.dispatch(new CustomEvent("${joined}",{detail:{uid:1,name:2}}));this.dispatch("user-left",{uid:1,name:2})}}`,
    asyncActive
      ? "class xs{SetActive(t){return bn(this,void 0,void 0,(function*(){}))}}"
      : "class xs{SetActive(t){this.active=t}}",
    'class Rr{SetColor(){return Zl(this,1,"",arguments)}}',
    'const du=["GetAsync"];for(const t of du)xs.prototype[t]=function(...e){};',
    `var h;!function(t){t[t.LEFT=0]="LEFT",t[t.RIGHT=${right}]="RIGHT"}(h||(h={}));})();`,
  ].join("");

const ENUMS = "# Enums\n\n```js\nBS.HandSide.LEFT   // 0\nBS.HandSide.RIGHT  // 1\n```\n";

const files = (overrides: Parameters<typeof script>[0] = {}, docs: Record<string, string> = {}): Map<string, string> =>
  new Map([
    ["Runtime/Resources/injection.js", script(overrides)],
    ["Docs/reference/enums.md", ENUMS],
    ["Docs/javascript-api/scene-api.md", "Keys are up to 64 characters long.\n"],
    ...Object.entries(docs),
  ]);

const declared = declarationsOf(DECLARED);

describe("reading bs.ts", () => {
  it("takes each class's members, its events with their detail fields, and the values, in nested namespaces too", () => {
    const scene = declared.classes.get("Scene")!;
    assert.deepEqual(scene.members.get("GetInstance"), {
      kind: "method",
      params: 0,
      required: 0,
      static: true,
      optional: false,
      promise: false,
    });
    assert.equal(scene.members.get("ShowToast")?.optional, true);
    assert.equal(scene.members.get("ShowToast")?.required, 1);
    assert.equal(scene.members.get("users")?.kind, "field");
    assert.deepEqual(scene.events, [
      { event: "user-joined", fields: ["uid", "name"] },
      { event: "user-left", fields: ["uid", "name"] },
    ]);
    assert.ok(declared.classes.has("Unity.Renderer"));
    assert.deepEqual(declared.values.get("HandSide"), { kind: "value", members: ["LEFT", "RIGHT"] });
  });

  it("finds every member the kit's capabilities name", () => {
    assert.deepEqual(capabilityPaths('export const CAPABILITIES = {\n  a: ["Scene#Find", "HandSide.LEFT"],\n} as const'), [
      "Scene#Find",
      "HandSide.LEFT",
    ]);
  });
});

describe("reading a package's script", () => {
  it("skips brackets inside strings, templates and regex literals", () => {
    const text = `f(")", \`$${"{"}"("}\`, /\\)/.test(x), [1]) + tail`;
    assert.equal(text.slice(skipBalanced(text, 1)), " + tail");
  });

  it("agrees with a package that holds every declared member, event and value", () => {
    const result = compareWithSdk(declared, sdkShapeOf(files()), ["Scene#Find", "HandSide.LEFT", "Unity.Renderer#SetColor"]);
    assert.deepEqual(result.mismatches, []);
  });

  it("names a dropped event, a method taking fewer arguments, a missing enum member and a sync declaration of an async method", () => {
    const shape = sdkShapeOf(files({ findParams: "", joined: "user-arrived", asyncActive: true }));
    const { mismatches } = compareWithSdk(declared, shape, ["HandSide.MIDDLE"]);
    assert.ok(mismatches.some((line) => line.includes('"user-joined"')));
    assert.ok(mismatches.some((line) => line.includes("Scene#Find") && line.includes("takes 0")));
    assert.ok(mismatches.some((line) => line.includes("HandSide.MIDDLE")));
    assert.ok(mismatches.some((line) => line.includes("GameObject#SetActive") && line.includes("Promise")));
  });

  it("lets an optional member be missing, as an app before it has none", () => {
    const { mismatches, unconfirmed } = compareWithSdk(declared, sdkShapeOf(files({ toast: false })), ["Scene#ShowToast"]);
    assert.ok(!mismatches.some((line) => line.includes("ShowToast")));
    assert.ok(unconfirmed.some((line) => line.includes("ShowToast")));
  });

  it("names an enum whose docs and script disagree", () => {
    const { mismatches } = compareWithSdk(declared, sdkShapeOf(files({ right: 2 })));
    assert.ok(mismatches.some((line) => line.includes("HandSide.RIGHT") && line.includes("says 1")));
  });

  it("lists what changed between two packages for every declared member and value", () => {
    const changes = shapeChanges(declared, sdkShapeOf(files()), sdkShapeOf(files({ right: 2, toast: false })));
    assert.deepEqual(changes, ["BS.HandSide.RIGHT: 1 -> 2", "BS.Scene#ShowToast: async method (2 params) -> missing"]);
  });
});

describe("documented values", () => {
  const assumptions = [{ id: "key-part", page: "javascript-api/scene-api.md", text: "up to 64 characters", where: "stateKeys" }];

  it("passes while the page still says it, line breaks aside, and names the entry once it doesn't", () => {
    assert.deepEqual(assumptionProblems(assumptions, files()), []);
    const changed = files({}, { "Docs/javascript-api/scene-api.md": "Keys are up to\n128 characters long." });
    assert.match(assumptionProblems(assumptions, changed)[0]!, /^key-part: .*no longer says/);
    assert.match(assumptionProblems(assumptions, new Map())[0]!, /is gone/);
  });
});

describe("the kit against a package folder", () => {
  it("reads an unpacked package and checks bs.ts, the capabilities and the documented values together", () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-sdk-shape-"));
    folders.push(folder);
    for (const [name, text] of files()) {
      fs.mkdirSync(path.join(folder, path.dirname(name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), text);
    }
    const read = readFolder(folder);
    assert.equal(read.size, 3);
    const result = checkPackage(read, {
      declared,
      required: ["Scene#Find"],
      assumptions: [{ id: "gone", page: "missing.md", text: "x", where: "nowhere" }],
    });
    assert.deepEqual(result.mismatches, [
      "gone: Docs/missing.md is gone (relied on in nowhere); find where the SDK states it now.",
    ]);
  });

  it("reads the kit's own bs.ts, capabilities and assumptions", () => {
    const expectations = kitExpectations();
    assert.ok(expectations.declared.classes.has("Scene"));
    assert.ok(expectations.required.includes("Scene#Find"));
    assert.ok(expectations.assumptions.every((entry) => entry.page && entry.text && entry.where));
  });
});
