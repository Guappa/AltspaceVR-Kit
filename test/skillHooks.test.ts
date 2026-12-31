import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { fakeFetch } from "./support/fakeFetch.ts";

const kitRoot = path.resolve(import.meta.dirname, "..");
const script = path.join(kitRoot, "scripts", "sync-skills.mjs");
const kitVersion: string = JSON.parse(fs.readFileSync(path.join(kitRoot, "package.json"), "utf8")).version;
const made: string[] = [];

type Agent = "claude" | "codex";

function tempFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "kit-hooks-"));
  made.push(folder);
  return folder;
}

function put(root: string, name: string, text: string): void {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), text);
}

// a world the kit has synced its rules into, which is all the hooks look for
function bareWorld(parent = tempFolder()): string {
  const root = path.join(parent, "world");
  put(root, ".agents/altspacevr-kit/RULES.md", "rules\n");
  return root;
}

function syncedWorld(): string {
  const root = bareWorld();
  const synced = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
  assert.equal(synced.status, 0, synced.stderr);
  return root;
}

// each agent's own input shape, as its hooks docs give it
function hookInput(agent: Agent, event: string, cwd: string, extra: Record<string, unknown> = {}): string {
  const common = { session_id: "session-1", transcript_path: path.join(cwd, "t.jsonl"), cwd, hook_event_name: event };
  const own = agent === "claude" ? { permission_mode: "default" } : { model: "a-model", turn_id: "turn-1" };
  return JSON.stringify({ ...common, ...own, ...extra });
}

// Claude Code names the folder a session started in, so one running these tests must not leak its own
function hook(
  agent: Agent,
  input: string,
  preload: string[] = [],
  startedIn?: string,
): { status: number | null; stdout: string } {
  const home = tempFolder();
  const env = { ...process.env, CLAUDE_PROJECT_DIR: startedIn, HOME: home, USERPROFILE: home };
  const run = spawnSync(process.execPath, [...preload, script, "hook", agent], { input, env, encoding: "utf8" });
  return { status: run.status, stdout: run.stdout };
}

function context(agent: Agent, input: string, preload: string[] = []): string {
  const { status, stdout } = hook(agent, input, preload);
  assert.equal(status, 0);
  return stdout === "" ? "" : JSON.parse(stdout).hookSpecificOutput.additionalContext;
}

function status(root: string): { status: number | null; stdout: string } {
  return spawnSync(process.execPath, [script, "status", "--to", root], { encoding: "utf8" });
}

