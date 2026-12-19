import { requireUser } from "@/lib/auth/session";
import { SupervisorPageHeader } from "@/components/layout/supervisor-page-header";
import { SupervisorTaskWorkspace } from "@/components/tasks/supervisor-task-workspace";

export default async function SupervisorPage() {
  await requireUser(["supervisor"]);
  return (
    <div className="supervisor-workspace space-y-6">
      <SupervisorPageHeader title="Task management" description="Track operational work, assignments, and progress." area="tasks" />
      <SupervisorTaskWorkspace />
    </div>
  );
}
