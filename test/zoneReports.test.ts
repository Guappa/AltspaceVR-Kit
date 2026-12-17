import assert from "node:assert/strict";
import { it } from "node:test";
import { installZoneReports, zoneReports } from "../src/sdk/zoneReports.ts";

it("replays the latest valid zone state to each listener and detaches separately", () => {
  const reports = zoneReports(["area"]);
  reports.report("area", 1);
  reports.report("area", 0);
  reports.report("area", "true");
  reports.report("unknown", 1);
  const first: boolean[] = [];
  const second: boolean[] = [];
  const stop = reports.listen("area", (value) => first.push(value));
  reports.listen("area", (value) => second.push(value));
  reports.report("area", true);
  reports.report("area", true);
  stop();
  reports.report("area", false);
  reports.dispose();
  reports.report("area", true);
  reports.listen("area", (value) => second.push(value));
  assert.deepEqual(first, [false, true]);
  assert.deepEqual(second, [false, true, false]);
});

it("restores a callback descriptor without removing somebody else's later binding", () => {
  const original = (): void => {};
  const target = { reportZone: original };
  const previous = Object.getOwnPropertyDescriptor(target, "reportZone");
  const installed = installZoneReports(target, "reportZone", ["area"]);
  assert.notEqual(target.reportZone, original);
  installed.dispose();
  assert.deepEqual(Object.getOwnPropertyDescriptor(target, "reportZone"), previous);
  const next = installZoneReports(target, "reportZone", []);
  Object.defineProperty(target, "reportZone", { value: original });
  next.dispose();
  assert.equal(target.reportZone, original);
  Object.defineProperty(target, "fixed", { value: original });
  assert.throws(() => installZoneReports(target, "fixed", []), /reserved/);
});
