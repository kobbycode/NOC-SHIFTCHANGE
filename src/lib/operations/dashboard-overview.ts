import "server-only";
import type { AppUser } from "@/types/auth";
import { getOperationalCollections } from "./collections";
import { assertOperationalShiftControl } from "./operational-shift-control-state";
import { readOperationStations } from "./shift-operations";
import { ShiftOperationsError } from "./shift-operations-domain";

export async function getDashboardOverview(actor: AppUser) {
  const { db, shifts, shiftMembers, shiftAttendance, tasks, handovers, operationalShiftControl } = getOperationalCollections();
  return db.runTransaction(async transaction => {
    const profile = (await transaction.get(db.collection("users").doc(actor.uid))).data();
    if (!profile || !["admin", "supervisor"].includes(actor.role) || profile.role !== actor.role || profile.status !== "active" || profile.mustChangePassword !== false || profile.statusOperation != null) throw new ShiftOperationsError("Dashboard access denied.", 403);
    const controlDocument = await transaction.get(operationalShiftControl.doc("global"));
    const control = controlDocument.exists ? assertOperationalShiftControl(controlDocument.data()) : null;
    let currentShift = "No current shift", techniciansOnDuty = 0;
    let scheduledEnd: string | null = null;
    const recentActivity: { id: string; kind: "task" | "shift" | "handover"; label: string; at: string }[] = [];
    function addActivity(id: string, kind: "task" | "shift" | "handover", label: string, at: unknown) {
      if (typeof at === "string" && Number.isFinite(Date.parse(at))) recentActivity.push({ id, kind, label, at });
    }
    if (control?.slotStatus === "consumed" && control.shiftId) {
      const shift = (await transaction.get(shifts.doc(control.shiftId))).data();
      if (!shift || shift.id !== control.shiftId || shift.status !== control.shiftStatus || shift.operationalSlotToken !== control.slotToken) throw new ShiftOperationsError("Current shift ownership is inconsistent.", 409);
      scheduledEnd = typeof shift.scheduledEnd === "string" ? shift.scheduledEnd : null;
      addActivity("shift-" + control.shiftId, "shift", "Current shift created", shift.createdAt);
      currentShift = `${String(shift.shiftType)} · ${String(shift.status).replaceAll("_", " ")}`;
      const members = (await transaction.get(shiftMembers.where("shiftId", "==", control.shiftId))).docs.map(doc => doc.data());
      const attendance = (await transaction.get(shiftAttendance.where("shiftId", "==", control.shiftId))).docs.map(doc => doc.data());
      techniciansOnDuty = new Set(attendance.filter(record => record.status === "present" && members.some(member => member.technicianId === record.technicianId && member.leftAt === null)).map(record => record.technicianId)).size;
    }
    const taskDocs = (await transaction.get(tasks)).docs;
    const openTasks = taskDocs.filter(doc => !["completed", "cancelled"].includes(doc.data().status)).length;
    for (const doc of taskDocs) {
      const task = doc.data();
      const title = typeof task.title === "string" ? task.title.slice(0, 100) : "Operational task";
      addActivity("task-" + doc.id, "task", "Task created · " + title, task.createdAt);
    }
    const handoverDocs = (await transaction.get(handovers.where("lifecycleStatus", "==", "collecting_confirmations"))).docs;
    const pendingHandovers = handoverDocs.length;
    for (const doc of handoverDocs) {
      addActivity("handover-" + doc.id, "handover", "Handover awaiting confirmation", doc.data().createdAt);
    }
    recentActivity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const totalUsers = actor.role === "admin" ? (await transaction.get(db.collection("users"))).size : null;
    const stations = actor.role === "admin" ? (await readOperationStations(transaction)).length : null;
    return { currentShift, techniciansOnDuty, openTasks, pendingHandovers, totalUsers, stations, scheduledEnd, recentActivity: recentActivity.slice(0, 6) };
  });
}
