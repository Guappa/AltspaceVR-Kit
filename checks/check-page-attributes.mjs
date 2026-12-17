import path from "node:path";
import { checkPageAttributes, worldPageFile } from "../dist/checks/page-attributes.js";

const file = worldPageFile(path.resolve(process.argv[2] ?? ".."));
const problem = checkPageAttributes(file);
if (problem) {
  console.error(problem);
  process.exitCode = 1;
} else console.log(`${file}: bare world-asset is present.`);
