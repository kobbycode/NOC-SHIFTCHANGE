import assert from "node:assert/strict";
import test from "node:test";
import { modules, store } from "./formal-handover-transfer-fixtures.mjs";

// Pure derivations plus the in-memory transactional fixture. No SDK/network.
const load = modules({});
const domain = load("lib/operations/handover-form-v2-domain");
const signature = load("lib/operations/handover-form-v2-signature");

const start = "2026-11-16T06:00:00.000Z";
const end = "2026-11-16T14:00:00.000Z";
const at = (minutes) => new Date(Date.parse(start) + minutes * 60_000).toISOString();

const attendance = (overrides = {}) => ({
  id: "outgoing_out-a", shiftId: "outgoing", technicianId: "out-a", status: "present",
  participationAuthority: "primary", authorizationId: null, clockIn: start, clockOut: null,
  isProvisional: false, recordedAt: start, updatedAt: start, ...overrides,
});

const derive = (overrides = {}) => domain.deriveOutgoingAttendanceRow({
  uid: "out-a", name: "Outgoing Alpha", actorUid: "out-a",
  attendance: attendance(), shift: { scheduledStart: start, actualStart: start },
  lateReason: null, ...overrides,
});

test("Section B form document ids are deterministic per outgoing shift", () => {
  assert.equal(domain.createHandoverFormDocumentId("outgoing"), "form_v2_outgoing");
});

test("reported for duty prefers the personal clock-in and falls back to the shift join", () => {
  const withClockIn = derive();
  assert.equal(withClockIn.reportedForDuty, start);
  assert.equal(withClockIn.reportedForDutySource, "clock_in");
  const joinOnly = derive({ attendance: attendance({ clockIn: null }) });
  assert.equal(joinOnly.reportedForDuty, start);
  assert.equal(joinOnly.reportedForDutySource, "shift_join");
});

test("provisional, absent or missing attendance establishes no reporting time", () => {
  for (const input of [
    derive({ attendance: attendance({ isProvisional: true }) }),
    derive({ attendance: attendance({ status: "late" }) }),
    derive({ attendance: null }),
  ]) {
    assert.equal(input.reportedForDuty, null);
    assert.equal(input.lateReporting, "unknown");
    assert.equal(input.latenessMinutes, null);
  }
});

test("exactly the 15-minute grace is on time; one minute later is late", () => {
  const onTime = derive({ attendance: attendance({ clockIn: at(15), recordedAt: at(15) }) });
  assert.equal(onTime.lateReporting, "on_time");
  assert.equal(onTime.latenessMinutes, 0);
  const late = derive({ attendance: attendance({ clockIn: at(16), recordedAt: at(16) }) });
  assert.equal(late.lateReporting, "late");
  assert.equal(late.latenessMinutes, 16);
  assert.equal(late.mayRecordLateReason, true);
});

test("only the late technician's own row may record a late reason", () => {
  const partnerLate = derive({
    uid: "out-b", name: "Outgoing Beta", actorUid: "out-a",
    attendance: attendance({ id: "outgoing_out-b", technicianId: "out-b", clockIn: at(40), recordedAt: at(40) }),
  });
  assert.equal(partnerLate.lateReporting, "late");
  assert.equal(partnerLate.mayRecordLateReason, false);
  const ownOnTime = derive({ attendance: attendance({ clockIn: at(5), recordedAt: at(5) }) });
  assert.equal(ownOnTime.lateReporting, "on_time");
  assert.equal(ownOnTime.mayRecordLateReason, false);
});

test("worked hours are derived only when both personal clocks exist", () => {
  const open = derive();
  assert.equal(open.leavingDuty, null);
  assert.equal(open.hoursWorked, null);
  const closed = derive({ attendance: attendance({ clockOut: end }) });
  assert.equal(closed.leavingDuty, end);
  assert.equal(closed.hoursWorked, 8);
  const backwards = derive({ attendance: attendance({ clockOut: at(-30) }) });
  assert.equal(backwards.hoursWorked, null);
});

test("late reasons are trimmed and bounded", () => {
  assert.equal(domain.normalizeLateReason("  Traffic on the ring road.  "), "Traffic on the ring road.");
  for (const value of ["", "   ", null, 42, "x".repeat(domain.LATE_REASON_MAX_LENGTH + 1), "bad\u0000text"]) {
    assert.throws(() => domain.normalizeLateReason(value), (error) => error.status === 400);
  }
});

