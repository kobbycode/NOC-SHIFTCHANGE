import { requireUser } from "@/lib/auth/session";
import { SupervisorPageHeader } from "@/components/layout/supervisor-page-header";
import { SupervisorShiftWorkspace } from "@/components/shifts/supervisor-shift-workspace";

export default async function SupervisorPage() {
  await requireUser(["supervisor"]);
  return (
    <div className="supervisor-workspace space-y-6">
      <SupervisorPageHeader title="Shift management" description="Schedule shifts and review technician coverage." area="shifts" />
      <SupervisorShiftWorkspace />
    </div>
  );
}
