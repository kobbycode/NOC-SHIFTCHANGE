import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { getCurrentUser } from "@/lib/auth/session";
import { getHandoverReport } from "@/lib/operations/handover-report";
import { HandoverWorkflow } from "@/components/operations/handover-workflow";

export default async function ReportPage({ params }: { params: Promise<{ shiftId: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return null;
  const { shiftId } = await params;
  return (
    <div className="supervisor-report-detail space-y-4">
      <Link href="/supervisor/handovers" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]">
        <ArrowLeft size={16} aria-hidden="true" /> Back to handovers
      </Link>
      <HandoverWorkflow initialReport={await getHandoverReport(actor, shiftId)} uid={actor.uid} role={actor.role} />
    </div>
  );
}
