import fs from "node:fs";
import path from "node:path";
import kitPackage from "../package.json" with { type: "json" };
import { BUILD_BANNER } from "../src/net/builds.ts";
import { attributeValue, pageAttributeProblem, pageTags, tagAttributes, WORLD_PAGE } from "./page-attributes.ts";

const SCRIPT_FILE = "Assets/WebRoot/script.js";
const PIN = /#v(\d+\.\d+\.\d+(?:-[\w.-]+)?)$/;

function read(root: string, file: string): string {
  const resolved = path.join(root, file);
  return fs.existsSync(resolved) ? fs.readFileSync(resolved, "utf8") : "";
}

export function pinnedKitVersion(root: string): string | null {
  const text = read(root, "page/package.json");
  if (!text) return null;
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error(
      "page/package.json is not valid JSON. Fix trailing commas or merge markers, then run npm install and the kit checks again.",
    );
  }
  if (!manifest || typeof manifest !== "object") return null;
  const dependency = (bag: unknown): unknown =>
    bag && typeof bag === "object" ? (bag as Record<string, unknown>)[kitPackage.name] : undefined;
  const pin =
    dependency("dependencies" in manifest ? manifest.dependencies : undefined) ??
    dependency("devDependencies" in manifest ? manifest.devDependencies : undefined);
  return typeof pin === "string" ? (PIN.exec(pin)?.[1] ?? null) : null;
}

export function kitStampProblem(root: string): string | null {
  const version = pinnedKitVersion(root);
  if (!version)
    return "page/package.json: no kit release tag was found. Pin altspacevr-kit to its git URL ending #vX.Y.Z, then run npm install and npm run build in page/.";
  const script = read(root, SCRIPT_FILE);
  const lines = script.split("\n", 2);
  const credit = lines[0]?.startsWith(BUILD_BANNER) ? lines[1] : lines[0];
  const stamp = /^\/\*! Built with AltspaceVR-Kit v([^\s]+)[^\n]*github\.com\/[^\s]+\/AltspaceVR-Kit[^\n]*\*\//.exec(
    credit ?? "",
  );
  if (stamp?.[1] === version) return null;
  return `${SCRIPT_FILE}: ${stamp ? `kit stamp is v${stamp[1]}, but page/package.json pins v${version}` : "kit version and repository stamp is missing"}. Build with buildPage from altspacevr-kit/build (credit enabled), then run npm run build in page/ and commit the rebuilt script.js.`;
}

export function templateDrift(root: string): string[] {
  const warnings: string[] = [];
  const html = read(root, WORLD_PAGE).replace(/<!--[\s\S]*?-->/g, "");
  const problem = pageAttributeProblem(html);
  if (problem) warnings.push(problem);
  const tags = pageTags(html);
  const htmlAttributes = tagAttributes(tags.find((tag) => tag[2]?.toLowerCase() === "html")?.[3] ?? "");
  if (
    !htmlAttributes.some((attribute) => attribute[1]?.toLowerCase() === "hide-space-info") ||
    !htmlAttributes.some((attribute) => attribute[1]?.toLowerCase() === "lang" && attributeValue(attribute))
  )
    warnings.push(
      `${WORLD_PAGE}: template attributes hide-space-info or lang are missing. Add them to <html>, keeping the world's content and world-asset.`,
    );
  if (
    !tags.some(
      (tag) =>
        (tag[1] || tag[2])?.toLowerCase() === "script" &&
        tagAttributes(tag[0].slice(0, tag[0].indexOf(">"))).some(
          (attribute) =>
            attribute[1]?.toLowerCase() === "src" &&
            /^(?:\.\/|\/|https:\/\/[^/]+\/)?script\.js(?:[?#].*)?$/i.test(attributeValue(attribute)),
        ),
    )
  )
    warnings.push(
      `${WORLD_PAGE}: the kit script tag is missing. Add <script src="script.js" defer></script>, or its liveHost URL.`,
    );
  const build = read(root, "page/build.mjs");
  const binding = /import\s*\{[^}]*\bbuildPage(?:\s+as\s+(\w+))?[^}]*\}\s*from\s*["']altspacevr-kit\/build["']/.exec(build);
  if (!binding || !new RegExp(`\\b${binding[1] ?? "buildPage"}\\s*\\(`).test(build))
    warnings.push(
      "page/build.mjs: no kit buildPage import and call were found. Start from the kit's template/page/build.mjs and keep world-specific options in that call.",
    );
  const version = pinnedKitVersion(root);
  const directory = path.join(root, ".github/workflows");
  const workflows = fs.existsSync(directory)
    ? fs
        .readdirSync(directory)
        .filter((file) => /\.ya?ml$/.test(file))
        .map((file) => read(root, `.github/workflows/${file}`))
        .join("\n")
    : "";
  for (const name of ["world-checks", "secret-scan", "sdk-watch"]) {
    const uses = [
      ...workflows.matchAll(
        new RegExp(`^\\s*uses:\\s*["']?[^\\s"']+/AltspaceVR-Kit/\\.github/workflows/${name}\\.yml@([^\\s"'#]+)`, "gm"),
      ),
    ];
    if (!version || uses.length === 0 || uses.some((match) => match[1] !== `v${version}`))
      warnings.push(
        `.github/workflows: call the kit's ${name}.yml reusable workflow at ${version ? `v${version}` : "the page/package.json release tag"}. Copy checks/${name === "secret-scan" ? "world-checks" : name}.yml from the kit and set its account and tag.`,
      );
  }
  return warnings;
}
