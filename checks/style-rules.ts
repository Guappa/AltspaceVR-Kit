import fs from "node:fs";
import path from "node:path";
import { TEXT } from "../src/text.ts";

export type StyleRule = (root: string, files: readonly string[]) => string[];

export function filesUnder(directory: string, extensions: readonly string[]): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(full, extensions);
    return extensions.some((extension) => entry.name.endsWith(extension)) ? [full] : [];
  });
}

const where = (root: string, file: string, lineIndex: number): string => `${path.relative(root, file)}:${lineIndex + 1}`;

function offendingLines(
  root: string,
  files: readonly string[],
  read: (file: string) => string,
  offends: (line: string, index: number, lines: string[]) => boolean,
): string[] {
  return files.flatMap((file) =>
    read(file)
      .split("\n")
      .flatMap((line, index, lines) => (offends(line, index, lines) ? [where(root, file, index)] : [])),
  );
}

const source = (file: string): string => fs.readFileSync(file, "utf8");

// Blanks comments, strings and templates (keeping newlines and columns) so the rules read code, in one linear pass.
export function codeOnly(text: string): string {
  const out: string[] = [];
  // an unclosed quote is code; remembering where its scan gave up keeps later quotes on that stretch from rescanning it
  const unclosedUntil = new Map<string, number>();
  let index = 0;
  const blank = (end: number): void => {
    for (; index < end; index++) out.push(text[index] === "\n" ? "\n" : " ");
  };
  while (index < text.length) {
    const char = text[index]!;
    const next = text[index + 1];
    if (char === "/" && next === "/") {
      const end = text.indexOf("\n", index);
      blank(end === -1 ? text.length : end);
    } else if (char === "/" && next === "*") {
      const end = text.indexOf("*/", index + 2);
      blank(end === -1 ? text.length : end + 2);
    } else if ((char === '"' || char === "'" || char === "`") && index >= (unclosedUntil.get(char) ?? -1)) {
      const { end, closed } = quotedEnd(text, index, char);
      if (closed) blank(end);
      else {
        unclosedUntil.set(char, end);
        out.push(char);
        index++;
      }
    } else {
      out.push(char);
      index++;
    }
  }
  return out.join("");
}

// a quoted run from `start`: past its closing quote, or where it gives up (a line's end for '' and "", the text's end)
function quotedEnd(text: string, start: number, quote: string): { end: number; closed: boolean } {
  for (let at = start + 1; at < text.length; at++) {
    const char = text[at];
    if (char === "\\") at++;
    else if (char === quote) return { end: at + 1, closed: true };
    else if (char === "\n" && quote !== "`") return { end: at, closed: false };
  }
  return { end: text.length, closed: quote === "`" };
}

const code = (file: string): string => codeOnly(source(file));

// a const typed with no value, as a declaration file gives a name the SDK chose (`BS.L`)
const AMBIENT_TYPE = /^\s*:(?:[^=]|=>)*$/;

function declaredNames(codeLine: string): string[] {
  if (/\bfor\s*\(/.test(codeLine)) return [];
  const names: string[] = [];
  const declaration = /\b(?:const|let|var)\s+(?:([A-Za-z_$][\w$]*)|[[{]([^\]}=]*)[\]}])/g;
  for (const match of codeLine.matchAll(declaration)) {
    if (match[1] && !AMBIENT_TYPE.test(codeLine.slice(match.index + match[0].length))) names.push(match[1]);
    for (const part of (match[2] ?? "").split(","))
      names.push(
        part
          .split(":")
          .pop()!
          .trim()
          .replace(/^\.\.\./, ""),
      );
  }
  const parameterLists = [
    ...codeLine.matchAll(/\(([^()]*)\)\s*(?::[^=()]+)?=>/g),
    ...codeLine.matchAll(/\bfunction\s*[\w$]*\s*\(([^()]*)\)/g),
  ].map((match) => match[1] ?? "");
  for (const list of parameterLists) {
    for (const part of list.split(","))
      names.push(
        part
          .split(":")[0]!
          .split("=")[0]!
          .trim()
          .replace(/^\.\.\./, ""),
      );
  }
  for (const match of codeLine.matchAll(/(?<![\w$.)\]:]\s*)([A-Za-z_$])\s*=>/g)) names.push(match[1]!);
  return names;
}

export const stackedComments: StyleRule = (root, files) =>
  offendingLines(
    root,
    files,
    source,
    (line, index, lines) => line.trim().startsWith("//") && (lines[index + 1]?.trim().startsWith("//") ?? false),
  );

export const jsDocBlocks: StyleRule = (root, files) => offendingLines(root, files, source, (line) => /\/\*\*/.test(line));

