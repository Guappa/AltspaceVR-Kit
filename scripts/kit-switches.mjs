// The creator's switches for every rule the kit enforces, in the page's package.json under "altspacevr-kit"; each is on unless set to false. The Unity tools read the same keys (KitSwitches.cs).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const SWITCHES = {
  skillHooks: "every agent hook the sync wires",
  skillCheck: "the yes/no skill check with each request",
  bakerGuard: "a bake or build with a baker other than the world's",
  compileGuard: "a bake while scripts or packages wait to compile",
  staleBakeGuard: "a build whose lightmaps no longer match the scene",
  checkedBuildGuard: "an agent's build while the saved scene is unchecked",
  checksBeforeDone: "ending an agent's turn after a save before the checks ran",
  worldAssetGuard: "a page or world build whose page lacks its world-asset attribute",
  spawnFloorGuard: "a build whose spawn has no floor",
  unbakedLightGuard: "a build shipping a Baked light without its bake (it ships switched off)",
};

export function switchOn(page, name) {
  const file = path.join(page, "package.json");
  if (!existsSync(file)) return true;
  return JSON.parse(readFileSync(file, "utf8"))["altspacevr-kit"]?.[name] !== false;
}
