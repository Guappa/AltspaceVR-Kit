import path from "node:path";
import { fileURLToPath } from "node:url";

// a script's main runs only when node starts that file, not when a test imports it; its code or error ends the process
export function runAsScript(moduleUrl, main) {
  if (!process.argv[1] || path.resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return;
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(1);
    },
  );
}