test("stored late reasons are read leniently for display but strictly for writes", () => {
  const form = {
    schema: "handover-form-v2", id: "form_v2_outgoing", outgoingShiftId: "outgoing",
    sectionB: { lateReasons: { "out-a": { reason: "Traffic", recordedAt: start, recordedBy: "out-a" } } },
    createdAt: start, updatedAt: start,
  };
  assert.deepEqual(structuredClone(domain.readHandoverFormLateReasons(form)), {
    "out-a": { reason: "Traffic", recordedAt: start, recordedBy: "out-a" },
  });
  assert.deepEqual(structuredClone(domain.readHandoverFormLateReasons({ schema: "handover-form-v2", sectionB: { lateReasons: {
    "out-a": { reason: "", recordedAt: start, recordedBy: "out-a" },
    "out-b": { reason: "Traffic", recordedAt: start, recordedBy: "out-a" },
  } } })), {});
  assert.deepEqual(structuredClone(domain.assertStoredHandoverForm({ value: form, outgoingShiftId: "outgoing" }).reasons),
    { "out-a": { reason: "Traffic", recordedAt: start, recordedBy: "out-a" } });
  assert.throws(() => domain.assertStoredHandoverForm({ value: { schema: "handover-form-v2" }, outgoingShiftId: "other" }),
    (error) => error.status === 409);
});

// ---------------------------------------------------------------------------
// Section C: the four dictated brands and their latest recorded observation.
// ---------------------------------------------------------------------------
const broadcastEvent = (overrides = {}) => ({
  id: "event-1", stationId: "joy-fm", kind: "broadcast", status: "on_air",
  occurredAt: at(30), createdAt: at(30), remarks: "", ...overrides,
});
const broadcastRows = (events, stations = domain.resolveBroadcastStations([])) =>
  structuredClone(domain.deriveBroadcastStatusRows({ stations, events }));

test("Section C lists the four dictated brands in order without configuration", () => {
  assert.deepEqual(structuredClone(domain.resolveBroadcastStations([])), [
    { id: "joy-fm", name: "Joy FM" },
    { id: "adom-fm", name: "Adom FM" },
    { id: "asempa-fm", name: "Asempa FM" },
    { id: "hitz-fm", name: "Hitz FM" },
  ]);
  const rows = broadcastRows([]);
  assert.deepEqual(rows.map((row) => row.stationName), ["Joy FM", "Adom FM", "Asempa FM", "Hitz FM"]);
  assert.deepEqual(rows.map((row) => row.status), [null, null, null, null]);
});

test("Section C uses configured brand names and appends extra enabled stations", () => {
  const stations = domain.resolveBroadcastStations([
    { id: "joy-fm", name: "Joy 99.7 FM", enabled: true },
    { id: "adom-fm", name: "Adom", enabled: false },
    { id: "kessben-fm", name: "Kessben FM", enabled: true },
    { id: "bad/id", name: "Broken", enabled: true },
  ]);
  assert.deepEqual(structuredClone(stations).map((station) => station.name),
    ["Joy 99.7 FM", "Adom FM", "Asempa FM", "Hitz FM", "Kessben FM"]);
});

test("Section C reports each brand's latest observation and trims its remark", () => {
  const rows = broadcastRows([
    broadcastEvent({ id: "a", occurredAt: at(10), createdAt: at(10), status: "off_air", remarks: "old" }),
    broadcastEvent({ id: "b", occurredAt: at(40), createdAt: at(40), status: "degraded", remarks: "  dropouts  " }),
    broadcastEvent({ id: "c", stationId: "hitz-fm", occurredAt: at(35), createdAt: at(35), status: "on_air", remarks: "" }),
    broadcastEvent({ id: "d", stationId: "hitz-fm", occurredAt: at(30), createdAt: at(30), status: "off_air" }),
  ]);
  const byStation = Object.fromEntries(rows.map((row) => [row.stationId, row]));
  assert.deepEqual(byStation["joy-fm"],
    { stationId: "joy-fm", stationName: "Joy FM", status: "degraded", remark: "dropouts" });
  assert.deepEqual(byStation["hitz-fm"],
    { stationId: "hitz-fm", stationName: "Hitz FM", status: "on_air", remark: null });
  assert.equal(byStation["adom-fm"].status, null);
  assert.equal(byStation["asempa-fm"].remark, null);
});

