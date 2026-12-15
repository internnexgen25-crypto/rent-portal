import { AutoBill, NegotiationCase, PublicUser, UserRole } from "@/types/portal";
import { DOCUMENT_STATUS_LABELS, BILLING_STATUS_LABELS } from "@/lib/constants";

export type ReportPreset =
  | "ALL_WORKBOOK"
  | "ALL_SITES"
  | "UNDER_DISCUSSION"
  | "APPROVED"
  | "REJECTED"
  | "LEASE_RENEWAL"
  | "RENT_NEGOTIATION"
  | "PROJECTED_SAVINGS"
  | "ACTUAL_SAVINGS"
  | "AGREEMENTS"
  | "VENDOR_PERFORMANCE"
  | "BILLING"
  | "UPCOMING_EXPIRY"
  | "CLIENT_EXECUTIVE";

function fmtDmy(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function mapStageLabel(stage: NegotiationCase["stage"], isClient: boolean): string {
  if (isClient) {
    if (stage === "APPROVED") return "Approved";
    if (stage === "REJECTED") return "Rejected";
    return "Under Discussion";
  }
  return stage.replace(/_/g, " ");
}

function applySheetFormatting(
  XLSX: typeof import("xlsx"),
  rows: Record<string, string | number>[],
  currencyCols: string[] = []
) {
  const safeRows = rows.length > 0 ? rows : [{ Info: "No matching records in this view" }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  const keys = Object.keys(safeRows[0]);

  ws["!cols"] = keys.map((k) => {
    const maxLen = Math.max(
      k.length,
      ...safeRows.map((r) => String(r[k] ?? "").length)
    );
    return { wch: Math.min(40, Math.max(14, maxLen + 3)) };
  });

  // Freeze top header row and enable autofilter
  const rangeRef = ws["!ref"];
  if (rangeRef) {
    ws["!autofilter"] = { ref: rangeRef };
    ws["!views"] = [{ state: "frozen", ySplit: 1 }];
    const range = XLSX.utils.decode_range(rangeRef);
    for (let C = range.s.c; C <= range.e.c; C++) {
      const colName = keys[C];
      if (!currencyCols.includes(colName)) continue;
      for (let R = 1; R <= range.e.r; R++) {
        const cellAddr = XLSX.utils.encode_cell({ c: C, r: R });
        const cell = ws[cellAddr];
        if (cell && typeof cell.v === "number") {
          cell.t = "n";
          cell.z = '"₹"#,##0';
        }
      }
    }
  }
  return ws;
}

export async function exportPortfolioExcel(params: {
  cases: NegotiationCase[];
  role: UserRole;
  bills?: AutoBill[];
  vendors?: PublicUser[];
  preset?: ReportPreset;
  ownerName?: string;
  fileName?: string;
}): Promise<void> {
  const {
    cases,
    role,
    bills = [],
    vendors = [],
    preset = "ALL_WORKBOOK",
    ownerName = "Rental Portal",
    fileName,
  } = params;
  const XLSX = await import("xlsx");
  const isClient = role === "CLIENT";
  const billByCaseId = new Map(bills.map((b) => [b.caseId, b]));

  const buildSiteRow = (c: NegotiationCase): Record<string, string | number> => {
    const isApproved = c.stage === "APPROVED";
    const isRejected = c.stage === "REJECTED";
    const s = c.savings;
    const revRent = isApproved
      ? c.agreedRent ?? c.currentRent
      : c.proposedRent ?? c.targetRent;
    const monthlySave = s ? s.monthlySavings : isApproved ? Math.max(0, c.currentRent - revRent) : 0;
    const projSave = s ? s.projectedMonthlySavings : !isApproved && !isRejected ? Math.max(0, c.currentRent - revRent) : 0;
    const bill = billByCaseId.get(c.id);

    const row: Record<string, string | number> = {
      "Site ID": c.propertyCode,
      "Site Name": c.clientName,
      Track: c.caseTrack === "LEASE_RENEWAL" ? "Lease Renewal" : "Rent Negotiation",
      Status: mapStageLabel(c.stage, isClient),
      "Rental Portal Assigned Date": fmtDmy(c.portalAssignedAt || c.createdAt),
      ...(isClient
        ? { "Desk Assigned Date": fmtDmy(c.vendorAssignedAt) }
        : {
            "Client Company": c.clientAccount?.name || "Admin Direct",
            "Assigned Vendor": c.assignedNegotiator,
            "Original Vendor Date": fmtDmy(c.originalVendorAssignedAt),
            "Latest Vendor Assigned Date": fmtDmy(c.vendorAssignedAt),
          }),
      City: c.city || "—",
      State: c.state || "—",
      "Landlord Name": c.landlordName || "—",
      "Existing Monthly Rent": c.currentRent,
      "Proposed Monthly Rent": c.proposedRent ?? c.targetRent,
      "Revised Monthly Rent": isApproved ? revRent : 0,
      "Monthly Savings": monthlySave,
      "Projected Monthly Savings": projSave,
      "Annual Savings": monthlySave * 12,
      "36-Mo Lease Savings": monthlySave * 36,
      "Realized Savings To Date": s?.realizedSavingsToDate ?? 0,
      "Revised Rent Effective Date": c.revisedRentEffectiveDate || c.agreementEffectiveDate || "—",
      "Lease Start Date": c.liveDate ? fmtDmy(c.liveDate) : "—",
      "Lease Expiry Date": c.leaseEndDate ? fmtDmy(c.leaseEndDate) : "—",
      "Lease Months": c.leaseTermMonths || 36,
      "Agreement Status": DOCUMENT_STATUS_LABELS[c.agreementStatus] || c.agreementStatus,
      "Billing Status": bill ? BILLING_STATUS_LABELS[bill.status] || bill.status : "Ready / Pending",
      "Approved Date": isApproved ? fmtDmy(c.approvedAt) : "—",
      "Rejected Date": isRejected ? fmtDmy(c.rejectedAt) : "—",
      "Landlord Feedback / Remarks": isRejected
        ? c.declineReason || c.description || "Landlord Not Ready"
        : c.description || c.notes || "—",
    };

    if (!isClient) {
      row["First Contact Date"] = fmtDmy(c.firstLandlordContactAt);
      row["Last Follow-Up Date"] = fmtDmy(c.lastFollowUpAt);
      row["Next Follow-Up Date"] = fmtDmy(c.nextFollowUpAt);
    }
    return row;
  };

  const currencyCols = [
    "Existing Monthly Rent",
    "Proposed Monthly Rent",
    "Revised Monthly Rent",
    "Monthly Savings",
    "Projected Monthly Savings",
    "Annual Savings",
    "36-Mo Lease Savings",
    "Realized Savings To Date",
    "1-Mo Existing Rent",
    "1-Mo Revised Rent",
    "36-Mo Existing Rent",
    "36-Mo Revised Rent",
    "Projected 36-Mo Savings",
    "6-Mo Saving Fee",
    "Legal & Doc Charges",
    "GST Amount",
    "Total Invoice",
    "Paid Amount",
    "Outstanding Balance",
    "Monthly Savings Secured",
    "Previous Rent",
    "Renewed Rent",
  ];

  const wb = XLSX.utils.book_new();

  // Filter pools
  const underDiscussion = cases.filter(
    (c) => c.stage !== "APPROVED" && c.stage !== "REJECTED"
  );
  const approved = cases.filter((c) => c.stage === "APPROVED");
  const rejected = cases.filter((c) => c.stage === "REJECTED");
  const renewals = cases.filter(
    (c) => c.caseTrack === "LEASE_RENEWAL" || (c.renewals && c.renewals.length > 0)
  );
  const upcomingExpiry = cases
    .filter((c) => typeof c.daysToExpiry === "number" && c.daysToExpiry <= 180)
    .sort((a, b) => (a.daysToExpiry ?? 999) - (b.daysToExpiry ?? 999));

  const sumActualMo = approved.reduce((acc, c) => acc + (c.savings?.monthlySavings ?? 0), 0);
  const sumProjMo = underDiscussion.reduce(
    (acc, c) => acc + (c.savings?.projectedMonthlySavings ?? 0),
    0
  );
  const sumRealized = approved.reduce((acc, c) => acc + (c.savings?.realizedSavingsToDate ?? 0), 0);
  const sumBilledTotal = bills.reduce((acc, b) => acc + b.totalBillAmount, 0);
  const sumPaidTotal = bills.reduce((acc, b) => acc + (b.paidAmount ?? 0), 0);

  // Sheet 1: Executive Summary
  const execRows: Record<string, string | number>[] = [
    { Section: "Organization / Portal", Metric: ownerName, Amount_Or_Count: fmtDmy(new Date().toISOString()) },
    { Section: "Portfolio Totals", Metric: "Total Portfolio Sites", Amount_Or_Count: cases.length },
    { Section: "Status Split", Metric: "Under Discussion Sites", Amount_Or_Count: underDiscussion.length },
    { Section: "Status Split", Metric: "Approved Sites", Amount_Or_Count: approved.length },
    { Section: "Status Split", Metric: "Rejected Sites", Amount_Or_Count: rejected.length },
    { Section: "Renewals & Docs", Metric: "Lease Renewal Sites", Amount_Or_Count: renewals.length },
    { Section: "Renewals & Docs", Metric: "Upcoming Expiries (<=180d)", Amount_Or_Count: upcomingExpiry.length },
    { Section: "Savings (INR)", Metric: "Approved Monthly Savings (INR)", Amount_Or_Count: sumActualMo },
    { Section: "Savings (INR)", Metric: "Approved Annual Savings (INR)", Amount_Or_Count: sumActualMo * 12 },
    { Section: "Savings (INR)", Metric: "36-Month Negotiated Savings (INR)", Amount_Or_Count: sumActualMo * 36 },
    { Section: "Savings (INR)", Metric: "Projected Monthly Savings (Under Discussion)", Amount_Or_Count: sumProjMo },
    { Section: "Savings (INR)", Metric: "Projected 36-Month Savings", Amount_Or_Count: sumProjMo * 36 },
    { Section: "Savings (INR)", Metric: "Realized Savings To Date (Effective Date)", Amount_Or_Count: sumRealized },
    { Section: "Billing (INR)", Metric: "6-Month Settlement Basis (Actual x 6)", Amount_Or_Count: sumActualMo * 6 },
    { Section: "Billing (INR)", Metric: "Total Billed Amount (incl. GST)", Amount_Or_Count: sumBilledTotal },
    { Section: "Billing (INR)", Metric: "Total Paid Amount", Amount_Or_Count: sumPaidTotal },
    { Section: "Billing (INR)", Metric: "Outstanding Balance", Amount_Or_Count: Math.max(0, sumBilledTotal - sumPaidTotal) },
  ];
  XLSX.utils.book_append_sheet(
    wb,
    applySheetFormatting(XLSX, execRows),
    "Executive Summary"
  );

  const appendSitesSheet = (sheetName: string, subset: NegotiationCase[]) => {
    const mapped = subset.map(buildSiteRow);
    if (mapped.length > 0) {
      const totExisting = subset.reduce((s, c) => s + c.currentRent, 0);
      const totMo = subset.reduce((s, c) => s + (c.savings?.monthlySavings ?? 0), 0);
      const totProj = subset.reduce((s, c) => s + (c.savings?.projectedMonthlySavings ?? 0), 0);
      const totReal = subset.reduce((s, c) => s + (c.savings?.realizedSavingsToDate ?? 0), 0);
      mapped.push({
        "Site ID": "TOTAL",
        "Site Name": `${subset.length} Sites`,
        Track: "",
        Status: "",
        "Rental Portal Assigned Date": "",
        "Existing Monthly Rent": totExisting,
        "Monthly Savings": totMo,
        "Projected Monthly Savings": totProj,
        "Annual Savings": totMo * 12,
        "36-Mo Lease Savings": totMo * 36,
        "Realized Savings To Date": totReal,
      });
    }
    XLSX.utils.book_append_sheet(
      wb,
      applySheetFormatting(XLSX, mapped, currencyCols),
      sheetName
    );
  };

  // Sheet 2..5
  const primaryPool =
    preset === "UNDER_DISCUSSION"
      ? underDiscussion
      : preset === "APPROVED"
      ? approved
      : preset === "REJECTED"
      ? rejected
      : preset === "LEASE_RENEWAL"
      ? renewals
      : preset === "RENT_NEGOTIATION"
      ? cases.filter((c) => c.caseTrack === "RENT_NEGOTIATION")
      : preset === "UPCOMING_EXPIRY"
      ? upcomingExpiry
      : cases;

  appendSitesSheet("All Sites", primaryPool);
  appendSitesSheet("Under Discussion", underDiscussion);
  appendSitesSheet("Approved Sites", approved);
  appendSitesSheet("Rejected Sites", rejected);

  // Sheet 6: Savings Analysis
  const savingsRows = cases.map((c) => {
    const s = c.savings;
    return {
      "Site ID": c.propertyCode,
      "Site Name": c.clientName,
      Status: mapStageLabel(c.stage, isClient),
      "Rental Portal Assigned Date": fmtDmy(c.portalAssignedAt || c.createdAt),
      "Revised Rent Effective Date": c.revisedRentEffectiveDate || c.agreementEffectiveDate || "—",
      "1-Mo Existing Rent": s?.oneMonthExistingRent ?? c.currentRent,
      "1-Mo Revised Rent": s?.oneMonthRevisedRent ?? c.agreedRent ?? c.currentRent,
      "Monthly Savings": s?.monthlySavings ?? 0,
      "Annual Savings": s?.annualSavings ?? 0,
      "Lease Months": s?.leaseDurationMonths ?? 36,
      "Remaining Months": s?.remainingLeaseMonths ?? 0,
      "36-Mo Existing Rent": s?.thirtySixMonthExistingRent ?? c.currentRent * 36,
      "36-Mo Revised Rent": s?.thirtySixMonthRevisedRent ?? (c.agreedRent ?? c.currentRent) * 36,
      "36-Mo Lease Savings": s?.thirtySixMonthSavings ?? 0,
      "Projected 36-Mo Savings": s?.projectedThirtySixMonthSavings ?? 0,
      "Realized Savings To Date": s?.realizedSavingsToDate ?? 0,
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    applySheetFormatting(XLSX, savingsRows, currencyCols),
    "Savings Analysis"
  );

  // Sheet 7: Lease Renewals
  const renewalRows = renewals.map((c) => {
    const latest = c.renewals?.[0];
    return {
      "Site ID": c.propertyCode,
      "Site Name": c.clientName,
      Status: mapStageLabel(c.stage, isClient),
      "Rental Portal Assigned Date": fmtDmy(c.portalAssignedAt || c.createdAt),
      "Previous Start": c.liveDate ? fmtDmy(c.liveDate) : "—",
      "Previous Expiry": c.leaseEndDate ? fmtDmy(c.leaseEndDate) : "—",
      "Days To Expiry": typeof c.daysToExpiry === "number" ? c.daysToExpiry : "—",
      "Renewal Cycle": latest?.renewalCycle ?? 1,
      "Renewal Term (Mos)": latest?.termMonths ?? c.leaseTermMonths ?? 36,
      "Previous Rent": latest?.previousRent ?? c.currentRent,
      "Renewed Rent": latest?.renewedRent ?? c.agreedRent ?? c.currentRent,
      "Rent Unchanged": latest?.rentUnchanged ? "Yes (0% Cut)" : "No",
      "Renewal Workflow Status": latest?.status ?? c.agreementStatus,
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    applySheetFormatting(XLSX, renewalRows, currencyCols),
    "Lease Renewals"
  );

  // Sheet 8: Agreements and Addendums
  const agRows = cases.map((c) => ({
    "Site ID": c.propertyCode,
    "Site Name": c.clientName,
    Track: c.caseTrack === "LEASE_RENEWAL" ? "Lease Renewal" : "Rent Negotiation",
    "Rental Portal Assigned Date": fmtDmy(c.portalAssignedAt || c.createdAt),
    "Document Type": c.agreementType ? c.agreementType.replace(/_/g, " ") : "Pending",
    "Document Status": DOCUMENT_STATUS_LABELS[c.agreementStatus] || c.agreementStatus,
    Version: `v${c.currentAgreementVersion || 1}`,
    "Client Approved Date": fmtDmy(c.clientApprovedAt || c.agreementApprovedAt),
    "Execution Date": fmtDmy(c.agreementExecutedAt),
    "Effective Date": c.agreementEffectiveDate || c.revisedRentEffectiveDate || "—",
    "Uploaded Docs": c.documents?.length ?? 0,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    applySheetFormatting(XLSX, agRows),
    "Agreements and Addendums"
  );

  // Sheet 9: Billing Summary
  const billingRows = bills.map((b) => ({
    "Invoice No": b.billNumber,
    "Site ID(s)": b.propertyCode,
    Client: b.clientName,
    Status: BILLING_STATUS_LABELS[b.status] || b.status,
    "Invoice Date": fmtDmy(b.submittedAt),
    "Due Date": fmtDmy(b.dueDate),
    "Revised Rent From": b.revisedRentFrom || "—",
    "6-Mo Saving Fee": b.commissionAmount,
    "Legal & Doc Charges": b.legalCharges ?? b.conveyanceFee,
    "GST Amount": b.gstAmount,
    "Total Invoice": b.totalBillAmount,
    "Paid Amount": b.paidAmount ?? 0,
    "Outstanding Balance": Math.max(0, b.totalBillAmount - (b.paidAmount ?? 0)),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    applySheetFormatting(XLSX, billingRows, currencyCols),
    "Billing Summary"
  );

  // Sheet 10: Vendor Performance (ADMIN ONLY!)
  if (!isClient) {
    const vendorRows = vendors.map((v) => {
      const assigned = cases.filter((c) => c.assignedVendorId === v.id);
      const completed = assigned.filter((c) => c.stage === "APPROVED");
      const rejectedV = assigned.filter((c) => c.stage === "REJECTED");
      const pendingV = assigned.filter((c) => c.stage !== "APPROVED" && c.stage !== "REJECTED");
      const avgDays =
        completed.length > 0
          ? Number(
              (
                completed.reduce((acc, c) => {
                  const start = new Date(c.vendorAssignedAt || c.createdAt).getTime();
                  const end = new Date(c.approvedAt || c.updatedAt).getTime();
                  return acc + Math.max(0, (end - start) / (24 * 3600 * 1000));
                }, 0) / completed.length
              ).toFixed(1)
            )
          : 0;
      const savedV = completed.reduce((s, c) => s + (c.savings?.monthlySavings ?? 0), 0);

      return {
        "Vendor Name": v.name,
        Email: v.email,
        Phone: v.phone,
        "Assigned Sites": assigned.length,
        "In Progress / Pending": pendingV.length,
        "Approved Deals": completed.length,
        "Rejected Deals": rejectedV.length,
        "Avg Completion Days": avgDays,
        "Monthly Savings Secured": savedV,
        "Total Follow-Ups / Calls": assigned.reduce((s, c) => s + (c.callLogs?.length ?? 0), 0),
      };
    });
    XLSX.utils.book_append_sheet(
      wb,
      applySheetFormatting(XLSX, vendorRows, currencyCols),
      "Vendor Performance"
    );
  }

  const outName =
    fileName ||
    `rental-portal-${preset.toLowerCase()}-${isClient ? "client" : "admin"}.xlsx`;
  XLSX.writeFile(wb, outName);
}