afterEach(() => {
  for (const folder of made.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

const ASKS: { prompt: string; feature: string | null; skill: string }[] = [
  {
    prompt: "a season and weather changer other systems subscribe to",
    feature: "wireEnvironment",
    skill: "switch-the-world-look",
  },
  {
    prompt: "season or weather changed events with current state for late joiners",
    feature: "wireEnvironment",
    skill: "switch-the-world-look",
  },
  { prompt: "a music player with a shuffled playlist and crossfades", feature: "musicPlayer", skill: "make-sounds" },
  { prompt: "mute named sound groups for everyone", feature: "wireSoundGroups", skill: "make-sounds" },
  { prompt: "sound cues with minimum gaps and cooldowns", feature: "cueScheduler", skill: "make-sounds" },
  { prompt: "sound variation with a shuffle bag", feature: "shuffleBag", skill: "make-sounds" },
  { prompt: "ambience placed around areas or objects", feature: "wireAmbience", skill: "make-sounds" },
  { prompt: "place ambience emitters along a path", feature: "pointsAlongPath", skill: "make-sounds" },
  {
    prompt: "grabbables assigned to one player with release and respawn",
    feature: "wireAssignedGrabbable",
    skill: "make-grabbables-and-seats",
  },
  {
    prompt: "summon a panel in front that follows you and can be pinned",
    feature: "wireFollowingPanel",
    skill: "write-the-page-script",
  },
  { prompt: "accessible page sliders", feature: "pageSlider", skill: "write-the-page-script" },
  {
    prompt: "playback transport controls with play pause next previous",
    feature: "pageTransport",
    skill: "write-the-page-script",
  },
  { prompt: "buffer trigger-zone reports until the page listens", feature: "zoneReports", skill: "write-the-page-script" },
  { prompt: "cancellable multiplayer session readiness", feature: "waitForLocalSession", skill: "share-state-and-sessions" },
  { prompt: "reject stale session records", feature: "sessionPresent", skill: "share-state-and-sessions" },
  { prompt: "release status display with update notices", feature: "releaseStatusDisplay", skill: "publish-a-world" },
  { prompt: "players fall forever", feature: null, skill: "publish-a-world" },
  { prompt: "the world loads empty", feature: null, skill: "publish-a-world" },
  { prompt: "the scene doesn't load", feature: null, skill: "publish-a-world" },
  { prompt: "load and unload a room on demand", feature: null, skill: "build-a-large-world" },
  { prompt: "swap areas without reloading the world", feature: null, skill: "build-a-large-world" },
  { prompt: "players fall through the floor", feature: null, skill: "keep-players-in-bounds" },
  { prompt: "switch off areas players aren't in", feature: "wireAreaScenery", skill: "make-scene-transitions" },
  { prompt: "the asset snippet says loaded but the landing has no floor", feature: null, skill: "build-a-large-world" },
  { prompt: "near-black vertex colours turn white", feature: null, skill: "find-visual-glitches" },
  { prompt: "one-shot effects are missing when I swap items", feature: null, skill: "test-multiplayer-locally" },
  { prompt: "an observer sees the same action twice", feature: null, skill: "test-multiplayer-locally" },
  { prompt: "a player joins a full match", feature: null, skill: "test-multiplayer-locally" },
  { prompt: "a waiting player cannot join when a slot opens", feature: null, skill: "test-multiplayer-locally" },
  { prompt: "a round stalls with only spectators left", feature: "wireRounds", skill: "run-game-rounds" },
  { prompt: "my save is refused before the first award", feature: null, skill: "share-state-and-sessions" },
  { prompt: "the catalogue loads but playback stays disconnected", feature: null, skill: "test-in-the-app" },
  { prompt: "I want players to ride a horse", feature: "wireMounts", skill: "make-grabbables-and-seats" },
  { prompt: "make an admin-only menu", feature: "wireVisibility", skill: "share-state-and-sessions" },
  { prompt: "add a shop", feature: "offerCard", skill: "write-the-page-script" },
  { prompt: "add shared state", feature: "packRecord", skill: "write-the-page-script" },
  { prompt: "give the owner an admin panel", feature: "wireVisibility", skill: "share-state-and-sessions" },
  { prompt: "remember what the player chose", feature: "savedChoices", skill: "write-the-page-script" },
  { prompt: "the same daily challenge for everyone", feature: "dailySeed", skill: "write-the-page-script" },
  { prompt: "save the players' progress", feature: "scoreServer", skill: "share-state-and-sessions" },
  { prompt: "add a leaderboard", feature: "scoreServer", skill: "share-state-and-sessions" },
  { prompt: "a timed event everyone sees at once", feature: "runSharedEvent", skill: "write-the-page-script" },
  { prompt: "let them steer with a steering wheel", feature: "wireSteeringWheels", skill: "make-grabbables-and-seats" },
  { prompt: "add a door to the kitchen", feature: null, skill: "make-doors-and-lifts" },
  { prompt: "other riders lag behind on my moving platform", feature: null, skill: "make-doors-and-lifts" },
  { prompt: "show big numbers like a billion coins", feature: "formatBigNumber", skill: "write-the-page-script" },
  { prompt: "make the floor icy so players slide", feature: null, skill: "configure-world-settings" },
  { prompt: "add seats players can sit on", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "can I force a custom pose, overriding a player preset pose", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "a wall that stops thrown objects but lets players walk through", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "a landing page when someone opens the world link in a browser", feature: null, skill: "make-a-landing-page" },
  { prompt: "an equaliser that moves to the music", feature: null, skill: "make-sounds" },
  { prompt: "a page file 404s once the world is published", feature: null, skill: "start-a-world" },
  { prompt: "an inventory item that makes a sound when pressed", feature: null, skill: "build-inventory-objects" },
  { prompt: "particles when my inventory item hits something", feature: null, skill: "build-inventory-objects" },
  { prompt: "the page can't change an object attached to a player", feature: null, skill: "write-the-page-script" },
  { prompt: "players lose progress after a balance change", feature: null, skill: "share-state-and-sessions" },
  { prompt: "the leaderboard views show different numbers", feature: null, skill: "share-state-and-sessions" },
  { prompt: "my generator overwrote my change", feature: null, skill: "generate-geometry" },
  { prompt: "the generator undid my edit", feature: null, skill: "generate-geometry" },
  { prompt: "stop the generator replacing hand edits", feature: null, skill: "generate-geometry" },
  { prompt: "patchy shading after taking an object out of the bake", feature: null, skill: "light-a-world" },
  { prompt: "a mount rises every step", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "hidden mount Animators spam warnings", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "vehicles slide on low-grip surfaces", feature: null, skill: "make-grabbables-and-seats" },
  { prompt: "an editor check changes model imports", feature: null, skill: "drive-unity-with-mcp" },
  { prompt: "GetComponent returns null but AddComponent never runs", feature: null, skill: "drive-unity-with-mcp" },
  { prompt: "players hear different random sounds for the same event", feature: null, skill: "make-sounds" },
  { prompt: "a nameplate that resizes to its text", feature: null, skill: "write-the-page-script" },
  { prompt: "a one-click Play-mode playground to tune movement feel", feature: null, skill: "test-in-play-mode" },
  { prompt: "too many batches", feature: null, skill: "optimize-meshes-and-materials" },
  { prompt: "SetPass calls are high", feature: null, skill: "optimize-meshes-and-materials" },
  { prompt: "How does this shadow make sense?", feature: null, skill: "light-a-world" },
  { prompt: "Fix the door shadows", feature: null, skill: "light-a-world" },
  { prompt: "Looking better, wrap it up so I can upload and playtest", feature: null, skill: "publish-a-world" },
];

describe("the prompt hook puts the app's own feature before the kit's", () => {
  for (const agent of ["claude", "codex"] as const) {
    for (const { prompt, feature, skill } of ASKS) {
      it(`${agent}: "${prompt}" names ${feature ?? "no feature"} and ${skill}`, () => {
        const root = bareWorld();
        const text = context(agent, hookInput(agent, "UserPromptSubmit", root, { prompt }));
        assert.ok(text.includes(`skills/${skill}/SKILL.md`) || text.includes(`--- ${skill} `), text);
        if (feature) {
          assert.ok(text.includes(`\`${feature}\``), text);
          assert.match(text, /the app's own feature comes first/);
          assert.match(
            text,
            /The app: .+ The kit's `\w+` \(`[\w/-]+`\) adds |The SDK's docs name nothing in the app; the kit has/,
          );
          assert.match(text, /build on it or around it/);
          assert.match(text, /offer a GitHub issue naming the missing capability and generic use case/);
          assert.match(text, /no personal or world-specific details/);
          assert.match(text, /let the creator choose/);
        } else assert.doesNotMatch(text, /solution in the kit/);
      });
    }
  }

  it("asks for a yes or no on each matching skill instead of pasting skill bodies", () => {
    const text = context("claude", hookInput("claude", "UserPromptSubmit", bareWorld(), { prompt: "Fix the door shadows" }));
    assert.match(text, /yes or no/);
    assert.match(text, /a skill's method wins over a brief or plan that says otherwise/);
    assert.doesNotMatch(text, /^## /m);
    assert.ok(text.length < 2_500, `${text.length} characters`);
  });

  it("lists the matching skills without the yes/no check when the creator switched it off", () => {
    const root = bareWorld();
    put(root, "page/package.json", JSON.stringify({ "altspacevr-kit": { skillCheck: false } }));
    const text = context("claude", hookInput("claude", "UserPromptSubmit", root, { prompt: "Fix the door shadows" }));
    assert.match(text, /light-a-world/);
    assert.doesNotMatch(text, /yes or no/);
    assert.equal(context("claude", hookInput("claude", "UserPromptSubmit", root, { prompt: "commit this" })), "");
  });

  it("still asks for the skill list when no skill's words match", () => {
    const text = context("claude", hookInput("claude", "UserPromptSubmit", bareWorld(), { prompt: "commit this" }));
    assert.match(text, /no skill matched this request's words/);
    assert.ok(text.length < 400, `${text.length} characters`);
  });

  it("keeps the added context under the agents' cut-off", () => {
    const text = context(
      "codex",
      hookInput("codex", "UserPromptSubmit", bareWorld(), { prompt: "a horse with a steering wheel" }),
    );
    assert.ok(text.length < 10_000, `${text.length} characters`);
  });

  it("reads an event a Windows shell leads with a byte-order mark", () => {
    const input = `\uFEFF${hookInput("codex", "UserPromptSubmit", bareWorld(), { prompt: "a horse players can ride" })}`;
    assert.match(context("codex", input), /wireMounts/);
  });

  it("passes events it doesn't handle and fails open on input it can't read, in one line", () => {
    const root = bareWorld();
    assert.deepEqual(hook("claude", hookInput("claude", "PreToolUse", root, { tool_name: "Write" })), { status: 0, stdout: "" });
    for (const input of ["not json", "{}", JSON.stringify({ hook_event_name: "UserPromptSubmit", cwd: root })]) {
      const { status: code, stdout } = hook("codex", input);
      assert.equal(code, 0);
      const { systemMessage } = JSON.parse(stdout);
      assert.match(systemMessage, /could not read this event/);
      assert.doesNotMatch(systemMessage, /\n/);
    }
  });
});

describe("the session start line", () => {
  it("reports everything in order for a session at the synced world's root", () => {
    const root = syncedWorld();
    const text = context("claude", hookInput("claude", "SessionStart", root, { source: "startup" }));
    assert.match(text, new RegExp(`AltspaceVR-Kit ${kitVersion}: skills synced from kit ${kitVersion}`));
    assert.match(
      text,
      /hooks wired for Claude Code and Codex, active in this Claude Code session; working folder is the world root;/,
    );
    assert.match(text, /Before any task, open every skill/);
    assert.match(text, /Editor.log|Console audit unavailable/);
    assert.doesNotMatch(text, /restart/);
    assert.doesNotMatch(text, /bake without asking/, "agents ask before a bake by default");
  });

  it("tells the agent it may bake without asking when the world turns askBeforeBake off", () => {
    const root = syncedWorld();
    put(root, "page/package.json", JSON.stringify({ "altspacevr-kit": { askBeforeBake: false } }));
    for (const agent of ["claude", "codex"] as const) {
      const text = context(agent, hookInput(agent, "SessionStart", root, { source: "startup" }));
      assert.match(text, /bake without asking first \(askBeforeBake is off\).*the bake guards still apply/);
    }
  });

  it("tells a session in the folder above a world to restart in it", () => {
    const parent = tempFolder();
    const root = bareWorld(parent);
    const text = context("codex", hookInput("codex", "SessionStart", parent, { source: "startup" }));
    assert.ok(text.includes(`session started outside the world folder: restart in ${root}`), text);
    assert.match(text, /cd "<world>" && codex/);
  });

  it("tells a session in a world's subfolder to restart at the world root", () => {
    const root = syncedWorld();
    const page = path.join(root, "page");
    fs.mkdirSync(page, { recursive: true });
    const text = context("claude", hookInput("claude", "SessionStart", page, { source: "startup" }));
    assert.ok(text.includes(`session started outside the world root: restart in ${root}`), text);
    assert.ok(text.includes(`cd "${root}" && claude`), text);
  });
});

describe("the status command", () => {
  it("names the kit, the skills' version and both agents' wiring in a synced world", () => {
    const result = status(syncedWorld());
    assert.equal(result.status, 0);
    assert.ok(
      result.stdout.startsWith(
        `AltspaceVR-Kit ${kitVersion}: skills synced from kit ${kitVersion}; hooks wired for Claude Code and Codex; `,
      ),
    );
    assert.match(result.stdout, /Editor.log|Console audit unavailable/);
  });

  it("names each missing piece with its fix", () => {
    const unsynced = status(bareWorld());
    assert.equal(unsynced.status, 1);
    assert.match(unsynced.stdout, /skills not synced into \.agents\/skills: run npx --no altspacevr-kit-skills in page\//);
    assert.match(unsynced.stdout, /hooks not wired: run npx --no altspacevr-kit-skills in page\/, then start a fresh session/);

    const stale = syncedWorld();
    put(stale, ".claude/skills/.altspacevr-kit-skills.json", JSON.stringify({ kit: "0.0.1", skills: [] }));
    assert.match(status(stale).stdout, /skills in \.claude\/skills came from kit 0\.0\.1, not the installed one/);
  });
});

describe("wiring the hooks into a world", () => {
  it("merges into the world's own settings, replaces only its own on a resync, and leaves when switched off", () => {
    const root = bareWorld();
    const own = {
      permissions: { allow: ["Bash(ls)"] },
      hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo own" }] }] },
    };
    put(root, ".claude/settings.json", JSON.stringify(own));
    for (let run = 0; run < 2; run++) assert.equal(spawnSync(process.execPath, [script, "--to", root]).status, 0);
    const claude = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
    assert.deepEqual(claude.permissions, own.permissions);
    assert.equal(claude.hooks.SessionStart.length, 2);
    assert.deepEqual(claude.hooks.SessionStart[0], own.hooks.SessionStart[0]);
    assert.deepEqual(claude.hooks.SessionStart[1].hooks[0].args.slice(1), ["hook", "claude"]);
    assert.equal(claude.hooks.UserPromptSubmit.length, 1);
    assert.equal(claude.hooks.PreToolUse[0].matcher, "Bash|PowerShell|mcp__.*");
    assert.equal(claude.hooks.Stop.length, 1);
    assert.equal(claude.skillListingBudgetFraction, 0.03);
    const codex = JSON.parse(fs.readFileSync(path.join(root, ".codex/hooks.json"), "utf8"));
    assert.match(codex.hooks.UserPromptSubmit[0].hooks[0].command, /^node ".+\/scripts\/sync-skills\.mjs" hook codex$/);

    put(root, "page/package.json", JSON.stringify({ "altspacevr-kit": { skillHooks: false } }));
    const off = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.match(off.stdout, /Skill hooks are off/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8")), own);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, ".codex/hooks.json"), "utf8")).hooks, undefined);
  });

  it("leaves a world's own hook running a script of the same name alone", () => {
    const root = bareWorld();
    const claudeOwn = { hooks: { SessionStart: [{ hooks: [{ type: "command", command: "node tools/sync-skills.mjs" }] }] } };
    const codexOwn = {
      hooks: {
        SessionStart: [
          { hooks: [{ type: "command", command: 'node "$(git rev-parse --show-toplevel)/tools/sync-skills.mjs" hook codex' }] },
        ],
      },
    };
    put(root, ".claude/settings.json", JSON.stringify(claudeOwn));
    put(root, ".codex/hooks.json", JSON.stringify(codexOwn));
    assert.equal(spawnSync(process.execPath, [script, "--to", root]).status, 0);
    const claude = JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8"));
    assert.deepEqual(claude.hooks.SessionStart[0], claudeOwn.hooks.SessionStart[0]);
    assert.equal(claude.hooks.SessionStart.length, 2);

    put(root, "page/package.json", JSON.stringify({ "altspacevr-kit": { skillHooks: false } }));
    assert.equal(spawnSync(process.execPath, [script, "--to", root]).status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, ".claude/settings.json"), "utf8")), claudeOwn);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, ".codex/hooks.json"), "utf8")), codexOwn);
  });

  it("writes nothing to a settings file it can't read and says how to fix it", () => {
    const root = bareWorld();
    put(root, ".codex/hooks.json", "{ broken");
    const result = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /hooks\.json is not valid JSON/);
    assert.equal(fs.readFileSync(path.join(root, ".codex/hooks.json"), "utf8"), "{ broken");
  });

  it("refuses an agent settings folder linked outside the world and writes no settings anywhere", () => {
    const root = bareWorld();
    const outside = tempFolder();
    put(outside, "hooks.json", "{}\n");
    fs.symlinkSync(outside, path.join(root, ".codex"), "junction");
    const result = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\.codex.+outside the world/);
    assert.equal(fs.readFileSync(path.join(outside, "hooks.json"), "utf8"), "{}\n");
    assert.ok(!fs.existsSync(path.join(root, ".claude/settings.json")));
  });

  it("prints how to start a fresh session in the world root after a sync", () => {
    const root = bareWorld();
    const result = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.ok(
      result.stdout.includes(`cd "${root.split(path.sep).join("/")}" && claude`) ||
        result.stdout.includes(`cd "${root}" && claude`),
    );
    assert.match(result.stdout, /&& codex/);
  });
});

