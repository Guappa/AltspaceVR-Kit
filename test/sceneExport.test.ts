import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import {
  ARRIVAL_CHECK_MS,
  ARRIVAL_LIMIT_MS,
  type ArrivalClock,
  bindSceneExport,
  SCENE_EXPORT_FORMAT,
  SCENE_OBJECT_KINDS,
  type SceneExport,
  sceneExportProblems,
} from "../src/sdk/sceneExport.ts";
import { TEXT } from "../src/text.ts";

const kitRoot = path.resolve(import.meta.dirname, "..");
// what unity/Editor/SceneExport.cs's Render writes for four objects, kept to hold the page side to the Unity side's format
const samplePath = path.join(kitRoot, "test/support/sceneExportSample.txt");
const pose = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };

const hall = {
  format: SCENE_EXPORT_FORMAT,
  scene: "Assets/Scenes/World.unity",
  objects: [
    { name: "Bell", kind: "sound", path: "Root/Hall/Bell", ...pose },
    { name: "Door", kind: "button", path: "Root/Hall/Door", ...pose },
    { name: "Lever", kind: "button", path: "Root/Hall/Lever", ...pose },
  ],
} as const satisfies SceneExport;

interface FakeScene {
  scene: BS.Scene;
  askedPaths: string[];
}

// the table fills only once Unity has loaded the scene, as the SDK's does; FindByPath would find anything it's asked
function sceneHolding(paths: readonly string[]): FakeScene {
  const askedPaths: string[] = [];
  const loaded: Record<string, BS.GameObject> = {};
  const idOf = new Map<string, string>();
  for (const objectPath of paths) {
    const names = objectPath.split("/");
    names.forEach((name, depth) => {
      const prefix = names.slice(0, depth + 1).join("/");
      if (idOf.has(prefix)) return;
      const id = String(idOf.size + 1);
      idOf.set(prefix, id);
      const parent = depth === 0 ? "0" : idOf.get(names.slice(0, depth).join("/"))!;
      loaded[id] = { name, unityId: id, parent } as BS.GameObject;
    });
  }
  const scene = {
    objects: {},
    WaitForUnityLoaded: async () => {
      scene.objects = loaded;
    },
    FindByPath: async (asked: string) => {
      askedPaths.push(asked);
      return { name: asked.split("/").pop() } as BS.GameObject;
    },
  } as unknown as BS.Scene;
  return { scene, askedPaths };
}

async function quietly<Result>(run: () => Promise<Result>): Promise<{ result: Result; warned: string[]; told: string[] }> {
  const warned: string[] = [];
  const told: string[] = [];
  const original = { warn: console.warn, info: console.info };
  console.warn = (line: string) => warned.push(line);
  console.info = (line: string) => told.push(line);
  try {
    return { result: await run(), warned, told };
  } finally {
    Object.assign(console, original);
  }
}

// a clock whose every wait passes at once, running a hook first so a test can let objects arrive mid-wait
function steppingClock(onWait: (waits: number) => void = () => {}): { clock: ArrivalClock; waits: () => number } {
  let now = 0;
  let waits = 0;
  return {
    clock: {
      now: () => now,
      wait: async (milliseconds) => {
        now += milliseconds;
        onWait(++waits);
      },
    },
    waits: () => waits,
  };
}

