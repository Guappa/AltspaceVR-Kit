// The skill hooks: a session learns the kit's rules and any kit update at its start, each request gets a check of its matching skills and kit features, and the guard hooks refuse what the lighting guards report.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preToolUse, stop } from "./guard-hooks.mjs";
import { switchOn } from "./kit-switches.mjs";
import { AGENTS, addContext, warning } from "./hook-agents.mjs";
import { hookMessages } from "./hook-messages.mjs";
import { kitStatus, placeOf, SKILL_HOMES, statusLine } from "./kit-status.mjs";
import { kitUpdateCheck } from "./kit-updates.mjs";
import { skillsFor, wordsOf } from "./skill-words.mjs";

const kitRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOGUE_FILE = "rules/skill-catalogue.json";
const WORLD_RULES_FILE = "rules/WORLD.md";
const CORE_RULE = /<!-- core-rule -->\n?([\s\S]*?)\n?<!-- \/core-rule -->/;
// the agent answers yes or no for each skill named, so a near miss costs one line and a missed skill costs the method
const MAX_SKILLS = 5;
const MAX_FEATURES = 3;
// an ask matches on most of its rarity-weighed words, or on a fair part holding a word few asks use (a leaderboard, a door)
const ASK_SHARE = 0.6;
const ASK_SHARE_WITH_RARE_WORD = 0.3;
const RARE_WORD_ASKS = 2;
// a skill matches on its description when it scores at least this, and at least this share of the best skill's score
const SKILL_SCORE = 3;
const SKILL_SHARE = 0.4;
// a skill's line in the check: the start of its description, which names when to use it first
const WHEN_LENGTH = 160;

const sessionFolder = (input, agent) => (agent === "claude" && process.env.CLAUDE_PROJECT_DIR) || input.cwd;

// Claude Code's cwd follows every cd its commands make, so the world its session started in comes first; one started above its worlds has only cwd to go by
function workedPlace(input, agent) {
  const started = placeOf(sessionFolder(input, agent));
  return started.root ? started : placeOf(input.cwd);
}

function restartNote(place, agent) {
  const { command } = AGENTS[agent];
  if (place.root && !place.inRoot) return hookMessages.inWorldFolder(place, command);
  if (!place.root && place.below.length > 0) return hookMessages.aboveWorlds(place.below, command);
  return null;
}

export const kitVersion = () => JSON.parse(readFileSync(path.join(kitRoot, "package.json"), "utf8")).version;

// The page holding the installed kit, whose package.json pins it and carries the creator's skill hooks switch.
export function pageRoot(world) {
  return path.basename(path.dirname(kitRoot)) === "node_modules" ? path.dirname(path.dirname(kitRoot)) : path.join(world, "page");
}

async function sessionStart(input, agent) {
  const place = placeOf(sessionFolder(input, agent));
  const rules = readFileSync(path.join(kitRoot, WORLD_RULES_FILE), "utf8").replace(/\r\n/g, "\n");
  const coreRule = CORE_RULE.exec(rules)?.[1]?.replace(/\s+/g, " ").trim() ?? "";
  const version = kitVersion();
  const hooksOn = place.root ? skillHooksOn(pageRoot(place.root)) : true;
  const update = place.root ? await kitUpdateCheck(place.root, pageRoot(place.root), version) : null;
  const status = statusLine(version, kitStatus(place, version, { hooksOn, sessionAgent: AGENTS[agent].label }));
  const text = [
    hookMessages.showStatus(status),
    restartNote(place, agent),
    hookMessages.sessionStart(coreRule, place.kit === true),
    place.root && !switchOn(pageRoot(place.root), "askBeforeBake") ? hookMessages.bakeWithoutAsking() : null,
    update,
  ]
    .filter(Boolean)
    .join("\n\n");
  return addContext("SessionStart", text);
}

function matchingAsks(prompt, asks) {
  const askWords = asks.map(({ ask }) => new Set(wordsOf(ask)));
  const holding = (word) => askWords.filter((words) => words.has(word)).length;
  const rarity = (word) => Math.log((asks.length + 1) / (holding(word) + 1));
  const promptWords = new Set(wordsOf(prompt));
  return asks
    .map((row, index) => {
      const words = [...askWords[index]];
      const heldWords = words.filter((word) => promptWords.has(word));
      const total = words.reduce((sum, word) => sum + rarity(word), 0);
      const held = heldWords.reduce((sum, word) => sum + rarity(word), 0);
      const share = total === 0 ? 0 : held / total;
      const rare = heldWords.some((word) => holding(word) <= RARE_WORD_ASKS);
      return { ...row, share, matches: share >= ASK_SHARE || (rare && share >= ASK_SHARE_WITH_RARE_WORD) };
    })
    .filter((row) => row.matches)
    .sort((left, right) => right.share - left.share);
}

