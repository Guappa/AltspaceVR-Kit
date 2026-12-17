import path from "node:path";
import { kitStampProblem, templateDrift } from "../dist/checks/world-build.js";

const root = path.resolve(process.argv[2] ?? "..");
for (const warning of templateDrift(root)) console.warn(`Template drift: ${warning}`);
const problem = kitStampProblem(root);
if (problem) {
  console.error(problem);
  process.exitCode = 1;
}
