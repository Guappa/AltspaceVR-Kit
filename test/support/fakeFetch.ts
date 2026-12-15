import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

interface FakeResponse {
  status?: number;
  body: Buffer | string;
}

// Node arguments that make a child process's fetch answer from `responses` by URL, and 404 for any other URL.
export function fakeFetch(folder: string, responses: Record<string, FakeResponse>): string[] {
  const table = Object.fromEntries(
    Object.entries(responses).map(([url, { status = 200, body }]) => [
      url,
      { status, body: Buffer.from(body).toString("base64") },
    ]),
  );
  const tableFile = path.join(folder, "fake-responses.json");
  fs.writeFileSync(tableFile, JSON.stringify(table));
  const preload = path.join(folder, "fake-fetch.mjs");
  fs.writeFileSync(
    preload,
    [
      'import fs from "node:fs";',
      `const table = JSON.parse(fs.readFileSync(${JSON.stringify(tableFile)}, "utf8"));`,
      "globalThis.fetch = async (url) => {",
      "  const found = table[url];",
      '  return found ? new Response(Buffer.from(found.body, "base64"), { status: found.status }) : new Response("", { status: 404 });',
      "};",
    ].join("\n"),
  );
  return [`--import=${pathToFileURL(preload).href}`];
}
