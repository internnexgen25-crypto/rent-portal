import { AutoBill, NegotiationCase, PublicUser, UserRole } from "@/types/portal";
import { DOCUMENT_STATUS_LABELS, BILLING_STATUS_LABELS } from "@/lib/constants";
import {
  enhanceWorkbookWithStylesAndCharts,
  SheetStylePlan,
} from "@/lib/excelZipStyler";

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

function colLetter(idx: number): string {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const CURRENCY_COLS = new Set([
  "Existing Monthly Rent",
  "Proposed Monthly Rent",
  "Revised Monthly Rent",
  "Revised / Target Rent",
  "Monthly Saving",
  "Monthly Savings",
  "Projected Monthly Savings",
  "Annual Savings",
  "Total Remaining Lease Savings",
  "Projected Remaining Lease Savings",
  "Realized Savings To Date",
  "1-Mo Existing Rent",
  "1-Mo Revised Rent",
  "Lease-Left Existing Rent",
  "Lease-Left Revised Rent",
  "6-Mo Saving Fee",
  "3-Mo Vendor Payout",
  "Legal & Doc Charges",
  "GST Amount",
  "Total Invoice",
  "Paid Amount",
  "Outstanding Balance",
  "Monthly Savings Secured",
  "Previous Rent",
  "Renewed Rent",
]);

function createBrandedTableSheet(params: {
  XLSX: typeof import("xlsx");
  sheetIndex: number;
  title: string;
  subtitle: string;
  rows: Record<string, string | number>[];
  hasTotalsRow?: boolean;
}) {
  const { XLSX, sheetIndex, title, subtitle, rows, hasTotalsRow = false } = params;
  const safeRows =
    rows.length > 0
      ? rows
      : [{ "Site ID": "—", "Site Name": "No matching records in this view", Status: "—", Remarks: "—" }];
  const keys = Object.keys(safeRows[0]);
  const colCount = Math.max(4, keys.length);

  // Build AOA with Row 1 Title, Row 2 Subtitle, Row 3 Column Headers, Row 4+ Data
  const aoa: (string | number)[][] = [
    [title, ...Array(colCount - 1).fill("")],
    [subtitle, ...Array(colCount - 1).fill("")],
    keys,
    ...safeRows.map((r) => keys.map((k) => r[k] ?? "")),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
  ];

  ws["!cols"] = keys.map((k) => {
    const maxLen = Math.max(
      k.length,
      ...safeRows.map((r) => String(r[k] ?? "").length)
    );
    return { wch: Math.min(40, Math.max(15, maxLen + 4)) };
  });

  // Freeze top 3 rows (Banner + Subtitle + Header) & add AutoFilter on header row 3
  ws["!views"] = [{ state: "frozen", ySplit: 3 }];
  const lastRowNum = 3 + safeRows.length;
  const lastHeaderCol = colLetter(keys.length - 1);
  ws["!autofilter"] = { ref: `A3:${lastHeaderCol}${lastRowNum}` };

  const currencyCols = new Set<string>();
  const cellOverrides = new Map<string, number>();

  keys.forEach((k, cIdx) => {
    const cl = colLetter(cIdx);
    if (CURRENCY_COLS.has(k)) currencyCols.add(cl);

    safeRows.forEach((r, rowOffset) => {
      const excelRow = 4 + rowOffset;
      const coord = `${cl}${excelRow}`;
      const valStr = String(r[k] ?? "").toLowerCase();

      if (k === "Status" || k === "Document Status") {
        if (valStr.includes("approved") || valStr.includes("executed") || valStr === "paid") {
          cellOverrides.set(coord, 10);
        } else if (valStr.includes("rejected") || valStr.includes("cancelled") || valStr.includes("overdue")) {
          cellOverrides.set(coord, 12);
        } else if (valStr && valStr !== "—") {
          cellOverrides.set(coord, 11);
        }
      } else if (k === "Track") {
        if (valStr.includes("renewal")) {
          cellOverrides.set(coord, 13);
        } else if (valStr.includes("negotiation")) {
          cellOverrides.set(coord, 2);
        }
      }
    });
  });

  const totalsRows = hasTotalsRow && safeRows.length > 1 ? [lastRowNum] : [];

  const plan: SheetStylePlan = {
    sheetIndex,
    bannerRows: [1, 2],
    headerRows: [3],
    totalsRows,
    currencyCols,
    cellOverrides,
  };

  return { ws, plan };
}

export async function buildPortfolioExcelBytes(params: {
  cases: NegotiationCase[];
  role: UserRole;
  bills?: AutoBill[];
  vendors?: PublicUser[];
  preset?: ReportPreset;
  ownerName?: string;
}): Promise<Uint8Array> {
  const {
    cases,
    role,
    bills = [],
    vendors = [],
    preset = "ALL_WORKBOOK",
    ownerName = "Rental Portal",
  } = params;
  const XLSX = await import("xlsx");
  const isClient = role === "CLIENT";
  const isVendor = role === "VENDOR";
  const billByCaseId = new Map(bills.map((b) => [b.caseId, b]));
  const generatedStr = fmtDmy(new Date().toISOString());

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
  const sumRemainingActual = approved.reduce(
    (acc, c) =>
      acc +
      (c.savings?.remainingLeaseSavings ??
        (c.savings?.monthlySavings ?? 0) * (c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36)),
    0
  );
  const sumRemainingProj = underDiscussion.reduce(
    (acc, c) =>
      acc +
      (c.savings?.projectedRemainingLeaseSavings ??
        (c.savings?.projectedMonthlySavings ?? 0) * (c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36)),
    0
  );
  const sumRealized = approved.reduce((acc, c) => acc + (c.savings?.realizedSavingsToDate ?? 0), 0);
  const sumBilledTotal = bills
    .filter((b) => b.status !== "CANCELLED")
    .reduce((acc, b) => acc + b.totalBillAmount, 0);
  const sumPaidTotal = bills.reduce((acc, b) => acc + (b.paidAmount ?? 0), 0);

  const wb = XLSX.utils.book_new();
  const sheetPlans: SheetStylePlan[] = [];

  // ==================== SHEET 1: EXECUTIVE SUMMARY + NATIVE CHARTS ====================
  const kpiRows: { section: string; metric: string; val: number; isInr: boolean; note: string }[] = [
    { section: "Portfolio", metric: "Total Portfolio Sites", val: cases.length, isInr: false, note: "Active sites in portal" },
    { section: "Status Split", metric: "Under Discussion Sites", val: underDiscussion.length, isInr: false, note: "Negotiation / renewal active" },
    { section: "Status Split", metric: "Approved Sites", val: approved.length, isInr: false, note: "Confirmed rent/terms" },
    { section: "Status Split", metric: "Rejected Sites", val: rejected.length, isInr: false, note: "Landlord feedback logged" },
    { section: "Renewals", metric: "Lease Renewal Sites", val: renewals.length, isInr: false, note: `${upcomingExpiry.length} expiring within 180d` },
    { section: "Savings", metric: "Approved Monthly Savings", val: sumActualMo, isInr: true, note: "Verified monthly cut" },
    { section: "Savings", metric: "Approved Annual Savings", val: sumActualMo * 12, isInr: true, note: "12-month annualized" },
    { section: "Savings", metric: "Total Lease-Left Savings (Months Left)", val: sumRemainingActual, isInr: true, note: "Monthly Saved × Remaining Lease Months" },
    { section: "Projected", metric: "Projected Monthly Savings", val: sumProjMo, isInr: true, note: "Under discussion targets" },
    { section: "Projected", metric: "Projected Lease-Left Savings", val: sumRemainingProj, isInr: true, note: "Projected × Remaining Lease Months" },
    { section: "Realized", metric: "Realized Savings To Date", val: sumRealized, isInr: true, note: "Effective-date prorated" },
    isVendor
      ? { section: "Billing", metric: "3-Month Vendor Payout (×3)", val: sumActualMo * 3, isInr: true, note: "Vendor fee formula (×3)" }
      : { section: "Billing", metric: "6-Month Settlement Basis (×6)", val: sumActualMo * 6, isInr: true, note: "Service fee formula" },
    { section: "Billing", metric: isVendor ? "Total Vendor Payout" : "Total Billed Amount (incl. GST)", val: sumBilledTotal, isInr: true, note: `${bills.length} statement(s)` },
    { section: "Billing", metric: "Collected / Paid Amount", val: sumPaidTotal, isInr: true, note: "Payments received" },
    { section: "Billing", metric: "Outstanding Balance", val: Math.max(0, sumBilledTotal - sumPaidTotal), isInr: true, note: "Balance due" },
  ];

  // Build Sheet 1 AOA layout carefully matching Chart coordinates!
  // Rows 1..2: Title & Subtitle Banners (A1:D1, A2:D2)
  // Row 3: Blank spacer
  // Row 4: KPI Header (A4:D4), Rows 5..19: 15 KPI metrics
  // Row 20: Status Chart Table Header ("Stage", "Sites")
  // Rows 21..23: Under Discussion, Approved, Rejected -> Chart 1 Doughnut ($A$21:$B$23)
  // Row 25: Store Chart Section Title
  // Row 26: Store Chart Header ("Site Code", "Existing Monthly Rent", "Revised / Target Rent", "Monthly Saving")
  // Rows 27..: Store rows -> Chart 2 & Chart 3
  const execAoa: (string | number)[][] = [
    ["RENTAL PORTAL — EXECUTIVE PORTFOLIO & SAVINGS REPORT", ...Array(12).fill("")],
    [`Client / Portal: ${ownerName}  |  View: ${role}  |  Generated: ${generatedStr}`, ...Array(12).fill("")],
    [],
    ["Category", "Executive Metric", "Value / Amount", "Notes"],
    ...kpiRows.map((k) => [k.section, k.metric, k.val, k.note]),
    ["Portfolio Status", "Site Count", "Status Share", "Chart 1 Source"],
    ["Under Discussion", underDiscussion.length, cases.length ? `${Math.round((underDiscussion.length / cases.length) * 100)}%` : "0%", "Amber"],
    ["Approved", approved.length, cases.length ? `${Math.round((approved.length / cases.length) * 100)}%` : "0%", "Green"],
    ["Rejected", rejected.length, cases.length ? `${Math.round((rejected.length / cases.length) * 100)}%` : "0%", "Red"],
    [],
    ["STORE RENT & SAVINGS CHART COMPARISON (TOP STORES)", "", "", ""],
    ["Site ID", "Existing Monthly Rent", "Revised / Target Rent", "Monthly Saving"],
  ];

  const chartSites = cases.slice(0, 14);
  if (chartSites.length === 0) {
    execAoa.push(["NO-SITES", 0, 0, 0]);
  } else {
    for (const c of chartSites) {
      const rev =
        c.stage === "APPROVED"
          ? c.agreedRent ?? c.currentRent
          : c.proposedRent ?? c.targetRent;
      const sav =
        c.stage === "APPROVED"
          ? Math.max(0, c.currentRent - rev)
          : Math.max(0, c.currentRent - rev);
      execAoa.push([c.propertyCode, c.currentRent, rev, sav]);
    }
  }

  const siteChartStartRow = 27;
  const siteChartEndRow = 26 + Math.max(1, chartSites.length);

  const execWs = XLSX.utils.aoa_to_sheet(execAoa);
  execWs["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } },
    { s: { r: 24, c: 0 }, e: { r: 24, c: 3 } },
  ];
  execWs["!cols"] = [
    { wch: 24 },
    { wch: 36 },
    { wch: 22 },
    { wch: 28 },
    { wch: 4 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
  execWs["!views"] = [{ state: "frozen", ySplit: 2 }];

  const execOverrides = new Map<string, number>();
  kpiRows.forEach((k, idx) => {
    const rNum = 5 + idx;
    execOverrides.set(`B${rNum}`, 15);
    execOverrides.set(`C${rNum}`, k.isInr ? (rNum % 2 === 0 ? 7 : 6) : rNum % 2 === 0 ? 5 : 4);
  });
  execOverrides.set("A21", 11);
  execOverrides.set("A22", 10);
  execOverrides.set("A23", 12);

  for (let r = siteChartStartRow; r <= siteChartEndRow; r++) {
    const z = r % 2 === 0;
    execOverrides.set(`B${r}`, z ? 7 : 6);
    execOverrides.set(`C${r}`, z ? 7 : 6);
    execOverrides.set(`D${r}`, z ? 7 : 6);
  }

  XLSX.utils.book_append_sheet(wb, execWs, "Executive Summary");
  sheetPlans.push({
    sheetIndex: 1,
    bannerRows: [1, 2, 25],
    headerRows: [4, 20, 26],
    totalsRows: [],
    currencyCols: new Set(),
    cellOverrides: execOverrides,
  });

  // ==================== SHEETS 2..10 HELPER ====================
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
        ? {}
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
      "Months Left On Lease": s?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36,
      "Total Remaining Lease Savings":
        s?.remainingLeaseSavings ?? monthlySave * (s?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36),
      "Projected Remaining Lease Savings":
        s?.projectedRemainingLeaseSavings ?? projSave * (s?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36),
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

  let nextSheetIndex = 2;
  const appendBrandedSheet = (
    name: string,
    title: string,
    rows: Record<string, string | number>[],
    hasTotalsRow = false
  ) => {
    const built = createBrandedTableSheet({
      XLSX,
      sheetIndex: nextSheetIndex,
      title,
      subtitle: `${ownerName}  |  Generated: ${generatedStr}  |  Records: ${
        hasTotalsRow && rows.length > 0 ? rows.length - 1 : rows.length
      }`,
      rows,
      hasTotalsRow,
    });
    XLSX.utils.book_append_sheet(wb, built.ws, name);
    sheetPlans.push(built.plan);
    nextSheetIndex += 1;
  };

  const appendSitesSheet = (sheetName: string, title: string, subset: NegotiationCase[]) => {
    const mapped = subset.map(buildSiteRow);
    let hasTot = false;
    if (mapped.length > 0) {
      hasTot = true;
      const totExisting = subset.reduce((s, c) => s + c.currentRent, 0);
      const totMo = subset.reduce((s, c) => s + (c.savings?.monthlySavings ?? 0), 0);
      const totProj = subset.reduce((s, c) => s + (c.savings?.projectedMonthlySavings ?? 0), 0);
      const totRem = subset.reduce(
        (s, c) =>
          s +
          (c.savings?.remainingLeaseSavings ??
            (c.savings?.monthlySavings ?? 0) * (c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36)),
        0
      );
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
        "Total Remaining Lease Savings": totRem,
        "Realized Savings To Date": totReal,
      });
    }
    appendBrandedSheet(sheetName, title, mapped, hasTot);
  };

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

  appendSitesSheet("All Sites", "ALL PORTFOLIO SITES & RENT SUMMARY", primaryPool);
  appendSitesSheet("Under Discussion", "UNDER DISCUSSION & LIVE NEGOTIATIONS", underDiscussion);
  appendSitesSheet("Approved Sites", "APPROVED SITES & NEGOTIATED SAVINGS", approved);
  appendSitesSheet("Rejected Sites", "REJECTED SITES & LANDLORD FEEDBACK", rejected);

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
      "Total Remaining Lease Savings": s?.remainingLeaseSavings ?? 0,
      "Projected Remaining Lease Savings": s?.projectedRemainingLeaseSavings ?? 0,
      "Lease-Left Existing Rent": (s?.oneMonthExistingRent ?? c.currentRent) * (s?.remainingLeaseMonths ?? 0),
      "Lease-Left Revised Rent": (s?.oneMonthRevisedRent ?? c.agreedRent ?? c.currentRent) * (s?.remainingLeaseMonths ?? 0),
      "Realized Savings To Date": s?.realizedSavingsToDate ?? 0,
    };
  });
  appendBrandedSheet("Savings Analysis", "LEASE-LEFT & EFFECTIVE-DATE SAVINGS BREAKDOWN", savingsRows);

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
  appendBrandedSheet("Lease Renewals", "LEASE RENEWAL PIPELINE & EXPIRY HORIZON", renewalRows);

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
  appendBrandedSheet("Agreements and Addendums", "LEGAL AGREEMENTS & ADDENDUMS STATUS", agRows);

  // Sheet 9: Billing Summary
  const billingRows = isVendor
    ? bills.map((b) => ({
        "Statement Ref": b.billNumber,
        "Site ID": b.propertyCode,
        Status: BILLING_STATUS_LABELS[b.status] || b.status,
        Date: fmtDmy(b.submittedAt),
        "Revised Rent From": b.revisedRentFrom || "—",
        "3-Mo Vendor Payout": b.vendorFeeAmount ?? b.commissionAmount,
        "Paid Amount": b.paidAmount ?? 0,
        "Outstanding Balance": Math.max(0, b.totalBillAmount - (b.paidAmount ?? 0)),
      }))
    : bills.map((b) => ({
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
  appendBrandedSheet(
    "Billing Summary",
    isVendor
      ? "VENDOR PAYOUT LEDGER (MONTHLY RENT SAVED × 3 MONTHS)"
      : "SERVICE FEE (×6 MOS) & TAX INVOICE LEDGER",
    billingRows
  );

  // Sheet 10: Vendor Performance (ADMIN ONLY!)
  if (!isClient && !isVendor) {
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
    appendBrandedSheet("Vendor Performance", "VENDOR SLA & COMPLETION SCORECARD (ADMIN)", vendorRows);
  }

  const rawBytes = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return enhanceWorkbookWithStylesAndCharts({
    rawXlsxBytes: new Uint8Array(rawBytes),
    sheetPlans,
    statusEndRow: 23,
    siteChartStartRow,
    siteChartEndRow,
  });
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
  const { preset = "ALL_WORKBOOK", role, fileName } = params;
  const bytes = await buildPortfolioExcelBytes(params);
  const outName =
    fileName ||
    `rental-portal-${preset.toLowerCase()}-${role === "CLIENT" ? "client" : "admin"}.xlsx`;

  const bufCopy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(bufCopy).set(bytes);
  const blob = new Blob([bufCopy], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = outName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
