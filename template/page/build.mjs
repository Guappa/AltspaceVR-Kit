import { fileURLToPath } from "node:url";
import { buildPage } from "altspacevr-kit/build";

await buildPage({ root: fileURLToPath(new URL(".", import.meta.url)) });
