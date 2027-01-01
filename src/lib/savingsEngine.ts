import { SavingsBreakdown } from "@/types/portal";

const DAY_MS = 24 * 3600 * 1000;

export function parseFlexibleDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === "immediate" || trimmed.toLowerCase() === "upon approval") {
    return null;
  }
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])));
  }
  const monthYearMatch = trimmed.match(
    /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,-]+(\d{4})$/i
  );
  if (monthYearMatch) {
    const idx = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      monthYearMatch[1].toLowerCase().slice(0, 3)
    );
    if (idx >= 0) {
      return new Date(Date.UTC(Number(monthYearMatch[2]), idx, 1));
    }
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Computes exact realized savings from the confirmed Revised Rent Effective Date to `now`,
 * including accurate partial-month daily proration for the starting month (and current month).
 * Never accrues realized savings prior to Revised Rent Effective Date.
 */
export function computeRealizedSavingsToDate(params: {
  stage: string;
  monthlySavings: number;
  revisedRentEffectiveDate?: string | null;
  agreementEffectiveDate?: string | null;
  partialMonthProration?: boolean;
  now?: Date;
}): { realizedSavings: number; isEffectiveNow: boolean } {
  const now = params.now ?? new Date();
  if (params.stage !== "APPROVED" || params.monthlySavings <= 0) {
    return { realizedSavings: 0, isEffectiveNow: false };
  }

  const effRaw =
    params.revisedRentEffectiveDate?.trim() || params.agreementEffectiveDate?.trim();
  if (!effRaw) {
    return { realizedSavings: 0, isEffectiveNow: false };
  }

  const effDate = parseFlexibleDate(effRaw);
  if (!effDate) {
    if (effRaw.toLowerCase() === "immediate") {
      return { realizedSavings: params.monthlySavings, isEffectiveNow: true };
    }
    return { realizedSavings: 0, isEffectiveNow: false };
  }

  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  if (effDate.getTime() > todayUtc.getTime()) {
    return { realizedSavings: 0, isEffectiveNow: false };
  }

  const startY = effDate.getUTCFullYear();
  const startM = effDate.getUTCMonth();
  const startD = effDate.getUTCDate();
  const endY = todayUtc.getUTCFullYear();
  const endM = todayUtc.getUTCMonth();
  const endD = todayUtc.getUTCDate();

  const daysInMonth = (y: number, m: number) =>
    new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  // Same calendar month partial proration
  if (startY === endY && startM === endM) {
    const totalDays = daysInMonth(startY, startM);
    const activeDays = Math.max(1, endD - startD + 1);
    const val = params.partialMonthProration === false
      ? params.monthlySavings
      : Math.round((params.monthlySavings * activeDays) / totalDays);
    return { realizedSavings: val, isEffectiveNow: true };
  }

  let total = 0;

  // Starting month (partial or full)
  const startMonthDays = daysInMonth(startY, startM);
  if (startD === 1 || params.partialMonthProration === false) {
    total += params.monthlySavings;
  } else {
    const activeStartDays = startMonthDays - startD + 1;
    total += Math.round((params.monthlySavings * activeStartDays) / startMonthDays);
  }

  // Full intermediate months
  const fullMonthsBetween = (endY - startY) * 12 + (endM - startM) - 1;
  if (fullMonthsBetween > 0) {
    total += fullMonthsBetween * params.monthlySavings;
  }

  // Current month to date (partial by elapsed days in current month)
  const curMonthDays = daysInMonth(endY, endM);
  if (endD >= curMonthDays || params.partialMonthProration === false) {
    total += params.monthlySavings;
  } else {
    total += Math.round((params.monthlySavings * endD) / curMonthDays);
  }

  return { realizedSavings: Math.max(0, total), isEffectiveNow: true };
}

export function getEffectiveSavingsBaseline(c: {
  caseTrack?: string | null;
  currentRent: number;
  proposedRent?: number | null;
}): number {
  return c.caseTrack === "LEASE_RENEWAL" &&
    typeof c.proposedRent === "number" &&
    c.proposedRent > c.currentRent
    ? c.proposedRent
    : c.currentRent;
}

