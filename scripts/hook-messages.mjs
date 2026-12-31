// Every sentence the skill hooks and their wiring show an agent or a creator.
const PREFIX = "AltspaceVR-Kit";
const RULES_FILE = ".agents/altspacevr-kit/RULES.md";
const INDEX_FILE = ".agents/altspacevr-kit/SKILL-INDEX.md";
const KIT_RULES_FILES = "rules/WORLD.md and rules/SKILL-INDEX.md";
const OFF_SETTING = '"altspacevr-kit": { "skillHooks": false } in page/package.json';

const restartCommands = (world) => `cd "${world}" && claude (Claude Code) or cd "${world}" && codex (Codex)`;

const unityStep = (unity) =>
  unity ? `in the world's Packages/manifest.json, ${unity}, so the Unity tools move to the same release; ` : "";

const skillLines = (entries) => entries.map(({ name, file, when }) => `- ${name} (${file}): ${when}`).join("\n");

function releaseText(from, latest, notes, changelogPage) {
  if (!notes.shortened) return `Releases after ${from}, from the ${latest} CHANGELOG:\n\n${notes.whole}`;
  const unnamed =
    notes.missing.length > 0
      ? `\n\nBreaking changes in ${notes.missing.join(", ")} did not fit here: read them in the full CHANGELOG before you answer.`
      : "";
  const breaking = notes.breaking || (notes.missing.length > 0 ? "" : "None.");
  return (
    `Breaking changes after ${from}, whole:\n\n${breaking}${unnamed}\n\n` +
    `What's new after ${from}, shortened, not every entry; read the full ones at ${changelogPage} before summarizing:\n\n${notes.news}`
  );
}

