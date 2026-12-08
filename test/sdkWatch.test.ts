import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { contract, docsDiff, isNewer, pinnedVersion, readPackage, registryOf, workaroundsDue } from "../checks/sdk-watch.mjs";

const kitRoot = path.join(import.meta.dirname, "..");

// a gzipped tar of `files` under `package/`, as a registry serves a package, with one header per file
function tarball(files: Record<string, string>): Readable {
  const blocks: Buffer[] = [];
  for (const [name, text] of Object.entries(files)) {
    const body = Buffer.from(text, "utf8");
    const header = Buffer.alloc(512);
    const full = `package/${name}`;
    const [prefix, base] = full.length > 100 ? [path.posix.dirname(full), path.posix.basename(full)] : ["", full];
    header.write(base, 0, "utf8");
    header.write(`00000000000${body.length.toString(8)}`.slice(-11), 124, "utf8");
    header.write("0", 156, "utf8");
    header.write("ustar", 257, "utf8");
    header.write(prefix, 345, "utf8");
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Readable.from([zlib.gzipSync(Buffer.concat(blocks))]).pipe(zlib.createGunzip());
}

const PINNED = {
  "Runtime/Resources/injection.js": "class Billboard{} SetMaterialColor(){} OneShot(){} On('pose-update')",
  "Runtime/Scripts/BSObjectId.cs": "public class BSObjectId : MonoBehaviour { public string Id; }",
  "Docs/components/billboard.md": "# Billboard\nTurns to face the camera.",
  "Docs/reference/ui.md": "# UI\nPanels show words.",
  "Editor/Ignored.cs": "class Ignored {}",
  [`Docs/${"deep/".repeat(20)}long.md`]: "a page under a path longer than a tar name",
};

describe("the SDK watch", () => {
  it("reads the pinned version and the registry the world's manifest names, and knows a newer one", () => {
    const manifest = {
      scopedRegistries: [{ url: "https://registry.example/", scopes: ["com.sidequest.creator-sdk"] }],
      dependencies: { "com.sidequest.creator-sdk": "4.0.33" },
    };
    assert.equal(pinnedVersion(manifest), "4.0.33");
    assert.equal(registryOf(manifest), "https://registry.example");
    assert.equal(isNewer("4.0.34", "4.0.33"), true);
    assert.equal(isNewer("4.1.0", "4.0.33"), true);
    assert.equal(isNewer("4.0.33", "4.0.33"), false);
    assert.equal(isNewer("3.9.99", "4.0.33"), false);
  });

  it("keeps a package's page script, runtime C#, docs and changelog, and nothing else", async () => {
    const files = await readPackage(tarball(PINNED));
    assert.deepEqual([...files.keys()].sort(), [
      "Docs/components/billboard.md",
      `Docs/${"deep/".repeat(20)}long.md`,
      "Docs/reference/ui.md",
      "Runtime/Resources/injection.js",
      "Runtime/Scripts/BSObjectId.cs",
    ]);
  });

  it("fails a name the pinned SDK has and the newer one dropped, and lists what neither shows", async () => {
    const pinned = await readPackage(tarball(PINNED));
    const newer = await readPackage(
      tarball({ ...PINNED, "Runtime/Resources/injection.js": "class Billboard{} OneShot(){} On('pose-update')" }),
    );
    const usage = new Map([
      ["SetMaterialColor", ["page/src/view/tints.ts"]],
      ["OneShot", ["kit src/sdk/bs.ts"]],
      ["BSObjectId", ["Editor/Pools.cs"]],
      ["pose-update", ["kit src/sdk/bs.ts"]],
      ["NeverShipped", ["kit src/sdk/bs.ts"]],
    ]);
    assert.deepEqual(contract(usage, pinned, newer), {
      broken: [{ name: "SetMaterialColor", where: ["page/src/view/tints.ts"] }],
      unchecked: ["NeverShipped"],
    });
  });

  it("lists every workaround with its re-test, and which reviews are due", async () => {
    const pinned = await readPackage(tarball(PINNED));
    const newer = await readPackage(
      tarball({
        ...PINNED,
        "Docs/components/billboard.md": "# Billboard\nTurns to face the camera.\nA panel can now face the viewer by itself.",
        "Docs/reference/transitions.md": "# Transitions\nAn object can play a hide animation as it goes.",
      }),
    );
    const diff = docsDiff(pinned, newer);
    assert.deepEqual(diff.added, ["Docs/reference/transitions.md"]);
    assert.deepEqual(diff.changed, ["Docs/components/billboard.md"]);
    const workarounds = JSON.parse(fs.readFileSync(path.join(kitRoot, "checks", "sdk-workarounds.json"), "utf8"));
    const listed = workaroundsDue(workarounds, "2030-01-01");
    assert.equal(listed.length, workarounds.length);
    assert.ok(listed.every(({ overdue, recheck }: { overdue: boolean; recheck: string }) => overdue && recheck.length > 0));
    assert.ok(workaroundsDue(workarounds, "2000-01-01").every(({ overdue }: { overdue: boolean }) => !overdue));
  });
});