describe("the wired hook finds the kit wherever the world sits", () => {
  const GIT_TOP = "$(git rev-parse --show-toplevel)";

  function gitRepo(folder: string): void {
    assert.equal(spawnSync("git", ["init", "-q", folder]).status, 0);
  }

  function gitTop(cwd: string): string {
    const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" });
    return top.status === 0 ? top.stdout.trim() : "";
  }

  function wiredHandler(root: string, agent: Agent) {
    const file = agent === "claude" ? ".claude/settings.json" : ".codex/hooks.json";
    return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")).hooks.UserPromptSubmit[0].hooks[0];
  }

  // the script path as each agent expands it: Claude Code from its project folder, Codex through the shell in a session's folder
  function calledScript(root: string, agent: Agent, cwd: string): string {
    const handler = wiredHandler(root, agent);
    if (agent === "claude") return handler.args[0].replace(/^\$\{CLAUDE_PROJECT_DIR\}/, () => root);
    const target = /^node "(.+)" hook codex$/.exec(handler.command)?.[1] ?? "";
    return target.replace(GIT_TOP, () => gitTop(cwd));
  }

  function assertHookRuns(root: string): void {
    const page = path.join(root, "page");
    fs.mkdirSync(page, { recursive: true });
    for (const agent of ["claude", "codex"] as const) {
      const run = spawnSync(process.execPath, [calledScript(root, agent, page), "hook", agent], {
        input: hookInput(agent, "UserPromptSubmit", root, { prompt: "add a door" }),
        encoding: "utf8",
      });
      assert.equal(run.status, 0, `${agent}: ${run.stderr}`);
      assert.match(run.stdout, /make-doors-and-lifts/);
    }
    assert.match(status(root).stdout, /hooks wired for Claude Code and Codex/);
  }

  function sync(root: string): void {
    const synced = spawnSync(process.execPath, [script, "--to", root], { encoding: "utf8" });
    assert.equal(synced.status, 0, synced.stderr);
  }

  it("at the root of a git repo, anchored at the repo so a clone elsewhere works", () => {
    const root = bareWorld();
    gitRepo(root);
    sync(root);
    assert.ok(wiredHandler(root, "codex").command.startsWith(`node "${GIT_TOP}/`));
    assertHookRuns(root);
  });

  it("in a subfolder of a larger git repo", () => {
    const repo = tempFolder();
    gitRepo(repo);
    const root = bareWorld(path.join(repo, "worlds"));
    sync(root);
    assert.ok(wiredHandler(root, "codex").command.startsWith(`node "${GIT_TOP}/`));
    assertHookRuns(root);
  });

  it("outside any git repo", () => {
    const root = bareWorld();
    sync(root);
    assert.ok(!wiredHandler(root, "codex").command.includes(GIT_TOP));
    assertHookRuns(root);
  });

  it("is not reported wired when its script path does not resolve", () => {
    const root = bareWorld();
    sync(root);
    const relative = path.relative(root, script).split(path.sep).join("/");
    const unanchored = { type: "command", command: `node "${GIT_TOP}/${relative}" hook codex` };
    const events = { SessionStart: [{ hooks: [unanchored] }], UserPromptSubmit: [{ hooks: [unanchored] }] };
    put(root, ".codex/hooks.json", JSON.stringify({ hooks: events }));
    assert.match(status(root).stdout, /hooks wired for Claude Code;/);
  });
});

