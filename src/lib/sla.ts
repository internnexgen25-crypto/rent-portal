import { NegotiationCase, PublicUser } from "@/types/portal";

export type HeatTier = "COOL" | "WARM" | "HOT" | "CRITICAL" | "CLOSED";

export interface CaseSlaStatus {
  caseId: string;
  propertyCode: string;
  clientName: string;
  assignedNegotiator: string;
  assignedVendorId: string;
  stage: NegotiationCase["stage"];
  caseTrack: NegotiationCase["caseTrack"];
  heatTier: HeatTier;
  heatScore: number; // 0 (closed) to 100 (critical breach)
  heatLabel: string;
  slaWindowLabel: string;
  remainingLabel: string;
  elapsedHours: number;
  isBreached: boolean;
}

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

function parseTimeMs(iso?: string | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

export function evaluateCaseSla(
  c: NegotiationCase,
  nowMs: number = Date.now()
): CaseSlaStatus {
  const createdMs = parseTimeMs(c.createdAt) ?? nowMs;

  // Locate the MOST RECENT assignment / In Discussion / closure transitions from auditTrail
  const auditsDesc = [...(c.auditTrail || [])].sort(
    (a, b) =>
      (parseTimeMs(b.timestamp) ?? 0) - (parseTimeMs(a.timestamp) ?? 0)
  );
  const assignedAudit = auditsDesc.find(
    (a) =>
      a.action === "VENDOR_ASSIGNED" ||
      a.action === "VENDOR_ACCESS_ACTIVE" ||
      a.action === "STATUS_ASSIGNED"
  );
  const discussionAudit = auditsDesc.find(
    (a) =>
      a.action === "STATUS_IN_DISCUSSION" ||
      a.detail.toLowerCase().includes("in discussion")
  );
  const closedAudit = auditsDesc.find(
    (a) => a.action === "STATUS_APPROVED" || a.action === "STATUS_REJECTED"
  );

  const assignedAtMs = parseTimeMs(assignedAudit?.timestamp) ?? createdMs;
  const discussionAtMs =
    parseTimeMs(discussionAudit?.timestamp) ??
    (parseTimeMs(c.updatedAt) || createdMs);

  // Completed states: APPROVED or REJECTED
  if (c.stage === "APPROVED" || c.stage === "REJECTED") {
    const endMs = parseTimeMs(closedAudit?.timestamp) ?? parseTimeMs(c.updatedAt) ?? nowMs;
    const totalDays = Math.max(0, (endMs - assignedAtMs) / DAY_MS);
    return {
      caseId: c.id,
      propertyCode: c.propertyCode,
      clientName: c.clientName,
      assignedNegotiator: c.assignedNegotiator,
      assignedVendorId: c.assignedVendorId,
      stage: c.stage,
      caseTrack: c.caseTrack,
      heatTier: "CLOSED",
      heatScore: 10,
      heatLabel: c.stage === "APPROVED" ? "Completed" : "Rejected",
      slaWindowLabel: "Closed",
      remainingLabel: `Closed in ${totalDays.toFixed(1)}d`,
      elapsedHours: Math.round((endMs - assignedAtMs) / HOUR_MS),
      isBreached: false,
    };
  }

  // Stage 1: NOT_ASSIGNED or ASSIGNED -> Must move to IN_DISCUSSION within 48 hours
  if (c.stage === "NOT_ASSIGNED" || c.stage === "ASSIGNED") {
    const elapsedHours = Math.max(0, (nowMs - assignedAtMs) / HOUR_MS);
    const remainingHours = 48 - elapsedHours;
    let heatTier: HeatTier = "COOL";
    let heatScore = 25;
    let heatLabel = "Cool (On Track)";

    if (elapsedHours > 48) {
      heatTier = "CRITICAL";
      heatScore = 98;
      heatLabel = "Overdue (>48h)";
    } else if (elapsedHours >= 36) {
      heatTier = "HOT";
      heatScore = 80;
      heatLabel = "Due Soon (36–48h)";
    } else if (elapsedHours >= 24) {
      heatTier = "WARM";
      heatScore = 55;
      heatLabel = "Warm (24–36h)";
    }

    return {
      caseId: c.id,
      propertyCode: c.propertyCode,
      clientName: c.clientName,
      assignedNegotiator: c.assignedNegotiator,
      assignedVendorId: c.assignedVendorId,
      stage: c.stage,
      caseTrack: c.caseTrack,
      heatTier,
      heatScore,
      heatLabel,
      slaWindowLabel: "48h → In Discussion",
      remainingLabel:
        remainingHours >= 0
          ? `${Math.ceil(remainingHours)}h left of 48h`
          : `+${Math.abs(Math.floor(remainingHours))}h overdue (48h SLA)`,
      elapsedHours: Math.round(elapsedHours),
      isBreached: elapsedHours > 48,
    };
  }

  // Stage 2: IN_DISCUSSION -> Must be Approved or Rejected within next 7-8 days (192h cap)
  const elapsedDays = Math.max(0, (nowMs - discussionAtMs) / DAY_MS);
  const elapsedHours = elapsedDays * 24;
  const remainingDays = 8 - elapsedDays;

  let heatTier: HeatTier = "COOL";
  let heatScore = 30;
  let heatLabel = "Cool (0–4d)";

  if (elapsedDays > 8) {
    heatTier = "CRITICAL";
    heatScore = 96;
    heatLabel = "Breached (>8d)";
  } else if (elapsedDays >= 7) {
    heatTier = "HOT";
    heatScore = 82;
    heatLabel = "Closing Window (7–8d)";
  } else if (elapsedDays >= 5) {
    heatTier = "WARM";
    heatScore = 60;
    heatLabel = "Warm (5–6d)";
  }

  return {
    caseId: c.id,
    propertyCode: c.propertyCode,
    clientName: c.clientName,
    assignedNegotiator: c.assignedNegotiator,
    assignedVendorId: c.assignedVendorId,
    stage: c.stage,
    caseTrack: c.caseTrack,
    heatTier,
    heatScore,
    heatLabel,
    slaWindowLabel: "7–8d → Approve/Reject",
    remainingLabel:
      remainingDays >= 0
        ? `${remainingDays.toFixed(1)}d left of 8d`
        : `+${Math.abs(remainingDays).toFixed(1)}d past 8d SLA`,
    elapsedHours: Math.round(elapsedHours),
    isBreached: elapsedDays > 8,
  };
}

export interface VendorSummaryRow {
  vendorId: string;
  vendorName: string;
  vendorEmail?: string;
  totalAssigned: number;
  completed: number;
  inProgress: number;
  pendingAssignAction: number;
  rejected: number;
  thisMonthTotal: number;
  thisMonthCompleted: number;
  monthlySaved: number;
  coolCount: number;
  warmOrHotCount: number;
  criticalCount: number;
}

export function buildVendorSummaries(
  cases: NegotiationCase[],
  vendors: PublicUser[],
  nowMs: number = Date.now()
): VendorSummaryRow[] {
  const nowDate = new Date(nowMs);
  const curMonth = nowDate.getUTCMonth();
  const curYear = nowDate.getUTCFullYear();

  const isThisMonth = (iso: string) => {
    const d = new Date(iso);
    return (
      !Number.isNaN(d.getTime()) &&
      d.getUTCMonth() === curMonth &&
      d.getUTCFullYear() === curYear
    );
  };

  const map = new Map<string, VendorSummaryRow>();
  for (const v of vendors) {
    map.set(v.id, {
      vendorId: v.id,
      vendorName: v.name,
      vendorEmail: v.email,
      totalAssigned: 0,
      completed: 0,
      inProgress: 0,
      pendingAssignAction: 0,
      rejected: 0,
      thisMonthTotal: 0,
      thisMonthCompleted: 0,
      monthlySaved: 0,
      coolCount: 0,
      warmOrHotCount: 0,
      criticalCount: 0,
    });
  }

  for (const c of cases) {
    const key = c.assignedVendorId || "__unassigned__";
    if (!map.has(key)) {
      map.set(key, {
        vendorId: key,
        vendorName:
          c.assignedNegotiator && c.assignedNegotiator !== "Unassigned"
            ? c.assignedNegotiator
            : "Unassigned Queue",
        totalAssigned: 0,
        completed: 0,
        inProgress: 0,
        pendingAssignAction: 0,
        rejected: 0,
        thisMonthTotal: 0,
        thisMonthCompleted: 0,
        monthlySaved: 0,
        coolCount: 0,
        warmOrHotCount: 0,
        criticalCount: 0,
      });
    }

    const row = map.get(key)!;
    row.totalAssigned += 1;

    if (c.stage === "APPROVED") {
      row.completed += 1;
      row.monthlySaved += Math.max(
        0,
        c.currentRent - (c.agreedRent ?? c.currentRent)
      );
    } else if (c.stage === "REJECTED") {
      row.rejected += 1;
    } else if (c.stage === "IN_DISCUSSION") {
      row.inProgress += 1;
    } else {
      row.pendingAssignAction += 1;
    }

    if (isThisMonth(c.createdAt) || isThisMonth(c.updatedAt)) {
      row.thisMonthTotal += 1;
      if (c.stage === "APPROVED") row.thisMonthCompleted += 1;
    }

    const sla = evaluateCaseSla(c, nowMs);
    if (sla.heatTier === "CRITICAL") row.criticalCount += 1;
    else if (sla.heatTier === "HOT" || sla.heatTier === "WARM")
      row.warmOrHotCount += 1;
    else row.coolCount += 1;
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.vendorId === "__unassigned__") return 1;
    if (b.vendorId === "__unassigned__") return -1;
    return b.totalAssigned - a.totalAssigned;
  });
}

