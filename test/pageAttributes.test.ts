import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { checkPageAttributes, pageAttributeProblem } from "../checks/page-attributes.ts";

describe("the world's HTML page attributes", () => {
  for (const html of [
    "<html world-asset>",
    '<html world-asset hide-space-info lang="en">',
    '<html lang="en" hide-space-info world-asset>',
    "<!doctype html><HTML WORLD-ASSET HIDE-SPACE-INFO>",
    "<html\nworld-asset\nlang='en'>",
    '<html title="a > b" world-asset>',
    '<html world-asset="https://world.example">',
    "<HTML WORLD-ASSET='HTTPS://world.example/scene'>",
    "<html world-asset=https://world.example>",
    '<html world-asset="https://[::1]:443/">',
  ]) {
    it(`accepts ${JSON.stringify(html)}`, () => assert.equal(pageAttributeProblem(html), null));
  }

  for (const [html, reason] of [
    ['<html hide-space-info lang="en">', "missing world-asset"],
    ["<html world-asset='host'>", "invalid value"],
    ['<html world-asset="">', "invalid value"],
    ["<html world-asset=host>", "invalid value"],
    ["<html world-asset = 'http://world.example'>", "invalid value"],
    ["<html world-asset='//world.example'>", "invalid value"],
    ["<html world-asset='https://'>", "invalid value"],
    ["<html world-asset='https://world.example:99999'>", "invalid value"],
    ["<html world-asset world-asset='host'>", "invalid value"],
    ["<body></body>", "No <html> start tag"],
    ["<!-- <html world-asset> --><html>", "missing world-asset"],
    ["<script>const text = '<html world-asset>';</script>", "No <html> start tag"],
    ["<html title='world-asset' data-world-asset>", "missing world-asset"],
  ]) {
    it(`rejects ${JSON.stringify(html)}`, () => {
      const problem = pageAttributeProblem(html!);
      assert.ok(problem);
      assert.ok(problem?.includes(reason!), problem ?? "Expected a page error");
      assert.match(problem, /players can fall/);
      assert.match(problem, /Put world-asset/);
      assert.match(problem, /publishing\.md#page-attributes/);
    });
  }

  it("checks the actual file and explains a missing file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-attributes-"));
    const file = path.join(root, "index.html");
    try {
      assert.match(checkPageAttributes(file) ?? "", /page file is missing/);
      fs.writeFileSync(file, "<html world-asset>");
      assert.equal(checkPageAttributes(file), null);
      fs.writeFileSync(file, "<html>");
      assert.match(checkPageAttributes(file) ?? "", /missing world-asset/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