export const moduleScopeMutables: StyleRule = (root, files) =>
  offendingLines(root, files, code, (line) => /^(?:export\s+)?(?:let|var)\s/.test(line));

export const singleLetterNames: StyleRule = (root, files) =>
  offendingLines(root, files, code, (line) => declaredNames(line).some((name) => /^[A-Za-z_$]$/.test(name)));

// Optional: for a world that wants one theme over every panel, so all of them come from the kit's ui; `kit-ui-exception: <why>` allows one.
const UI_EXCEPTION = /kit-ui-exception:\s*\S/;
export const constructsUi: StyleRule = (root, files) =>
  files.flatMap((file) => {
    const raw = source(file).split("\n");
    return codeOnly(raw.join("\n"))
      .split("\n")
      .flatMap((line, index) =>
        /\bnew\s+BS\s*\.\s*(?:UI\w*|WorldOption)\b/.test(line) &&
        !UI_EXCEPTION.test(raw[index] ?? "") &&
        !UI_EXCEPTION.test(raw[index - 1] ?? "")
          ? [where(root, file, index)]
          : [],
      );
  });

// The SDK keeps one transform watch per object, so every watch goes through the kit's watchTransform, which shares it.
export const watchesTransformDirectly: StyleRule = (root, files) =>
  offendingLines(root, files, code, (line) => /\.WatchTransform\s*\(/.test(line));

// Identifiers split at their humps, so a joined name is caught by each of its words.
const wordsOf = (line: string): string[] =>
  line
    .split(/[^A-Za-z]+/)
    .flatMap((token) => token.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/))
    .map((word) => word.toLowerCase());

export function worldWords(root: string, files: readonly string[], genreWords: readonly string[]): string[] {
  const named = (word: string): boolean =>
    genreWords.some((genre) => word === genre || word === `${genre}s` || word === `${genre}es`);
  return files.flatMap((file) =>
    source(file)
      .split("\n")
      .flatMap((line, index) => {
        const found = [...new Set(wordsOf(line).filter(named))];
        return found.length > 0 ? [`${where(root, file, index)} ${found.join(", ")}`] : [];
      }),
  );
}

const SPECIFIER = /\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g;

const packageOf = (specifier: string): string =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

// A relative import must stay inside `root`, and a bare one name a Node built-in or a package `root` depends on.
export function importsOutside(root: string, files: readonly string[], packages: readonly string[]): string[] {
  const inside = path.resolve(root) + path.sep;
  return files.flatMap((file) =>
    [...source(file).matchAll(SPECIFIER)].flatMap((match) => {
      const specifier = (match[1] ?? match[2])!;
      const allowed = specifier.startsWith(".")
        ? path.resolve(path.dirname(file), specifier).startsWith(inside)
        : specifier.startsWith("node:") || packages.includes(packageOf(specifier));
      return allowed ? [] : [`${path.relative(root, file)} imports ${specifier}`];
    }),
  );
}

const LITERALS = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`)/g;

const wordCount = (literal: string): number =>
  literal
    .replace(/\$\{[^}]*\}/g, " ")
    .split(/\s+/)
    .filter((token) => /[A-Za-z]/.test(token)).length;

// A literal of this many words or more reads as a sentence, and a sentence belongs in the text catalog, not beside the code.
export function sentences(root: string, files: readonly string[], leastWords = 3): string[] {
  return files.flatMap((file) => {
    const text = source(file);
    return [...text.matchAll(LITERALS)].flatMap((match) => {
      const literal = match[1];
      if (!literal || wordCount(literal.slice(1, -1)) < leastWords) return [];
      return [`${where(root, file, text.slice(0, match.index).split("\n").length - 1)} ${literal}`];
    });
  });
}

const DEVICE_CLOCK = /\b(?:Date\s*\.\s*now|performance\s*\.\s*now)\s*\(|\bnew\s+Date\s*\(/;
const DEVICE_CLOCK_NAME = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:Date|performance)\s*\.\s*now\s*\(\s*\)\s*;?\s*$/;
// a time that leaves the page: space state, a one-shot, a store write
const SHARES_TIME = /\b(?:SpaceStateSet|SetPublicSpaceProps|SetProtectedSpaceProps|OneShot|write|share)\b/;
// a time that places every page on one moment of a cycle or a stamped start
const SCHEDULES = /\b(?:cyclePhase|timelineMoment|scheduledEntry|startsAt|stampedAt|epoch)\b/;
// the shared-event helpers take this page's own clock on purpose and translate it
const TRANSLATED = /\b(?:newSharedEvent|onMyClock|clockShift|sentAt|runSharedEvent)\b/;
const CLOCK_EXCEPTION = /shared-clock-exception:\s*\S/;

// A device clock read where a time is shared or scheduled for every page; `shared-clock-exception: <why>` allows one.
export const deviceClockTiming: StyleRule = (root, files) =>
  files.flatMap((file) => {
    const raw = source(file).split("\n");
    const lines = codeOnly(raw.join("\n")).split("\n");
    const heldReads = lines
      .flatMap((line) => DEVICE_CLOCK_NAME.exec(line)?.[1] ?? [])
      .map((name) => new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}(?![\\w$])`));
    const offends = (line: string): boolean => {
      if (TRANSLATED.test(line)) return false;
      if (DEVICE_CLOCK.test(line)) return SHARES_TIME.test(line) || SCHEDULES.test(line);
      return SHARES_TIME.test(line) && heldReads.some((held) => held.test(line));
    };
    return lines.flatMap((line, index) =>
      offends(line) && !CLOCK_EXCEPTION.test(raw[index] ?? "") && !CLOCK_EXCEPTION.test(raw[index - 1] ?? "")
        ? [where(root, file, index)]
        : [],
    );
  });

