import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { it } from "node:test";

const kitRoot = path.join(import.meta.dirname, "..");
const read = (file: string): string => fs.readFileSync(path.join(kitRoot, file), "utf8").replace(/\r\n/g, "\n");

it("sends an agent in the kit's own folder to the skill index before anything else", () => {
  const agents = read("AGENTS.md");
  const noWorld = agents.indexOf("## No world here");
  const firstStep = agents.indexOf("## If you are an agent given this link");
  assert.ok(noWorld !== -1 && noWorld < firstStep, "AGENTS.md opens its agent steps with No world here");
  assert.match(agents.slice(noWorld, firstStep), /\(rules\/SKILL-INDEX\.md\)/);
});

it("runs the skill hooks for a session started in the kit's own folder", () => {
  const agents: [string, string][] = [
    [".claude/settings.json", "claude"],
    [".codex/hooks.json", "codex"],
  ];
  for (const [file, agent] of agents) {
    const settings = JSON.stringify(JSON.parse(read(file)).hooks);
    for (const event of ["SessionStart", "UserPromptSubmit"]) assert.match(settings, new RegExp(event), `${file} ${event}`);
    assert.match(settings, new RegExp(`scripts/sync-skills\\.mjs.*hook.*${agent}`), file);
  }
});

it("names the matching skill in the kit's own folder without the kit's build output", () => {
  const input = JSON.stringify({
    hook_event_name: "UserPromptSubmit",
    cwd: kitRoot,
    prompt: "an inventory item that makes a sound when pressed",
  });
  const run = spawnSync(process.execPath, [path.join(kitRoot, "scripts/sync-skills.mjs"), "hook", "claude"], {
    input,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /build-inventory-objects/);
});

it("sends Claude outside Claude Code there before the setup steps, from every entry point", () => {
  for (const file of ["AGENTS.md", "README.md", "llms.txt"]) {
    const steps = read(file).split("## If you are an agent given this link")[1] ?? "";
    const claudeCheck = steps.indexOf("`CLAUDECODE`");
    assert.ok(claudeCheck !== -1 && claudeCheck < steps.indexOf("Find the world."), file);
  }
  const onboarding = read("skills/onboard-a-new-creator/SKILL.md");
  const claudeSection = onboarding.indexOf("## Claude: use Claude Code");
  assert.ok(claudeSection !== -1 && claudeSection < onboarding.indexOf("## Ask first"));
});
