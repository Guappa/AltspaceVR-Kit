import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { type BuildOptions, build, type OutputFile } from "esbuild";
import { checkPageAttributes, worldPageFile } from "../checks/page-attributes.ts";
import sdkSource from "../checks/sdk-source.json" with { type: "json" };
import { type BuildStamp, buildBanner, kitCredit, readBuildBanner, stampText } from "../src/net/builds.ts";
import { liveHostPage } from "./live-host.ts";
import { BUILD_TEXT } from "./messages.ts";
import { TEXT } from "../src/text.ts";

// a readable page under this loads in a moment on Quest at each join; past it minifying saves enough download and parse to pay for the harder log
export const MINIFY_ABOVE_BYTES = 512 * 1024;

const DEFAULT_ENTRY = "src/main.ts";
const DEFAULT_OUTFILE = "../Assets/WebRoot/script.js";
const MAPS_FOLDER = ".maps";

export interface PageBuildOptions {
  // the world's page/ folder, which entry and outfile are relative to
  root: string;
  entry?: string;
  outfile?: string;
  stamp?: BuildStamp;
  credit?: boolean;
  liveHost?: string;
  minifyAboveBytes?: number;
  // the build script's own arguments, read for --out <file> and --verify
  args?: readonly string[];
  // the world's own esbuild settings (define, plugins, footer, tsconfig), laid over the kit's defaults
  esbuild?: BuildOptions;
}

export interface PageBuild {
  outfile: string;
  bytes: number;
  minified: boolean;
}

interface PageArguments {
  out: string | undefined;
  verify: boolean;
}

function readArguments(args: readonly string[]): PageArguments {
  const { values } = parseArgs({
    args: [...args],
    strict: false,
    allowPositionals: true,
    options: { out: { type: "string" }, verify: { type: "boolean" } },
  });
  return { out: typeof values.out === "string" ? values.out : undefined, verify: values.verify === true };
}

const RELEASE_VERSION = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;