describe("the kit update check at session start", () => {
  const [major, minor] = kitVersion.split(".").map(Number);
  const later = [1, 2, 3].map((step) => `${major}.${minor! + step}.0`);
  const api = "https://api.github.com/repos/example/AltspaceVR-Kit/tags?per_page=100";
  const raw = (version: string): string => `https://raw.githubusercontent.com/example/AltspaceVR-Kit/v${version}/CHANGELOG.md`;
  const changelog = [
    "# Changelog",
    "",
    "## [Unreleased]",
    "",
    `## [${later[2]}] - 2027-01-03`,
    "",
    "### Added",
    "",
    "- Third release adds fireworks.",
    "",
    `## [${later[1]}] - 2027-01-02`,
    "",
    "### Changed",
    "",
    "- **Breaking:** `wireThing` takes `bodies`.",
    "  To migrate: pass the bodies.",
    "",
    `## [${later[0]}] - 2027-01-01`,
    "",
    "### Fixed",
    "",
    "- First release fixes the stairs.",
    "",
    `## [${kitVersion}] - 2026-12-14`,
    "",
    "- The installed release.",
  ].join("\n");

  function pinnedWorld(): string {
    const root = bareWorld();
    put(
      root,
      "page/package.json",
      JSON.stringify({ dependencies: { "altspacevr-kit": `git+https://github.com/example/AltspaceVR-Kit.git#v${kitVersion}` } }),
    );
    return root;
  }

  const start = (root: string, preload: string[]): string =>
    context("claude", hookInput("claude", "SessionStart", root, { source: "startup" }), preload);

  it("reports every skipped release with its breaking change and migration, then waits a day", () => {
    const root = pinnedWorld();
    const tags = [kitVersion, ...later].map((version) => ({ name: `v${version}` }));
    const preload = fakeFetch(tempFolder(), { [api]: { body: JSON.stringify(tags) }, [raw(later[2]!)]: { body: changelog } });
    const text = start(root, preload);
    assert.match(text, /a kit update is out/);
    for (const version of later) assert.ok(text.includes(`## [${version}]`), version);
    assert.ok(!text.includes(`## [${kitVersion}]`));
    assert.match(text, /\*\*Breaking:\*\* `wireThing` takes `bodies`\.\n {2}To migrate: pass the bodies\./);
    assert.ok(text.includes(`npm install git+https://github.com/example/AltspaceVR-Kit.git#v${later[2]}`));
    const nextStart = start(root, preload);
    assert.doesNotMatch(nextStart, /a kit update is out/);
    assert.ok(nextStart.includes(`kit update available: v${later[2]}`), "the status line keeps naming the release");

    const cache = path.join(root, ".agents/altspacevr-kit/update-check.json");
    fs.writeFileSync(cache, JSON.stringify({ checkedAt: Date.now() - 25 * 60 * 60 * 1000 }));
    assert.match(start(root, preload), /a kit update is out/);
  });

  it("moves the Unity package to the same release when the world has it", () => {
    const tags = [kitVersion, later[0]].map((version) => ({ name: `v${version}` }));
    const responses = { [api]: { body: JSON.stringify(tags) }, [raw(later[0]!)]: { body: changelog } };
    const unityGit = "https://github.com/example/AltspaceVR-Kit.git?path=/unity";
    const root = pinnedWorld();
    put(
      root,
      "Packages/manifest.json",
      JSON.stringify({ dependencies: { "com.altspacevr-kit.creator-tools": `${unityGit}#v${kitVersion}` } }),
    );
    const text = start(root, fakeFetch(tempFolder(), responses));
    assert.ok(text.includes(`"com.altspacevr-kit.creator-tools": "${unityGit}#v${later[0]}"`), text);
    assert.doesNotMatch(start(pinnedWorld(), fakeFetch(tempFolder(), responses)), /manifest\.json/);
  });

  it("says nothing when the world has the latest release or the check can't reach GitHub", () => {
    const current = fakeFetch(tempFolder(), { [api]: { body: JSON.stringify([{ name: `v${kitVersion}` }]) } });
    assert.doesNotMatch(start(pinnedWorld(), current), /kit update/);
    const offline = fakeFetch(tempFolder(), {});
    const root = pinnedWorld();
    assert.doesNotMatch(start(root, offline), /kit update/);
    assert.ok(fs.existsSync(path.join(root, ".agents/altspacevr-kit/update-check.json")));
  });

  describe("when the range is long", () => {
    // Claude Code replaces hook text past this with a preview that leaves the update out
    const HOOK_TEXT_LIMIT = 10_000;
    const filler = (count: number, line: string): string =>
      [...Array(count).keys()].map((index) => `  ${line} ${index} that only the full changelog keeps.`).join("\n");
    const startWith = (log: string): string => {
      const tags = [kitVersion, ...later].map((version) => ({ name: `v${version}` }));
      return start(
        pinnedWorld(),
        fakeFetch(tempFolder(), { [api]: { body: JSON.stringify(tags) }, [raw(later[2]!)]: { body: log } }),
      );
    };
    const longRelease = `## [${later[1]}]\n\n- **A long feature:** with its summary.\n${filler(200, "detail line")}`;

    it("hands over breaking entries whole and a line of each release, within what an agent is shown", () => {
      const underHeading = "### Breaking\n\n- The keys moved.\n  Migration: move your own keys.\n\n### Fixed";
      const text = startWith(changelog.replace(`## [${later[1]}]`, longRelease).replace("### Fixed", underHeading));
      assert.ok(text.length < HOOK_TEXT_LIMIT, String(text.length));
      assert.match(text, /To migrate: pass the bodies\./);
      assert.match(text, /- The keys moved\.\n {2}Migration: move your own keys\./);
      assert.match(text, /- \*\*A long feature:\*\* with its summary\./);
      assert.match(text, /- Third release adds fireworks\./);
      assert.match(text, /- First release fixes the stairs\./);
      assert.doesNotMatch(text, /detail line 5 /);
      assert.match(text, /read the full ones at https:\/\/github\.com\/example\/AltspaceVR-Kit\/blob\/v/);
    });

    it("names the releases whose breaking entries don't fit", () => {
      const text = startWith(changelog.replace("  To migrate: pass the bodies.", filler(200, "migration step")));
      assert.ok(text.length < HOOK_TEXT_LIMIT, String(text.length));
      assert.ok(text.includes(`Breaking changes in ${later[1]} did not fit here`), text);
      assert.doesNotMatch(text, /None\./);
    });

    it("says so when nothing is breaking", () => {
      const calm = changelog.replace(`## [${later[1]}]`, longRelease).replace("- **Breaking:** `wireThing`", "- `wireThing`");
      assert.match(startWith(calm), /Breaking changes after [\d.]+, whole:\n\nNone\./);
    });
  });

  it("asks for an install when the page pins a later kit than the installed one, and counts updates from the pin", () => {
    const root = pinnedWorld();
    put(
      root,
      "page/package.json",
      JSON.stringify({ dependencies: { "altspacevr-kit": `github:example/AltspaceVR-Kit#v${later[1]}` } }),
    );
    const tags = [kitVersion, ...later].map((version) => ({ name: `v${version}` }));
    const preload = fakeFetch(tempFolder(), { [api]: { body: JSON.stringify(tags) }, [raw(later[2]!)]: { body: changelog } });
    const text = start(root, preload);
    assert.ok(text.includes(`asks for kit ${later[1]}, but ${kitVersion} is installed here: run npm install in page/`), text);
    assert.ok(text.includes(`## [${later[2]}]`));
    assert.ok(!text.includes(`## [${later[1]}]`));
    assert.doesNotMatch(start(pinnedWorld(), preload), /is installed here/);
  });

  it("never writes its cache through a link out of the world", () => {
    const root = pinnedWorld();
    const outside = tempFolder();
    fs.writeFileSync(path.join(outside, "update-check.json"), "kept");
    const kitFolder = path.join(root, ".agents/altspacevr-kit");
    fs.rmSync(kitFolder, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(kitFolder), { recursive: true });
    // a junction needs no admin rights on Windows, where a file link does
    fs.symlinkSync(outside, kitFolder, "junction");
    start(root, fakeFetch(tempFolder(), {}));
    assert.equal(fs.readFileSync(path.join(outside, "update-check.json"), "utf8"), "kept");
  });

  it("still opens with the status line when the update check can't write its cache", () => {
    const root = pinnedWorld();
    fs.mkdirSync(path.join(root, ".agents/altspacevr-kit/update-check.json"), { recursive: true });
    assert.match(start(root, fakeFetch(tempFolder(), {})), new RegExp(`${kitVersion.replaceAll(".", "\\.")}:`));
  });
});

