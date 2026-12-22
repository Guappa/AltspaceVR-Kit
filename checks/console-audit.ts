import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import rules from "../unity/Editor/ConsoleAuditRules.json" with { type: "json" };

export interface WarningPattern {
  pattern: string;
  reason: string;
  docs?: string;
}

interface AcceptedWarning {
  rule: string;
  scene: string;
  id: string;
  reason: string;
}

export interface ConsoleGroup {
  id: string;
  message: string;
  category: "ours" | "knownNoise" | "accepted" | "unknown";
  severity: "warning" | "error";
  count: number;
  reason: string;
}

export type ConsoleMode = "editor" | "app";

function matches(pattern: string, value: string): boolean {
  return new RegExp(pattern, "i").test(value);
}

export function warningId(message: string): string {
  return rules.normalizers
    .reduce((value, rule) => value.replace(new RegExp(rule.pattern, "gi"), rule.replacement), message)
    .trim();
}

function logEntries(text: string, mode: ConsoleMode): { message: string; context: string; severity: "warning" | "error" }[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const reload = mode === "app" ? -1 : lines.reduce((last, line, index) => (matches(rules.reload, line) ? index : last), -1);
  const appDiagnostic = (line: string): boolean =>
    mode === "app" && (matches(rules.appLog.warning, line) || matches(rules.appLog.error, line));
  const entries: { message: string; context: string; severity: "warning" | "error" }[] = [];
  let messageEnd = 0;
  for (let index = reload + 1; index < lines.length; index++) {
    let message = lines[index]?.trim() ?? "";
    if (!message || matches(rules.stackLine, message)) continue;
    if (matches(rules.reportStart, message)) {
      while (
        index + 1 < lines.length &&
        !matches(rules.logStack, lines[index + 1] ?? "") &&
        !matches(rules.reportEnd, lines[index] ?? "")
      )
        index++;
      continue;
    }
    // every line of a block ends at the same place, so the block is scanned once
    if (messageEnd <= index) messageEnd = index + 1;
    while (
      messageEnd < lines.length &&
      lines[messageEnd]?.trim() &&
      !matches(rules.stackLine, lines[messageEnd] ?? "") &&
      !matches(rules.severity, lines[messageEnd] ?? "") &&
      !appDiagnostic(lines[messageEnd] ?? "")
    )
      messageEnd++;
    let end = messageEnd;
    while (end < lines.length && matches(rules.stackLine, lines[end] ?? "")) end++;
    if (end === messageEnd) end = index + 1;
    else message = lines.slice(index, messageEnd).join("\n").trim();
    const context = lines.slice(index, end).join("\n");
    const stack = new RegExp(rules.stackSeverity, "i").exec(context);
    index = end - 1;
    if (!stack && !appDiagnostic(message) && (matches(rules.logStack, context) || !matches(rules.severity, message))) continue;
    const severity =
      mode === "app" && matches(rules.appLog.error, message)
        ? "error"
        : stack
          ? stack[1]?.toLowerCase() === "warning"
            ? "warning"
            : "error"
          : matches(rules.error, message)
            ? "error"
            : "warning";
    entries.push({ message, context, severity });
  }
  return entries;
}

export function auditConsole(
  text: string,
  known: WarningPattern[] = [],
  accepted: AcceptedWarning[] = [],
  noise: WarningPattern[] = rules.noise,
  mode: ConsoleMode = "editor",
): ConsoleGroup[] {
  const groups = new Map<string, ConsoleGroup>();
  for (const entry of logEntries(text, mode)) {
    const id = warningId(entry.message);
    const acceptance = accepted.find(
      (item) => item.rule === rules.acceptRule && item.scene === "" && item.id === id && item.reason.trim(),
    );
    const knownWarning = known.find((item) => item.reason.trim() && matches(item.pattern, entry.message));
    const ours =
      matches(rules.ours, entry.context) ||
      (mode === "app" && (matches(rules.appLog.ours, entry.context) || matches(rules.appLog.error, entry.context)));
    const platform = !ours && noise.find((item) => item.reason.trim() && matches(item.pattern, entry.context));
    const category = acceptance || knownWarning ? "accepted" : ours ? "ours" : platform ? "knownNoise" : "unknown";
    const key = `${category}:${entry.severity}:${id}`;
    const previous = groups.get(key);
    if (previous) previous.count++;
    else
      groups.set(key, {
        id,
        message: entry.message,
        category,
        severity: entry.severity,
        count: 1,
        reason: acceptance?.reason ?? knownWarning?.reason ?? (platform ? platform.reason : ""),
      });
  }
  return [...groups.values()];
}

export function editorLogPath(platform = process.platform, home = os.homedir(), localAppData = process.env.LOCALAPPDATA): string {
  if (platform === "win32") return path.join(localAppData ?? path.join(home, "AppData/Local"), "Unity/Editor/Editor.log");
  return path.join(home, platform === "darwin" ? "Library/Logs/Unity/Editor.log" : ".config/unity3d/Editor.log");
}

export function readConsoleTail(
  file: string,
  maximumBytes = rules.maxLogBytes,
  mode: ConsoleMode = "editor",
): { text: string; partial: boolean } {
  const descriptor = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(descriptor).size;
    const offset = Math.max(0, size - maximumBytes);
    const buffer = Buffer.alloc(Math.min(size, maximumBytes));
    const bytes = fs.readSync(descriptor, buffer, 0, buffer.length, offset);
    let text = buffer.subarray(0, bytes).toString("utf8");
    if (offset > 0) text = text.slice(text.indexOf("\n") + 1);
    return { text, partial: offset > 0 && (mode === "app" || !matches(rules.reload, text)) };
  } finally {
    fs.closeSync(descriptor);
  }
}

export function auditConsoleFile(root: string, logFile: string, mode: ConsoleMode): { groups: ConsoleGroup[]; partial: boolean } {
  const knownFile = path.join(root, rules.knownWarningsFile);
  const acceptedFile = path.join(root, rules.acceptedFile);
  const known = fs.existsSync(knownFile) ? JSON.parse(fs.readFileSync(knownFile, "utf8")).patterns : [];
  const accepted = fs.existsSync(acceptedFile) ? JSON.parse(fs.readFileSync(acceptedFile, "utf8")).accepted : [];
  const log = readConsoleTail(logFile, rules.maxLogBytes, mode);
  return { groups: auditConsole(log.text, known, accepted, rules.noise, mode), partial: log.partial };
}

export function consoleStatus(root: string, logFile = editorLogPath()): string {
  if (!fs.existsSync(logFile)) return `Editor.log missing at ${logFile}; read the Unity bridge console when the editor opens`;
  try {
    const log = auditConsoleFile(root, logFile, "editor");
    const groups = log.groups;
    const count = (category: ConsoleGroup["category"]): number =>
      groups.filter((group) => group.category === category).reduce((sum, group) => sum + group.count, 0);
    const fresh = groups.filter((group) => group.category === "ours" || group.category === "unknown");
    const coverage = log.partial
      ? `partial tail only (last ${rules.maxLogBytes} bytes; older messages skipped, read the bridge console)`
      : "since last domain reload";
    return `Editor.log ${coverage}: ${fresh.length} new warning/error groups, ours ${count("ours")}, known noise ${count("knownNoise")}, accepted ${count("accepted")}, unknown ${count("unknown")}; run ConsoleAudit.Report() and explain each new group`;
  } catch (error) {
    return `Console audit unavailable (${error instanceof Error ? error.message : String(error)}); check Editor.log permissions and the known-warnings/accepted-findings JSON, then rerun the audit`;
  }
}
