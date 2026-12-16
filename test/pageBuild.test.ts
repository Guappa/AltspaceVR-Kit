import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { BUILD_TEXT } from "../build/messages.ts";
import { buildPage } from "../build/page.ts";
import { readBuildBanner } from "../src/net/index.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-build-"));
const stamp = { id: "a1b2c3d", builtAt: 1000, compatibility: 1, version: "1.0.0" };
const source = [
  "/*! Example notice, kept with the bundle */",
  "export function greetPlayer(name: string): string {",
  '  const greeting = "Hello, " + name;',
  "  return greeting;",
  "}",
  "console.log(greetPlayer('player'));",
  "",
].join("\n");

before(() => {
  mock.method(console, "log", () => {});
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src", "main.ts"), source);
});
after(() => {
  mock.restoreAll();
  fs.rmSync(root, { recursive: true, force: true });
});

const scratch = (name: string): string => path.join(root, "out", name);
const built = (file: string): string => fs.readFileSync(file, "utf8");

describe("buildPage, the kit's page build", () => {
  it("keeps a bundle under the threshold readable, with its map beside it", async () => {
    const outfile = scratch("readable.js");
    const result = await buildPage({ root, stamp, args: ["--out", outfile] });
    assert.equal(result.minified, false);
    assert.match(built(outfile), /\n {2}function greetPlayer\(name\) \{\n/);
    assert.ok(fs.existsSync(`${outfile}.map`));
  });

  it("minifies a bundle over the threshold", async () => {
    const outfile = scratch("minified.js");
    const result = await buildPage({ root, stamp, minifyAboveBytes: 64, args: ["--out", outfile] });
    assert.equal(result.minified, true);
    assert.doesNotMatch(built(outfile), /const greeting/);
    assert.match(built(outfile), /"greetPlayer"/, "keepNames leaves function names for the player log");
    assert.ok(fs.existsSync(`${outfile}.map`));
  });

  it("keeps the stamp first, the kit's credit and the source's legal comment through minifying", async () => {
    const outfile = scratch("legal.js");
    await buildPage({ root, stamp, minifyAboveBytes: 64, args: ["--out", outfile] });
    const lines = built(outfile).split("\n");
    assert.deepEqual(readBuildBanner(built(outfile)), stamp);
    assert.match(lines[1] ?? "", /^\/\*! Built with AltspaceVR-Kit v/);
    assert.match(built(outfile), /Example notice, kept with the bundle/);
  });

  it("writes to the outfile the world names, relative to its page folder, without --out", async () => {
    const result = await buildPage({ root, stamp, outfile: "out/named.js", args: [] });
    assert.equal(result.outfile, path.join(root, "out", "named.js"));
    assert.ok(fs.existsSync(result.outfile));
  });

  it("verifies a shipped bundle against its source, whatever its stamp's id and time", async () => {
    const outfile = scratch("shipped.js");
    await buildPage({ root, stamp, args: ["--out", outfile] });
    const before = built(outfile);
    const later = { ...stamp, id: "e4f5a6b", builtAt: 2000 };
    await buildPage({ root, stamp: later, args: ["--out", outfile, "--verify"] });
    assert.equal(built(outfile), before, "verify writes nothing");
  });

  it("verifies a bundle whose source reads the stamp through a define, whatever its stamp's id and time", async () => {
    const stampRoot = path.join(root, "stamped");
    fs.mkdirSync(path.join(stampRoot, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(stampRoot, "src", "main.ts"),
      "declare const BUILD_STAMP: { id: string };\nconsole.log(BUILD_STAMP.id);\n",
    );
    const stampedBuild = (buildStamp: typeof stamp, args: string[]): ReturnType<typeof buildPage> =>
      buildPage({ root: stampRoot, stamp: buildStamp, args, esbuild: { define: { BUILD_STAMP: JSON.stringify(buildStamp) } } });
    const outfile = scratch("stamped.js");
    await stampedBuild(stamp, ["--out", outfile]);
    assert.match(built(outfile), /a1b2c3d.*\n[\s\S]*a1b2c3d/, "the stamp sits in the code as well as the banner");
    fs.writeFileSync(outfile, built(outfile).replace(/\n/g, "\r\n"));
    await stampedBuild({ ...stamp, id: "e4f5a6b", builtAt: 2000 }, ["--out", outfile, "--verify"]);
  });

  it("verifies a bundle whose stamp the world wrote in its own property order", async () => {
    const stampRoot = path.join(root, "ordered");
    fs.mkdirSync(path.join(stampRoot, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(stampRoot, "src", "main.ts"),
      "declare const BUILD_STAMP: { id: string };\nconsole.log(BUILD_STAMP);\n",
    );
    const reordered = (buildStamp: typeof stamp): typeof stamp => {
      const { version, compatibility, builtAt, id } = buildStamp;
      return { version, compatibility, builtAt, id };
    };
    const orderedBuild = (buildStamp: typeof stamp, args: string[]): ReturnType<typeof buildPage> =>
      buildPage({ root: stampRoot, stamp: buildStamp, args, esbuild: { define: { BUILD_STAMP: JSON.stringify(buildStamp) } } });
    const outfile = scratch("ordered.js");
    await orderedBuild(reordered(stamp), ["--out", outfile]);
    await orderedBuild(reordered({ ...stamp, id: "e4f5a6b", builtAt: 2000 }), ["--out", outfile, "--verify"]);
  });

  it("fails verify when the source changed its compatibility or version without a build", async () => {
    const outfile = scratch("unbuilt.js");
    await buildPage({ root, stamp, args: ["--out", outfile] });
    const shown = path.relative(process.cwd(), outfile);
    for (const changed of [{ compatibility: 2 }, { version: "1.1.0" }]) {
      await assert.rejects(buildPage({ root, stamp: { ...stamp, ...changed }, args: ["--out", outfile, "--verify"] }), {
        message: BUILD_TEXT.verifyDiffers(shown),
      });
    }
  });

  it("fails verify when the shipped bundle differs from its source, or is missing", async () => {
    const outfile = scratch("stale.js");
    await buildPage({ root, stamp, args: ["--out", outfile] });
    fs.appendFileSync(outfile, "console.log('edited by hand');\n");
    const shown = path.relative(process.cwd(), outfile);
    await assert.rejects(buildPage({ root, stamp, args: ["--out", outfile, "--verify"] }), {
      message: BUILD_TEXT.verifyDiffers(shown),
    });
    const missing = scratch("missing.js");
    await assert.rejects(buildPage({ root, stamp, args: ["--out", missing, "--verify"] }), {
      message: BUILD_TEXT.verifyMissing(path.relative(process.cwd(), missing)),
    });
  });
});
