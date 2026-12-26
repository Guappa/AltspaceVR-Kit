import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { type Absence, watchAbsence } from "../src/net/absence.ts";

describe("a page that may have lost the room", () => {
  const room = new Set<string>();
  let reachedRoomAt = 0;
  let absence: Absence;

  const pass = (ms: number): void => {
    for (let waited = 0; waited < ms; waited += 500) {
      mock.timers.tick(500);
      absence.notice();
    }
  };

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: 100_000 });
    room.clear();
    room.add("host").add("guest");
    reachedRoomAt = 99_000;
    absence = watchAbsence(
      () => room,
      () => reachedRoomAt,
    );
    absence.notice();
  });
  afterEach(() => mock.timers.reset());

  it("was away when everyone left at once and the room never answered", () => {
    room.delete("guest");
    pass(8000);
    assert.equal(absence.justBack(), true);
  });

  it("was away also when a held-back stamp is answered before the others are listed again", () => {
    room.delete("guest");
    pass(2000);
    reachedRoomAt = Date.now() - 1000;
    pass(1000);
    room.add("guest");
    absence.notice();
    assert.equal(absence.justBack(), true);
  });

  it("was not away when the room kept answering after the last guest left", () => {
    room.delete("guest");
    pass(1000);
    reachedRoomAt = Date.now();
    pass(4000);
    room.add("newcomer");
    pass(500);
    assert.equal(absence.justBack(), false);
  });

  it("was not away when it was the only one here from the start", () => {
    room.delete("guest");
    absence = watchAbsence(
      () => room,
      () => reachedRoomAt,
    );
    pass(5000);
    assert.equal(absence.justBack(), false);
  });
});