describe("the generated scene export", () => {
  it("is a module the page reader accepts", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "scene-export-"));
    const copy = path.join(folder, "sceneExport.ts");
    fs.copyFileSync(samplePath, copy);
    const generated = (await import(pathToFileURL(copy).href)) as { sceneExport: SceneExport };
    fs.rmSync(folder, { recursive: true });
    assert.deepEqual(sceneExportProblems(generated.sceneExport), []);
    assert.deepEqual(
      generated.sceneExport.objects.map((entry) => entry.name),
      ["Door", "It's", 'Lamp "tall"', "Seat1"],
    );
  });

  it("passes Biome untouched, so a world's lint takes it as written", () => {
    const sample = fs.readFileSync(samplePath, "utf8");
    const biome = path.join(kitRoot, "node_modules/@biomejs/biome/bin/biome");
    const checked = spawnSync(process.execPath, [biome, "check", "--write", "--stdin-file-path=page/src/sceneExport.ts"], {
      cwd: kitRoot,
      input: sample,
      encoding: "utf8",
    });
    assert.equal(checked.status, 0, checked.stderr);
    assert.equal(checked.stdout, sample);
  });

  it("names the format and kinds the Unity export writes", () => {
    const unitySide = fs.readFileSync(path.join(kitRoot, "unity/Editor/SceneExport.cs"), "utf8");
    assert.equal(Number(/FormatVersion = (\d+);/.exec(unitySide)?.[1]), SCENE_EXPORT_FORMAT);
    const kinds = /Kinds = \{ ([^}]*) \}/
      .exec(unitySide)?.[1]
      ?.split(", ")
      .map((kind) => JSON.parse(kind) as string);
    assert.deepEqual(kinds, [...SCENE_OBJECT_KINDS]);
  });
});

describe("sceneExportProblems", () => {
  it("finds nothing in a well-formed export", () => {
    assert.deepEqual(sceneExportProblems(hall, ["Door", "Bell"]), []);
  });

  it("stops at a format this kit doesn't read", () => {
    assert.deepEqual(sceneExportProblems({ ...hall, format: 99 }), [TEXT.sceneExport.otherFormat(99, SCENE_EXPORT_FORMAT)]);
  });

  it("lists hand edits: order, a shared name or path, an unknown kind, a pose that isn't a number", () => {
    const edited: SceneExport = {
      ...hall,
      objects: [
        { name: "Door", kind: "button", path: "Root/Hall/Door", ...pose },
        { name: "Bell", kind: "chime" as "sound", path: "Root/Hall/Door", ...pose },
        { name: "Door", kind: "seat", path: "Root/Hall/Seat", position: { x: Number.NaN, y: 0, z: 0 }, rotation: pose.rotation },
      ],
    };
    assert.deepEqual(sceneExportProblems(edited), [
      TEXT.sceneExport.unknownKind("Bell", "chime"),
      TEXT.sceneExport.badPose("Door"),
      TEXT.sceneExport.unsorted,
      TEXT.sceneExport.sharedName("Door"),
      TEXT.sceneExport.sharedPath("Root/Hall/Door"),
    ]);
  });

  it("names every name the page uses that the export lacks", () => {
    assert.deepEqual(sceneExportProblems(hall, ["Door", "Hatch"]), [TEXT.sceneExport.notExported("Hatch")]);
  });
});

