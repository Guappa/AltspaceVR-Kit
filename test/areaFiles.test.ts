import assert from "node:assert/strict";
import { describe, it } from "node:test";
import areaFiles from "../template/area-files/worker.ts";

const FILE = "0123456789";
const ETAG = '"v1"';
const asked: (string | null)[] = [];
const env = {
  ASSETS: {
    fetch(request: Request): Promise<Response> {
      asked.push(request.headers.get("Range"));
      const isThere = request.url.endsWith("/town.bee");
      return Promise.resolve(new Response(isThere ? FILE : "no", { status: isThere ? 200 : 404, headers: { ETag: ETAG } }));
    },
  },
};
const ask = (headers: Record<string, string>, file = "town.bee"): Promise<Response> =>
  areaFiles.fetch(new Request(`https://files.example/${file}`, { headers }), env);

describe("the area files host", () => {
  it("answers a range with just that part", async () => {
    for (const [range, part, place] of [
      ["bytes=0-3", "0123", "bytes 0-3/10"],
      ["bytes=7-", "789", "bytes 7-9/10"],
      ["bytes=-2", "89", "bytes 8-9/10"],
      ["bytes=8-99", "89", "bytes 8-9/10"],
    ] as const) {
      const answer = await ask({ Range: range });
      assert.equal(answer.status, 206);
      assert.equal(answer.headers.get("Content-Range"), place);
      assert.equal(await answer.text(), part);
    }
    assert.ok(asked.every((range) => range === null));
  });

  it("refuses a range past the end and says how long the file is", async () => {
    const answer = await ask({ Range: "bytes=10-" });
    assert.equal(answer.status, 416);
    assert.equal(answer.headers.get("Content-Range"), "bytes */10");
  });

  it("sends the whole file without a range, for one it can't read, and when the file has changed since", async () => {
    const wholeFileAsks: Record<string, string>[] = [
      {},
      { Range: "lines=1-2" },
      { Range: "bytes=0-1,4-5" },
      { Range: "bytes=0-3", "If-Range": '"v0"' },
    ];
    for (const headers of wholeFileAsks) {
      const answer = await ask(headers);
      assert.equal(answer.status, 200);
      assert.equal(await answer.text(), FILE);
    }
    assert.equal((await ask({ Range: "bytes=0-3", "If-Range": ETAG })).status, 206);
  });

  it("passes on that a file is missing", async () => {
    assert.equal((await ask({ Range: "bytes=0-3" }, "cave.bee")).status, 404);
  });
});
