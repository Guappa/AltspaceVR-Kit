// node checks/sdk-watch.mjs --manifest <world>/Packages/manifest.json --kit <kit root> --scan <dir>... --out <report.md>
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

// the SDK package is named once, in sdk-source.json beside this file
const PACKAGE = JSON.parse(fs.readFileSync(new URL("./sdk-source.json", import.meta.url), "utf8")).package;
const BREAKING_EXIT = 2;
// the SDK's page script and runtime C#, its docs and its changelog: what the report reads of a package, inside its `package/`
const KEPT = [/^Runtime\/Resources\/injection\.js$/, /^Runtime\/.*\.cs$/, /^Docs\/.*\.md$/, /^CHANGELOG\.md$/];
const SCANNED = new Set([".ts", ".mjs", ".js", ".cs"]);
// a version goes into GITHUB_OUTPUT and issue titles, so it may hold nothing a shell or jq reads as syntax
const VERSION = /^\d+\.\d+\.\d+[\w.+-]*$/;
// a file name goes into the watch issue's markdown, so one with anything else in it is left out of the report
const SAFE_NAME = /^[\w./-]+$/;
// the SDK's package is a few hundred MB unpacked; anything far past that is not the SDK, and memory is the runner's
const MOST_DOWNLOAD_BYTES = 512 * 1024 * 1024;
const MOST_UNPACKED_BYTES = 2 * 1024 * 1024 * 1024;

export function pinnedVersion(manifest) {
  const version = manifest.dependencies?.[PACKAGE];
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+/.test(version))
    throw new Error(
      `SDK watch: Packages/manifest.json pins ${PACKAGE} as "${version}", not a version number; pin it by version.`,
    );
  return version;
}

export function registryOf(manifest) {
  const registry = (manifest.scopedRegistries ?? []).find((entry) => entry.scopes?.some((scope) => PACKAGE.startsWith(scope)));
  if (!registry?.url)
    throw new Error(`SDK watch: Packages/manifest.json names no scoped registry for ${PACKAGE}; add the SDK's registry.`);
  return registry.url.replace(/\/$/, "");
}

export function isNewer(candidate, pinned) {
  const parts = (version) => version.split(/[.+-]/).slice(0, 3).map(Number);
  const [next, now] = [parts(candidate), parts(pinned)];
  for (let index = 0; index < 3; index++) if (next[index] !== now[index]) return next[index] > now[index];
  return false;
}

// One tar stream's files whose path (under `package/`) one of KEPT matches, as text.
export async function readPackage(stream) {
  const files = new Map();
  let buffer = Buffer.alloc(0);
  let entry = null;
  let longName = null;
  const take = (count) => {
    const taken = buffer.subarray(0, count);
    buffer = buffer.subarray(count);
    return taken;
  };
  for await (const chunk of stream) {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (entry) {
        const blocks = Math.ceil(entry.size / 512) * 512;
        if (buffer.length < blocks) break;
        const body = take(blocks).subarray(0, entry.size);
        if (entry.type === "x") longName = /(?:^|\n)\d+ path=([^\n]+)/.exec(body.toString("utf8"))?.[1] ?? longName;
        else if (entry.type === "L") longName = body.toString("utf8").replace(/\0.*$/s, "");
        else if (entry.keep) files.set(entry.name, body.toString("utf8"));
        entry = null;
        continue;
      }
      if (buffer.length < 512) break;
      const header = take(512);
      if (header.every((byte) => byte === 0)) continue;
      const field = (start, length) =>
        header
          .subarray(start, start + length)
          .toString("utf8")
          .replace(/\0.*$/s, "");
      const prefix = field(345, 155);
      const name = (longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100))).replace(/^package\//, "");
      const type = field(156, 1) || "0";
      if (type !== "x" && type !== "L") longName = null;
      entry = {
        name,
        type,
        size: Number.parseInt(field(124, 12).trim() || "0", 8),
        keep: type === "0" && SAFE_NAME.test(name) && KEPT.some((rule) => rule.test(name)),
      };
    }
  }
  if (entry || buffer.length > 0)
    throw new Error(
      `SDK watch: the package ended inside ${entry ? entry.name : "a file header"}, so the download was cut short; run the watch again.`,
    );
  return files;
}

export function latestOf(packument) {
  const latest = packument["dist-tags"]?.latest;
  if (typeof latest !== "string" || !VERSION.test(latest))
    throw new Error(
      `SDK watch: the registry names ${JSON.stringify(latest)} as the newest ${PACKAGE}, which is not a version number; check the registry in Packages/manifest.json, then run again.`,
    );
  return latest;
}

// `fix` says what to change when the version asked for is not on the registry
export function distOf(packument, version, fix) {
  const dist = packument.versions?.[version]?.dist;
  if (!dist?.tarball)
    throw new Error(
      `SDK watch: the registry has no ${PACKAGE} ${version} (its newest is ${packument["dist-tags"]?.latest}); ${fix}`,
    );
  return dist;
}

