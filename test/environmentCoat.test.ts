import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const kitRoot = path.resolve(import.meta.dirname, "..");
const unityRoot = path.join(kitRoot, "unity");
const read = (relative: string): string => fs.readFileSync(path.join(kitRoot, relative), "utf8");
const KIT_GLOBAL = /\b_Kit[A-Za-z]+\b/g;
const namesIn = (text: string): Set<string> => new Set(text.match(KIT_GLOBAL) ?? []);

describe("the coat's global shader values", () => {
  const include = read("unity/Shaders/KitCoat.hlsl");
  const declared = new Set([...include.matchAll(/^float4? (_Kit[A-Za-z]+);$/gm)].map((match) => match[1]!));
  const skill = read("skills/switch-the-world-look/coat.md");
  const documented = new Set([...skill.matchAll(/^\| `(_Kit[A-Za-z]+)` \|/gm)].map((match) => match[1]!));

  it("are each declared once in the include", () => {
    assert.ok(declared.size > 0);
    assert.deepEqual(namesIn(include), declared);
  });

  it("are each documented in switch-the-world-look's table, and the table names no other", () => {
    assert.deepEqual(documented, declared);
  });

  it("are all a shipped shader reads, none declared again beside the include", () => {
    for (const file of fs.readdirSync(path.join(unityRoot, "Shaders")).filter((name) => name.endsWith(".shader"))) {
      const shader = read(`unity/Shaders/${file}`);
      for (const name of namesIn(shader))
        assert.ok(declared.has(name), `${file} reads ${name}, which KitCoat.hlsl doesn't declare`);
      assert.doesNotMatch(shader, /^\s*(?:half|float)4? _Kit/m, `${file} declares a coat global a material value would hide`);
    }
  });
});

// the property names on the SDK's Docs/shaders/pbr.md page, Properties, as an interface check only
const PBR_PROPERTIES = [
  "_BaseMap",
  "_BaseColor",
  "_Cutoff",
  "_MaskMap",
  "_Metallic",
  "_Smoothness",
  "_OcclusionStrength",
  "_SpecularHighlights",
  "_EnvironmentReflections",
  "_BumpMap",
  "_BumpScale",
  "_EmissionMap",
  "_EmissionColor",
];

describe("Coat Lit", () => {
  const shader = read("unity/Shaders/CoatLit.shader");
  const properties = /Properties\s*\{([\s\S]*?)\n {4}\}/.exec(shader)?.[1] ?? "";
  const declared = new Set([...properties.matchAll(/^\s*(?:\[[^\]]*\]\s*)*(_\w+)\s*\(/gm)].map((match) => match[1]!));

  it("declares every BS/Mobile/PBR property, so a material keeps its values moving between the two", () => {
    for (const name of PBR_PROPERTIES) assert.ok(declared.has(name), `Coat Lit doesn't declare ${name}`);
  });
});

describe("the snowfall's Quest budget", () => {
  const builder = read("unity/Editor/PlayerSnowfall.cs");
  const skill = read("skills/switch-the-world-look/SKILL.md") + read("skills/switch-the-world-look/snowfall.md");
  const constant = (name: string): string | undefined => new RegExp(`const \\w+ ${name} = ([\\d.]+)f?;`).exec(builder)?.[1];

  it("is the one the skill gives", () => {
    assert.match(skill, new RegExp(`about ${constant("QuestFlakes")} flakes alive`));
    assert.match(skill, new RegExp(`Max Particle\\s+Size, ${constant("MaxScreenShare")?.replace(".", "\\.")}\\)`));
    const size = (name: string): number => Math.round(Number(constant(name)) * 100);
    assert.match(skill, new RegExp(`${size("FlakeSizeMin")} to ${size("FlakeSizeMax")} cm across`));
  });

  it("starts at the height the skill gives", () => {
    assert.match(skill, new RegExp(`above the hips,\\s+${constant("SpawnHeight")} m unless set`));
  });
});

describe("the Unity package's files", () => {
  const entries = (folder: string): string[] =>
    fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((entry) => !entry.name.endsWith("~"))
      .flatMap((entry) => {
        const full = path.join(folder, entry.name);
        return entry.isDirectory() ? [full, ...entries(full)] : [full];
      });
  const all = entries(unityRoot);
  const metas = all.filter((file) => file.endsWith(".meta"));
  const assets = all.filter((file) => !file.endsWith(".meta"));

  it("each have a .meta, and each .meta its file", () => {
    for (const asset of assets) assert.ok(metas.includes(`${asset}.meta`), `${path.relative(kitRoot, asset)} has no .meta`);
    for (const meta of metas)
      assert.ok(assets.includes(meta.slice(0, -".meta".length)), `${path.relative(kitRoot, meta)} has no file`);
  });

  it("have a GUID each, none shared", () => {
    const guids = metas.map((meta) => /^guid: ([0-9a-f]{32})$/m.exec(fs.readFileSync(meta, "utf8"))?.[1]);
    assert.ok(guids.every((guid) => guid !== undefined));
    assert.equal(new Set(guids).size, guids.length);
  });
});