export const hookMessages = {
  sessionStart: (coreRule, inKit) =>
    `${PREFIX}: ${coreRule} The world rules, the kit feature catalogue and the skill index are in ${inKit ? KIT_RULES_FILES : RULES_FILE}.`,

  inWorldFolder: (world, command) =>
    `${PREFIX}: this session started in ${world.from}, inside the world at ${world.root}, so the world's skills, rules ` +
    "and hooks may not have loaded. Before building anything, tell the creator to end this session and start a fresh " +
    `one in the world root: cd "${world.root}" && ${command}.`,

  aboveWorlds: (worlds, command) =>
    `${PREFIX}: this session started in a folder that holds ${worlds.length === 1 ? "the world" : "the worlds"} ` +
    `${worlds.join(", ")}, so no world's skills, rules or hooks loaded. Before building anything, tell the creator to ` +
    `end this session and start a fresh one in the world they mean: cd "<world>" && ${command}.`,

  skillCheck: (entries, inKit) =>
    `${PREFIX} skill check. Before any tool call, write one short line for each skill below: its name, yes or no, and ` +
    "why. Open every yes whole, with your skill tool or by reading its file, and follow it; a skill's method wins over a " +
    "brief or plan that says otherwise, unless the creator asked for that. Name the skills you used in your reply. A " +
    `skill not listed here still applies when its line in ${inKit ? "rules/SKILL-INDEX.md" : INDEX_FILE} fits.\n` +
    skillLines(entries),

  skillsMatched: (entries) =>
    `${PREFIX}: these skills may match this request; open the ones that fit before acting on it.\n` + skillLines(entries),

  noSkillMatched: (inKit) =>
    `${PREFIX} skill check: no skill matched this request's words. Before any tool call that changes the world, look ` +
    `through the skill list in ${inKit ? "rules/SKILL-INDEX.md" : RULES_FILE} and open every skill that fits.`,

  promptFeatures: (offers, inKit) =>
    `${PREFIX}: the app's own feature comes first, following the core rule in ${inKit ? "rules/WORLD.md" : RULES_FILE}. ` +
    "Offer the kit's feature where the world needs what it adds or the app has nothing for it, say what you are using and " +
    "how it works, and let the creator choose. Where neither is enough, build on it or around it in the world, and offer " +
    "a GitHub issue naming the missing capability and generic use case, with no personal or world-specific details." +
    `\n${offers
      .map(
        ({ feature, entry, skill, ask, own }) =>
          `- for "${ask}", skill ${skill}. ${own ? `The app: ${own.app}. The kit's \`${feature}\` (\`${entry}\`) adds ${own.adds}.` : `The SDK's docs name nothing in the app; the kit has \`${feature}\` (\`${entry}\`).`}`,
      )
      .join("\n")}`,

  wrongBaker: (expected, used) =>
    `${PREFIX} lighting guard: this world bakes with ${expected} (ProjectSettings/AltspaceVRKitLighting.json, or Bakery ` +
    `found in Assets/Bakery), so this ${used} bake was not run. Bake with ${expected} as light-a-world (Baking from code) ` +
    "says. Changing the world's baker is the creator's choice: Tools/AltspaceVR-Kit/Lighting.",

  compileFirst: () =>
    `${PREFIX} lighting guard: scripts or packages changed after Unity last compiled, and a compile or domain reload in ` +
    "the middle of a bake kills it, so this bake was not run. Let Unity refresh and finish compiling (the console shows " +
    "the reload; EditorApplication.isCompiling is false), then bake.",

  staleBake: (scene, changes) =>
    `${scene}: ${changes.length} baked object(s) or light(s) changed since the last bake (${changes.slice(0, 5).join("; ")}` +
    `${changes.length > 5 ? "; ..." : ""}); its lightmaps still show where things stood. Finish every move, then bake the ` +
    "whole scene once and check it (light-a-world, Checking a bake)",

  uncheckedScene: (scene) =>
    `${scene} was saved after its last check: run KitRuleReport.Report() (Tools/AltspaceVR-Kit/Check this scene against ` +
    "the kit's rules) and the console audit on it, and fix or explain what they find (test-in-play-mode, The kit's scene report)",

  buildRefused: (faults) =>
    `${PREFIX} build guard: this build was not run, because ${faults.join(". Also, ")}. Then build again; publish-a-world ` +
    'has the order. Each guard has its own off switch in page/package.json under "altspacevr-kit" (docs/page-package.md).',

  checkBeforeDone: (scenes, stale) =>
    `${PREFIX}: ${scenes.join(", ")} changed since the kit's checks last ran on ${scenes.length === 1 ? "it" : "them"}. ` +
    "Before ending this turn, run KitRuleReport.Report() and the console audit, then report what they found in plain " +
    `words, or say plainly which check you could not run and why.${stale.length > 0 ? ` The lighting is stale too: ${stale.join(". ")}; say so, and don't call the work done until it is baked.` : ""}`,

  kitUpdate: ({ from, latest, bump, unity, notes, changelogPage }) =>
    `${PREFIX}: a kit update is out. This world is on ${from}; the latest release is ${latest}. Early in this ` +
    "session, tell the creator in plain words for someone who doesn't code: there is a kit update, what's new across " +
    "every version between theirs and the latest (summarize the releases below, all of them), and whether anything is " +
    "Breaking, each breaking change named with its migration steps. Then offer to update and follow their answer. " +
    `The update is: in page/, ${bump}; ${unityStep(unity)}` +
    "then in page/, npx --no altspacevr-kit-skills; then the world's checks; then a fresh session so the new skills " +
    `and hooks load.\n\n${releaseText(from, latest, notes, changelogPage)}`,

  statusLine: (version, items) => `${PREFIX} ${version}: ${items.join("; ")}.`,

  bakeWithoutAsking: () =>
    `${PREFIX}: the creator lets agents bake without asking first (askBeforeBake is off); bake once per batch as the skills say, and the bake guards still apply.`,

  showStatus: (line) => `Show the creator this line at the start of your first reply, as it is: ${line}`,

  statusNoWorld: (place) =>
    place.kit
      ? 'the kit\'s own repository, no world here: follow "No world here" in AGENTS.md before anything else'
      : place.below.length > 0
        ? `session started outside the world folder: restart in ${place.below.join(" or ")}`
        : `no world here: ${place.from} is not a folder the kit has synced into; run npx --no altspacevr-kit-skills in the world's page/`,

  statusNotInstalled: (pinned, version) =>
    `page/package.json asks for kit ${pinned}, but ${version} is installed here: run npm install in page/, then npx --no altspacevr-kit-skills`,

  statusNotSynced: (home) => `skills not synced into ${home}: run npx --no altspacevr-kit-skills in page/`,

  statusSkew: (home, kit) =>
    `skills in ${home} came from kit ${kit}, not the installed one: run npx --no altspacevr-kit-skills in page/`,

  statusNotWired: () => "hooks not wired: run npx --no altspacevr-kit-skills in page/, then start a fresh session",

  statusOutsideRoot: (root) => `session started outside the world root: restart in ${root}`,

  statusSkills: (kit) => `skills synced from kit ${kit}`,

  statusUpdate: (latest) => `kit update available: v${latest}; ask the agent to update the kit`,

  statusHooks: (on, wired, sessionAgent) => {
    if (!on) return "hooks off (skillHooks: false in page/package.json)";
    if (wired.length === 0) return "hooks on but not wired";
    const active = sessionAgent ? `, active in this ${sessionAgent} session` : "";
    return `hooks wired for ${wired.join(" and ")}${active}`;
  },

  statusFolderOk: () => "working folder is the world root",

  failedOpen: (reason) =>
    `${PREFIX} skill hook could not read this event (${reason}), so it added nothing and the session goes on. ` +
    "Run npx --no altspacevr-kit-skills in page/ to rewire it; if it keeps failing, report it with the event that broke it.",

  unreadableSettings: (file, error) =>
    `${file} is not valid JSON (${error}), so the kit could not add its skill hooks there and wrote nothing to it. ` +
    "Fix the JSON there (a trailing comma or a missing quote is the usual cause), then run npx --no altspacevr-kit-skills again.",

  linkedSettings: (files) =>
    `${files.join(" and ")} ${files.length === 1 ? "resolves" : "resolve"} through a link or junction to a place outside ` +
    "the world, so the kit wrote no skill hooks to any agent's settings. Make each a plain folder and file inside the " +
    "world, then run npx --no altspacevr-kit-skills again.",

  wired: (files) =>
    `Skill hooks wired into ${files.join(" and ")}: each session starts with the kit's rules, and each request gets the ` +
    "skills and kit features that match it. Codex runs a project's hooks only once the project is trusted and the hooks " +
    `are reviewed in /hooks. To turn them off, set ${OFF_SETTING} and sync again.`,

  unwired: (files) =>
    files.length > 0
      ? `Skill hooks are off (${OFF_SETTING}), so the kit's wiring was removed from ${files.join(" and ")}.`
      : `Skill hooks are off (${OFF_SETTING}); there was no wiring to remove.`,

  restart: (world) =>
    "Agents read skills, rules and hooks when a session starts in the world folder, so a session already running, or " +
    `one started in a parent folder, works without them. Start a fresh session in the world root: ${restartCommands(world)}.`,
};
