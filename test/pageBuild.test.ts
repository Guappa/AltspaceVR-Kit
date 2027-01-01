import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it, mock } from "node:test";
import { BUILD_TEXT } from "../build/messages.ts";
import { buildPage, resolvedSdkVersion } from "../build/page.ts";
import { readBuildBanner } from "../src/net/index.ts";

const worldRoot = fs.mkdtempSync(path.join(os.tmpdir(), "page-build-"));
const root = path.join(worldRoot, "page");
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
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  fs.mkdirSync(path.join(worldRoot, "Assets/WebRoot"), { recursive: true });
  fs.writeFileSync(path.join(worldRoot, "Assets/WebRoot/index.html"), "<html world-asset>");
  fs.writeFileSync(path.join(root, "src", "main.ts"), source);
});
after(() => {
  mock.restoreAll();
  fs.rmSync(worldRoot, { recursive: true, force: true });
});

const scratch = (name: string): string => path.join(root, "out", name);
const built = (file: string): string => fs.readFileSync(file, "utf8");

describe("buildPage, the kit's page build", () => {
  it("writes live scene, script and base URLs while retaining snippet sections and other content", async () => {
    const page = path.join(worldRoot, "Assets/WebRoot/index.html");
    const original =
      '<html world-asset hide-space-info lang="en"><head><title>World</title><script src="script.js" defer></script></head><body><!-- keep --><bs-snippet slug="example"><script src="script.js"></script></bs-snippet></body></html>';
    fs.writeFileSync(page, original);
    const outfile = scratch("live.js");
    try {
      await buildPage({ root, liveHost: "https://world.example", args: ["--out", outfile] });
      const html = built(page);
      assert.match(html, /world-asset="https:\/\/world.example"/);
      assert.match(html, /<base href="https:\/\/world.example\/">/);
      assert.match(html, /<script src="https:\/\/world.example\/script.js" defer>/);
      assert.ok(html.includes('<bs-snippet slug="example"><script src="script.js"></script></bs-snippet>'));
      assert.match(built(outfile), /Built with AltspaceVR-Kit v/);
      await buildPage({ root, liveHost: "https://world.example", args: ["--out", outfile, "--verify"] });
      assert.equal(built(page), html);
      await assert.rejects(buildPage({ root, liveHost: "http://world.example", args: ["--out", outfile] }), /absolute https/);
      assert.equal(built(page), html);
      fs.writeFileSync(page, original);
      await assert.rejects(
        buildPage({ root, liveHost: "https://world.example", args: ["--out", outfile, "--verify"] }),
        /differs/,
      );
      assert.equal(built(page), original);
    } finally {
      fs.writeFileSync(page, "<html world-asset>");
    }
  });

  it("keeps default page bytes and replaces an existing base without duplicating it", async () => {
    const page = path.join(worldRoot, "Assets/WebRoot/index.html");
    const original = '<html world-asset><head><base href="/" target="_blank"><script src="script.js"></script></head></html>';
    fs.writeFileSync(page, original);
    try {
      await buildPage({ root, args: ["--out", scratch("default.js")] });
      assert.equal(built(page), original);
      await buildPage({ root, liveHost: "https://world.example/", args: ["--out", scratch("base.js")] });
      assert.equal((built(page).match(/<base /g) ?? []).length, 1);
      assert.match(built(page), /target="_blank"/);
    } finally {
      fs.writeFileSync(page, "<html world-asset>");
    }
  });
  it("rejects an invalid world page before overwriting a redirected bundle", async () => {
    const page = path.join(worldRoot, "Assets/WebRoot/index.html");
    const outfile = scratch("guarded.js");
    fs.mkdirSync(path.dirname(outfile), { recursive: true });
    fs.writeFileSync(outfile, "shipped bundle");
    fs.writeFileSync(page, "<html hide-space-info>");
    try {
      await assert.rejects(buildPage({ root, args: ["--out", outfile] }), /missing world-asset/);
      assert.equal(built(outfile), "shipped bundle");
      assert.equal(fs.existsSync(`${outfile}.map`), false);
    } finally {
      fs.writeFileSync(page, "<html world-asset>");
    }
  });

  it("builds a page without world-asset when the creator switched that guard off", async () => {
    const page = path.join(worldRoot, "Assets/WebRoot/index.html");
    const outfile = scratch("unguarded.js");
    fs.writeFileSync(page, "<html hide-space-info>");
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ "altspacevr-kit": { worldAssetGuard: false } }));
    try {
      await buildPage({ root, args: ["--out", outfile] });
      assert.ok(fs.existsSync(outfile));
    } finally {
      fs.writeFileSync(page, "<html world-asset>");
      fs.rmSync(path.join(root, "package.json"));
    }
  });

  it("checks index.html beside an output in another WebRoot", async () => {
    const outfile = scratch("WebRoot/script.js");
    await assert.rejects(buildPage({ root, args: ["--out", outfile] }), /page file is missing/);
    assert.equal(fs.existsSync(outfile), false);
  });

  it("keeps a bundle under the threshold readable, with its map beside it", async () => {
    const outfile = scratch("readable.js");
    const result = await buildPage({ root, stamp, args: ["--out", outfile] });
    assert.equal(result.minified, false);
    assert.match(built(outfile), /\n {2}function greetPlayer\(name\) \{\n/);
    assert.ok(fs.existsSync(`${outfile}.map`));
  });

  it("keeps the map of an uploaded bundle out of WebRoot and removes one left there", async () => {
    const webRoot = path.join(worldRoot, "Assets/WebRoot");
    for (const leftover of ["script.js.map", "script.js.map.meta"]) fs.writeFileSync(path.join(webRoot, leftover), "old");
    await buildPage({ root, stamp, args: [] });
    assert.deepEqual(fs.readdirSync(webRoot).sort(), ["index.html", "script.js"]);
    const maps = path.join(root, ".maps");
    const map = JSON.parse(built(path.join(maps, "script.js.map")));
    const sources = map.sources.map((file: string) => path.resolve(maps, map.sourceRoot, file));
    assert.deepEqual(sources, [path.join(root, "src", "main.ts")]);
    assert.equal(built(path.join(maps, ".gitignore")), "*\n");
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

  it("names the SDK the world's lock resolved under the kit's credit, and leaves the line out when it can't tell", async () => {
    const packages = path.join(worldRoot, "Packages");
    const lock = (version: string): void =>
      fs.writeFileSync(
        path.join(packages, "packages-lock.json"),
        JSON.stringify({ dependencies: { "com.sidequest.creator-sdk": { version, source: "registry" } } }),
      );
    fs.mkdirSync(packages, { recursive: true });
    try {
      assert.equal(resolvedSdkVersion(worldRoot), undefined, "no lock");
      lock("4.0.48");
      const outfile = scratch("sdk.js");
      await buildPage({ root, stamp, args: ["--out", outfile] });
      assert.equal(built(outfile).split("\n")[2], "/*! Built against com.sidequest.creator-sdk 4.0.48 */");
      fs.mkdirSync(path.join(packages, "creator-sdk"), { recursive: true });
      fs.writeFileSync(path.join(packages, "creator-sdk/package.json"), JSON.stringify({ version: "4.0.49-local" }));
      lock("file:creator-sdk");
      assert.equal(resolvedSdkVersion(worldRoot), "4.0.49-local", "an embedded copy names its own version");
      lock("https://example.test/sdk.git#main");
      assert.equal(resolvedSdkVersion(worldRoot), undefined, "a git source has no version to read");
      fs.writeFileSync(path.join(packages, "packages-lock.json"), "{ not json");
      assert.equal(resolvedSdkVersion(worldRoot), undefined, "an unreadable lock");
      await buildPage({ root, stamp, args: ["--out", outfile] });
      assert.doesNotMatch(built(outfile), /Built against/);
    } finally {
      fs.rmSync(packages, { recursive: true, force: true });
    }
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
    const stampRoot = path.join(worldRoot, "stamped");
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

  it("verifies a page file a checkout gave CRLF line ends", async () => {
    const page = path.join(worldRoot, "Assets/WebRoot/index.html");
    const original = built(page);
    const outfile = scratch("crlf-page.js");
    try {
      fs.writeFileSync(page, '<html world-asset>\n<head>\n<script src="script.js"></script>\n</head>\n</html>\n');
      await buildPage({ root, stamp, liveHost: "https://world.example", args: ["--out", outfile] });
      fs.writeFileSync(page, built(page).replace(/\n/g, "\r\n"));
      await buildPage({ root, stamp, liveHost: "https://world.example", args: ["--out", outfile, "--verify"] });
    } finally {
      fs.writeFileSync(page, original);
    }
  });

  it("verifies a bundle whose stamp the world wrote in its own property order", async () => {
    const stampRoot = path.join(worldRoot, "ordered");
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
