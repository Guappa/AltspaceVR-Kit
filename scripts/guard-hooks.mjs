// The guard hooks: a bake with the wrong baker, or a build while the lighting guards report a fault or the scene changed since its checks, is refused; a turn that saved the scene doesn't end before the checks ran on it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hookMessages } from "./hook-messages.mjs";

// the files the kit's Unity tools write (LightingSetup.cs, GuardStatus.cs), read here because a hook can't look inside Unity
const SETUP_FILE = "ProjectSettings/AltspaceVRKitLighting.json";
const STATUS_FILE = "Library/AltspaceVRKit/guard-status.json";
const STOP_NOTICE_FILE = "Library/AltspaceVRKit/stop-notice.json";
const BAKERY_FOLDER = "Assets/Bakery";
const UNITY_BAKE = /Lightmapping\s*\.\s*(?:Bake|BakeAsync|BakeMultipleScenes)\s*\(|Generate Lighting/;
const BAKERY_BAKE = /ftRenderLightmap|Bakery\/Render lightmap/i;
const BUILD = /BuildPipeline\s*\.\s*Build(?:AssetBundles|Player)\s*\(|manage_build/;

export const GUARDED_TOOLS = "Bash|PowerShell|mcp__.*";
// only a call that runs code or a menu in Unity can bake or build; one that searches, reads or writes a script naming those calls can't
const RUNS_IN_UNITY = /^mcp__.*(?:execute|menu|build)/i;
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
  if (setup?.guards === false) return null;
  if (setup?.baker === "bakery" || setup?.baker === "unity") return setup.baker;
  return existsSync(path.join(world, BAKERY_FOLDER)) ? "bakery" : "unity";
}

// a scene deleted or renamed since Unity wrote the status has nothing left to check
const scenesOf = (world) =>
  (readJson(path.join(world, STATUS_FILE))?.scenes ?? []).filter((scene) => existsSync(path.join(world, scene.scene)));

const uncheckedSince = (scene) => Boolean(scene.savedAt) && (!scene.checkedAt || scene.checkedAt < scene.savedAt);

const deny = (reason) => ({
  hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
});

function buildFaults(world) {
  return scenesOf(world).flatMap((scene) => [
    ...(scene.bakerMismatch ? [scene.bakerMismatch] : []),
    ...(scene.staleBake?.length > 0 ? [hookMessages.staleBake(scene.scene, scene.staleBake)] : []),
    ...(uncheckedSince(scene) ? [hookMessages.uncheckedScene(scene.scene)] : []),
  ]);
}

export function preToolUse(input, world) {
  if (!world) return null;
  const tool = input.tool_name ?? "";
  const call = `${tool} ${JSON.stringify(input.tool_input ?? {})}`;
  if (!RUNS_IN_UNITY.test(tool) && !SHELL_RUNS_UNITY.test(call)) return null;
  const baker = expectedBaker(world);
  if (baker === "bakery" && UNITY_BAKE.test(call)) return deny(hookMessages.wrongBaker("Bakery", "Unity's baker"));
  if (baker === "unity" && BAKERY_BAKE.test(call)) return deny(hookMessages.wrongBaker("Unity's baker", "Bakery"));
  if (!BUILD.test(call)) return null;
  const faults = buildFaults(world);
  return faults.length > 0 ? deny(hookMessages.buildRefused(faults)) : null;
}

// one reminder for each save, so an agent that can't run the checks (Unity closed) is not held in a loop
export function stop(input, world) {
  if (!world || input.stop_hook_active === true) return null;
  const unchecked = scenesOf(world).filter(uncheckedSince);
  if (unchecked.length === 0) return null;
  const noticeFile = path.join(world, STOP_NOTICE_FILE);
  const key = unchecked.map((scene) => `${scene.scene}@${scene.savedAt}`).join("|");
  if (readJson(noticeFile)?.noticed === key) return null;
  mkdirSync(path.dirname(noticeFile), { recursive: true });
  writeFileSync(noticeFile, `${JSON.stringify({ noticed: key })}\n`);
  const stale = unchecked
    .filter((scene) => scene.staleBake?.length > 0)
    .map((scene) => hookMessages.staleBake(scene.scene, scene.staleBake));
  return {
    decision: "block",
    reason: hookMessages.checkBeforeDone(
      unchecked.map((scene) => scene.scene),
      stale,
    ),
  };
}