// The optional report a world's test may log: one block naming every line, never a failure.
export function deviceClockReport(root: string, files: readonly string[]): string {
  const found = deviceClockTiming(root, files);
  return found.length === 0 ? "" : TEXT.checks.deviceClockTiming(found);
}

// how far an owner check may sit from the SetActive it decides, as one statement or a short if-block
const OWNER_CHECK_REACH = 4;
const OWNER_CHECK = /\b(?:isSpaceAdmin|isOwner|isAdmin)\b/;
const ONE_SHOT_LISTENER = /\.On\s*\(\s*["'`]one-shot["'`]/;
const STATE_WRITE = /\b(?:SpaceStateSet|SetPublicSpaceProps|SetProtectedSpaceProps)\s*\(|\bstore\s*\.\s*(?:write|share)\s*\(/;
const KIT_FEATURE_EXCEPTION = /kit-feature-exception:\s*\S/;

interface KitFeatureCheck {
  feature: string;
  entry: string;
  skill: string;
  // the lines that hand-roll it, by index, in a file that doesn't already use the feature
  lines(code: readonly string[], raw: readonly string[]): number[];
}

const indexesWhere = (lines: readonly string[], test: (line: string, index: number) => boolean): number[] =>
  lines.flatMap((line, index) => (test(line, index) ? [index] : []));

const KIT_FEATURE_CHECKS: readonly KitFeatureCheck[] = [
  {
    feature: "wireVisibility",
    entry: "altspacevr-kit/features",
    skill: "share-state-and-sessions",
    lines: (code) =>
      indexesWhere(
        code,
        (line, index) =>
          OWNER_CHECK.test(line) &&
          code
            .slice(Math.max(0, index - OWNER_CHECK_REACH), index + OWNER_CHECK_REACH + 1)
            .some((near) => /\.SetActive\s*\(/.test(near)),
      ),
  },
  {
    feature: "wireRequests",
    entry: "altspacevr-kit/net",
    skill: "share-state-and-sessions",
    lines: (code, raw) => {
      const whole = code.join("\n");
      if (!/\.OneShot\s*\(/.test(whole) || !STATE_WRITE.test(whole)) return [];
      return indexesWhere(raw, (line, index) => ONE_SHOT_LISTENER.test(line) && /\.On\s*\(/.test(code[index] ?? ""));
    },
  },
];

// Page code doing by hand what a kit feature does; `kit-feature-exception: <why>` allows one.
export const reimplementsKitFeature: StyleRule = (root, files) =>
  files.flatMap((file) => {
    const text = source(file);
    const raw = text.split("\n");
    const code = codeOnly(text).split("\n");
    const allowed = (index: number): boolean =>
      KIT_FEATURE_EXCEPTION.test(raw[index] ?? "") || KIT_FEATURE_EXCEPTION.test(raw[index - 1] ?? "");
    return KIT_FEATURE_CHECKS.filter((check) => !text.includes(check.feature)).flatMap((check) =>
      check
        .lines(code, raw)
        .filter((index) => !allowed(index))
        .map(
          (index) =>
            `${where(root, file, index)}: the kit has ${check.feature} (${check.entry}) for this; see skill ${check.skill}`,
        ),
    );
  });

// The optional report a world's test may log beside deviceClockReport: one block naming every line, never a failure.
export function kitFeatureReport(root: string, files: readonly string[]): string {
  const found = reimplementsKitFeature(root, files);
  return found.length === 0 ? "" : TEXT.checks.kitFeatureReimplemented(found);
}
