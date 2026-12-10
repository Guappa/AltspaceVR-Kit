import { GAMES } from "../games.ts";
import { sideQuestKeys, signatureVerifier } from "../roleKeys.ts";
import { startServer } from "./server.ts";

const DEFAULT_PORT = 3000;

function setting(name: string): string {
  const value = process.env[name];
  if (value) return value;
  console.error(
    `Score server: ${name} is not set. Set WORLD_ID (the world's id) and WORLD_ADDRESS (my-world in my-world.worldspace.host) in the app's environment, then start it again.`,
  );
  process.exit(1);
}

const running = await startServer({
  worldId: setting("WORLD_ID"),
  worldAddress: setting("WORLD_ADDRESS"),
  games: GAMES,
  verifySignature: signatureVerifier(sideQuestKeys()),
  dataDir: process.env.DATA_DIR ?? "data",
  port: Number(process.env.PORT ?? DEFAULT_PORT),
});
console.log(`Score server: listening at ${running.url}`);
