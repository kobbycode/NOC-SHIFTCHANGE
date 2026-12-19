import assert from "node:assert/strict";
import test from "node:test";
import { coverageScope, isWeekendCoverageDate, morningCoverageDate, morningCoverageState } from "../src/lib/scheduling/morning-coverage.ts";

test("weekday mornings use the shared roster", () => {
  for (const date of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
    assert.deepEqual(coverageScope("morning", date + "T08:00:00Z"), { kind: "weekday", date });
  }
});
test("Saturday and Sunday require date-specific coverage", () => {
  for (const date of ["2026-12-19", "2026-12-20"]) {
    assert.equal(isWeekendCoverageDate(date), true);
    assert.deepEqual(coverageScope("morning", date + "T08:00:00Z"), { kind: "weekend", date });
  }
});
test("night shifts never use morning coverage", () => {
  assert.equal(coverageScope("night", "2026-12-19T17:00:00Z"), null);
});
test("invalid and weekday dates cannot be used for weekend coverage", () => {
  for (const value of ["", "2026-12-18", "2026-02-30", "2026-13-01", "2026-12-19T08:00:00Z"]) {
    assert.equal(isWeekendCoverageDate(value), false);
  }
  assert.throws(() => morningCoverageDate("not a date"));
});
test("check-in respects roster membership, absence and existing attendance", () => {
  const base = { listed: true, activeTechnician: true, paired: false, hasAttendance: false, markedAbsent: false };
  assert.equal(morningCoverageState(base), "ready");
  assert.equal(morningCoverageState({ ...base, listed: false }), "not_eligible");
  assert.equal(morningCoverageState({ ...base, activeTechnician: false }), "not_eligible");
  assert.equal(morningCoverageState({ ...base, paired: true }), "not_eligible");
  assert.equal(morningCoverageState({ ...base, markedAbsent: true }), "absent");
  assert.equal(morningCoverageState({ ...base, hasAttendance: true }), "present");
});
