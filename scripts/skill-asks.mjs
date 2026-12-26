// Reads skills/asks.json, the creator asks each skill owns and the kit feature that does each, and skills/app-first.json, what the app itself has for the same.
import { readFileSync } from "node:fs";
import path from "node:path";
import { kitRoot, SDK_DOCS_BASE } from "./skill-files.mjs";
import { wordsOf } from "./skill-words.mjs";

const ASKS_FILE = "skills/asks.json";
const APP_FIRST_FILE = "skills/app-first.json";
// a skill needs this many asks so an agent finds it from more than one wording
export const ASKS_PER_SKILL = 2;
// the page package entries whose exports are features a world's page wires; the maths are named only where an ask needs one
const FEATURE_ENTRIES = ["features", "net", "ui", "math", "sdk"];

// Every value a feature entry exports, with its entry and its area: the file or folder under the entry that holds it.
export function kitFeatures(root = kitRoot) {
  const features = new Map();
  const valueNames = (text) => [
    ...[...text.matchAll(/^export (?:async )?(?:function\*?|const|let|class) ([A-Za-z_$][\w$]*)/gm)].map((match) => match[1]),
  ];
  const collect = (entry, file) => {
    const text = readFileSync(file, "utf8");
    const area = path
      .relative(path.join(root, "src", entry), file)
      .split(path.sep)[0]
      .replace(/\.ts$/, "");
    for (const name of valueNames(text)) features.set(name, { entry: `altspacevr-kit/${entry}`, area });
    for (const match of text.matchAll(/^export (type )?(\*|\{([^}]*)\}) from ["'](\.[^"']+)["']/gm)) {
      if (match[1]) continue;
      const target = path.join(path.dirname(file), match[4]);
      if (match[2] === "*") {
        collect(entry, target);
        continue;
      }
      const named = match[3]
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part && !part.startsWith("type "));
      const targetArea = path
        .relative(path.join(root, "src", entry), target)
        .split(path.sep)[0]
        .replace(/\.ts$/, "");
      for (const name of named) features.set(name, { entry: `altspacevr-kit/${entry}`, area: targetArea });
    }
  };
  for (const entry of FEATURE_ENTRIES) collect(entry, path.join(root, "src", entry, "index.ts"));
  return features;
}

export function asksProblems(registry, skills, features) {
  const names = new Set(skills.map((skill) => skill.name));
  const problems = [];
  const owners = new Map();
  for (const [skill, asks] of Object.entries(registry)) {
    if (!names.has(skill)) problems.push(`"${skill}" is not a skill in skills/.`);
    for (const { ask, feature } of asks) {
      const key = wordsOf(ask).sort().join(" ");
      const owner = owners.get(key);
      if (owner && owner !== skill) problems.push(`"${ask}" is claimed by ${owner} and ${skill}; an ask has one owner.`);
      owners.set(key, skill);
      if (feature !== undefined && !features.has(feature))
        problems.push(`${skill}: "${ask}" names ${feature}, which altspacevr-kit/features, net, ui, math and sdk don't export.`);
    }
  }
  for (const name of names) {
    const count = registry[name]?.length ?? 0;
    if (count < ASKS_PER_SKILL) problems.push(`${name} has ${count} ask(s); give it at least ${ASKS_PER_SKILL}.`);
  }
  return problems;
}

// Every feature an ask names says what the app has for it and what the kit adds, or null where the SDK's docs name nothing.
export function appFirstProblems(appFirst, asked) {
  const missing = [...asked]
    .filter((feature) => !(feature in appFirst))
    .map((feature) => `${feature} has no entry; say what the app has for it and what the kit adds, or null for nothing.`);
  const unasked = Object.keys(appFirst)
    .filter((feature) => !asked.has(feature))
    .map((feature) => `${feature} is named by no ask in ${ASKS_FILE}; remove it or give it an ask.`);
  const incomplete = Object.entries(appFirst)
    .filter(([, entry]) => entry !== null && !(entry.app && entry.adds && /^[\w/-]+\.md(#[\w-]+)?$/.test(entry.doc ?? "")))
    .map(([feature]) => `${feature} needs "app", "adds" and "doc", a page under the SDK's Docs folder.`);
  return [...missing, ...unasked, ...incomplete];
}

// What the app has for each kit feature, with the SDK page that documents it.
export function readAppFirst(asks, root = kitRoot) {
  const appFirst = JSON.parse(readFileSync(path.join(root, APP_FIRST_FILE), "utf8"));
  const problems = appFirstProblems(appFirst, new Set(asks.flatMap(({ feature }) => feature ?? [])));
  if (problems.length > 0) throw new Error(`${APP_FIRST_FILE} needs fixing:\n${problems.map((line) => `  ${line}`).join("\n")}`);
  return Object.fromEntries(
    Object.entries(appFirst).map(([feature, entry]) => [
      feature,
      entry && { app: entry.app, adds: entry.adds, page: `${SDK_DOCS_BASE}${entry.doc}` },
    ]),
  );
}

// The asks as one list, each with its skill and, where one does it, the feature's export and entry.
export function readAsks(skills, root = kitRoot) {
  const registry = JSON.parse(readFileSync(path.join(root, ASKS_FILE), "utf8"));
  const features = kitFeatures(root);
  const problems = asksProblems(registry, skills, features);
  if (problems.length > 0) throw new Error(`${ASKS_FILE} needs fixing:\n${problems.map((line) => `  ${line}`).join("\n")}`);
  return Object.entries(registry).flatMap(([skill, asks]) =>
    asks.map(({ ask, feature }) => ({ ask, skill, feature, ...(feature ? features.get(feature) : {}) })),
  );
}
