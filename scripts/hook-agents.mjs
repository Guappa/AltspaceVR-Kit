// What differs between the agents the skill hooks serve: where each reads its hooks, how it calls one, and its restart command.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GUARDED_TOOLS } from "./guard-hooks.mjs";
import { hookMessages } from "./hook-messages.mjs";
import { leavesWorld } from "./world-links.mjs";

// the guard hooks see only the tool calls that can bake or build: a shell and the MCP servers that drive Unity
const HOOK_EVENTS = [
  { event: "SessionStart" },
  { event: "UserPromptSubmit" },
  { event: "PreToolUse", matcher: GUARDED_TOOLS },
  { event: "Stop" },
];
// Claude Code lists only about 1% of its context window of skill descriptions and drops the rest; the kit's skills need about 3%
const SKILL_LISTING = { key: "skillListingBudgetFraction", value: 0.03 };
// a handler is the kit's only when it is exactly the call the sync writes, so a resync replaces it and leaves the world's own hooks alone
const KIT_SCRIPT = /(?:^|\/)scripts\/sync-skills\.mjs$/;
const CLAUDE_ROOT = `\${CLAUDE_PROJECT_DIR}/`;
const GIT_TOP = "$(git rev-parse --show-toplevel)/";
const CODEX_CALL = /^node "(.+)" hook codex$/;
// both agents cancel a hook past its timeout; the prompt hook reads a few files and needs well under this
const TIMEOUT_SECONDS = 10;

const slashed = (file) => file.split(path.sep).join("/");

function gitTop(folder) {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: folder, encoding: "utf8", stdio: "pipe" });
    return realpathSync.native(top.trim());
  } catch {
    return null;
  }
}

// real paths, so a short or linked spelling of the world's folder still relates to the git top git reports
const worldAt = (root) => {
  const real = realpathSync.native(root);
  return { root: real, top: gitTop(real) };
};

export const AGENTS = {
  claude: {
    label: "Claude Code",
    settingsFile: ".claude/settings.json",
    command: "claude",
    listsSkills: true,
    // Claude Code reads .claude/settings.json only in the folder it starts in, the one it names CLAUDE_PROJECT_DIR, so that is the world root even inside a larger repo
    target: (world, script) => `${CLAUDE_ROOT}${slashed(path.relative(world.root, script))}`,
    // exec form passes the path as one argument, so a world under a folder with spaces still resolves
    handler: (target) => ({ type: "command", command: "node", args: [target, "hook", "claude"], timeout: TIMEOUT_SECONDS }),
    targetCalled: (handler) => {
      const target = handler?.args?.[0];
      return typeof target === "string" && target.startsWith(CLAUDE_ROOT) ? target : null;
    },
    scriptAt: (world, target) => path.join(world.root, target.slice(CLAUDE_ROOT.length)),
  },
  codex: {
    label: "Codex",
    settingsFile: ".codex/hooks.json",
    command: "codex",
    listsSkills: false,
    // Codex may start in a subfolder, so a world in git finds the script from the repo's top, which holds in any clone; $(...) reads the same in sh and PowerShell
    target: (world, script) => (world.top === null ? slashed(script) : `${GIT_TOP}${slashed(path.relative(world.top, script))}`),
    handler: (target) => ({ type: "command", command: `node "${target}" hook codex`, timeout: TIMEOUT_SECONDS }),
    targetCalled: (handler) => (typeof handler?.command === "string" ? (CODEX_CALL.exec(handler.command)?.[1] ?? null) : null),
    scriptAt: (world, target) => {
      if (!target.startsWith(GIT_TOP)) return target;
      return world.top === null ? null : path.join(world.top, target.slice(GIT_TOP.length));
    },
  },
};

// Both agents read the same answer shape for these two events.
export const addContext = (event, text) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });

export const warning = (text) => ({ systemMessage: text });

// the timeout is left out, so a handler an older kit wrote with another timeout is still the kit's
const invocation = (handler) => JSON.stringify([handler?.type, handler?.command, handler?.args]);

function isKitHandler(agent, handler) {
  const target = agent.targetCalled(handler);
  return target !== null && KIT_SCRIPT.test(target) && invocation(handler) === invocation(agent.handler(target));
}

function withoutKitHooks(agent, hooks) {
  const kept = {};
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    const remaining = (Array.isArray(groups) ? groups : [])
      .map((group) => ({ ...group, hooks: (group.hooks ?? []).filter((handler) => !isKitHandler(agent, handler)) }))
      .filter((group) => group.hooks.length > 0);
    if (remaining.length > 0) kept[event] = remaining;
  }
  return kept;
}

// the world's own budget wins; the kit's is taken out with its hooks
function listingBudget(settings, enabled) {
  if (enabled && settings[SKILL_LISTING.key] === undefined) settings[SKILL_LISTING.key] = SKILL_LISTING.value;
  if (!enabled && settings[SKILL_LISTING.key] === SKILL_LISTING.value) delete settings[SKILL_LISTING.key];
}

function readSettings(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(hookMessages.unreadableSettings(file, error.message));
  }
}

// Adds the kit's hooks calling the script to each agent's settings, or takes them out; every other key and hook of the world's stays as it was.
export function wireHooks(root, script, enabled) {
  const world = worldAt(root);
  const linkedOut = Object.values(AGENTS)
    .map((agent) => agent.settingsFile)
    .filter((file) => leavesWorld(root, path.join(root, file)));
  if (linkedOut.length > 0) throw new Error(hookMessages.linkedSettings(linkedOut));
  const plans = Object.values(AGENTS).map((agent) => {
    const file = path.join(root, agent.settingsFile);
    return { agent, file, settings: readSettings(file) };
  });
  const touched = [];
  for (const { agent, file, settings } of plans) {
    if (!enabled && settings === null) continue;
    const hooks = withoutKitHooks(agent, settings?.hooks);
    if (enabled) {
      for (const { event, matcher } of HOOK_EVENTS)
        hooks[event] = [
          ...(hooks[event] ?? []),
          { ...(matcher ? { matcher } : {}), hooks: [agent.handler(agent.target(world, script))] },
        ];
    }
    const next = { ...settings, hooks };
    if (Object.keys(hooks).length === 0) delete next.hooks;
    if (agent.listsSkills) listingBudget(next, enabled);
    if (!enabled && JSON.stringify(next) === JSON.stringify(settings)) continue;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    touched.push(agent.settingsFile);
  }
  return touched;
}

// a hook whose path misses the kit's script fails in the session, so it does not count as wired
function callsScript(agent, world, handler) {
  if (!isKitHandler(agent, handler)) return false;
  const script = agent.scriptAt(world, agent.targetCalled(handler));
  return script !== null && existsSync(script);
}

// The agents whose settings in this world hold the kit's hooks, each reaching the script it calls.
export function agentsWired(root) {
  const world = worldAt(root);
  return Object.entries(AGENTS)
    .filter(([, agent]) => {
      try {
        const settings = readSettings(path.join(root, agent.settingsFile));
        return Object.values(settings?.hooks ?? {}).some(
          (groups) =>
            Array.isArray(groups) &&
            groups.some((group) => (group.hooks ?? []).some((handler) => callsScript(agent, world, handler))),
        );
      } catch {
        return false;
      }
    })
    .map(([, agent]) => agent.label);
}
