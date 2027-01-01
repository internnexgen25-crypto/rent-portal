import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import {
  AgreementStatus,
  AgreementStructuredData,
  AgreementType,
  AppSettingsData,
  AutoBill,
  BillStatus,
  CallDirection,
  CallOutcome,
  CaseTrack,
  DocumentType,
  InvoiceRateType,
  NegotiationCase,
  NegotiationStage,
  UserRole,
  VendorAccessStatus,
} from "@/types/portal";
import { classifySiteLease } from "@/lib/leaseClassifier";
import { computeSavingsBreakdown } from "@/lib/savingsEngine";

export const CASE_INCLUDE = {
  clientUser: {
    select: {
      id: true,
      name: true,
      authorizedPerson: true,
      email: true,
      phone: true,
      cin: true,
      cinVerified: true,
      gstin: true,
      pan: true,
      registeredAddress: true,
      city: true,
      state: true,
      pincode: true,
    },
  },
  callLogs: {
    orderBy: { startedAt: "desc" as const },
  },
  auditTrail: {
    orderBy: { timestamp: "desc" as const },
  },
  bill: {
    include: {
      payments: { orderBy: { paymentDate: "desc" as const } },
      adjustments: { orderBy: { createdAt: "desc" as const } },
    },
  },
  vendorHistory: {
    orderBy: { assignedAt: "desc" as const },
  },
  documents: {
    select: {
      id: true,
      caseId: true,
      docType: true,
      title: true,
      fileName: true,
      mimeType: true,
      fileSize: true,
      version: true,
      uploadedBy: true,
      uploadedByRole: true,
      status: true,
      isClientVisible: true,
      remarks: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  agreementVersions: {
    orderBy: { versionNumber: "desc" as const },
  },
  renewals: {
    orderBy: { renewalCycle: "desc" as const },
  },
} satisfies Prisma.NegotiationCaseInclude;

export const BILL_INCLUDE = {
  payments: { orderBy: { paymentDate: "desc" as const } },
  adjustments: { orderBy: { createdAt: "desc" as const } },
} satisfies Prisma.AutoBillInclude;

export type PrismaBillWithRelations = Prisma.AutoBillGetPayload<{
  include: typeof BILL_INCLUDE;
}>;

export type PrismaCaseWithRelations = Prisma.NegotiationCaseGetPayload<{
  include: typeof CASE_INCLUDE;
}>;

let seededPromise: Promise<void> | null = null;
export async function ensureInitialUsers(): Promise<void> {
  if (seededPromise) return seededPromise;
  seededPromise = (async () => {
    const count = await prisma.user.count();
    if (count === 0) {
      await prisma.user.createMany({
        data: [
          {
            id: "usr-admin-1",
            name: "Portal Admin",
            authorizedPerson: "System Administrator",
            email: "admin@rentalportal.in",
            phone: "+91 98200 00001",
            role: "ADMIN",
            passwordHash: hashPassword("admin123"),
            emailVerified: true,
            active: true,
          },
          {
            id: "usr-client-1",
            name: "Metro Retail Pvt Ltd",
            authorizedPerson: "Rajesh Mehta",
            email: "client@rentalportal.in",
            phone: "+91 98200 00005",
            role: "CLIENT",
            cin: "U52100MH2018PTC309123",
            gstin: "27AABCM1234A1Z5",
            pan: "AABCM1234A",
            registeredAddress: "Plot 14, BKC Commercial Complex",
            city: "Mumbai",
            state: "Maharashtra",
            pincode: "400051",
            passwordHash: hashPassword("client123"),
            emailVerified: true,
            active: true,
          },
          {
            id: "usr-client-davaindia",
            name: "Davaindia",
            authorizedPerson: "Davaindia Leasing Desk",
            email: "davaindia@rentalportal.in",
            phone: "+91 98200 00006",
            role: "CLIENT",
            cin: "U52399GJ2017PTC098412",
            gstin: "24AABCD1234E1Z5",
            pan: "AABCD1234E",
            registeredAddress: "Corporate House, SG Highway",
            city: "Ahmedabad",
            state: "Gujarat",
            pincode: "380054",
            passwordHash: hashPassword("client123"),
            emailVerified: true,
            active: true,
          },
          {
            id: "usr-vendor-1",
            name: "Aarav Sharma",
            authorizedPerson: "Aarav Sharma",
            email: "aarav@rentalportal.in",
            phone: "+91 98200 00002",
            role: "VENDOR",
            passwordHash: hashPassword("vendor123"),
            emailVerified: true,
            active: true,
          },
          {
            id: "usr-vendor-2",
            name: "Priya Nair",
            authorizedPerson: "Priya Nair",
            email: "priya@rentalportal.in",
            phone: "+91 98200 00003",
            role: "VENDOR",
            passwordHash: hashPassword("vendor123"),
            emailVerified: true,
            active: true,
          },
          {
            id: "usr-accounts-1",
            name: "Accounts Desk",
            authorizedPerson: "Finance Controller",
            email: "accounts@rentalportal.in",
            phone: "+91 98200 00004",
            role: "ACCOUNTS",
            passwordHash: hashPassword("accounts123"),
            emailVerified: true,
            active: true,
          },
        ],
      });
      return;
    }

    // Only seed initial demo users & sample sites when the users table is empty (avoid recreating deleted sites on live DB)
    return;
  })().catch((err) => {
    seededPromise = null;
    throw err;
  });
  return seededPromise;
}

export function computeApprovedMetrics(
  currentRent: number,
  agreedRent?: number | null,
  opts?: { proposedRent?: number | null; caseTrack?: string | null }
): {
  monthlySavings: number;
  sixMonthSavings: number;
  annualSavings: number;
  thirtySixMonthSavings: number;
  approvedPercent: number;
} {
  const baseline =
    opts?.caseTrack === "LEASE_RENEWAL" &&
    typeof opts.proposedRent === "number" &&
    opts.proposedRent > currentRent
      ? opts.proposedRent
      : currentRent;
  if (!agreedRent || baseline <= 0) {
    return {
      monthlySavings: 0,
      sixMonthSavings: 0,
      annualSavings: 0,
      thirtySixMonthSavings: 0,
      approvedPercent: 0,
    };
  }
  const monthlySavings = Math.max(0, baseline - agreedRent);
  const sixMonthSavings = monthlySavings * 6;
  const annualSavings = monthlySavings * 12;
  const thirtySixMonthSavings = monthlySavings * 36;
  const approvedPercent = Number(
    (((baseline - agreedRent) / baseline) * 100).toFixed(2)
  );
  return {
    monthlySavings,
    sixMonthSavings,
    annualSavings,
    thirtySixMonthSavings,
    approvedPercent,
  };
}

export async function getAppSettings(): Promise<AppSettingsData> {
  let row = await prisma.appSettings.findUnique({ where: { id: "default" } });
  if (!row) {
    row = await prisma.appSettings.create({
      data: { id: "default" },
    });
  }
  return {
    id: row.id,
    defaultLegalCharges: row.defaultLegalCharges,
    defaultServiceMonths: row.defaultServiceMonths,
    defaultVendorFeeMonths: row.defaultVendorFeeMonths ?? 3,
    defaultLeaseDurationMonths: row.defaultLeaseDurationMonths,
    defaultGstPercent: row.defaultGstPercent,
    optionalRenewalOneMonthFee: row.optionalRenewalOneMonthFee,
    followUpReminderDays: row.followUpReminderDays,
    slaDiscussionHours: row.slaDiscussionHours,
    slaCloseDays: row.slaCloseDays,
    companyName: row.companyName,
    companyGstin: row.companyGstin,
    companyAddress: row.companyAddress,
    bankDetails: row.bankDetails,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createInAppNotification(params: {
  targetRole?: string;
  targetUserId?: string;
  caseId?: string;
  title: string;
  message: string;
  category?: string;
  linkTab?: string;
}) {
  return prisma.inAppNotification.create({
    data: {
      targetRole: params.targetRole ?? null,
      targetUserId: params.targetUserId ?? null,
      caseId: params.caseId ?? null,
      title: params.title,
      message: params.message,
      category: params.category ?? "INFO",
      linkTab: params.linkTab ?? null,
    },
  }).catch(() => null);
}

export function calculateInvoiceTotals(params: {
  monthlySavings: number;
  annualSavings: number;
  sixMonthSavings?: number;
  existingRent?: number;
  rateType: InvoiceRateType;
  rateValue: number;
  conveyanceFee?: number;
  legalCharges?: number;
  otherCharges?: number;
  discountAmount?: number;
  gstPercent: number;
}): {
  sixMonthSavings: number;
  commissionAmount: number;
  legalCharges: number;
  otherCharges: number;
  discountAmount: number;
  gstAmount: number;
  totalBillAmount: number;
} {
  const sixMo =
    typeof params.sixMonthSavings === "number" && params.sixMonthSavings > 0
      ? params.sixMonthSavings
      : params.monthlySavings * 6;
  let commissionAmount = 0;
  if (params.rateType === "SIX_MONTH_SAVINGS_FEE") {
    commissionAmount = Math.round((sixMo * params.rateValue) / 100);
  } else if (params.rateType === "THREE_MONTH_SAVINGS_FEE") {
    commissionAmount = Math.round((params.monthlySavings * 3 * params.rateValue) / 100);
  } else if (params.rateType === "ONE_MONTH_RENEWAL_FEE") {
    const baseRent = params.existingRent ?? params.monthlySavings;
    commissionAmount = Math.round((baseRent * params.rateValue) / 100);
  } else if (params.rateType === "ANNUAL_SAVINGS_PCT") {
    commissionAmount = Math.round((params.annualSavings * params.rateValue) / 100);
  } else if (params.rateType === "MONTHLY_SAVINGS_PCT") {
    commissionAmount = Math.round((params.monthlySavings * params.rateValue) / 100);
  } else {
    commissionAmount = Math.round(params.rateValue);
  }
  const legal = Math.round(params.legalCharges ?? params.conveyanceFee ?? 1800);
  const other = Math.round(params.otherCharges ?? 0);
  const discount = Math.round(params.discountAmount ?? 0);
  const subtotal = Math.max(0, commissionAmount + legal + other - discount);
  const gstAmount = Math.round((subtotal * params.gstPercent) / 100);
  const totalBillAmount = subtotal + gstAmount;
  return {
    sixMonthSavings: sixMo,
    commissionAmount,
    legalCharges: legal,
    otherCharges: other,
    discountAmount: discount,
    gstAmount,
    totalBillAmount,
  };
}

function parseAgreementMeta(raw?: string | null): AgreementStructuredData | undefined {
  if (!raw || raw.trim() === "" || raw.trim() === "{}") return undefined;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as AgreementStructuredData) : undefined;
  } catch {
    return undefined;
  }
}

export function mapCaseRecord(row: PrismaCaseWithRelations): NegotiationCase {
  const leaseInfo = classifySiteLease({
    liveDate: row.liveDate,
    leaseTermMonths: row.leaseTermMonths,
    leaseEndDate: row.leaseEndDate,
    notes: row.notes,
  });

  const sortedAuditsDesc = [...row.auditTrail].sort(
    (a, b) => b.timestamp.getTime() - a.timestamp.getTime()
  );
  const vendorAssignEntry = sortedAuditsDesc.find(
    (a) => a.action === "VENDOR_ASSIGNED" || a.action === "STATUS_ASSIGNED"
  );
  const approvedEntry = sortedAuditsDesc.find(
    (a) => a.action === "STATUS_APPROVED"
  );
  const rejectedEntry = sortedAuditsDesc.find(
    (a) => a.action === "STATUS_REJECTED"
  );
  const portalAssignedAtDate = row.portalAssignedAt ?? row.createdAt;
  const renewalBaseline =
    (leaseInfo.track || row.caseTrack) === "LEASE_RENEWAL" &&
    typeof row.proposedRent === "number" &&
    row.proposedRent > row.currentRent
      ? row.proposedRent
      : row.currentRent;
  const effSavingMonthly = Math.max(
    0,
    renewalBaseline - (row.agreedRent ?? row.proposedRent ?? row.targetRent)
  );
  const savings = computeSavingsBreakdown({
    stage: row.stage,
    caseTrack: leaseInfo.track || row.caseTrack,
    currentRent: row.currentRent,
    targetRent: row.targetRent,
    proposedRent: row.proposedRent,
    agreedRent: row.agreedRent,
    leaseTermMonths: row.leaseTermMonths || 36,
    leaseEndDate: leaseInfo.leaseEndDate || row.leaseEndDate,
    portalAssignedAt: portalAssignedAtDate,
    revisedRentEffectiveDate: row.revisedRentEffectiveDate,
    agreementEffectiveDate: row.agreementEffectiveDate,
    partialMonthProration: row.partialMonthProration,
    billedCommissionAmount: row.bill?.commissionAmount ?? 0,
  });

  return {
    id: row.id,
    propertyCode: row.propertyCode,
    clientUserId: row.clientUserId ?? undefined,
    clientAccount: row.clientUser
      ? {
          id: row.clientUser.id,
          name: row.clientUser.name,
          authorizedPerson: row.clientUser.authorizedPerson || undefined,
          email: row.clientUser.email,
          phone: row.clientUser.phone,
          cin: row.clientUser.cin || undefined,
          cinVerified: row.clientUser.cinVerified,
          gstin: row.clientUser.gstin || undefined,
          pan: row.clientUser.pan || undefined,
          registeredAddress: row.clientUser.registeredAddress || undefined,
          city: row.clientUser.city || undefined,
          state: row.clientUser.state || undefined,
          pincode: row.clientUser.pincode || undefined,
        }
      : undefined,
    clientName: row.clientName,
    premisesType: row.premisesType,
    carpetAreaSqFt: row.carpetAreaSqFt ?? undefined,
    landlordName: row.landlordName,
    storePhone: row.storePhone,
    landlordPhone: row.landlordPhone,
    landlordPan: row.landlordPan || undefined,
    landlordGstin: row.landlordGstin || undefined,
    agreementRegNo: row.agreementRegNo || undefined,
    area: row.area,
    propertyAddress: row.propertyAddress,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    wardZone: row.wardZone || undefined,
    liveDate: row.liveDate,
    currentRent: row.currentRent,
    securityDeposit: row.securityDeposit ?? undefined,
    targetRent: row.targetRent,
    proposedRent: row.proposedRent ?? undefined,
    agreedRent: row.agreedRent ?? undefined,
    approvedPercent: row.approvedPercent ?? undefined,
    revisedRentEffectiveDate:
      row.revisedRentEffectiveDate || row.agreementEffectiveDate || undefined,
    description: row.description ?? undefined,
    leaseTermMonths: row.leaseTermMonths || 36,
    leaseEndDate: leaseInfo.leaseEndDate || row.leaseEndDate || undefined,
    escalationRule: row.escalationRule || undefined,
    partialMonthProration: row.partialMonthProration,
    leaseRenewalEnabled: row.leaseRenewalEnabled,
    billingEligible: row.billingEligible,
    renewalChargeApplicable: row.renewalChargeApplicable,
    caseTrack: (leaseInfo.track || row.caseTrack) as CaseTrack,
    trackReason: leaseInfo.reason,
    daysToExpiry: leaseInfo.daysToExpiry,
    portalAssignedAt: portalAssignedAtDate.toISOString(),
    originalVendorAssignedAt:
      row.originalVendorAssignedAt?.toISOString() ??
      row.vendorAssignedAt?.toISOString() ??
      vendorAssignEntry?.timestamp.toISOString(),
    vendorAssignedAt:
      row.vendorAssignedAt?.toISOString() ??
      vendorAssignEntry?.timestamp.toISOString(),
    firstLandlordContactAt: row.firstLandlordContactAt?.toISOString(),
    lastFollowUpAt: row.lastFollowUpAt?.toISOString(),
    nextFollowUpAt: row.nextFollowUpAt?.toISOString(),
    expectedCompletionDate: row.expectedCompletionDate || undefined,
    negotiationCompletedAt: row.negotiationCompletedAt?.toISOString(),
    landlordAcceptedAt: row.landlordAcceptedAt?.toISOString(),
    clientApprovedAt:
      row.clientApprovedAt?.toISOString() ??
      row.agreementApprovedAt?.toISOString(),
    landlordResponseAt: row.landlordResponseAt?.toISOString(),
    approvedAt:
      approvedEntry?.timestamp.toISOString() ??
      (row.stage === "APPROVED" ? row.updatedAt.toISOString() : undefined),
    rejectedAt:
      row.rejectedAt?.toISOString() ??
      rejectedEntry?.timestamp.toISOString() ??
      (row.stage === "REJECTED" ? row.updatedAt.toISOString() : undefined),
    thirtySixMonthSavings: effSavingMonthly * 36,
    savings,
    agreementStatus: (row.agreementStatus || "NONE") as AgreementStatus,
    agreementType: (row.agreementType as AgreementType) || undefined,
    agreementTitle: row.agreementTitle || undefined,
    agreementEffectiveDate: row.agreementEffectiveDate || undefined,
    agreementRenewalMonths: row.agreementRenewalMonths ?? undefined,
    agreementNoticeDays: row.agreementNoticeDays ?? undefined,
    agreementLockInMonths: row.agreementLockInMonths ?? undefined,
    agreementSecurityDepositNote: row.agreementSecurityDepositNote || undefined,
    agreementGstMode: (row.agreementGstMode as "FCM" | "RCM") || "FCM",
    agreementSpecialClauses: row.agreementSpecialClauses || undefined,
    agreementBody: row.agreementBody || undefined,
    agreementMeta: parseAgreementMeta((row as { agreementMetaJson?: string }).agreementMetaJson),
    agreementDraftedBy: row.agreementDraftedBy || undefined,
    agreementDraftedAt: row.agreementDraftedAt?.toISOString(),
    agreementApprovedBy: row.agreementApprovedBy || undefined,
    agreementApprovedAt: row.agreementApprovedAt?.toISOString(),
    agreementExecutedAt: row.agreementExecutedAt?.toISOString(),
    currentAgreementVersion: row.currentAgreementVersion || 1,
    assignedVendorId: row.assignedVendorId ?? "",
    assignedNegotiator: row.assignedNegotiator,
    vendorAccessStatus: row.vendorAccessStatus as VendorAccessStatus,
    scheduledWorkWindow: row.scheduledWorkWindow ?? undefined,
    stage: row.stage as NegotiationStage,
    negotiationProgress: row.negotiationProgress ?? 0,
    rejectionFeedbackPending: row.rejectionFeedbackPending ?? false,
    declineReason: row.declineReason ?? undefined,
    reopenCount: row.reopenCount ?? 0,
    reopenReason: row.reopenReason || undefined,
    notes: row.notes ?? undefined,
    callLogs: row.callLogs.map((l) => ({
      id: l.id,
      caseId: l.caseId,
      vendorId: l.vendorId,
      vendorName: l.vendorName,
      phoneNumber: l.phoneNumber,
      direction: (l.direction as CallDirection) || "OUTGOING",
      startedAt: l.startedAt.toISOString(),
      endedAt: l.endedAt.toISOString(),
      durationSeconds: l.durationSeconds,
      outcome: l.outcome as CallOutcome,
      resultingStage: (l.resultingStage as NegotiationStage | null) ?? undefined,
      discussedRent: l.discussedRent ?? undefined,
      notes: l.notes,
    })),
    vendorHistory: (row.vendorHistory || []).map((v) => ({
      id: v.id,
      caseId: v.caseId,
      vendorId: v.vendorId,
      vendorName: v.vendorName,
      assignedBy: v.assignedBy,
      assignedAt: v.assignedAt.toISOString(),
      unassignedAt: v.unassignedAt?.toISOString(),
      reason: v.reason,
      isOriginal: v.isOriginal,
    })),
    documents: (row.documents || []).map((d) => ({
      id: d.id,
      caseId: d.caseId,
      docType: d.docType as DocumentType,
      title: d.title,
      fileName: d.fileName,
      mimeType: d.mimeType,
      fileSize: d.fileSize,
      version: d.version,
      uploadedBy: d.uploadedBy,
      uploadedByRole: d.uploadedByRole,
      status: d.status,
      isClientVisible: d.isClientVisible,
      remarks: d.remarks,
      createdAt: d.createdAt.toISOString(),
    })),
    agreementVersions: (row.agreementVersions || []).map((av) => ({
      id: av.id,
      caseId: av.caseId,
      versionNumber: av.versionNumber,
      agreementType: av.agreementType as AgreementType,
      docStatus: av.docStatus as AgreementStatus,
      title: av.title,
      effectiveDate: av.effectiveDate,
      expiryDate: av.expiryDate,
      currentRent: av.currentRent,
      proposedRent: av.proposedRent ?? undefined,
      revisedRent: av.revisedRent,
      securityDepositNote: av.securityDepositNote,
      escalationClause: av.escalationClause,
      specialClauses: av.specialClauses,
      bodyText: av.bodyText,
      agreementMeta: parseAgreementMeta((av as { agreementMetaJson?: string }).agreementMetaJson),
      clientRemarks: av.clientRemarks,
      createdBy: av.createdBy,
      createdByRole: av.createdByRole,
      approvedBy: av.approvedBy ?? undefined,
      approvedAt: av.approvedAt?.toISOString(),
      executedAt: av.executedAt?.toISOString(),
      createdAt: av.createdAt.toISOString(),
    })),
    renewals: (row.renewals || []).map((rn) => ({
      id: rn.id,
      caseId: rn.caseId,
      renewalCycle: rn.renewalCycle,
      previousStartDate: rn.previousStartDate,
      previousEndDate: rn.previousEndDate,
      newStartDate: rn.newStartDate,
      newEndDate: rn.newEndDate,
      termMonths: rn.termMonths,
      previousRent: rn.previousRent,
      renewedRent: rn.renewedRent,
      rentUnchanged: rn.rentUnchanged,
      status: rn.status,
      billingApplicable: rn.billingApplicable,
      notes: rn.notes,
      completedAt: rn.completedAt?.toISOString(),
      createdAt: rn.createdAt.toISOString(),
    })),
    billId: row.bill?.id,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    auditTrail: row.auditTrail.map((a) => ({
      id: a.id,
      timestamp: a.timestamp.toISOString(),
      actor: a.actor,
      actorRole: a.actorRole,
      action: a.action,
      detail: a.detail,
    })),
  };
}

/**
 * Strict blind-isolation redaction:
 * - CLIENT never sees VENDOR identity, vendor assignment details, call logs, or vendor invoices.
 * - VENDOR never sees CLIENT company/account identity (`clientUserId`, `clientAccount`, client actor names).
 */
export function redactCaseForRole(
  c: NegotiationCase,
  role: UserRole
): NegotiationCase {
  // CLIENT: Hide vendor personal name & calls/invoices (except tax invoice link when issued), keep Desk Assigned Date
  if (role === "CLIENT") {
    return {
      ...c,
      clientAccount: undefined,
      assignedVendorId: "",
      assignedNegotiator: "Negotiation Desk",
      agreementDraftedBy:
        c.agreementDraftedBy ? "Negotiation Desk" : undefined,
      callLogs: [],
      vendorHistory: [],
      documents: (c.documents || []).filter((d) => d.isClientVisible),
      auditTrail: c.auditTrail
        .filter(
          (a) =>
            !a.action.startsWith("CALL_") &&
            !a.action.startsWith("VENDOR_ACCESS_") &&
            !a.action.startsWith("INVOICE_") &&
            a.action !== "VENDOR_UNASSIGNED"
        )
        .map((a) => {
          if (a.action === "VENDOR_ASSIGNED") {
            return {
              ...a,
              actor: "Rental Portal Admin",
              detail: "Site assigned to Negotiation Desk (Under Discussion).",
            };
          }
          if (a.actorRole === "VENDOR") {
            const cleanDetail = a.detail.replace(
              /^(INCOMING|OUTGOING) call ATTENDED \(\d+s\) → /i,
              ""
            );
            return {
              ...a,
              actor: "Negotiation Desk",
              detail: cleanDetail,
            };
          }
          return a;
        }),
    };
  }

  if (role === "VENDOR") {
    let cleanBody = c.agreementBody;
    if (cleanBody && c.clientAccount) {
      const secrets = [
        c.clientAccount.name,
        c.clientAccount.gstin,
        c.clientAccount.pan,
        c.clientAccount.registeredAddress,
      ].filter((v): v is string => Boolean(v && v.trim().length > 2));
      for (const s of secrets) {
        cleanBody = cleanBody.split(s).join("[Verified Corporate Signatory]");
      }
    }
    const vendorPayoutBasis = (c.savings?.monthlySavings ?? 0) * 3;
    const redactedMeta = c.agreementMeta
      ? {
          ...c.agreementMeta,
          companyName: undefined,
          companyGstin: undefined,
          companyPan: undefined,
          companyRegisteredAddress: undefined,
          authorizedSignatoryName: undefined,
          authorizedSignatoryAadhaar: undefined,
          authorizedSignatoryPan: undefined,
          authorizedSignatoryRelation: undefined,
          authorizedSignatoryAddress: undefined,
          authorizedSignatoryPhotoBase64: undefined,
          authorizedSignatorySignatureBase64: undefined,
          boardResolutionDate: undefined,
        }
      : undefined;
    return {
      ...c,
      clientUserId: undefined,
      clientAccount: undefined,
      agreementBody: cleanBody,
      agreementMeta: redactedMeta,
      savings: c.savings
        ? {
            ...c.savings,
            billedSavingsBasis: vendorPayoutBasis,
          }
        : undefined,
      auditTrail: c.auditTrail.map((a) => {
        if (a.actorRole === "CLIENT") {
          return { ...a, actor: "Client Submission" };
        }
        if (
          a.action.startsWith("INVOICE_") ||
          a.action.startsWith("BILL_") ||
          /INV-\d{4}-\d+|SIX_MONTH_SAVINGS_FEE/i.test(a.detail)
        ) {
          return {
            ...a,
            detail: `Vendor settlement updated (${c.propertyCode}) — 3 Months Saved Rent basis.`,
          };
        }
        return a;
      }),
    };
  }

  return c;
}

export function redactBillForRole(b: AutoBill, role: UserRole): AutoBill {
  const vendorFeeMonths = b.vendorFeeMonths ?? 3;
  const vendorPayout =
    b.vendorFeeAmount && b.vendorFeeAmount > 0
      ? b.vendorFeeAmount
      : Math.round(b.monthlySavings * vendorFeeMonths);

  if (role === "CLIENT") {
    return {
      ...b,
      vendorId: "",
      negotiatorName: "Advisory Desk",
      vendorFeeMonths: undefined,
      vendorFeeAmount: undefined,
    };
  }

  if (role === "VENDOR") {
    return {
      ...b,
      clientUserId: undefined,
      clientName: b.propertyCode,
      sixMonthSavings: 0,
      rateType: "THREE_MONTH_SAVINGS_FEE",
      rateValue: 100,
      commissionAmount: vendorPayout,
      vendorFeeMonths,
      vendorFeeAmount: vendorPayout,
      conveyanceFee: 0,
      legalCharges: 0,
      otherCharges: 0,
      discountAmount: 0,
      gstPercent: 0,
      gstAmount: 0,
      totalBillAmount: vendorPayout,
      paidAmount: b.status === "PAID" ? vendorPayout : 0,
      invoiceNotes: undefined,
      payments: [],
      adjustments: [],
    };
  }

  return b;
}

export function mapBillRecord(row: PrismaBillWithRelations | {
  id: string;
  billNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  clientUserId?: string | null;
  vendorId: string;
  negotiatorName: string;
  monthlySavings: number;
  annualSavings: number;
  sixMonthSavings?: number;
  rateType: string;
  rateValue: number;
  commissionAmount: number;
  vendorFeeMonths?: number;
  vendorFeeAmount?: number;
  conveyanceFee: number;
  legalCharges?: number;
  otherCharges?: number;
  discountAmount?: number;
  revisedRentFrom?: string;
  serviceEventType?: string;
  isConsolidated?: boolean;
  consolidatedCaseIds?: string;
  gstPercent: number;
  gstAmount: number;
  totalBillAmount: number;
  paidAmount?: number;
  dueDate?: Date | null;
  sentAt?: Date | null;
  invoiceNotes: string | null;
  status: string;
  submittedAt: Date;
  approvedAt: Date | null;
  paidAt: Date | null;
  payments?: {
    id: string;
    billId: string;
    amount: number;
    paymentDate: Date;
    method: string;
    referenceNo: string;
    notes: string;
    recordedBy: string;
  }[];
  adjustments?: {
    id: string;
    billId: string;
    adjustmentType: string;
    amount: number;
    reason: string;
    createdBy: string;
    createdAt: Date;
  }[];
}): AutoBill {
  const vMonths = row.vendorFeeMonths ?? 3;
  const vAmount =
    row.vendorFeeAmount && row.vendorFeeAmount > 0
      ? row.vendorFeeAmount
      : Math.round(row.monthlySavings * vMonths);
  return {
    id: row.id,
    billNumber: row.billNumber,
    caseId: row.caseId,
    propertyCode: row.propertyCode,
    clientName: row.clientName,
    clientUserId: row.clientUserId ?? undefined,
    vendorId: row.vendorId,
    negotiatorName: row.negotiatorName,
    monthlySavings: row.monthlySavings,
    annualSavings: row.annualSavings,
    sixMonthSavings: row.sixMonthSavings ?? row.monthlySavings * 6,
    rateType: (row.rateType as InvoiceRateType) || "SIX_MONTH_SAVINGS_FEE",
    rateValue: row.rateValue,
    commissionAmount: row.commissionAmount,
    vendorFeeMonths: vMonths,
    vendorFeeAmount: vAmount,
    conveyanceFee: row.conveyanceFee,
    legalCharges: row.legalCharges ?? row.conveyanceFee ?? 1800,
    otherCharges: row.otherCharges ?? 0,
    discountAmount: row.discountAmount ?? 0,
    revisedRentFrom: row.revisedRentFrom || undefined,
    serviceEventType: row.serviceEventType || "RENT_NEGOTIATION",
    isConsolidated: row.isConsolidated ?? false,
    consolidatedCaseIds: row.consolidatedCaseIds
      ? row.consolidatedCaseIds.split(",").filter(Boolean)
      : undefined,
    gstPercent: row.gstPercent,
    gstAmount: row.gstAmount,
    totalBillAmount: row.totalBillAmount,
    paidAmount: row.paidAmount ?? (row.status === "PAID" ? row.totalBillAmount : 0),
    dueDate: row.dueDate?.toISOString(),
    sentAt: row.sentAt?.toISOString(),
    invoiceNotes: row.invoiceNotes ?? undefined,
    status: row.status as BillStatus,
    submittedAt: row.submittedAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString(),
    paidAt: row.paidAt?.toISOString(),
    payments: (row.payments || []).map((p) => ({
      id: p.id,
      billId: p.billId,
      amount: p.amount,
      paymentDate: p.paymentDate.toISOString(),
      method: p.method,
      referenceNo: p.referenceNo,
      notes: p.notes,
      recordedBy: p.recordedBy,
    })),
    adjustments: (row.adjustments || []).map((a) => ({
      id: a.id,
      billId: a.billId,
      adjustmentType: a.adjustmentType as "CREDIT_NOTE" | "ADJUSTMENT",
      amount: a.amount,
      reason: a.reason,
      createdBy: a.createdBy,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}