export function computeSavingsBreakdown(params: {
  stage: string;
  caseTrack?: string | null;
  currentRent: number;
  targetRent: number;
  proposedRent?: number | null;
  agreedRent?: number | null;
  leaseTermMonths?: number | null;
  leaseEndDate?: string | null;
  portalAssignedAt: Date | string;
  revisedRentEffectiveDate?: string | null;
  agreementEffectiveDate?: string | null;
  partialMonthProration?: boolean;
  billedCommissionAmount?: number | null;
  now?: Date;
}): SavingsBreakdown {
  const now = params.now ?? new Date();
  const isApproved = params.stage === "APPROVED";
  const isRejected = params.stage === "REJECTED";

  const oneMonthExistingRent = params.currentRent;
  const hasRenewalLandlordAsk =
    params.caseTrack === "LEASE_RENEWAL" &&
    typeof params.proposedRent === "number" &&
    params.proposedRent > params.currentRent;
  const savingsBaseline = hasRenewalLandlordAsk
    ? params.proposedRent!
    : oneMonthExistingRent;

  const oneMonthProposedRent = hasRenewalLandlordAsk
    ? params.proposedRent!
    : params.proposedRent ??
      (params.agreedRent && !isApproved ? params.agreedRent : params.targetRent);

  const projectedTargetOrOffer = hasRenewalLandlordAsk
    ? params.agreedRent && params.agreedRent < savingsBaseline
      ? params.agreedRent
      : params.targetRent
    : oneMonthProposedRent;

  const oneMonthRevisedRent = isApproved
    ? params.agreedRent ?? (hasRenewalLandlordAsk ? params.proposedRent! : params.currentRent)
    : projectedTargetOrOffer;

  const monthlySavings = isApproved
    ? Math.max(0, savingsBaseline - oneMonthRevisedRent)
    : 0;
  const projectedMonthlySavings =
    isApproved || isRejected
      ? 0
      : Math.max(0, savingsBaseline - projectedTargetOrOffer);

  const leaseDurationMonths =
    params.leaseTermMonths && params.leaseTermMonths > 0
      ? params.leaseTermMonths
      : 36;

  let remainingLeaseMonths = leaseDurationMonths;
  const endObj = parseFlexibleDate(params.leaseEndDate);
  if (endObj) {
    const effAnchor =
      parseFlexibleDate(params.revisedRentEffectiveDate) ||
      parseFlexibleDate(params.agreementEffectiveDate);
    const startRef =
      effAnchor && effAnchor.getTime() > now.getTime() ? effAnchor : now;
    const diffMs = endObj.getTime() - startRef.getTime();
    remainingLeaseMonths =
      diffMs > 0 ? Math.max(1, Math.ceil(diffMs / (30.4375 * DAY_MS))) : 0;
  }

  const thirtySixMonthExistingRent = oneMonthExistingRent * 36;
  const thirtySixMonthRevisedRent = oneMonthRevisedRent * 36;
  const thirtySixMonthSavings = monthlySavings * 36;
  const projectedThirtySixMonthSavings = projectedMonthlySavings * 36;
  const remainingLeaseSavings = monthlySavings * remainingLeaseMonths;
  const projectedRemainingLeaseSavings =
    projectedMonthlySavings * remainingLeaseMonths;

  const approvedSavingsTotal = monthlySavings * leaseDurationMonths;
  const { realizedSavings, isEffectiveNow } = computeRealizedSavingsToDate({
    stage: params.stage,
    monthlySavings,
    revisedRentEffectiveDate: params.revisedRentEffectiveDate,
    agreementEffectiveDate: params.agreementEffectiveDate,
    partialMonthProration: params.partialMonthProration ?? true,
    now,
  });

  const portalDate =
    params.portalAssignedAt instanceof Date
      ? params.portalAssignedAt
      : new Date(params.portalAssignedAt);
  const daysSincePortalAssignment = Number.isNaN(portalDate.getTime())
    ? 0
    : Math.max(0, Math.floor((now.getTime() - portalDate.getTime()) / DAY_MS));

  return {
    oneMonthExistingRent,
    oneMonthProposedRent,
    oneMonthRevisedRent,
    monthlySavings,
    projectedMonthlySavings,
    annualSavings: monthlySavings * 12,
    projectedAnnualSavings: projectedMonthlySavings * 12,
    leaseDurationMonths,
    remainingLeaseMonths,
    thirtySixMonthExistingRent,
    thirtySixMonthRevisedRent,
    thirtySixMonthSavings,
    projectedThirtySixMonthSavings,
    remainingLeaseSavings,
    projectedRemainingLeaseSavings,
    approvedSavingsTotal,
    realizedSavingsToDate: realizedSavings,
    billedSavingsBasis: params.billedCommissionAmount ?? 0,
    daysSincePortalAssignment,
    isEffectiveNow,
  };
}
