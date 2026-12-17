import assert from "node:assert/strict";
import { it } from "node:test";
import { liveHostPage } from "../build/live-host.ts";

it("rewrites only the live-host attributes, preserving comments, inline scripts, snippets and script query", () => {
  const snippets = '<!-- snippets --><bs-snippet slug="example"><script src="script.js"></script></bs-snippet>';
  const inline = "<script>const text = \"<base href='fake'>\";</script>";
  const source = `<html world-asset lang=en><head><base href="/" target="_self"><script src="script.js?v=2" defer></script>${inline}</head><body>${snippets}</body></html>`;
  const result = liveHostPage(source, "https://world.example");
  assert.equal(
    result,
    source
      .replace("world-asset", 'world-asset="https://world.example"')
      .replace('href="/"', 'href="https://world.example/"')
      .replace('src="script.js?v=2"', 'src="https://world.example/script.js?v=2"'),
  );
  assert.equal(liveHostPage(result, "https://world.example/"), result);
  assert.throws(() => liveHostPage(source, "http://world.example"), /absolute https/);
  assert.throws(() => liveHostPage(source, "https://world.example/path"), /only the world's https host/);
  assert.throws(() => liveHostPage("<html world-asset><head></head>", "https://world.example"), /no script.js tag/);
  assert.match(
    liveHostPage('<html world-asset><head><script src="script.js"></script></head>', "https://world.example"),
    /<head>\n {4}<base href="https:\/\/world.example\/">/,
  );
});
