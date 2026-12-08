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

    // Ensure Davaindia client account exists even on existing databases
    await prisma.user.upsert({
      where: { email: "davaindia@rentalportal.in" },
      update: {},
      create: {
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
    });

    // Seed initial Davaindia store sites if Davaindia currently has no sites in DB
    const davaindiaSiteCount = await prisma.negotiationCase.count({
      where: { clientUserId: "usr-client-davaindia" },
    });
    if (davaindiaSiteCount === 0) {
      const initialDavaindiaSites = [
        {
          propertyCode: "CRJALW0014",
          clientUserId: "usr-client-davaindia",
          clientName: "Davaindia - Alwar (CRJALW0014)",
          premisesType: "Commercial Retail",
          carpetAreaSqFt: 719,
          landlordName: "Om Prakash Pod",
          landlordPhone: "9829036536",
          area: "Alwar, Rajasthan",
          propertyAddress: "District Alwar, Rajasthan",
          city: "Alwar",
          state: "Rajasthan",
          liveDate: "2022-01-28",
          leaseEndDate: "2026-12-20",
          caseTrack: "LEASE_RENEWAL",
          currentRent: 55000,
          targetRent: 46750,
          leaseTermMonths: 60,
          stage: "NOT_ASSIGNED",
          vendorAccessStatus: "LOCKED",
          notes:
            "Opening Date: 2022-01-28 | Lease: 2021-12-21 to 2026-12-20 | ASM: Kuldeep | Ops Exec/ASM: Vikas C/O Param",
        },
        {
          propertyCode: "CRJKOT0016",
          clientUserId: "usr-client-davaindia",
          clientName: "Davaindia - Kota (CRJKOT0016)",
          premisesType: "Commercial Retail",
          carpetAreaSqFt: 850,
          landlordName: "Ajeet",
          landlordPhone: "8802048483",
          area: "Kota, Rajasthan",
          propertyAddress: "District Kota, Rajasthan",
          city: "Kota",
          state: "Rajasthan",
          liveDate: "2022-02-24",
          leaseEndDate: "2027-01-10",
          caseTrack: "LEASE_RENEWAL",
          currentRent: 40000,
          targetRent: 34000,
          leaseTermMonths: 60,
          stage: "NOT_ASSIGNED",
          vendorAccessStatus: "LOCKED",
          notes:
            "Opening Date: 2022-02-24 | Lease: 2022-01-11 to 2027-01-10 | ASM: Kuldeep | Ops Exec/ASM: Akram",
        },
        {
          propertyCode: "CHRFAR0010",
          clientUserId: "usr-client-davaindia",
          clientName: "Davaindia - Faridabad (CHRFAR0010)",
          premisesType: "Commercial Retail",
          carpetAreaSqFt: 1125,
          landlordName: "Parveen Miglani",
          landlordPhone: "9873371300",
          area: "Faridabad, Haryana",
          propertyAddress: "District Faridabad, Haryana",
          city: "Faridabad",
          state: "Haryana",
          liveDate: "2022-02-24",
          leaseEndDate: "2026-12-24",
          caseTrack: "LEASE_RENEWAL",
          currentRent: 75000,
          targetRent: 63750,
          leaseTermMonths: 60,
          stage: "NOT_ASSIGNED",
          vendorAccessStatus: "LOCKED",
          notes:
            "Opening Date: 2022-02-24 | Lease: 2021-12-25 to 2026-12-24 | ASM: Param Deep | Ops Exec/ASM: Amit Chandel",
        },
        {
          propertyCode: "CUPGHA0020",
          clientUserId: "usr-client-davaindia",
          clientName: "Davaindia - Ghaziabad (CUPGHA0020)",
          premisesType: "Commercial Retail",
          carpetAreaSqFt: 570,
          landlordName: "Shubham Tyagi",
          landlordPhone: "9650606372",
          area: "Ghaziabad, Uttar Pradesh",
          propertyAddress: "District Ghaziabad, Uttar Pradesh",
          city: "Ghaziabad",
          state: "Uttar Pradesh",
          liveDate: "2022-04-13",
          leaseEndDate: "2027-01-31",
          caseTrack: "LEASE_RENEWAL",
          currentRent: 100000,
          targetRent: 85000,
          leaseTermMonths: 60,
          stage: "NOT_ASSIGNED",
          vendorAccessStatus: "LOCKED",
          notes:
            "Opening Date: 2022-04-13 | Lease: 2022-02-01 to 2027-01-31 | ASM: Piyush Bhar | Ops Exec/ASM: Sudheer",
        },
      ];

      for (const site of initialDavaindiaSites) {
        const exists = await prisma.negotiationCase.findFirst({
          where: { propertyCode: site.propertyCode },
          select: { id: true },
        });
        if (!exists) {
          await prisma.negotiationCase.create({
            data: {
              ...site,
              auditTrail: {
                create: {
                  actor: "System Seed",
                  actorRole: "SYSTEM",
                  action: "STORE_LOADED",
                  detail: `Imported Davaindia site ${site.propertyCode} (${site.area}) — Running Rent ₹${site.currentRent.toLocaleString("en-IN")}.`,
                },
              },
            },
          });
        }
      }
    }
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
  annualSavings: number;
  approvedPercent: number;
} {
  if (!agreedRent || currentRent <= 0) {
    return { monthlySavings: 0, annualSavings: 0, approvedPercent: 0 };
  }
  const monthlySavings = Math.max(0, currentRent - agreedRent);
  const annualSavings = monthlySavings * 12;
  const approvedPercent = Number(
    (((currentRent - agreedRent) / currentRent) * 100).toFixed(2)
  );
  return { monthlySavings, annualSavings, approvedPercent };
}

