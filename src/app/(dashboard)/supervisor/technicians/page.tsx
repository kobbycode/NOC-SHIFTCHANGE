import { requireUser } from "@/lib/auth/session";
import { UserManagement } from "@/components/admin/user-management";

export default async function SupervisorTechniciansPage() {
  await requireUser(["supervisor"]);
  return (
    <div className="supervisor-workspace supervisor-directory">
      <UserManagement variant="supervisor" />
    </div>
  );
}