// the body in chunks, stopping once it passes the cap rather than holding whatever the server sends
async function boundedBody(response, url) {
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body ?? []) {
    length += chunk.length;
    if (length > MOST_DOWNLOAD_BYTES)
      throw new Error(
        `SDK watch: ${url} is larger than ${MOST_DOWNLOAD_BYTES / 1024 / 1024} MB, far past any SDK package, so it was not read; check the registry in Packages/manifest.json.`,
      );
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function downloadPackage(dist) {
  if (!URL.canParse(dist.tarball) || new URL(dist.tarball).protocol !== "https:")
    throw new Error(
      `SDK watch: the registry lists the package at ${JSON.stringify(dist.tarball)}, not an https:// address, so it was not downloaded; check the registry in Packages/manifest.json.`,
    );
  const [algorithm, expected] = (dist.integrity ?? "").split(" ")[0].split(/-(.*)/s);
  if (algorithm !== "sha512" || !expected)
    throw new Error(
      `SDK watch: the registry lists no sha512 integrity for ${dist.tarball} (${dist.integrity ?? "none"}), so it was not read; run the watch again, and if it fails the same way, tell the SDK's maintainers.`,
    );
  const response = await fetch(dist.tarball);
  if (!response.ok)
    throw new Error(
      `SDK watch: could not download ${dist.tarball} (HTTP ${response.status}); the registry may be down, so try the run again later.`,
    );
  const bytes = await boundedBody(response, dist.tarball);
  if (createHash(algorithm).update(bytes).digest("base64") !== expected)
    throw new Error(
      `SDK watch: ${dist.tarball} does not match the integrity the registry lists for it (${dist.integrity}), so it was not read; run the watch again, and if it fails the same way, tell the SDK's maintainers.`,
    );
  return readPackage(Readable.from([zlib.gunzipSync(bytes, { maxOutputLength: MOST_UNPACKED_BYTES })]));
}

function filesUnder(root, keep) {
  if (!fs.existsSync(root)) return [];
  return fs
    .readdirSync(root, { withFileTypes: true, recursive: true })
    .filter((item) => item.isFile() && keep(item.name))
    .map((item) => path.join(item.parentPath, item.name));
}

// Every SDK name the kit and the world use (declared page API, `BS.` names, events, serialized fields), with where.
export function usageOf(kitRoot, scanDirs) {
  const usage = new Map();
  const note = (name, file) => {
    const where = usage.get(name) ?? [];
    if (where.length < 3 && !where.includes(file)) where.push(file);
    usage.set(name, where);
  };
  // a clone has the kit's sources, an installed kit only what it ships
  const shipped = !fs.existsSync(path.join(kitRoot, "src"));
  const code = path.join(kitRoot, shipped ? "dist" : "src");
  const declared = fs.readFileSync(path.join(code, shipped ? "src/sdk/bs.d.ts" : "sdk/bs.ts"), "utf8");
  for (const [, name] of declared.matchAll(/^\s+(?:class|const) (\w+)/gm)) note(name, "kit src/sdk/bs.ts");
  for (const [, name] of declared.matchAll(/^\s+(?:static )?([A-Z]\w*)\??\(/gm)) note(name, "kit src/sdk/bs.ts");
  for (const [, name] of declared.matchAll(/On\(event: ("[\w-]+"(?: \| "[\w-]+")*)/g))
    for (const [, event] of name.matchAll(/"([\w-]+)"/g)) note(event, "kit src/sdk/bs.ts");
  const sources = [code, ...scanDirs].flatMap((root) => filesUnder(root, (name) => SCANNED.has(path.extname(name))));
  for (const file of sources) {
    const text = fs.readFileSync(file, "utf8");
    const label = path.relative(process.cwd(), file).replaceAll("\\", "/");
    for (const [, dotted] of text.matchAll(/\bBS\.([A-Za-z_][\w.]*)/g))
      for (const name of dotted.split(".")) if (/^[A-Z]/.test(name) && name !== "BS") note(name, label);
    for (const [, event] of text.matchAll(/\.On\("([\w-]+)"/g)) note(event, label);
    // a serialized field of an SDK component; Unity's own fields start m_ and are not the SDK's
    if (file.endsWith(".cs") && /\bBS\./.test(text))
      for (const [, field] of text.matchAll(/FindProperty\("(\w+)"\)/g)) if (!field.startsWith("m_")) note(field, label);
  }
  return usage;
}

const containsName = (text, name) => new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`).test(text);

const contractText = (files) =>
  [...files]
    .filter(([name]) => name.startsWith("Runtime/"))
    .map(([, text]) => text)
    .join("\n");

// Only names matched in the pinned runtime sources have a baseline for comparison.
export function contract(usage, pinned, newer) {
  const [before, after] = [contractText(pinned), contractText(newer)];
  const broken = [];
  const unchecked = [];
  for (const [name, where] of usage) {
    const had = containsName(before, name);
    if (had && !containsName(after, name)) broken.push({ name, where });
    else if (!had) unchecked.push(name);
  }
  return { broken, unchecked: unchecked.sort() };
}

// the docs' and changelog's pages added, removed and changed
export function docsDiff(pinned, newer) {
  const pages = (files) => new Map([...files].filter(([name]) => name.startsWith("Docs/") || name === "CHANGELOG.md"));
  const [before, after] = [pages(pinned), pages(newer)];
  const added = [...after.keys()].filter((name) => !before.has(name)).sort();
  const removed = [...before.keys()].filter((name) => !after.has(name)).sort();
  const changed = [...after.keys()].filter((name) => before.has(name) && before.get(name) !== after.get(name)).sort();
  return { added, removed, changed };
}

// keyword matches on the docs were noisy and missed real changes, so each workaround carries its own re-test and a date
export function workaroundsDue(workarounds, today) {
  return workarounds.map((workaround) => ({ ...workaround, overdue: workaround.reviewBy <= today }));
}

export function report({ pinned, latest, broken, unchecked, diff, touched }) {
  const lines = [`# ${PACKAGE} ${latest} is out (this world pins ${pinned})`, ""];
  lines.push(
    "## SDK name scan",
    "",
    "This compares names in runtime source text, not signatures or behaviour. Unity scenes, prefabs and graphs are not scanned.",
    "",
  );
  if (broken.length === 0) lines.push("No previously matched name disappeared from the scanned runtime sources.");
  else {
    lines.push(`**${broken.length} previously matched name(s) not found in the scanned ${latest} runtime sources:**`, "");
    for (const { name, where } of broken) lines.push(`- \`${name}\`, used in ${where.join(", ")}`);
  }
  lines.push("", `No match in the pinned runtime sources: ${unchecked.map((name) => `\`${name}\``).join(", ") || "none"}.`);
  lines.push("", "## Docs", "");
  for (const [label, pages] of [
    ["Added", diff.added],
    ["Changed", diff.changed],
    ["Removed", diff.removed],
  ])
    lines.push(`- ${label}: ${pages.map((page) => `\`${page}\``).join(", ") || "none"}`);
  lines.push("", "## Workarounds to re-test against this SDK", "");
  for (const workaround of touched) {
    const when = workaround.overdue ? ` (review was due ${workaround.reviewBy})` : "";
    lines.push(`- **${workaround.id}**${when}: ${workaround.recheck} Ours: ${workaround.workaround}`);
  }
  lines.push(
    "",
    "Update by hand: read this report, bump the pin, run the world's Play-mode pass, then upload to the test world.",
  );
  return `${lines.join("\n")}\n`;
}

function argumentsOf(argv) {
  const named = { scan: [] };
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index].replace(/^--/, "");
    if (key === "scan") named.scan.push(argv[index + 1]);
    else named[key] = argv[index + 1];
  }
  return named;
}

async function main() {
  const options = argumentsOf(process.argv.slice(2));
  const manifest = JSON.parse(fs.readFileSync(options.manifest, "utf8"));
  const pinned = options.pinned ?? pinnedVersion(manifest);
  const registry = registryOf(manifest);
  const response = await fetch(`${registry}/${PACKAGE}`).catch(() => null);
  if (!response?.ok) {
    // a registry that is down says nothing about the SDK, so the run neither fails nor touches the watch issue
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "status=unreachable\n");
    console.log(
      `::warning::SDK watch: the registry ${registry} didn't answer for ${PACKAGE} (${response ? `HTTP ${response.status}` : "no connection"}); the next run checks again.`,
    );
    return 0;
  }
  const packument = await response.json();
  const latest = latestOf(packument);
  const output = (status) =>
    process.env.GITHUB_OUTPUT && fs.appendFileSync(process.env.GITHUB_OUTPUT, `status=${status}\nlatest=${latest}\n`);
  const fix = "pin a version the registry lists in Packages/manifest.json, or pass --pinned with one.";
  const beforeDist = distOf(packument, pinned, fix);
  const afterDist = distOf(packument, latest, fix);
  if (latest === pinned) {
    output("current");
    console.log(`SDK watch: ${PACKAGE} ${pinned} is the newest on ${registry}.`);
    return 0;
  }
  if (!isNewer(latest, pinned)) {
    console.log(`::warning::SDK watch: pin ${pinned} differs from the registry's latest tag ${latest}; not marked current.`);
    output("different");
    return 0;
  }
  const [before, after] = await Promise.all([beforeDist, afterDist].map(downloadPackage));
  const kitRoot = options.kit;
  const usage = usageOf(kitRoot, options.scan);
  const { broken, unchecked } = contract(usage, before, after);
  const diff = docsDiff(before, after);
  const workarounds = JSON.parse(fs.readFileSync(path.join(kitRoot, "checks", "sdk-workarounds.json"), "utf8"));
  const touched = workaroundsDue(workarounds, new Date().toISOString().slice(0, 10));
  fs.writeFileSync(options.out, report({ pinned, latest, broken, unchecked, diff, touched }));
  // only a written report may reach the step that posts it
  output("newer");
  console.log(
    `SDK watch: ${PACKAGE} ${latest} is out (pinned ${pinned}); ${broken.length} broken name(s), ${touched.filter(({ overdue }) => overdue).length} workaround review(s) due. Report: ${options.out}`,
  );
  return broken.length > 0 ? BREAKING_EXIT : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