test("Section C orders ties by record time and then event identity", () => {
  const byCreated = broadcastRows([
    broadcastEvent({ id: "b", occurredAt: at(20), createdAt: at(21), status: "on_air" }),
    broadcastEvent({ id: "a", occurredAt: at(20), createdAt: at(22), status: "degraded" }),
  ]);
  assert.equal(byCreated[0].status, "degraded");
  const byIdentity = broadcastRows([
    broadcastEvent({ id: "a", occurredAt: at(20), createdAt: at(22), status: "on_air" }),
    broadcastEvent({ id: "b", occurredAt: at(20), createdAt: at(22), status: "degraded" }),
  ]);
  assert.equal(byIdentity[0].status, "degraded");
});

test("Section C ignores malformed and non-broadcast events", () => {
  const rows = broadcastRows([
    { id: "x", stationId: "joy-fm", kind: "incident", status: "on_air" },
    broadcastEvent({ id: "y", status: "unknown" }),
    broadcastEvent({ id: "z", stationId: "unlisted-fm" }),
    broadcastEvent({ id: "w", occurredAt: "not-a-date" }),
  ]);
  assert.deepEqual(rows.map((row) => row.status), [null, null, null, null]);
});

// ---------------------------------------------------------------------------
// Section D: every recorded fault/activity at its latest revision.
// ---------------------------------------------------------------------------
const incidentEvent = (overrides = {}) => ({
  kind: "incident", recordId: "record-1", revision: 1, title: "Studio link dropouts",
  description: "The studio link dropped three times.", occurredAt: at(60),
  actionTaken: "Escalated to transmission.", status: "open", ...overrides,
});
const faultRows = (events) => structuredClone(domain.deriveFaultActivityRows(events));

test("Section D shows each record at its latest revision, not its first report", () => {
  const rows = faultRows([
    incidentEvent({ revision: 2, actionTaken: "  Switched to the backup link.  ", status: "resolved" }),
    incidentEvent({ revision: 1, actionTaken: "Escalated to transmission.", status: "open" }),
    incidentEvent({ recordId: "record-2", occurredAt: at(90), title: "Generator load test",
      description: "Planned generator load test.", actionTaken: "Monitoring load readings.",
      status: "investigating" }),
  ]);
  assert.deepEqual(rows, [
    {
      recordId: "record-1", title: "Studio link dropouts",
      description: "The studio link dropped three times.", occurredAt: at(60),
      actionTaken: "Switched to the backup link.", status: "resolved",
    },
    {
      recordId: "record-2", title: "Generator load test",
      description: "Planned generator load test.", occurredAt: at(90),
      actionTaken: "Monitoring load readings.", status: "investigating",
    },
  ]);
});

test("Section D orders records by detection time and then record identity", () => {
  const rows = faultRows([
    incidentEvent({ recordId: "b-record", occurredAt: at(120) }),
    incidentEvent({ recordId: "a-record", occurredAt: at(60) }),
    incidentEvent({ recordId: "c-record", occurredAt: at(60) }),
  ]);
  assert.deepEqual(rows.map((row) => row.recordId), ["a-record", "c-record", "b-record"]);
});

test("Section D ignores malformed and non-incident events", () => {
  assert.deepEqual(faultRows([]), []);
  const rows = faultRows([
    incidentEvent({ kind: "broadcast", status: "on_air" }),
    incidentEvent({ recordId: "" }),
    incidentEvent({ title: "  " }),
    incidentEvent({ description: "" }),
    incidentEvent({ actionTaken: null }),
    incidentEvent({ status: "unknown" }),
    incidentEvent({ revision: 0 }),
    incidentEvent({ revision: 1.5 }),
    incidentEvent({ occurredAt: "not-a-date" }),
    incidentEvent({ recordId: "kept" }),
  ]);
  assert.deepEqual(rows.map((row) => row.recordId), ["kept"]);
});

test("Section D never moves backwards from a later revision to an earlier one", () => {
  const rows = faultRows([
    incidentEvent({ revision: 3, status: "resolved" }),
    incidentEvent({ revision: 1, status: "open" }),
    incidentEvent({ revision: 2, status: "monitoring" }),
  ]);
  assert.equal(rows[0].status, "resolved");
  assert.equal(rows[0].revision, undefined);
});

// ---------------------------------------------------------------------------
// Section E: every outside broadcast at its latest revision.
// ---------------------------------------------------------------------------
const outsideBroadcastEvent = (overrides = {}) => ({
  kind: "outside_broadcast", recordId: "ob-1", revision: 1, title: "Outside van feed",
  eventName: "Community outreach", location: "Accra mall", runningStatus: "running", technicalIssues: "Packet loss.",
  occurredAt: at(120), ...overrides,
});
const outsideBroadcastRows = (events) =>
  structuredClone(domain.deriveOutsideBroadcastRows(events));

