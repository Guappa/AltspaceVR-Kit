import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { codeOnly } from "../checks/style-rules.ts";

const blanks = (text: string): string => text.replace(/[^\n]/g, " ");
// generous for one linear pass over these sizes, far below what a rescan from every opener takes
const LINEAR_MS = 500;

function timed(text: string): number {
  const started = performance.now();
  codeOnly(text);
  return performance.now() - started;
}

describe("codeOnly", () => {
  it("blanks comments, strings and templates and keeps the code, columns and newlines", () => {
    const text = "const a = \"x // y\"; // note\nlet b = `t\n${c}`; /* block\nmore */ d('q');";
    const expected = `const a = ${blanks('"x // y"')}; ${blanks("// note")}\nlet b = ${blanks("`t\n${c}`")}; ${blanks("/* block\nmore */")} d(${blanks("'q'")});`;
    assert.equal(codeOnly(text), expected);
  });

  it("keeps an escaped quote inside its string", () => {
    assert.equal(codeOnly('x = "a\\"b";'), `x = ${blanks('"a\\"b"')};`);
  });

  it("leaves an unclosed quote as code", () => {
    assert.equal(codeOnly("it's code\n"), "it's code\n");
  });

  it("stays linear on many unclosed comment openers", () => {
    assert.ok(timed(`/*${"a/*".repeat(200_000)}`) < LINEAR_MS);
  });

  it("stays linear on many unclosed, escaped quotes of every kind", () => {
    for (const quote of ['"', "'", "`"]) {
      assert.ok(timed(`${quote}${`\\${quote}`.repeat(200_000)}`) < LINEAR_MS, `quote ${quote}`);
    }
  });

  it("stays linear on a line of unclosed quotes", () => {
    assert.ok(timed(`${"' ".repeat(200_000)}\n`) < LINEAR_MS);
  });
});
