// What differs between the agents the skill hooks serve: where each reads its hooks, how it calls one, and its restart command.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hookMessages } from "./hook-messages.mjs";
import { leavesWorld } from "./world-links.mjs";

const HOOK_EVENTS = ["SessionStart", "UserPromptSubmit"];
// a handler naming the kit's own script is the kit's, so a resync replaces it and leaves the world's own hooks alone
const KIT_SCRIPT_NAME = "sync-skills.mjs";
// both agents cancel a hook past its timeout; the prompt hook reads a few files and needs well under this
const TIMEOUT_SECONDS = 10;

export const AGENTS = {
  claude: {
    label: "Claude Code",
    settingsFile: ".claude/settings.json",
    command: "claude",
    // exec form passes the path as one argument, so a world under a folder with spaces still resolves
    handler: (script) => ({
      type: "command",
      command: "node",
      args: [`\${CLAUDE_PROJECT_DIR}/${script}`, "hook", "claude"],
      timeout: TIMEOUT_SECONDS,
    }),
  },
  codex: {
    label: "Codex",
    settingsFile: ".codex/hooks.json",
    command: "codex",
    // Codex may start in a subfolder, so the script is found from the git root; $(...) reads the same in sh and PowerShell
    handler: (script) => ({
      type: "command",
      command: `node "$(git rev-parse --show-toplevel)/${script}" hook codex`,
      timeout: TIMEOUT_SECONDS,
    }),
  },
};

// Both agents read the same answer shape for these two events.
export const addContext = (event, text) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });

export const warning = (text) => ({ systemMessage: text });

const isKitHandler = (handler) => JSON.stringify(handler).includes(KIT_SCRIPT_NAME);

function withoutKitHooks(hooks) {
  const kept = {};
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    const remaining = (Array.isArray(groups) ? groups : [])
      .map((group) => ({ ...group, hooks: (group.hooks ?? []).filter((handler) => !isKitHandler(handler)) }))
      .filter((group) => group.hooks.length > 0);
    if (remaining.length > 0) kept[event] = remaining;
  }
  return kept;
}

function readSettings(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(hookMessages.unreadableSettings(file, error.message));
  }
}

// Adds the kit's hooks to each agent's settings, or takes them out; every other key and hook of the world's stays as it was.
export function wireHooks(root, script, enabled) {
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
    const hooks = withoutKitHooks(settings?.hooks);
    if (enabled) {
      for (const event of HOOK_EVENTS) hooks[event] = [...(hooks[event] ?? []), { hooks: [agent.handler(script)] }];
    }
    const next = { ...settings, hooks };
    if (Object.keys(hooks).length === 0) delete next.hooks;
    if (!enabled && JSON.stringify(next) === JSON.stringify(settings)) continue;
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    touched.push(agent.settingsFile);
  }
  return touched;
}

// The agents whose settings in this world hold the kit's hooks.
export function agentsWired(root) {
  return Object.entries(AGENTS)
    .filter(([, agent]) => {
      try {
        const settings = readSettings(path.join(root, agent.settingsFile));
        return Object.values(settings?.hooks ?? {}).some(
          (groups) => Array.isArray(groups) && groups.some((group) => (group.hooks ?? []).some(isKitHandler)),
        );
      } catch {
        return false;
      }
    })
    .map(([, agent]) => agent.label);
}
