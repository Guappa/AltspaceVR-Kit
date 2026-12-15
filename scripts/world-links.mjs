// Whether a path in a world resolves, through links and junctions, to somewhere outside it.
import { existsSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";

// the sync deletes and writes at these paths, so one linked out of the world would have it do so elsewhere
export function leavesWorld(root, target) {
  let probe = target;
  while (!existsSync(probe)) {
    // a dangling link would have a write create its target wherever it points
    if (lstatSync(probe, { throwIfNoEntry: false })?.isSymbolicLink()) return true;
    probe = path.dirname(probe);
  }
  const inside = path.relative(realpathSync(root), realpathSync(probe));
  return inside.startsWith("..") || path.isAbsolute(inside);
}
