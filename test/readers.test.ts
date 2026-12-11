import assert from "node:assert/strict";
import { it } from "node:test";
import { isCount } from "../src/math/index.ts";

it("counts only whole numbers from 0 up to the largest safe integer", () => {
  assert.deepEqual(
    [0, 7, Number.MAX_SAFE_INTEGER].map((value) => isCount(value)),
    [true, true, true],
  );
  assert.deepEqual(
    [-1, 1.5, 2 ** 53, 1e300, Number.NaN, "3"].map((value) => isCount(value)),
    [false, false, false, false, false, false],
  );
});