test("Section E shows each outside broadcast at its latest revision", () => {
  const rows = outsideBroadcastRows([
    outsideBroadcastEvent({ revision: 2, runningStatus: "ended",
      technicalIssues: "  Packet loss cleared after swapping the return encoder.  " }),
    outsideBroadcastEvent({ revision: 1, runningStatus: "running",
      technicalIssues: "Packet loss." }),
    outsideBroadcastEvent({ recordId: "ob-2", occurredAt: at(180), title: "Remote breakfast link",
      eventName: "Breakfast remote", location: "Adom FM car park", runningStatus: "planned", technicalIssues: "" }),
  ]);
  assert.deepEqual(rows, [
    {
      recordId: "ob-1", title: "Outside van feed", eventName: "Community outreach", location: "Accra mall",
      runningStatus: "ended",
      technicalIssues: "Packet loss cleared after swapping the return encoder.",
      remarks: "", occurredAt: at(120),
    },
    {
      recordId: "ob-2", title: "Remote breakfast link", eventName: "Breakfast remote", location: "Adom FM car park",
      runningStatus: "planned", technicalIssues: "",
      remarks: "", occurredAt: at(180),
    },
  ]);
});

test("Section E orders outside broadcasts by report time and then record identity", () => {
  const rows = outsideBroadcastRows([
    outsideBroadcastEvent({ recordId: "b-record", occurredAt: at(180) }),
    outsideBroadcastEvent({ recordId: "a-record", occurredAt: at(120) }),
    outsideBroadcastEvent({ recordId: "c-record", occurredAt: at(120) }),
  ]);
  assert.deepEqual(rows.map((row) => row.recordId), ["a-record", "c-record", "b-record"]);
});

test("Section E ignores malformed and non-outside-broadcast events", () => {
  assert.deepEqual(outsideBroadcastRows([]), []);
  const rows = outsideBroadcastRows([
    outsideBroadcastEvent({ kind: "incident" }),
    outsideBroadcastEvent({ kind: "no_ob" }),
    outsideBroadcastEvent({ recordId: "" }),
    outsideBroadcastEvent({ title: "  " }),
    outsideBroadcastEvent({ location: "" }),
    outsideBroadcastEvent({ technicalIssues: null }),
    outsideBroadcastEvent({ runningStatus: "unknown" }),
    outsideBroadcastEvent({ revision: 0 }),
    outsideBroadcastEvent({ occurredAt: "not-a-date" }),
    outsideBroadcastEvent({ recordId: "kept" }),
  ]);
  assert.deepEqual(rows.map((row) => row.recordId), ["kept"]);
});

// ---------------------------------------------------------------------------
// Section F: pending tasks, each under its own item title.
// ---------------------------------------------------------------------------
const pendingTask = (overrides = {}) => ({
  id: "task-1", shiftId: "outgoing", title: "Replace the standby transmitter valve",
  description: "Source and fit a replacement valve.", status: "open", priority: "high",
  sectionId: null, createdBy: "out-a", createdAt: at(90), updatedAt: at(90), ...overrides,
});
const taskAssignment = (overrides = {}) => ({
  id: "assignment-1", taskId: "task-1", technicianId: "out-a", responsibility: "lead",
  acceptanceStatus: "accepted", acceptedAt: at(90), rejectedAt: null, rejectionReason: null,
  assignedAt: at(90), responsibilityStatus: "active", releasedAt: null, releasedBy: null,
  transferredTo: null, ...overrides,
});
const taskRows = (tasks, assignments, technicianNames = {
  "out-a": "Outgoing Alpha", "out-b": "Outgoing Beta",
}) => structuredClone(domain.derivePendingTaskRows({ tasks, assignments, technicianNames }));

