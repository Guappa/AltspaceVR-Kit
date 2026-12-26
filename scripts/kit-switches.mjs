// The creator's switches for every rule the kit enforces, in the page's package.json under "altspacevr-kit", or for every world on the computer in ~/.altspacevr-kit.json; each is on unless set to false, and the world's own setting wins. The Unity tools read the same keys (KitSwitches.cs).
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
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
  askBeforeBake: "an agent's bake before the creator says yes",
  handEditGuard: "a generator's rebuild over objects edited by hand since its last run",
};

export const COMPUTER_SWITCHES_FILE = ".altspacevr-kit.json";

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

export function switchOn(page, name) {
  const world = readJson(path.join(page, "package.json"))["altspacevr-kit"]?.[name];
  if (typeof world === "boolean") return world;
  return readJson(path.join(os.homedir(), COMPUTER_SWITCHES_FILE))[name] !== false;
}
