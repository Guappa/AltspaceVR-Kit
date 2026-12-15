import fs from "node:fs";
import path from "node:path";
import { BUILD_BANNER, readBuildBanner } from "../src/net/builds.ts";
import { TEXT } from "../src/text.ts";

// The optional report a world's test or upload step may log before an upload: one block, never a failure.
export function bundleStampReport(bundlePath: string): string {
  const name = path.basename(bundlePath);
  if (!fs.existsSync(bundlePath)) return TEXT.checks.bundleMissing(bundlePath);
  const firstLine = fs.readFileSync(bundlePath, "utf8").split("\n", 1)[0] ?? "";
  if (!firstLine.startsWith(BUILD_BANNER)) return TEXT.checks.bundleUnstamped(name, firstLine);
  return readBuildBanner(firstLine) === null ? TEXT.checks.bundleStampUnreadable(name, firstLine) : "";
}