test("Section F lists unfinished tasks with their description and responsible technicians", () => {
  const rows = taskRows([
    pendingTask({ title: "  Replace the standby transmitter valve  ",
      description: "  Source and fit a replacement valve.  " }),
    pendingTask({ id: "task-2", status: "in_progress", title: "Update the transmitter log",
      description: "Record the week's readings." }),
    pendingTask({ id: "task-3", status: "pending_verification", title: "Verify the spare mast lamp",
      description: "" }),
    pendingTask({ id: "task-4", status: "completed", title: "Completed task", description: "Done." }),
    pendingTask({ id: "task-5", status: "cancelled", title: "Cancelled task", description: "Gone." }),
  ], [
    taskAssignment({ id: "assignment-b", technicianId: "out-b", responsibility: "support" }),
    taskAssignment(),
    taskAssignment({ id: "assignment-c", taskId: "task-1", technicianId: "out-a",
      responsibilityStatus: "released", releasedAt: at(120), releasedBy: "admin" }),
    taskAssignment({ id: "assignment-d", taskId: "task-2", technicianId: "unknown-uid" }),
  ]);
  assert.deepEqual(rows, [
    {
      taskId: "task-1", item: "Replace the standby transmitter valve",
      task: "Source and fit a replacement valve.",
      assignedTo: ["Outgoing Alpha", "Outgoing Beta"],
    },
    {
      taskId: "task-2", item: "Update the transmitter log",
      task: "Record the week's readings.", assignedTo: ["Unnamed technician"],
    },
    {
      taskId: "task-3", item: "Verify the spare mast lamp",
      task: "", assignedTo: [],
    },
  ]);
});

test("Section F orders tasks by creation time and then task identity", () => {
  const rows = taskRows([
    pendingTask({ id: "b-task", createdAt: at(120) }),
    pendingTask({ id: "a-task", createdAt: at(90) }),
    pendingTask({ id: "c-task", createdAt: at(90) }),
  ], []);
  assert.deepEqual(rows.map((row) => row.taskId), ["a-task", "c-task", "b-task"]);
});

test("Section F ignores malformed tasks and assignments for unknown tasks", () => {
  assert.deepEqual(taskRows([], []), []);
  const rows = taskRows([
    { title: "Missing id" },
    pendingTask({ id: "" }),
    pendingTask({ title: "  " }),
    pendingTask({ description: null }),
    pendingTask({ status: "unknown" }),
    pendingTask({ id: "kept", createdAt: "not-a-date" }),
  ], [
    taskAssignment({ taskId: "unknown-task", technicianId: "out-a" }),
    taskAssignment({ taskId: "kept", technicianId: "out-a" }),
  ]);
  assert.deepEqual(rows, [{ taskId: "kept", item: "Replace the standby transmitter valve",
    task: "Source and fit a replacement valve.", assignedTo: ["Outgoing Alpha"] }]);
});

// ---------------------------------------------------------------------------
// Section G: signature record, one line per participant on each side.
// ---------------------------------------------------------------------------
const signatureRows = (outgoingNames, incomingNames) =>
  structuredClone(signature.deriveSignatureParticipants({ outgoingNames, incomingNames }));

test("Section G names both outgoing and both incoming participants in pair order", () => {
  assert.deepEqual(signatureRows(["Outgoing Alpha", "Outgoing Beta"], ["Incoming Alpha", "Incoming Beta"]), [
    { side: "outgoing", name: "Outgoing Alpha" },
    { side: "outgoing", name: "Outgoing Beta" },
    { side: "incoming", name: "Incoming Alpha" },
    { side: "incoming", name: "Incoming Beta" },
  ]);
});

test("Section G trims names and labels a missing incoming selection", () => {
  assert.deepEqual(signatureRows(["  Outgoing Alpha  ", ""], []), [
    { side: "outgoing", name: "Outgoing Alpha" },
    { side: "outgoing", name: "Unnamed technician" },
  ]);
  assert.deepEqual(signatureRows([], ["   "]), [{ side: "incoming", name: "Not yet selected" }]);
});

test("Section G renders no participant lines before any names are known", () => {
  assert.deepEqual(signatureRows([], []), []);
});

// ---------------------------------------------------------------------------
// Writer: actor-derived authority, re-derived lateness, form-only writes.
// ---------------------------------------------------------------------------
function writerFixture({ clockIn = at(25), actorUid = "out-a", status = "handover_pending" } = {}) {
  const fixture = store();
  const user = (uid) => ({ uid, role: "technician", status: "active", statusOperation: null, mustChangePassword: false, fullName: uid });
  fixture.records.set("users/out-a", user("out-a"));
  fixture.records.set("users/out-b", user("out-b"));
  fixture.records.set("users/out-c", user("out-c"));
  fixture.records.set("technician_pairs/out-pair", {
    id: "out-pair", technicianIds: ["out-a", "out-b"], status: "active", createdBy: "admin",
    createdAt: start, updatedAt: start, deactivatedAt: null, deactivatedBy: null,
  });
  fixture.records.set("shifts/outgoing", {
    id: "outgoing", status, permanentPairId: "out-pair", primaryTechnicianIds: ["out-a", "out-b"],
    operationalSlotToken: "token", shiftType: "morning", scheduledStart: start, scheduledEnd: end,
    actualStart: start, actualEnd: null,
  });
  fixture.records.set("shift_attendance/outgoing_out-a", attendance({ clockIn, recordedAt: clockIn }));
  const record = fixture.load("lib/operations/handover-form-v2-firestore").recordOutgoingLateReason;
  return { ...fixture, record, actorUid };
}

