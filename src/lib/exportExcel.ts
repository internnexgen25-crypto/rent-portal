import { AutoBill, NegotiationCase, UserRole } from "@/types/portal";

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function mapClientThreeStage(stage: NegotiationCase["stage"]): string {
  if (stage === "APPROVED") return "Approved";
  if (stage === "REJECTED") return "Rejected";
  return "Under Discussion";
}

export async function exportPortfolioExcel(params: {
  cases: NegotiationCase[];
  role: UserRole;
  bills?: AutoBill[];
  fileName?: string;
}): Promise<void> {
  const { cases, role, bills = [], fileName } = params;
  const XLSX = await import("xlsx");
  const isClient = role === "CLIENT";

  const billByCaseId = new Map(bills.map((b) => [b.caseId, b]));

  const rows = cases.map((c) => {
    const isApproved = c.stage === "APPROVED";
    const isRejected = c.stage === "REJECTED";
    const revisedRent = isApproved
      ? c.agreedRent ?? c.currentRent
      : c.agreedRent && c.agreedRent < c.currentRent
      ? c.agreedRent
      : c.targetRent;
    const monthlySaving = Math.max(0, c.currentRent - revisedRent);
    const sixMonthSaving = monthlySaving * 6;
    const thirtySixMonthSaving = monthlySaving * 36;
    const bill = billByCaseId.get(c.id);
    const effectiveFrom =
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || (isApproved ? "Immediate" : "Upon Approval");

    const pctSaved =
      isApproved && c.approvedPercent !== undefined
        ? c.approvedPercent
        : c.currentRent > 0
        ? Number(((monthlySaving / c.currentRent) * 100).toFixed(2))
        : 0;

    const attendedCalls = (c.callLogs || []).filter(
      (l) => l.outcome === "ATTENDED"
    ).length;
    const missedCalls = (c.callLogs || []).filter(
      (l) => l.outcome === "NOT_ATTENDED"
    ).length;

    const baseRow: Record<string, string | number> = {
      "Store ID": c.propertyCode,
      "Store / Premises Name": c.clientName,
      Track:
        c.caseTrack === "LEASE_RENEWAL" ? "Lease Renewal" : "Rent Negotiation",
      "Site Status": isClient
        ? mapClientThreeStage(c.stage)
        : c.stage.replace(/_/g, " "),
      "Assigned to Portal Date": fmtDate(c.createdAt),
      ...(isClient
        ? {
            "Desk Assigned Date": fmtDate(c.vendorAssignedAt),
          }
        : {
            "Client Company": c.clientAccount?.name || "Admin Direct",
            "Assigned Vendor": c.assignedNegotiator,
            "Vendor Assigned Date": fmtDate(c.vendorAssignedAt),
            "Vendor Access": c.vendorAccessStatus,
          }),
      "Approved Date": isApproved ? fmtDate(c.approvedAt) : "—",
      "Revised Rent From": isApproved ? effectiveFrom : "—",
      "Rejected Date": isRejected ? fmtDate(c.rejectedAt) : "—",
      "Landlord Feedback / Notes": isRejected
        ? c.declineReason || c.description || "Landlord not ready"
        : c.description || c.notes || "—",
      "Existing Rent (INR/mo)": c.currentRent,
      "Revised / Target Rent (INR/mo)": revisedRent,
      "Monthly Saving (INR/mo)": monthlySaving,
      "Saving Type": isApproved ? "Actual Negotiated" : "Projected Saving",
      "% Saved": pctSaved,
      "6-Month Saving (Billing Basis)": sixMonthSaving,
      "Legal & Document Charges (INR)": bill?.legalCharges ?? 1800,
      "36-Month Lease Term Saving (36x1 Mo)": thirtySixMonthSaving,
      "Agreement Status": c.agreementStatus.replace(/_/g, " "),
      "Lease Start Date": c.liveDate || "—",
      "Lease End Date": c.leaseEndDate || "—",
      "Short Address / Locality": c.area,
      "City / State": [c.city, c.state].filter(Boolean).join(", ") || "—",
      "Landlord Name": c.landlordName || "—",
      "Landlord Contact": c.landlordPhone || "—",
    };

    if (!isClient) {
      baseRow["Calls Attended"] = attendedCalls;
      baseRow["Calls Missed"] = missedCalls;
      baseRow["Invoice No"] = bill?.billNumber || "Unbilled";
      baseRow["Total Invoice (incl. GST)"] = bill?.totalBillAmount ?? 0;
    }

    return baseRow;
  });

  // Build Portfolio Summary Sheet
  const approvedList = cases.filter((c) => c.stage === "APPROVED");
  const rejectedList = cases.filter((c) => c.stage === "REJECTED");
  const discussionList = cases.filter(
    (c) => c.stage !== "APPROVED" && c.stage !== "REJECTED"
  );
  const actualMonthly = approvedList.reduce(
    (s, c) => s + Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent)),
    0
  );
  const projectedMonthly = discussionList.reduce((s, c) => {
    const ref =
      c.agreedRent && c.agreedRent < c.currentRent ? c.agreedRent : c.targetRent;
    return s + Math.max(0, c.currentRent - ref);
  }, 0);

  const summaryRows = [
    { Metric: "Total Portfolio Sites", Value: cases.length },
    { Metric: "Under Discussion Sites", Value: discussionList.length },
    { Metric: "Approved Sites", Value: approvedList.length },
    { Metric: "Rejected Sites", Value: rejectedList.length },
    { Metric: "Actual Negotiated Monthly Saving (INR)", Value: actualMonthly },
    { Metric: "Projected Under-Discussion Monthly Saving (INR)", Value: projectedMonthly },
    { Metric: "Billing Basis (Actual Saving x 6 Months)", Value: actualMonthly * 6 },
    { Metric: "36-Month Total Negotiated Saving (INR)", Value: actualMonthly * 36 },
    { Metric: "36-Month Projected Saving (INR)", Value: projectedMonthly * 36 },
    { Metric: "Report Generated On", Value: fmtDate(new Date().toISOString()) },
  ];

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsSites = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "PortfolioSummary");
  XLSX.utils.book_append_sheet(wb, wsSites, "SitesReport");

  const outName =
    fileName ||
    (isClient
      ? "rental-portal-client-summary.xlsx"
      : "rental-portal-admin-master-report.xlsx");
  XLSX.writeFile(wb, outName);
}
