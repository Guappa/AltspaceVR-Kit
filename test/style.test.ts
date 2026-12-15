import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import genre from "../checks/world-words.json" with { type: "json" };
import {
  constructsUi,
  deviceClockTiming,
  filesUnder,
  importsOutside,
  jsDocBlocks,
  kitFeatureReport,
  moduleScopeMutables,
  reimplementsKitFeature,
  sentences,
  singleLetterNames,
  stackedComments,
  watchesTransformDirectly,
  worldWords,
} from "../checks/style-rules.ts";

const kitRoot = path.join(import.meta.dirname, "..");
const under = (folder: string, extensions: readonly string[]): string[] => filesUnder(path.join(kitRoot, folder), extensions);

const sourceFiles = [...under("src", [".ts"]), ...under("checks", [".ts"])];
const scriptFiles = [...under("checks", [".mjs"]), ...under("scripts", [".mjs"])];
const checkedFiles = [...sourceFiles, ...scriptFiles, ...under("test", [".ts"])];

const manifest = JSON.parse(fs.readFileSync(path.join(kitRoot, "package.json"), "utf8")) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};
const dependedOn = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });

const rootFiles = [
  "README.md",
  "docs/page-package.md",
  "ARCHITECTURE.md",
  "package.json",
  "biome.jsonc",
  "knip.json",
  "tsconfig.json",
  "tsconfig.build.json",
].map((name) => path.join(kitRoot, name));
// the list itself is the one place its words may appear
const shippedFiles = [
  ...checkedFiles,
  ...under("checks", [".json", ".jsonc", ".yml"]).filter((file) => path.basename(file) !== "world-words.json"),
  ...under(".github", [".yml"]),
  ...rootFiles.filter((file) => fs.existsSync(file)),
];

describe("comment rules", () => {
  it("has no stacked // lines", () => assert.deepEqual(stackedComments(kitRoot, checkedFiles), []));
  it("has no JSDoc blocks", () => assert.deepEqual(jsDocBlocks(kitRoot, checkedFiles), []));
});

describe("code rules", () => {
  it("has no module-scope let or var in src or checks", () => assert.deepEqual(moduleScopeMutables(kitRoot, sourceFiles), []));
  it("has no single-letter names outside for loops", () => assert.deepEqual(singleLetterNames(kitRoot, checkedFiles), []));

  it("leaves a declared const's name to the SDK it types, never one given a value", (context) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-names-"));
    context.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const file = path.join(folder, "names.ts");
    fs.writeFileSync(
      file,
      ["const L: {", "const T: () => void;", "const a: number = 1;", "const b = (x: number) => x;"].join("\n"),
    );
    assert.deepEqual(singleLetterNames(folder, [file]), ["names.ts:3", "names.ts:4"]);
  });
});

describe("sdk rules", () => {
  it("shares no time read off a device clock", () => assert.deepEqual(deviceClockTiming(kitRoot, under("src", [".ts"])), []));
  it("hand-rolls no kit feature", () => assert.deepEqual(reimplementsKitFeature(kitRoot, under("src", [".ts"])), []));
  it("watches transforms only through watchTransform", () =>
    assert.deepEqual(
      watchesTransformDirectly(
        kitRoot,
        sourceFiles.filter((file) => !file.endsWith(path.join("sdk", "transformWatch.ts"))),
      ),
      [],
    ));
});

describe("text rules", () => {
  it("keeps every sentence in src/text.ts, or the maths' own src/math/messages.ts", () => {
    const catalogs = [path.join("src", "text.ts"), path.join("src", "math", "messages.ts")];
    const outsideCatalog = under("src", [".ts"]).filter((file) => !catalogs.includes(path.relative(kitRoot, file)));
    assert.deepEqual(sentences(kitRoot, outsideCatalog), []);
  });
});

describe("ui rules", () => {
  it("draws panels and radial buttons only in src/ui", () => {
    const primitives = path.join(kitRoot, "src", "ui") + path.sep;
    const outside = sourceFiles.filter((file) => !file.startsWith(primitives));
    assert.deepEqual(constructsUi(kitRoot, outside), []);
  });

  it("lets a world build a widget the kit doesn't wrap when a comment says why", (context) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-ui-"));
    context.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const file = path.join(folder, "view.ts");
    fs.writeFileSync(
      file,
      [
        "const a = new BS.UIPanel();",
        "// kit-ui-exception: the SDK's new colour picker has no kit primitive yet",
        "const b = new BS.UIColorPicker();",
        "const c = new BS.UIButton(); // kit-ui-exception: a one-off debug button",
        "// kit-ui-exception:",
        "const d = new BS.UIButton();",
      ].join("\n"),
    );
    assert.deepEqual(constructsUi(folder, [file]), ["view.ts:1", "view.ts:6"]);
  });
});

describe("kit feature report", () => {
  const page = (context: { after: (done: () => void) => void }, lines: readonly string[]): [string, string] => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-feature-"));
    context.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const file = path.join(folder, "page.ts");
    fs.writeFileSync(file, lines.join("\n"));
    return [folder, file];
  };

  it("names an owner check beside SetActive and a hand-rolled request loop, with the feature and skill", (context) => {
    const [folder, file] = page(context, [
      "const room = await scene.GetRoomInfo();",
      "if (room.world.isOwner) {",
      "  adminPanel.SetActive(true);",
      "}",
      'scene.On("one-shot", (event) => {',
      '  if (event.detail.data.request) void scene.SpaceStateSet("door", true);',
      "});",
      "void scene.OneShot({ request: true });",
    ]);
    assert.deepEqual(reimplementsKitFeature(folder, [file]), [
      "page.ts:2: the kit has wireVisibility (altspacevr-kit/features) for this; see skill share-state-and-sessions",
      "page.ts:5: the kit has wireRequests (altspacevr-kit/net) for this; see skill share-state-and-sessions",
    ]);
    assert.match(
      kitFeatureReport(folder, [file]),
      /^Kit features \(optional suggestion\): 2 line[\s\S]*page\.ts:5: the kit has wireRequests/,
    );
  });

  it("stays quiet where the page uses the feature, the check is far from SetActive, or a comment says why", (context) => {
    const [folder, file] = page(context, [
      "const visibility = await wireVisibility(scene, rules);",
      "if (room.world.isOwner) adminPanel.SetActive(true);",
    ]);
    const [, apart] = page(context, ["const owner = room.world.isOwner;", "", "", "", "", "", "door.SetActive(open);"]);
    const [, excused] = page(context, [
      "// kit-feature-exception: the owner's own debug cube, shown in Play mode only",
      "debugCube.SetActive(isOwner);",
      'scene.On("one-shot", (event) => log(event));',
    ]);
    assert.deepEqual(reimplementsKitFeature(folder, [file, apart, excused]), []);
    assert.equal(kitFeatureReport(folder, [file]), "");
  });
});

describe("kit rules", () => {
  it("names no world's things", () => assert.deepEqual(worldWords(kitRoot, shippedFiles, genre.words), []));
  it("imports nothing from a world", () => assert.deepEqual(importsOutside(kitRoot, checkedFiles, dependedOn), []));
});