test("a late technician's own reason is stored as form data with an audit record", async () => {
  const fixture = writerFixture();
  const result = await fixture.record({ outgoingShiftId: "outgoing", actorUid: fixture.actorUid, lateReason: "  Traffic on the ring road. " });
  assert.equal(result.lateReason.reason, "Traffic on the ring road.");
  assert.equal(result.lateReason.recordedBy, "out-a");
  assert.equal(result.reportedForDuty, at(25));
  assert.equal(result.latenessMinutes, 25);
  const form = fixture.records.get("handover_forms_v2/form_v2_outgoing");
  assert.equal(form.schema, "handover-form-v2");
  assert.equal(form.outgoingShiftId, "outgoing");
  assert.equal(form.sectionB.lateReasons["out-a"].reason, "Traffic on the ring road.");
  const audits = [...fixture.records.entries()].filter(([path]) => path.startsWith("audit_logs/"));
  assert.equal(audits.length, 1);
  assert.equal(audits[0][1].action, "EQUAL_SHIFT_HANDOVER_FORM_LATE_REASON_RECORDED_V2");
  assert.equal(fixture.records.get("shifts/outgoing").status, "handover_pending");
  assert.equal(fixture.records.get("shift_attendance/outgoing_out-a").clockOut, null);
});

test("an on-time technician cannot record a late reason", async () => {
  const fixture = writerFixture({ clockIn: at(10) });
  await assert.rejects(
    fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "Traffic" }),
    (error) => error.status === 409 && /not late/.test(error.message),
  );
  assert.equal(fixture.records.has("handover_forms_v2/form_v2_outgoing"), false);
});

test("a technician outside the outgoing pair cannot record Section B", async () => {
  const fixture = writerFixture();
  await assert.rejects(
    fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-c", lateReason: "Traffic" }),
    (error) => error.status === 403,
  );
  assert.equal(fixture.records.has("handover_forms_v2/form_v2_outgoing"), false);
});

test("Section B is only writable while the handover is pending", async () => {
  for (const status of ["active", "completed"]) {
    const fixture = writerFixture({ status });
    await assert.rejects(
      fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "Traffic" }),
      (error) => error.status === 409,
    );
  }
});

test("a blank late reason is rejected before any write", async () => {
  const fixture = writerFixture();
  await assert.rejects(
    fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "   " }),
    (error) => error.status === 400,
  );
  assert.equal(fixture.records.has("handover_forms_v2/form_v2_outgoing"), false);
});

test("a corrected reason preserves the colleague's stored reason and the form identity", async () => {
  const fixture = writerFixture();
  await fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "First reason" });
  const first = fixture.records.get("handover_forms_v2/form_v2_outgoing");
  fixture.records.set("handover_forms_v2/form_v2_outgoing", {
    ...first,
    sectionB: { lateReasons: { ...first.sectionB.lateReasons,
      "out-b": { reason: "Partner's reason", recordedAt: start, recordedBy: "out-b" } } },
  });
  await fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "Corrected reason" });
  const form = fixture.records.get("handover_forms_v2/form_v2_outgoing");
  assert.equal(form.sectionB.lateReasons["out-a"].reason, "Corrected reason");
  assert.equal(form.sectionB.lateReasons["out-b"].reason, "Partner's reason");
  assert.equal(form.createdAt, first.createdAt);
});

test("a malformed stored form fails closed instead of being rewritten", async () => {
  const fixture = writerFixture();
  fixture.records.set("handover_forms_v2/form_v2_outgoing", { schema: "wrong-schema" });
  await assert.rejects(
    fixture.record({ outgoingShiftId: "outgoing", actorUid: "out-a", lateReason: "Traffic" }),
    (error) => error.status === 409 && /administrator review/.test(error.message),
  );
  assert.deepEqual(fixture.records.get("handover_forms_v2/form_v2_outgoing"), { schema: "wrong-schema" });
});
