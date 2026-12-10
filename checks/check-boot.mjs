import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import vm from "node:vm";
import { pathToFileURL } from "node:url";

const usage =
  "Usage: node check-boot.mjs <source folder> [--entry <the bundle's entry module>] [--bundle <the built page script>]";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { entry: { type: "string" }, bundle: { type: "string" } },
});
if (positionals.length !== 1) {
  console.error(`check-boot: expected one source folder, got ${positionals.length}.\n${usage}`);
  process.exit(2);
}

const sourceRoot = path.resolve(positionals[0]);
const entry = values.entry ? path.resolve(values.entry) : null;
const bundlePath = values.bundle ? path.resolve(values.bundle) : null;

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((found) => {
    const full = path.join(directory, found.name);
    if (found.isDirectory()) return sourceFiles(full);
    const isModule = found.name.endsWith(".ts") && !found.name.endsWith(".d.ts") && full !== entry;
    return isModule ? [full] : [];
  });
}

function describeFailure(error) {
  return error instanceof Error ? error.message : String(error);
}

// The app defines BS only after the page's modules run, so a module that touches it as it loads breaks the boot.
async function importEveryModule(modules) {
  const failures = [];
  for (const file of modules) {
    try {
      await import(pathToFileURL(file).href);
    } catch (error) {
      failures.push(`${path.relative(process.cwd(), file)}: ${describeFailure(error)}`);
    }
  }
  return failures;
}

// The bundle's entry waits for the app's bs-loaded event, so evaluating it against a bare window shows it only listens.
function evaluateBundle() {
  const listeners = [];
  const context = vm.createContext({ window: { addEventListener: (name) => listeners.push(name) } });
  const name = path.basename(bundlePath);
  try {
    vm.runInContext(fs.readFileSync(bundlePath, "utf8"), context, { filename: name });
  } catch (error) {
    return `${name}: ${describeFailure(error)}`;
  }
  return listeners.includes("bs-loaded")
    ? null
    : `${name}: never registered a bs-loaded listener, so the page would never start.`;
}

if (globalThis.BS !== undefined) {
  console.error("globalThis.BS is defined before any module loaded, so this check cannot show that none of them touch it.");
  process.exit(1);
}

const modules = sourceFiles(sourceRoot);
if (modules.length === 0) {
  console.error(
    `check-boot: ${sourceRoot} holds no .ts module, so there is nothing to check. Pass the folder that holds the page's sources.\n${usage}`,
  );
  process.exit(1);
}

const failures = await importEveryModule(modules);
const bundleFailure = bundlePath ? evaluateBundle() : null;
if (bundleFailure) failures.push(bundleFailure);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(
    "\nA module failed to load before the app's BS object exists, or under Node's type stripper (which removes types and transforms nothing: no enums, namespaces or parameter properties). Rebuild the bundle if it is stale.",
  );
  process.exit(1);
}
console.log(
  bundlePath
    ? `Every source module loads without BS, and ${path.basename(bundlePath)} boots against a stub window.`
    : "Every source module loads without BS.",
);
