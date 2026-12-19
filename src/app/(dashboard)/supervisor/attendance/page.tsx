import { requireUser } from "@/lib/auth/session";
import { SupervisorPageHeader } from "@/components/layout/supervisor-page-header";
import { SupervisorAttendanceWorkspace } from "@/components/attendance/supervisor-attendance-workspace";

export default async function SupervisorPage() {
  await requireUser(["supervisor"]);
  return (
    <div className="supervisor-workspace space-y-6">
      <SupervisorPageHeader title="Attendance" description="Review who was present for each shift." area="attendance" />
      <SupervisorAttendanceWorkspace />
    </div>
  );
}
