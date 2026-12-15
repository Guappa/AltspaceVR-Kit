import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, it } from "node:test";
import zlib from "node:zlib";
import {
  contract,
  docsDiff,
  downloadPackage,
  isNewer,
  latestOf,
  pinnedVersion,
  readPackage,
  registryOf,
  workaroundsDue,
} from "../checks/sdk-watch.mjs";
import { fakeFetch } from "./support/fakeFetch.ts";

const kitRoot = path.join(import.meta.dirname, "..");
const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

// a tar of `files` under `package/`, as a registry packs a package, with one header per file
function tar(files: Record<string, string>): Buffer {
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
  return Buffer.concat(blocks);
}

function tarball(files: Record<string, string>): Readable {
  return Readable.from([zlib.gzipSync(tar(files))]).pipe(zlib.createGunzip());
}

const REGISTRY = "https://registry.example";
const SDK = "com.sidequest.creator-sdk";
const tarballUrl = (version: string): string => `${REGISTRY}/${SDK}/-/${SDK}-${version}.tgz`;
const integrity = (bytes: Buffer): string => `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

// runs the watch against a fake registry whose tarballs are `served`, with `listed` naming the bytes the registry vouches for
function watch(
  pinned: string,
  served: Record<string, Buffer | null>,
  listed: Record<string, Buffer> = {},
): { status: number | null; stderr: string; outputs: string; report: string | null } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-sdk-watch-"));
  folders.push(folder);
  const manifest = path.join(folder, "manifest.json");
  fs.writeFileSync(
    manifest,
    JSON.stringify({ scopedRegistries: [{ url: REGISTRY, scopes: [SDK] }], dependencies: { [SDK]: pinned } }),
  );
  const versions = Object.fromEntries(
    Object.entries(served).map(([version, bytes]) => [
      version,
      { dist: { tarball: tarballUrl(version), integrity: integrity(listed[version] ?? bytes ?? Buffer.alloc(0)) } },
    ]),
  );
  const latest = Object.keys(served).at(-1)!;
  const responses = {
    [`${REGISTRY}/${SDK}`]: { body: JSON.stringify({ "dist-tags": { latest }, versions }) },
    ...Object.fromEntries(
      Object.entries(served)
        .filter(([, bytes]) => bytes !== null)
        .map(([version, bytes]) => [tarballUrl(version), { body: bytes! }]),
    ),
  };
  const outputs = path.join(folder, "outputs");
  const out = path.join(folder, "report.md");
  fs.writeFileSync(outputs, "");
  const script = path.join(kitRoot, "checks", "sdk-watch.mjs");
  const run = spawnSync(
    process.execPath,
    [...fakeFetch(folder, responses), script, "--manifest", manifest, "--kit", kitRoot, "--out", out],
    { encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: outputs } },
  );
  return {
    status: run.status,
    stderr: run.stderr,
    outputs: fs.readFileSync(outputs, "utf8"),
    report: fs.existsSync(out) ? fs.readFileSync(out, "utf8") : null,
  };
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
  it("does not mistake a changelog mention for a runtime API", () => {
    const usage = new Map([["ShowToast", ["world.js"]]]);
    const before = new Map([["Runtime/Resources/injection.js", "ShowToast() {}"]]);
    const after = new Map([["CHANGELOG.md", "Removed ShowToast"]]);
    assert.deepEqual(contract(usage, before, after).broken, [{ name: "ShowToast", where: ["world.js"] }]);
    assert.deepEqual(docsDiff(before, after).added, ["CHANGELOG.md"]);
  });

  it("does not mark an unlisted pin above latest as current", () => {
    const { status, stderr, outputs, report } = watch("4.0.99", { "4.0.45": zlib.gzipSync(tar(PINNED)) });
    assert.equal(status, 1);
    assert.match(stderr, /has no com\.sidequest\.creator-sdk 4\.0\.99/);
    assert.equal(outputs, "");
    assert.equal(report, null);
  });

  it("marks the listed latest pin current without downloading a tarball or writing a report", () => {
    const { status, outputs, report } = watch("4.0.45", { "4.0.45": null });
    assert.equal(status, 0);
    assert.equal(outputs, "status=current\nlatest=4.0.45\n");
    assert.equal(report, null);
  });

  it("leaves the issue alone when a listed pin is ahead of the latest tag", () => {
    const { status, outputs, report } = watch("4.0.46", { "4.0.46": null, "4.0.45": null });
    assert.equal(status, 0);
    assert.equal(outputs, "status=different\nlatest=4.0.45\n");
    assert.equal(report, null);
  });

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

  it("reports a newer SDK and only then tells the workflow there is one", () => {
    const { status, outputs, report } = watch("4.0.1", {
      "4.0.1": zlib.gzipSync(tar(PINNED)),
      "4.0.2": zlib.gzipSync(tar({ ...PINNED, "Runtime/Scripts/New.cs": "public void ShowToast() {}" })),
    });
    assert.equal(status, 0);
    assert.match(report ?? "", /4\.0\.2 is out/);
    assert.match(report ?? "", /No match in the pinned runtime sources: .*`ShowToast`/);
    assert.match(outputs, /status=newer/);
  });

  it("leaves the workflow's status unset when a newer SDK's download fails", () => {
    const { status, outputs, report } = watch("4.0.1", { "4.0.1": zlib.gzipSync(tar(PINNED)), "4.0.2": null });
    assert.equal(status, 1);
    assert.equal(report, null);
    assert.doesNotMatch(outputs, /status=/);
  });

  it("leaves out of the report a file whose name could carry markdown", async () => {
    const files = await readPackage(tarball({ "Docs/fine.md": "a", "Docs/[x](https:evil).md": "b", "Docs/a b.md": "c" }));
    assert.deepEqual([...files.keys()], ["Docs/fine.md"]);
  });

  it("downloads a package only from an https address with a sha512 integrity", async () => {
    const bytes = zlib.gzipSync(tar(PINNED));
    await assert.rejects(downloadPackage({ tarball: "http://registry.example/sdk.tgz", integrity: integrity(bytes) }), /https/);
    const sha1 = `sha1-${createHash("sha1").update(bytes).digest("base64")}`;
    await assert.rejects(downloadPackage({ tarball: tarballUrl("4.0.1"), integrity: sha1 }), /sha512/);
  });

  it("refuses a package whose bytes don't match the integrity the registry lists", () => {
    const { status, stderr } = watch(
      "4.0.1",
      { "4.0.1": zlib.gzipSync(tar(PINNED)), "4.0.2": zlib.gzipSync(tar(PINNED)) },
      { "4.0.2": Buffer.from("other bytes") },
    );
    assert.equal(status, 1);
    assert.match(stderr, /integrity/);
  });

  it("says which version the registry lacks when the world pins one it never had", () => {
    const { status, stderr } = watch("4.0.0", { "4.0.1": zlib.gzipSync(tar(PINNED)), "4.0.2": zlib.gzipSync(tar(PINNED)) });
    assert.equal(status, 1);
    assert.match(stderr, /has no com\.sidequest\.creator-sdk 4\.0\.0/);
  });

  it("fails a package that ends partway through a file", async () => {
    const whole = tar(PINNED);
    const cut = Readable.from([whole.subarray(0, 512 + 10)]);
    await assert.rejects(readPackage(cut), /cut short/);
  });

  it("accepts only a version number as the registry's newest", () => {
    assert.equal(latestOf({ "dist-tags": { latest: "4.0.44" } }), "4.0.44");
    for (const latest of ["4.0.44\nstatus=current", '4.0.44" | halt', undefined])
      assert.throws(() => latestOf({ "dist-tags": { latest } }), /not a version number/);
  });
});