function readJson(file: string): Record<string, unknown> | undefined {
  if (!fs.existsSync(file)) return undefined;
  try {
    const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

// the SDK Unity last resolved, as the world commits it: the lock's version, or an embedded or local copy's own package.json
export function resolvedSdkVersion(world: string): string | undefined {
  const packages = path.join(world, "Packages");
  const locked = readJson(path.join(packages, "packages-lock.json"))?.dependencies as
    | Record<string, { version?: unknown }>
    | undefined;
  const version = locked?.[sdkSource.package]?.version;
  if (typeof version !== "string") return undefined;
  const copy = version.startsWith("file:") ? readJson(path.join(packages, version.slice(5), "package.json"))?.version : version;
  return typeof copy === "string" && RELEASE_VERSION.test(copy) ? copy : undefined;
}

function bannerFor(
  stamp: BuildStamp | undefined,
  credit: boolean,
  sdkVersion: string | undefined,
  worldBanner: string | undefined,
): string | undefined {
  const lines = [
    stamp ? buildBanner(stamp, { credit }) : credit ? kitCredit() : "",
    sdkVersion ? TEXT.updates.sdkLine(sdkSource.package, sdkVersion) : "",
    worldBanner ?? "",
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : undefined;
}

function scriptOf(files: readonly OutputFile[], outfile: string): OutputFile {
  const script = files.find((file) => file.path.endsWith(".js"));
  if (!script) throw new Error(BUILD_TEXT.noScript(outfile));
  return script;
}

async function bundle(settings: BuildOptions, minify: boolean): Promise<OutputFile[]> {
  return (await build({ ...settings, minify, write: false })).outputFiles ?? [];
}

// a checkout may turn line ends into CRLF
const lineFeeds = (text: string): string => text.replace(/\r\n/g, "\n");

function readShipped(outfile: string, shown: string): string {
  if (!fs.existsSync(outfile)) throw new Error(BUILD_TEXT.verifyMissing(shown));
  return lineFeeds(fs.readFileSync(outfile, "utf8"));
}

// a world's define may embed the stamp in code, so the build writes the stamp it uses wherever the world put its own
function restamped(
  define: BuildOptions["define"],
  from: BuildStamp | undefined,
  to: BuildStamp | undefined,
): BuildOptions["define"] {
  if (!define || !from || !to) return define;
  const fromText = JSON.stringify(from);
  return Object.fromEntries(Object.entries(define).map(([name, value]) => [name, value === fromText ? stampText(to) : value]));
}

// the stamp's id and time differ every build, so verify takes those from the shipped bundle and the rest from the source
function shippedStamp(shipped: string | undefined, source: BuildStamp | undefined): BuildStamp | undefined {
  const carried = shipped === undefined ? null : readBuildBanner(shipped);
  return carried && source ? { ...source, id: carried.id, builtAt: carried.builtAt } : source;
}

function verifyShipped(shipped: string, built: string, shown: string): void {
  if (shipped !== lineFeeds(built)) throw new Error(BUILD_TEXT.verifyDiffers(shown));
  console.log(BUILD_TEXT.verified(shown));
}

function writeFile(file: string, contents: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

const isMap = (file: string): boolean => path.extname(file) === ".map";

// a map inside WebRoot makes every upload report a file worlds can't serve, so an older kit's goes too
function writeMapElsewhere(map: OutputFile, mapsFolder: string): void {
  writeFile(path.join(mapsFolder, path.basename(map.path)), map.contents);
  // worlds keep their own .gitignore, so the folder leaves itself out of git
  writeFile(path.join(mapsFolder, ".gitignore"), "*\n");
  for (const leftover of [map.path, `${map.path}.meta`]) fs.rmSync(leftover, { force: true });
}

// the creator's switch in page/package.json, as the kit's hooks and Unity tools read it (scripts/kit-switches.mjs)
function switchedOn(page: string, name: string): boolean {
  const file = path.join(page, "package.json");
  if (!fs.existsSync(file)) return true;
  return JSON.parse(fs.readFileSync(file, "utf8"))["altspacevr-kit"]?.[name] !== false;
}

const kibibytes = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KiB`;

export async function buildPage(options: PageBuildOptions): Promise<PageBuild> {
  const { root, credit = true, minifyAboveBytes = MINIFY_ABOVE_BYTES, esbuild = {} } = options;
  const args = readArguments(options.args ?? process.argv.slice(2));
  const outfile = args.out ? path.resolve(args.out) : path.resolve(root, options.outfile ?? DEFAULT_OUTFILE);
  const pageFile = worldPageFile(path.resolve(root, ".."));
  const pageFiles = new Set([pageFile]);
  const uploads = path.basename(path.dirname(outfile)).toLowerCase() === "webroot";
  const mapsFolder = uploads ? path.resolve(root, MAPS_FOLDER) : path.dirname(outfile);
  if (uploads) pageFiles.add(path.join(path.dirname(outfile), "index.html"));
  if (switchedOn(root, "worldAssetGuard")) {
    for (const file of pageFiles) {
      const problem = checkPageAttributes(file);
      if (problem) throw new Error(problem);
    }
  }
  const pages = [...pageFiles].map((file) => {
    const original = fs.readFileSync(file, "utf8");
    return { file, original, built: options.liveHost === undefined ? original : liveHostPage(original, options.liveHost) };
  });
  const shown = path.relative(process.cwd(), outfile) || outfile;
  const shipped = args.verify ? readShipped(outfile, shown) : undefined;
  const stamp = shippedStamp(shipped, options.stamp);
  const banner = bannerFor(stamp, credit, resolvedSdkVersion(path.resolve(root, "..")), esbuild.banner?.js);
  const settings: BuildOptions = {
    absWorkingDir: root,
    bundle: true,
    format: "iife",
    target: "es2020",
    charset: "utf8",
    // the app's log names the function an error came from, which minified names would hide
    keepNames: true,
    logLevel: "warning",
    ...esbuild,
    define: restamped(esbuild.define, options.stamp, stamp),
    entryPoints: [path.resolve(root, options.entry ?? DEFAULT_ENTRY)],
    outfile,
    // the map places a minified error by hand, so it is kept on this computer and never linked from the bundle
    sourcemap: "external",
    // the map names its sources as seen from the bundle's folder
    sourceRoot: path.relative(mapsFolder, path.dirname(outfile)).replaceAll(path.sep, "/"),
    banner: banner === undefined ? esbuild.banner : { ...esbuild.banner, js: banner },
  };
  const readable = await bundle(settings, false);
  const readableBytes = scriptOf(readable, outfile).contents.byteLength;
  const minified = readableBytes > minifyAboveBytes;
  const files = minified ? await bundle(settings, true) : readable;
  const script = scriptOf(files, outfile);
  const result = { outfile, bytes: script.contents.byteLength, minified };
  if (shipped !== undefined) {
    for (const page of pages) verifyShipped(lineFeeds(page.original), page.built, page.file);
    verifyShipped(shipped, script.text, shown);
    return result;
  }
  for (const file of files) {
    if (uploads && isMap(file.path)) writeMapElsewhere(file, mapsFolder);
    else writeFile(file.path, file.contents);
  }
  for (const page of pages) if (page.original !== page.built) fs.writeFileSync(page.file, page.built);
  const threshold = kibibytes(minifyAboveBytes);
  console.log(
    minified
      ? BUILD_TEXT.minified(
          shown,
          kibibytes(result.bytes),
          kibibytes(readableBytes),
          threshold,
          path.relative(process.cwd(), path.join(mapsFolder, `${path.basename(outfile)}.map`)),
        )
      : BUILD_TEXT.readable(shown, kibibytes(result.bytes), threshold),
  );
  return result;
}