function matchingSkills(prompt, catalogue, asked) {
  const described = catalogue.skills.map(({ name, description }) => ({
    name,
    description: [description, ...catalogue.asks.filter((row) => row.skill === name).map((row) => row.ask)].join(" "),
  }));
  const ranked = skillsFor(prompt, described);
  const best = ranked[0]?.score ?? 0;
  const byDescription = ranked
    .filter((row) => row.score >= SKILL_SCORE && row.score >= best * SKILL_SHARE)
    .map((row) => row.name);
  return [...new Set([...asked.map((row) => row.skill), ...byDescription])].slice(0, MAX_SKILLS);
}

function skillFile(world, name) {
  const homes = world ? SKILL_HOMES.map((home) => path.join(world, home, name, "SKILL.md")) : [];
  return homes.find((file) => existsSync(file)) ?? path.join(kitRoot, "skills", name, "SKILL.md");
}

const shown = (from, file) => path.relative(from, file).split(path.sep).join("/");

function whenOf(description) {
  const when = description.replace(/^Use (?:when |before |at |first, when )?/, "");
  return when.length > WHEN_LENGTH ? `${when.slice(0, WHEN_LENGTH).replace(/\s+\S*$/, "")} ...` : when;
}

function userPromptSubmit(input, agent) {
  const catalogue = JSON.parse(readFileSync(path.join(kitRoot, CATALOGUE_FILE), "utf8"));
  const asked = matchingAsks(input.prompt, catalogue.asks);
  const skills = matchingSkills(input.prompt, catalogue, asked);
  const place = workedPlace(input, agent);
  const checked = skillCheckOn(place);
  if (skills.length === 0)
    return checked ? addContext("UserPromptSubmit", hookMessages.noSkillMatched(place.kit === true)) : null;
  const offers = [...new Map(asked.filter((row) => row.feature).map((row) => [row.feature, row])).values()].slice(
    0,
    MAX_FEATURES,
  );
  const described = new Map(catalogue.skills.map(({ name, description }) => [name, description]));
  const entries = skills.map((name) => ({
    name,
    file: shown(input.cwd, skillFile(place.root, name)),
    when: whenOf(described.get(name) ?? ""),
  }));
  const parts = [
    checked ? hookMessages.skillCheck(entries, place.kit === true) : hookMessages.skillsMatched(entries),
    ...(offers.length > 0
      ? [
          hookMessages.promptFeatures(
            offers.map((row) => ({ ...row, own: catalogue.appFirst[row.feature] })),
            place.kit === true,
          ),
        ]
      : []),
  ];
  return addContext("UserPromptSubmit", parts.join("\n\n"));
}

function parsed(text) {
  // a Windows shell can lead the piped event with a byte-order mark, which JSON.parse refuses
  const input = JSON.parse(text.replace(/^\uFEFF/, ""));
  if (typeof input !== "object" || input === null) throw new Error("the input is not a JSON object");
  if (typeof input.hook_event_name !== "string") throw new Error("the input names no hook_event_name");
  if (typeof input.cwd !== "string") throw new Error("the input names no cwd");
  if (input.hook_event_name === "UserPromptSubmit" && typeof input.prompt !== "string")
    throw new Error("a UserPromptSubmit input without its prompt");
  return input;
}

function guarded(input, agent, hook) {
  const world = workedPlace(input, agent).root;
  return world ? hook(input, world, (name) => switchOn(pageRoot(world), name)) : null;
}

const EVENTS = {
  SessionStart: sessionStart,
  UserPromptSubmit: userPromptSubmit,
  PreToolUse: (input, agent) => guarded(input, agent, preToolUse),
  Stop: (input, agent) => guarded(input, agent, stop),
};

// A hook that breaks says so in one line and adds nothing, so a broken kit never stops the agent it serves.
export async function runHook(agent, stdinText) {
  try {
    const input = parsed(stdinText);
    const answer = await EVENTS[input.hook_event_name]?.(input, AGENTS[agent] ? agent : "claude");
    return answer ? JSON.stringify(answer) : "";
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return JSON.stringify(warning(hookMessages.failedOpen(reason)));
  }
}

export const skillHooksOn = (page) => switchOn(page, "skillHooks");

const skillCheckOn = (place) => !place.root || switchOn(pageRoot(place.root), "skillCheck");
