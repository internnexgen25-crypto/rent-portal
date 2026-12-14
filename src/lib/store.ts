import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import {
  AgreementStatus,
  AgreementType,
  AutoBill,
  CallDirection,
  CallOutcome,
  CaseTrack,
  InvoiceRateType,
  NegotiationCase,
  NegotiationStage,
  UserRole,
  VendorAccessStatus,
} from "@/types/portal";
import { classifySiteLease } from "@/lib/leaseClassifier";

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
  bill: true,
} satisfies Prisma.NegotiationCaseInclude;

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
  agreedRent?: number | null
): {
  monthlySavings: number;
  sixMonthSavings: number;
  annualSavings: number;
  thirtySixMonthSavings: number;
  approvedPercent: number;
} {
  if (!agreedRent || currentRent <= 0) {
    return {
      monthlySavings: 0,
      sixMonthSavings: 0,
      annualSavings: 0,
      thirtySixMonthSavings: 0,
      approvedPercent: 0,
    };
  }
  const monthlySavings = Math.max(0, currentRent - agreedRent);
  const sixMonthSavings = monthlySavings * 6;
  const annualSavings = monthlySavings * 12;
  const thirtySixMonthSavings = monthlySavings * 36;
  const approvedPercent = Number(
    (((currentRent - agreedRent) / currentRent) * 100).toFixed(2)
  );
  return {
    monthlySavings,
    sixMonthSavings,
    annualSavings,
    thirtySixMonthSavings,
    approvedPercent,
  };
}

export function calculateInvoiceTotals(params: {
  monthlySavings: number;
  annualSavings: number;
  sixMonthSavings?: number;
  rateType: InvoiceRateType;
  rateValue: number;
  conveyanceFee?: number;
  legalCharges?: number;
  gstPercent: number;
}): {
  sixMonthSavings: number;
  commissionAmount: number;
  legalCharges: number;
  gstAmount: number;
  totalBillAmount: number;
} {
  const sixMo =
    typeof params.sixMonthSavings === "number" && params.sixMonthSavings > 0
      ? params.sixMonthSavings
      : params.monthlySavings * 6;
  let commissionAmount = 0;
  if (params.rateType === "SIX_MONTH_SAVINGS_FEE") {
    // Default rateValue 100 = 100% of (Total Monthly Saving x 6 Months)
    commissionAmount = Math.round((sixMo * params.rateValue) / 100);
  } else if (params.rateType === "ANNUAL_SAVINGS_PCT") {
    commissionAmount = Math.round((params.annualSavings * params.rateValue) / 100);
  } else if (params.rateType === "MONTHLY_SAVINGS_PCT") {
    commissionAmount = Math.round((params.monthlySavings * params.rateValue) / 100);
  } else {
    commissionAmount = Math.round(params.rateValue);
  }
  const legal = Math.round(params.legalCharges ?? params.conveyanceFee ?? 1800);
  const subtotal = commissionAmount + legal;
  const gstAmount = Math.round((subtotal * params.gstPercent) / 100);
  const totalBillAmount = subtotal + gstAmount;
  return {
    sixMonthSavings: sixMo,
    commissionAmount,
    legalCharges: legal,
    gstAmount,
    totalBillAmount,
  };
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
  const effSavingMonthly = Math.max(
    0,
    row.currentRent - (row.agreedRent ?? row.targetRent)
  );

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
    agreedRent: row.agreedRent ?? undefined,
    approvedPercent: row.approvedPercent ?? undefined,
    revisedRentEffectiveDate:
      row.revisedRentEffectiveDate || row.agreementEffectiveDate || undefined,
    description: row.description ?? undefined,
    leaseTermMonths: row.leaseTermMonths,
    leaseEndDate: leaseInfo.leaseEndDate || row.leaseEndDate || undefined,
    caseTrack: (leaseInfo.track || row.caseTrack) as CaseTrack,
    trackReason: leaseInfo.reason,
    daysToExpiry: leaseInfo.daysToExpiry,
    vendorAssignedAt: vendorAssignEntry?.timestamp.toISOString(),
    approvedAt:
      approvedEntry?.timestamp.toISOString() ??
      (row.stage === "APPROVED" ? row.updatedAt.toISOString() : undefined),
    rejectedAt:
      rejectedEntry?.timestamp.toISOString() ??
      (row.stage === "REJECTED" ? row.updatedAt.toISOString() : undefined),
    thirtySixMonthSavings: effSavingMonthly * 36,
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
    agreementDraftedBy: row.agreementDraftedBy || undefined,
    agreementDraftedAt: row.agreementDraftedAt?.toISOString(),
    agreementApprovedBy: row.agreementApprovedBy || undefined,
    agreementApprovedAt: row.agreementApprovedAt?.toISOString(),
    assignedVendorId: row.assignedVendorId ?? "",
    assignedNegotiator: row.assignedNegotiator,
    vendorAccessStatus: row.vendorAccessStatus as VendorAccessStatus,
    scheduledWorkWindow: row.scheduledWorkWindow ?? undefined,
    stage: row.stage as NegotiationStage,
    declineReason: row.declineReason ?? undefined,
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
    return {
      ...c,
      clientUserId: undefined,
      clientAccount: undefined,
      agreementBody: cleanBody,
      auditTrail: c.auditTrail.map((a) =>
        a.actorRole === "CLIENT" ? { ...a, actor: "Client Submission" } : a
      ),
    };
  }

  return c;
}

export function mapBillRecord(row: {
  id: string;
  billNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  vendorId: string;
  negotiatorName: string;
  monthlySavings: number;
  annualSavings: number;
  sixMonthSavings?: number;
  rateType: string;
  rateValue: number;
  commissionAmount: number;
  conveyanceFee: number;
  legalCharges?: number;
  revisedRentFrom?: string;
  gstPercent: number;
  gstAmount: number;
  totalBillAmount: number;
  invoiceNotes: string | null;
  status: string;
  submittedAt: Date;
  approvedAt: Date | null;
  paidAt: Date | null;
}): AutoBill {
  return {
    id: row.id,
    billNumber: row.billNumber,
    caseId: row.caseId,
    propertyCode: row.propertyCode,
    clientName: row.clientName,
    vendorId: row.vendorId,
    negotiatorName: row.negotiatorName,
    monthlySavings: row.monthlySavings,
    annualSavings: row.annualSavings,
    sixMonthSavings: row.sixMonthSavings ?? row.monthlySavings * 6,
    rateType: (row.rateType as InvoiceRateType) || "SIX_MONTH_SAVINGS_FEE",
    rateValue: row.rateValue,
    commissionAmount: row.commissionAmount,
    conveyanceFee: row.conveyanceFee,
    legalCharges: row.legalCharges ?? row.conveyanceFee ?? 1800,
    revisedRentFrom: row.revisedRentFrom || undefined,
    gstPercent: row.gstPercent,
    gstAmount: row.gstAmount,
    totalBillAmount: row.totalBillAmount,
    invoiceNotes: row.invoiceNotes ?? undefined,
    status: row.status as AutoBill["status"],
    submittedAt: row.submittedAt.toISOString(),
    approvedAt: row.approvedAt?.toISOString(),
    paidAt: row.paidAt?.toISOString(),
  };
}
