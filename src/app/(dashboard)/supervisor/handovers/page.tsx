import { getCurrentUser } from "@/lib/auth/session";
import { getHandoverWorkspace, v2WorkspaceEnabled } from "@/lib/operations/handover-workspace";
import { SupervisorHandoverWorkspace } from "@/components/operations/supervisor-handover-workspace";

export default async function HandoversPage() {
  const actor = await getCurrentUser();
  if (!actor) return null;

  return (
    <SupervisorHandoverWorkspace
      data={await getHandoverWorkspace(actor)}
      manager={actor.role === "supervisor" || actor.role === "admin"}
      showTechnicianHandovers={v2WorkspaceEnabled()}
    />
  );
}