const STATUS = "Library/AltspaceVRKit/guard-status.json";
const SETUP = "ProjectSettings/AltspaceVRKitLighting.json";
const SCENE = "Assets/Scenes/World.unity";

function guardedWorld(files: Record<string, unknown> = {}): string {
  const root = bareWorld();
  put(root, SCENE, "scene\n");
  for (const [name, content] of Object.entries(files)) put(root, name, JSON.stringify(content));
  return root;
}

function toolCall(agent: Agent, root: string, tool: string, input: Record<string, string>): string {
  const { status: code, stdout } = hook(agent, hookInput(agent, "PreToolUse", root, { tool_name: tool, tool_input: input }));
  assert.equal(code, 0);
  return stdout === "" ? "" : JSON.parse(stdout).hookSpecificOutput.permissionDecisionReason;
}

function stopHook(root: string, extra: Record<string, unknown> = {}): { decision?: string; reason?: string } {
  const { stdout } = hook("claude", hookInput("claude", "Stop", root, extra));
  return stdout === "" ? {} : JSON.parse(stdout);
}

describe("the guard hooks", () => {
  const unityBake = { code: "UnityEditor.Lightmapping.BakeAsync();" };
  const bakeryBake = { code: "EditorWindow.GetWindow<ftRenderLightmap>().RenderButton(false);" };

  for (const agent of ["claude", "codex"] as const) {
    it(`${agent}: refuses Unity's baker in a world that bakes with Bakery, and lets Bakery bake`, () => {
      const root = guardedWorld({ [SETUP]: { baker: "bakery" } });
      assert.match(toolCall(agent, root, "mcp__unityMCP__execute_code", unityBake), /bakes with Bakery/);
      assert.equal(toolCall(agent, root, "mcp__unityMCP__execute_code", bakeryBake), "");
    });
  }

  it("expects Bakery where it is installed and nothing was declared, and Unity's baker otherwise", () => {
    const withBakery = guardedWorld();
    fs.mkdirSync(path.join(withBakery, "Assets/Bakery"), { recursive: true });
    assert.match(toolCall("claude", withBakery, "mcp__unityMCP__execute_code", unityBake), /bakes with Bakery/);
    const without = guardedWorld();
    assert.equal(toolCall("claude", without, "mcp__unityMCP__execute_code", unityBake), "");
    assert.match(
      toolCall("claude", without, "Bash", { command: "unity -executeMethod ftRenderLightmap.Bake" }),
      /bakes with Unity's baker/,
    );
  });

  it("holds a bake until changed scripts or packages are compiled", () => {
    const root = guardedWorld({ [SETUP]: { baker: "bakery" } });
    put(root, "Library/ScriptAssemblies/Assembly-CSharp.dll", "dll");
    put(root, "Assets/Scripts/Door.cs", "class Door {}");
    put(root, "Packages/manifest.json", "{}");
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(root, "Assets/Scripts/Door.cs"), past, past);
    fs.utimesSync(path.join(root, "Packages/manifest.json"), past, past);
    assert.equal(toolCall("claude", root, "mcp__unityMCP__execute_code", bakeryBake), "");
    fs.utimesSync(path.join(root, "Packages/manifest.json"), new Date(), new Date(Date.now() + 60_000));
    assert.match(toolCall("claude", root, "mcp__unityMCP__execute_code", bakeryBake), /finish compiling/);
  });

  it("lets a call that only searches, reads or writes code naming a bake through", () => {
    const root = guardedWorld({ [SETUP]: { baker: "bakery" } });
    assert.equal(toolCall("claude", root, "Bash", { command: 'grep -rn "Lightmapping.BakeAsync(" Assets' }), "");
    assert.equal(toolCall("claude", root, "mcp__unityMCP__find_in_file", { pattern: "Lightmapping.BakeAsync(" }), "");
    assert.equal(toolCall("claude", root, "mcp__unityMCP__create_script", { contents: "Lightmapping.BakeAsync();" }), "");
    assert.match(
      toolCall("claude", root, "mcp__unityMCP__execute_menu_item", { menu_path: "Window/Rendering/Generate Lighting" }),
      /bakes with Bakery/,
    );
  });

  it("lets each guard through on its own switch, leaving the others on", () => {
    const status = {
      scenes: [
        { scene: SCENE, savedAt: "2026-01-01T10:05", checkedAt: "2026-01-01T10:00", staleBake: ["moved or changed: sign"] },
      ],
    };
    const switched = (off: Record<string, boolean>) =>
      guardedWorld({ [SETUP]: { baker: "bakery" }, [STATUS]: status, "page/package.json": { "altspacevr-kit": off } });
    const noBaker = switched({ bakerGuard: false });
    assert.equal(toolCall("claude", noBaker, "mcp__unityMCP__execute_code", unityBake), "");
    assert.match(toolCall("claude", noBaker, "mcp__unityMCP__manage_build", { action: "build" }), /sign/);
    const noStale = switched({ staleBakeGuard: false });
    const reason = toolCall("claude", noStale, "mcp__unityMCP__manage_build", { action: "build" });
    assert.doesNotMatch(reason, /sign/);
    assert.match(reason, /KitRuleReport/);
    assert.equal(
      toolCall("claude", switched({ staleBakeGuard: false, checkedBuildGuard: false }), "mcp__unityMCP__manage_build", {
        action: "build",
      }),
      "",
    );
    assert.equal(stopHook(switched({ checksBeforeDone: false })).decision, undefined);
  });

  it("refuses a build while the bake is stale or the saved scene is unchecked, naming what to do", () => {
    const stale = guardedWorld({
      [STATUS]: {
        scenes: [
          {
            scene: SCENE,
            savedAt: "2026-01-01T10:00",
            checkedAt: "2026-01-01T10:05",
            bakerMismatch: "",
            staleBake: ["moved or changed: Hall/Sign"],
          },
        ],
      },
    });
    const reason = toolCall("claude", stale, "mcp__unityMCP__manage_build", { action: "build" });
    assert.match(reason, /Hall\/Sign/);
    assert.match(reason, /bake the whole scene once/);
    const unchecked = guardedWorld({
      [STATUS]: { scenes: [{ scene: SCENE, savedAt: "2026-01-01T10:05", checkedAt: "2026-01-01T10:00", staleBake: [] }] },
    });
    assert.match(toolCall("claude", unchecked, "mcp__unityMCP__manage_build", { action: "build" }), /KitRuleReport\.Report\(\)/);
    const clean = guardedWorld({
      [STATUS]: { scenes: [{ scene: SCENE, savedAt: "2026-01-01T10:00", checkedAt: "2026-01-01T10:05", staleBake: [] }] },
    });
    assert.equal(toolCall("claude", clean, "mcp__unityMCP__manage_build", { action: "build" }), "");
  });

  it("holds the end of a turn once per save until the checks ran", () => {
    const root = guardedWorld({
      [STATUS]: {
        scenes: [
          { scene: SCENE, savedAt: "2026-01-01T10:05", checkedAt: "2026-01-01T10:00", staleBake: ["gone since the bake: Stand"] },
        ],
      },
    });
    assert.equal(stopHook(root, { stop_hook_active: true }).decision, undefined);
    const held = stopHook(root);
    assert.equal(held.decision, "block");
    assert.match(held.reason ?? "", /KitRuleReport\.Report\(\)/);
    assert.match(held.reason ?? "", /Stand/);
    assert.equal(stopHook(root).decision, undefined);
  });

  it("forgets a scene that no longer exists", () => {
    const root = guardedWorld({
      [STATUS]: {
        scenes: [{ scene: "Assets/Scenes/Old.unity", savedAt: "2026-01-01T10:05", staleBake: ["gone since the bake: Stand"] }],
      },
    });
    assert.equal(toolCall("claude", root, "mcp__unityMCP__manage_build", { action: "build" }), "");
    assert.equal(stopHook(root).decision, undefined);
  });

  it("still guards the world a Claude Code session started in after a command moved it to another folder", () => {
    const root = guardedWorld({ [SETUP]: { baker: "bakery" } });
    const call = { tool_name: "mcp__unityMCP__execute_code", tool_input: unityBake };
    const moved = tempFolder();
    const answer = hook("claude", hookInput("claude", "PreToolUse", moved, call), [], root).stdout;
    assert.match(answer, /bakes with Bakery/);
    assert.equal(hook("codex", hookInput("codex", "PreToolUse", moved, call), [], root).stdout, "", "Codex names no such folder");
    const matched = hook("claude", hookInput("claude", "UserPromptSubmit", moved, { prompt: "add a leaderboard" }), [], root);
    assert.match(matched.stdout, /share-state-and-sessions/);
  });

  it("guards the world a Claude Code session works in when it started in a folder above it", () => {
    const parent = tempFolder();
    const root = bareWorld(parent);
    put(root, SETUP, JSON.stringify({ baker: "bakery" }));
    put(root, SCENE, "scene\n");
    put(root, STATUS, JSON.stringify({ scenes: [{ scene: SCENE, savedAt: "2026-01-01T10:05", staleBake: [] }] }));
    put(root, "page/package.json", JSON.stringify({ "altspacevr-kit": { skillCheck: false } }));
    const answer = (event: string, extra: Record<string, unknown>): string =>
      hook("claude", hookInput("claude", event, root, extra), [], parent).stdout;
    const bake = { tool_name: "mcp__unityMCP__execute_code", tool_input: unityBake };
    assert.match(answer("PreToolUse", bake), /bakes with Bakery/);
    assert.match(answer("Stop", {}), /KitRuleReport/);
    assert.equal(answer("UserPromptSubmit", { prompt: "xyzzy" }), "", "the world's own switch counts");
    assert.match(answer("SessionStart", {}), /started outside the world folder/);
  });

  it("refuses the wrong baker however the call names it", () => {
    const root = guardedWorld({ [SETUP]: { baker: "bakery" } });
    const calls: [string, Record<string, string>][] = [
      ["mcp__unityMCP__manage_graphics", { action: "bake_start" }],
      ["mcp__unityMCP__execute_menu_item", { menu_path: "Window/Rendering/generate lighting" }],
      ["Bash", { command: "unity -batchmode -executeMethod UnityEditor.Lightmapping.Bake -quit" }],
      ["PowerShell", { command: 'unity -executeMethod "Lightmapping.BakeAsync"' }],
    ];
    for (const [tool, input] of calls)
      assert.match(toolCall("claude", root, tool, input), /bakes with Bakery/, JSON.stringify(input));
    assert.equal(toolCall("claude", root, "mcp__unityMCP__manage_graphics", { action: "bake_get_settings" }), "");
  });

  it("does nothing outside a synced world", () => {
    assert.equal(toolCall("claude", tempFolder(), "mcp__unityMCP__execute_code", unityBake), "");
  });
});