describe("bindSceneExport", () => {
  it("binds every exported object from the object table with no bridge call", async () => {
    const { scene, askedPaths } = sceneHolding(["Root/Hall/Door", "Root/Hall/Lever", "Root/Hall/Bell", "Root/Yard/Door"]);
    const { result: bound, warned } = await quietly(() => bindSceneExport(scene, hall));
    assert.deepEqual(askedPaths, []);
    assert.deepEqual(warned, []);
    assert.equal(bound.one("Door").object.name, "Door");
    assert.equal(bound.one("Door").path, "Root/Hall/Door");
    assert.deepEqual(
      bound.byKind("button").map((entry) => entry.name),
      ["Door", "Lever"],
    );
    assert.deepEqual(bound.byKind("seat"), []);
    // @ts-expect-error a name the export doesn't hold is a type error
    assert.throws(() => bound.one("Hatch"), { message: TEXT.sceneExport.notExported("Hatch") });
  });

  it("waits for Unity's scene before reading the object table", async () => {
    const { scene, askedPaths } = sceneHolding(["Root/Hall/Door", "Root/Hall/Lever", "Root/Hall/Bell"]);
    const { result: bound } = await quietly(() => bindSceneExport(scene, hall));
    assert.deepEqual(askedPaths, []);
    assert.deepEqual(bound.missing, []);
    assert.equal(bound.one("Lever").path, "Root/Hall/Lever");
  });

  it("names a path the table lacks as missing, asking Unity for nothing", async () => {
    const { scene, askedPaths } = sceneHolding(["Root/Hall/Door", "Root/Hall/Bell"]);
    const { clock, waits } = steppingClock();
    const { result: bound, warned } = await quietly(() => bindSceneExport(scene, hall, { clock }));
    assert.equal(waits(), ARRIVAL_LIMIT_MS / ARRIVAL_CHECK_MS, "it looks again until the limit before naming one missing");
    assert.deepEqual(askedPaths, []);
    assert.deepEqual(warned, [TEXT.sceneExport.missingAtRuntime(1, 3, "Root/Hall/Lever", hall.scene)]);
    assert.deepEqual(
      bound.missing.map((entry) => entry.name),
      ["Lever"],
    );
    assert.deepEqual(bound.ambiguous, []);
    assert.deepEqual(
      bound.byKind("button").map((entry) => entry.name),
      ["Door"],
    );
    assert.throws(() => bound.one("Lever"), { message: TEXT.sceneExport.missingObject("Lever", "Root/Hall/Lever") });
  });

  it("looks again when the app reports the scene loaded before every object arrived, and binds them all", async () => {
    const { scene } = sceneHolding(["Root/Hall/Door", "Root/Hall/Lever", "Root/Hall/Bell"]);
    const full = sceneHolding(["Root/Hall/Door", "Root/Hall/Lever", "Root/Hall/Bell"]).scene;
    await full.WaitForUnityLoaded();
    scene.WaitForUnityLoaded = async () => {
      scene.objects = {};
    };
    const { clock, waits } = steppingClock((wait) => {
      if (wait === 3) scene.objects = full.objects;
    });
    const { result: bound, warned, told } = await quietly(() => bindSceneExport(scene, hall, { clock }));
    assert.equal(waits(), 3);
    assert.deepEqual(warned, [], "objects that arrive late are never named missing");
    assert.deepEqual(told, [TEXT.sceneExport.waitingForObjects(ARRIVAL_LIMIT_MS / 1000)]);
    assert.deepEqual(bound.missing, []);
    assert.equal(bound.one("Lever").path, "Root/Hall/Lever");
  });

  it("names a path two loaded objects share as ambiguous rather than picking one", async () => {
    const { scene, askedPaths } = sceneHolding(["Root/Hall/Door", "Root/Hall/Lever", "Root/Hall/Bell"]);
    await scene.WaitForUnityLoaded();
    scene.objects!.twin = { name: "Door", unityId: "twin", parent: "2" } as BS.GameObject;
    scene.WaitForUnityLoaded = async () => {};
    const { result: bound, warned } = await quietly(() => bindSceneExport(scene, hall));
    assert.deepEqual(askedPaths, []);
    assert.deepEqual(warned, [TEXT.sceneExport.ambiguousAtRuntime(1, 3, "Root/Hall/Door", hall.scene)]);
    assert.deepEqual(
      bound.ambiguous.map((entry) => entry.name),
      ["Door"],
    );
    assert.deepEqual(bound.missing, []);
    assert.deepEqual(
      bound.byKind("button").map((entry) => entry.name),
      ["Lever"],
    );
    assert.throws(() => bound.one("Door"), { message: TEXT.sceneExport.ambiguousObject("Door", "Root/Hall/Door") });
  });

  it("refuses an export in a format this kit doesn't read", async () => {
    const { scene } = sceneHolding([]);
    await assert.rejects(bindSceneExport(scene, { ...hall, format: 2 }), {
      message: TEXT.sceneExport.otherFormat(2, SCENE_EXPORT_FORMAT),
    });
  });
});
