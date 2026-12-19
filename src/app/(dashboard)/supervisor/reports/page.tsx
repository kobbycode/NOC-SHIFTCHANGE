import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { SupervisorPageHeader } from "@/components/layout/supervisor-page-header";
import { HandoverReportRegister } from "@/components/reports/handover-report-register";
import { getCurrentUser } from "@/lib/auth/session";
import { handoverV2Enabled } from "@/lib/operations/handover-v2-report-http";
import { getHandoverReportRegister } from "@/lib/operations/report-register";

export const dynamic = "force-dynamic";

export default async function SupervisorReportsPage() {
  const actor = await getCurrentUser();
  if (!actor) return null;
  const view = await getHandoverReportRegister(actor);
  const v2Enabled = handoverV2Enabled();

  return (
    <div className="supervisor-workspace space-y-6">
      <SupervisorPageHeader title="Handover reports" description="Review saved shift reports and the records captured at handover." area="reports" />
      {v2Enabled && (
        <Link href="/supervisor/handovers/v2" className="inline-flex min-h-10 items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium hover:bg-[var(--elevated)]">
          View technician handovers <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}
      <HandoverReportRegister view={view} audience="supervisor" v2Enabled={v2Enabled} />
    </div>
  );
}
