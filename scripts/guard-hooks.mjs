// The guard hooks: a bake with the wrong baker, or a build while the lighting guards report a fault or the scene changed since its checks, is refused; a turn that saved the scene doesn't end before the checks ran on it.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hookMessages } from "./hook-messages.mjs";

// the files the kit's Unity tools write (LightingSetup.cs, GuardStatus.cs), read here because a hook can't look inside Unity
const SETUP_FILE = "ProjectSettings/AltspaceVRKitLighting.json";
const STATUS_FILE = "Library/AltspaceVRKit/guard-status.json";
const STOP_NOTICE_FILE = "Library/AltspaceVRKit/stop-notice.json";
const BAKERY_FOLDER = "Assets/Bakery";
// Unity writes the compiled scripts here; code or packages newer than every file in it mean a compile is still to come
const COMPILED = "Library/ScriptAssemblies";
const COMPILED_INPUTS = ["Assets", "Packages"];
const CODE_FILE = /\.(?:cs|asmdef|asmref)$|^(?:manifest|packages-lock)\.json$/;
// a call in code, the menu, the MCP server's own bake action, or a method named on Unity's command line
const UNITY_BAKE =
  /Lightmapping\s*\.\s*(?:Bake|BakeAsync|BakeMultipleScenes)\s*\(|Generate Lighting|\bbake_start\b|-executeMethod[\s\\"']+(?:UnityEditor\.)?Lightmapping\.Bake/i;
const BAKERY_BAKE = /ftRenderLightmap|Bakery\/Render lightmap/i;
const BUILD = /BuildPipeline\s*\.\s*Build(?:AssetBundles|Player)\s*\(|manage_build/;

export const GUARDED_TOOLS = "Bash|PowerShell|mcp__.*";
// only a call that runs code or a menu in Unity can bake or build; one that searches, reads or writes a script naming those calls can't
const RUNS_IN_UNITY = /^mcp__.*(?:execute|menu|build|graphics)/i;
const SHELL_RUNS_UNITY = /-executeMethod\b/;

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

// a world opts in to Bakery, a paid asset; one that never says expects it only where it is installed, as LightingSetup.cs does
function expectedBaker(world) {
  const setup = readJson(path.join(world, SETUP_FILE));
  if (setup?.baker === "bakery" || setup?.baker === "unity") return setup.baker;
  return existsSync(path.join(world, BAKERY_FOLDER)) ? "bakery" : "unity";
}

// a scene deleted or renamed since Unity wrote the status has nothing left to check
const scenesOf = (world) =>
  (readJson(path.join(world, STATUS_FILE))?.scenes ?? []).filter((scene) => existsSync(path.join(world, scene.scene)));

const uncheckedSince = (scene) => Boolean(scene.savedAt) && (!scene.checkedAt || scene.checkedAt < scene.savedAt);

const newestIn = (folder, include) => {
  let newest = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !include(entry.name)) continue;
    newest = Math.max(newest, statSync(path.join(entry.parentPath, entry.name)).mtimeMs);
  }
  return newest;
};

// a script reload in the middle of a bake kills it, so a bake waits until code and package changes are compiled
function compilePending(world) {
  const compiled = path.join(world, COMPILED);
  if (!existsSync(compiled)) return false;
  const lastCompile = newestIn(compiled, () => true);
  return COMPILED_INPUTS.map((folder) => path.join(world, folder))
    .filter(existsSync)
    .some((folder) => newestIn(folder, (name) => CODE_FILE.test(name)) > lastCompile);
}

const deny = (reason) => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
});

function buildFaults(world, on) {
  return scenesOf(world).flatMap((scene) => [
    ...(on("bakerGuard") && scene.bakerMismatch ? [scene.bakerMismatch] : []),
    ...(on("staleBakeGuard") && scene.staleBake?.length > 0 ? [hookMessages.staleBake(scene.scene, scene.staleBake)] : []),
    ...(on("checkedBuildGuard") && uncheckedSince(scene) ? [hookMessages.uncheckedScene(scene.scene)] : []),
  ]);
}

// on(name) reads the creator's switch for one guard (kit-switches.mjs)
export function preToolUse(input, world, on) {
  const tool = input.tool_name ?? "";
  const call = `${tool} ${JSON.stringify(input.tool_input ?? {})}`;
  if (!RUNS_IN_UNITY.test(tool) && !SHELL_RUNS_UNITY.test(call)) return null;
  const baker = expectedBaker(world);
  const bakesWith = UNITY_BAKE.test(call) ? "unity" : BAKERY_BAKE.test(call) ? "bakery" : null;
  if (on("bakerGuard") && bakesWith && bakesWith !== baker)
    return deny(
      baker === "bakery"
        ? hookMessages.wrongBaker("Bakery", "Unity's baker")
        : hookMessages.wrongBaker("Unity's baker", "Bakery"),
    );
  if (on("compileGuard") && bakesWith && compilePending(world)) return deny(hookMessages.compileFirst());
  if (!BUILD.test(call)) return null;
  const faults = buildFaults(world, on);
  return faults.length > 0 ? deny(hookMessages.buildRefused(faults)) : null;
}

// one reminder for each save, so an agent that can't run the checks (Unity closed) is not held in a loop
export function stop(input, world, on) {
  if (input.stop_hook_active === true || !on("checksBeforeDone")) return null;
  const unchecked = scenesOf(world).filter(uncheckedSince);
  if (unchecked.length === 0) return null;
  const noticeFile = path.join(world, STOP_NOTICE_FILE);
  const key = unchecked.map((scene) => `${scene.scene}@${scene.savedAt}`).join("|");
  if (readJson(noticeFile)?.noticed === key) return null;
  mkdirSync(path.dirname(noticeFile), { recursive: true });
  writeFileSync(noticeFile, `${JSON.stringify({ noticed: key })}\n`);
  const stale = unchecked
    .filter((scene) => on("staleBakeGuard") && scene.staleBake?.length > 0)
    .map((scene) => hookMessages.staleBake(scene.scene, scene.staleBake));
  return {
    decision: "block",
    reason: hookMessages.checkBeforeDone(
      unchecked.map((scene) => scene.scene),
      stale,
    ),
  };
}
