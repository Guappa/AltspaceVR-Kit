import path from "node:path";
import { auditConsoleFile, editorLogPath } from "../dist/checks/console-audit.js";

const args = process.argv.slice(2);
const app = args[0] === "--app-log";
if (app && !args[1]) {
  console.error(
    "An app log path is required. Run: node checks/check-console.mjs --app-log <Player.log or captured Quest log> <world-root>",
  );
  process.exitCode = 1;
} else {
  const file = app ? path.resolve(args[1]) : editorLogPath();
  const root = path.resolve(args[app ? 2 : 0] ?? "..");
  try {
    const result = auditConsoleFile(root, file, app ? "app" : "editor");
    const coverage = result.partial
      ? "INCOMPLETE: partial tail; capture a smaller test run and audit it"
      : app
        ? "captured app run"
        : "since last domain reload";
    console.log(`${file}: ${coverage}. Optional report; findings never block a build.`);
    for (const category of ["ours", "knownNoise", "accepted", "unknown"]) {
      const groups = result.groups.filter((group) => group.category === category);
      console.log(`${category}: ${groups.reduce((sum, group) => sum + group.count, 0)} messages, ${groups.length} groups`);
      for (const group of groups)
        console.log(
          `  ${group.severity} x${group.count}: ${group.message}\n  ${group.reason || "Explain the cause and what to fix or try; do not leave this group unexplained."}`,
        );
    }
  } catch (error) {
    console.error(
      `Console audit unavailable for ${file}: ${error.message}. Check that the log exists and is readable and the world's warning JSON files are valid, then rerun the audit.`,
    );
    process.exitCode = 1;
  }
}
