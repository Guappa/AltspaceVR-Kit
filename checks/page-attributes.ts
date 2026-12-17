import { readFileSync } from "node:fs";
import path from "node:path";
import rules from "../unity/Editor/PageAttributeRules.json" with { type: "json" };

export const WORLD_PAGE = "Assets/WebRoot/index.html";

export function isHttpsUrl(value: string): boolean {
  if (!new RegExp(rules.httpsUrl, "i").test(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function pageTags(html: string): RegExpExecArray[] {
  return [...html.matchAll(new RegExp(rules.tokens, "gi"))];
}

export function tagAttributes(tag: string): RegExpExecArray[] {
  return [...tag.matchAll(new RegExp(rules.attributes, "g"))];
}

export function attributeValue(attribute: RegExpMatchArray): string {
  return attribute[3] ?? attribute[4] ?? attribute[5] ?? "";
}

function message(file: string, reason: string): string {
  return `${file}: ${reason} ${rules.fix} ${rules.docs}`;
}

export function pageAttributeProblem(html: string, file = WORLD_PAGE): string | null {
  const tag = pageTags(html).find((match) => match[2]?.toLowerCase() === "html");
  if (!tag) return message(file, rules.missingTag);
  const attributes = tagAttributes(tag[3] ?? "").filter((match) => match[1]?.toLowerCase() === "world-asset");
  if (attributes.length === 0) return message(file, rules.missingAttribute);
  if (attributes.some((match) => match[2] === "=" && !isHttpsUrl(attributeValue(match))))
    return message(file, rules.valuedAttribute);
  return null;
}

export function checkPageAttributes(file: string): string | null {
  let html: string;
  try {
    html = readFileSync(file, "utf8");
  } catch (error) {
    const reason =
      error instanceof Error && "code" in error && error.code === "ENOENT"
        ? rules.missingFile
        : `The page could not be read (${error instanceof Error ? error.message : String(error)}). Check its permissions.`;
    return message(file, reason);
  }
  return pageAttributeProblem(html, file);
}

export function worldPageFile(root: string): string {
  return path.join(root, WORLD_PAGE);
}