export interface MonthlyCohortPoint {
  monthKey: string;
  label: string;
  totalSites: number;
  completedSites: number;
  inProgressSites: number;
  isCurrentMonth: boolean;
}

export function buildMonthlyCohorts(
  cases: NegotiationCase[],
  nowMs: number = Date.now()
): MonthlyCohortPoint[] {
  const now = new Date(nowMs);
  const cohorts: MonthlyCohortPoint[] = [];

  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)
    );
    const m = d.getUTCMonth();
    const y = d.getUTCFullYear();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });

    const isSameUtcMonth = (iso?: string | null) => {
      if (!iso) return false;
      const dt = new Date(iso);
      return !Number.isNaN(dt.getTime()) && dt.getUTCMonth() === m && dt.getUTCFullYear() === y;
    };

    // Each month reflects stores active/touched or created in that cohort month without double-counting historical approvals
    const matching = cases.filter((c) => {
      const createdInMonth = isSameUtcMonth(c.createdAt);
      const updatedInMonth = offset === 0 && isSameUtcMonth(c.updatedAt);
      return createdInMonth || updatedInMonth;
    });

    const completedInMonth = matching.filter((c) => {
      if (c.stage !== "APPROVED") return false;
      const approvedAudit = (c.auditTrail || []).find(
        (a) => a.action === "STATUS_APPROVED"
      );
      if (approvedAudit) {
        return isSameUtcMonth(approvedAudit.timestamp);
      }
      return isSameUtcMonth(c.updatedAt);
    }).length;

    cohorts.push({
      monthKey: key,
      label: offset === 0 ? `${label} (Now)` : label,
      totalSites: matching.length,
      completedSites: completedInMonth,
      inProgressSites: matching.filter(
        (c) => c.stage === "IN_DISCUSSION" || c.stage === "ASSIGNED"
      ).length,
      isCurrentMonth: offset === 0,
    });
  }

  return cohorts;
}
