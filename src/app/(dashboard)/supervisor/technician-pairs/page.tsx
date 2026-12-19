import { requireUser } from "@/lib/auth/session";
import { SupervisorPageHeader } from "@/components/layout/supervisor-page-header";
import { SupervisorTechnicianPairWorkspace } from "@/components/technician-pairs/supervisor-technician-pair-workspace";

export default async function SupervisorPage() {
  await requireUser(["supervisor"]);
  return (
    <div className="supervisor-workspace space-y-6">
      <SupervisorPageHeader title="Technician pairs" description="Manage permanent pairs and their additional morning technicians." area="pairs" />
      <SupervisorTechnicianPairWorkspace />
    </div>
  );
}