export function calculateInvoiceTotals(params: {
  monthlySavings: number;
  annualSavings: number;
  rateType: InvoiceRateType;
  rateValue: number;
  conveyanceFee: number;
  gstPercent: number;
}): {
  commissionAmount: number;
  gstAmount: number;
  totalBillAmount: number;
} {
  let commissionAmount = 0;
  if (params.rateType === "ANNUAL_SAVINGS_PCT") {
    commissionAmount = Math.round((params.annualSavings * params.rateValue) / 100);
  } else if (params.rateType === "MONTHLY_SAVINGS_PCT") {
    commissionAmount = Math.round((params.monthlySavings * params.rateValue) / 100);
  } else {
    commissionAmount = Math.round(params.rateValue);
  }
  const subtotal = commissionAmount + Math.round(params.conveyanceFee);
  const gstAmount = Math.round((subtotal * params.gstPercent) / 100);
  const totalBillAmount = subtotal + gstAmount;
  return { commissionAmount, gstAmount, totalBillAmount };
}

export function mapCaseRecord(row: PrismaCaseWithRelations): NegotiationCase {
  const leaseInfo = classifySiteLease({
    liveDate: row.liveDate,
    leaseTermMonths: row.leaseTermMonths,
    leaseEndDate: row.leaseEndDate,
    notes: row.notes,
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
    agreedRent: row.agreedRent ?? undefined,
    approvedPercent: row.approvedPercent ?? undefined,
    description: row.description ?? undefined,
    leaseTermMonths: row.leaseTermMonths,
    leaseEndDate: leaseInfo.leaseEndDate || row.leaseEndDate || undefined,
    caseTrack: (leaseInfo.track || row.caseTrack) as CaseTrack,
    trackReason: leaseInfo.reason,
    daysToExpiry: leaseInfo.daysToExpiry,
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
  if (role === "CLIENT") {
    return {
      ...c,
      clientAccount: undefined,
      assignedVendorId: "",
      assignedNegotiator:
        c.stage === "NOT_ASSIGNED" ? "Pending Review" : "Negotiation Desk",
      agreementDraftedBy:
        c.agreementDraftedBy ? "Negotiation Desk" : undefined,
      callLogs: [],
      billId: undefined,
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
              detail: "Request accepted and queued for negotiation.",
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
    const maskedClientName = c.clientAccount?.name;
    const cleanBody =
      c.agreementBody && maskedClientName
        ? c.agreementBody.split(maskedClientName).join("Authorized Corporate Lessee")
        : c.agreementBody;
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
  rateType: string;
  rateValue: number;
  commissionAmount: number;
  conveyanceFee: number;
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
    rateType: (row.rateType as InvoiceRateType) || "ANNUAL_SAVINGS_PCT",
    rateValue: row.rateValue,
    commissionAmount: row.commissionAmount,
    conveyanceFee: row.conveyanceFee,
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
