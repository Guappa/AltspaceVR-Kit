import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { type BuildOptions, build, type OutputFile } from "esbuild";
import { BUILD_BANNER, type BuildStamp, buildBanner } from "../src/net/builds.ts";
import { BUILD_TEXT } from "./messages.ts";

// a readable page under this loads in a moment on Quest at each join; past it minifying saves enough download and parse to pay for the harder log
export const MINIFY_ABOVE_BYTES = 512 * 1024;

const DEFAULT_ENTRY = "src/main.ts";
const DEFAULT_OUTFILE = "../Assets/WebRoot/script.js";

export interface PageBuildOptions {
  // the world's page/ folder, which entry and outfile are relative to
  root: string;
  entry?: string;
  outfile?: string;
  stamp?: BuildStamp;
  credit?: boolean;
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

function bannerFor(stamp: BuildStamp | undefined, credit: boolean, worldBanner: string | undefined): string | undefined {
  if (!stamp) return worldBanner;
  const stampBanner = buildBanner(stamp, { credit });
  return worldBanner ? `${stampBanner}\n${worldBanner}` : stampBanner;
}

function scriptOf(files: readonly OutputFile[], outfile: string): OutputFile {
  const script = files.find((file) => file.path.endsWith(".js"));
  if (!script) throw new Error(BUILD_TEXT.noScript(outfile));
  return script;
}

async function bundle(settings: BuildOptions, minify: boolean): Promise<OutputFile[]> {
  return (await build({ ...settings, minify, write: false })).outputFiles ?? [];
}

// the stamp's id and time differ every build, and a checkout may turn line ends into CRLF
function comparable(text: string): string {
  const lines = text.replace(/\r\n/g, "\n");
  return lines.startsWith(BUILD_BANNER) ? lines.slice(lines.indexOf("\n") + 1) : lines;
}

function verifyShipped(outfile: string, built: string, shown: string): void {
  if (!fs.existsSync(outfile)) throw new Error(BUILD_TEXT.verifyMissing(shown));
  if (comparable(fs.readFileSync(outfile, "utf8")) !== comparable(built)) throw new Error(BUILD_TEXT.verifyDiffers(shown));
  console.log(BUILD_TEXT.verified(shown));
}

function writeAll(files: readonly OutputFile[]): void {
  for (const file of files) {
    fs.mkdirSync(path.dirname(file.path), { recursive: true });
    fs.writeFileSync(file.path, file.contents);
  }
}

const kibibytes = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KiB`;

export async function buildPage(options: PageBuildOptions): Promise<PageBuild> {
  const { root, stamp, credit = true, minifyAboveBytes = MINIFY_ABOVE_BYTES, esbuild = {} } = options;
  const args = readArguments(options.args ?? process.argv.slice(2));
  const outfile = args.out ? path.resolve(args.out) : path.resolve(root, options.outfile ?? DEFAULT_OUTFILE);
  const banner = bannerFor(stamp, credit, esbuild.banner?.js);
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
    entryPoints: [path.resolve(root, options.entry ?? DEFAULT_ENTRY)],
    outfile,
    // the map stays beside the bundle to place a minified error by hand; only script.js uploads
    sourcemap: "external",
    banner: banner === undefined ? esbuild.banner : { ...esbuild.banner, js: banner },
  };
  const readable = await bundle(settings, false);
  const readableBytes = scriptOf(readable, outfile).contents.byteLength;
  const minified = readableBytes > minifyAboveBytes;
  const files = minified ? await bundle(settings, true) : readable;
  const script = scriptOf(files, outfile);
  const shown = path.relative(process.cwd(), outfile) || outfile;
  const result = { outfile, bytes: script.contents.byteLength, minified };
  if (args.verify) {
    verifyShipped(outfile, script.text, shown);
    return result;
  }
  writeAll(files);
  const threshold = kibibytes(minifyAboveBytes);
  console.log(
    minified
      ? BUILD_TEXT.minified(shown, kibibytes(result.bytes), kibibytes(readableBytes), threshold)
      : BUILD_TEXT.readable(shown, kibibytes(result.bytes), threshold),
  );
  return result;
}
