import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  BILL_INCLUDE,
  calculateInvoiceTotals,
  computeApprovedMetrics,
  createInAppNotification,
  getAppSettings,
  mapBillRecord,
} from "@/lib/store";
import { notifyInvoiceEvent } from "@/lib/notifications";
import {
  formatNormalInvoicePrefix,
  generateNextNormalInvoiceNumber,
} from "@/lib/legalInvoices";

const CreateInvoiceSchema = z.object({
  caseId: z.string().min(1).optional(),
  caseIds: z.array(z.string().min(1)).optional(), // Multi-site consolidated billing support
  rateType: z
    .enum([
      "SIX_MONTH_SAVINGS_FEE",
      "THREE_MONTH_SAVINGS_FEE",
      "ONE_MONTH_RENEWAL_FEE",
      "ANNUAL_SAVINGS_PCT",
      "MONTHLY_SAVINGS_PCT",
      "FIXED_FEE",
    ])
    .optional(),
  rateValue: z.number().nonnegative().optional(),
  conveyanceFee: z.number().nonnegative().optional(),
  legalCharges: z.number().nonnegative().optional(),
  otherCharges: z.number().nonnegative().optional(),
  discountAmount: z.number().nonnegative().optional(),
  revisedRentFrom: z.string().optional(),
  dueDate: z.string().optional(),
  serviceEventType: z.enum(["RENT_NEGOTIATION", "LEASE_RENEWAL"]).optional(),
  status: z.enum(["DRAFT", "READY_FOR_BILLING", "AUTO_SUBMITTED", "SENT"]).optional(),
  gstPercent: z.number().min(0).max(50).optional(),
  invoiceNotes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Accounts or Admin can generate invoices." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = CreateInvoiceSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invoice payload." },
      { status: 400 }
    );
  }

  const settings = await getAppSettings();
  const targetIds = parsed.data.caseIds?.length
    ? parsed.data.caseIds
    : parsed.data.caseId
    ? [parsed.data.caseId]
    : [];

  if (targetIds.length === 0) {
    return NextResponse.json({ error: "Select at least one store to invoice." }, { status: 400 });
  }

  const targets = await prisma.negotiationCase.findMany({
    where: { id: { in: targetIds } },
    include: { bill: true },
  });
  if (targets.length === 0) {
    return NextResponse.json({ error: "Store(s) not found." }, { status: 404 });
  }

  for (const t of targets) {
    if (!t.billingEligible) {
      return NextResponse.json(
        { error: `Store ${t.propertyCode} is marked Not Eligible for billing.` },
        { status: 400 }
      );
    }
    if (t.stage !== "APPROVED" && t.caseTrack !== "LEASE_RENEWAL") {
      return NextResponse.json(
        { error: `Store ${t.propertyCode} must reach Approved status before billing.` },
        { status: 400 }
      );
    }
    if (t.bill && t.bill.status !== "CANCELLED") {
      return NextResponse.json(
        { error: `Duplicate prevented: Invoice ${t.bill.billNumber} already exists for ${t.propertyCode}.` },
        { status: 409 }
      );
    }
  }

  const primary = targets[0];
  const isConsolidated = targets.length > 1;
  const serviceEvent =
    parsed.data.serviceEventType ||
    (primary.caseTrack === "LEASE_RENEWAL" ? "LEASE_RENEWAL" : "RENT_NEGOTIATION");

  let totalMonthlySavings = 0;
  let totalExistingRent = 0;
  for (const t of targets) {
    const m = computeApprovedMetrics(t.currentRent, t.agreedRent ?? t.currentRent);
    totalMonthlySavings += m.monthlySavings;
    totalExistingRent += t.currentRent;
  }
  const totalSixMonthSavings = totalMonthlySavings * settings.defaultServiceMonths;
  const vendorFeeMonths = settings.defaultVendorFeeMonths ?? 3;
  const vendorFeeAmount = Math.round(totalMonthlySavings * vendorFeeMonths);
  const totalAnnualSavings = totalMonthlySavings * 12;

  const rateType =
    parsed.data.rateType ||
    (totalMonthlySavings === 0 &&
    serviceEvent === "LEASE_RENEWAL" &&
    settings.optionalRenewalOneMonthFee &&
    primary.renewalChargeApplicable
      ? "ONE_MONTH_RENEWAL_FEE"
      : "SIX_MONTH_SAVINGS_FEE");
  const rateValue = parsed.data.rateValue ?? 100;
  const legalFee =
    parsed.data.legalCharges ??
    parsed.data.conveyanceFee ??
    settings.defaultLegalCharges * targets.length;
  const gstPct = parsed.data.gstPercent ?? settings.defaultGstPercent;
  const revisedFrom =
    parsed.data.revisedRentFrom?.trim() ||
    primary.revisedRentEffectiveDate ||
    primary.agreementEffectiveDate ||
    "Immediate";

  const totals = calculateInvoiceTotals({
    monthlySavings: totalMonthlySavings,
    annualSavings: totalAnnualSavings,
    sixMonthSavings: totalSixMonthSavings,
    existingRent: totalExistingRent,
    rateType,
    rateValue,
    legalCharges: legalFee,
    otherCharges: parsed.data.otherCharges ?? 0,
    discountAmount: parsed.data.discountAmount ?? 0,
    gstPercent: gstPct,
  });

  const normalPrefix = formatNormalInvoicePrefix(new Date());
  const existingBills = await prisma.autoBill.findMany({
    where: { billNumber: { startsWith: normalPrefix } },
    select: { billNumber: true },
  });
  const billNumber = generateNextNormalInvoiceNumber(
    existingBills.map((r) => r.billNumber),
    new Date()
  );
  const dueDate = parsed.data.dueDate
    ? new Date(parsed.data.dueDate)
    : new Date(Date.now() + 15 * 24 * 3600 * 1000);

  const created = await prisma.$transaction(async (tx) => {
    const bill = await tx.autoBill.create({
      data: {
        billNumber,
        caseId: primary.id,
        propertyCode: isConsolidated
          ? targets.map((t) => t.propertyCode).join(", ")
          : primary.propertyCode,
        clientName: isConsolidated
          ? `Consolidated (${targets.length} Sites) — ${primary.clientName}`
          : primary.clientName,
        clientUserId: primary.clientUserId,
        vendorId: primary.assignedVendorId || user.id,
        negotiatorName: primary.assignedNegotiator,
        monthlySavings: totalMonthlySavings,
        annualSavings: totalAnnualSavings,
        sixMonthSavings: totals.sixMonthSavings,
        rateType,
        rateValue,
        commissionAmount: totals.commissionAmount,
        vendorFeeMonths,
        vendorFeeAmount,
        conveyanceFee: totals.legalCharges,
        legalCharges: totals.legalCharges,
        otherCharges: totals.otherCharges,
        discountAmount: totals.discountAmount,
        revisedRentFrom: revisedFrom,
        serviceEventType: serviceEvent,
        isConsolidated,
        consolidatedCaseIds: targets.map((t) => t.id).join(","),
        gstPercent: gstPct,
        gstAmount: totals.gstAmount,
        totalBillAmount: totals.totalBillAmount,
        dueDate,
        invoiceNotes: parsed.data.invoiceNotes?.trim() || null,
        status: parsed.data.status || "AUTO_SUBMITTED",
      },
      include: BILL_INCLUDE,
    });

    for (const t of targets) {
      await tx.auditEntry.create({
        data: {
          caseId: t.id,
          actor: user.name,
          actorRole: user.role,
          action: "INVOICE_CREATED",
          detail: `Generated ${billNumber} (${isConsolidated ? "Consolidated" : "Single Site"}) for ₹${totals.totalBillAmount.toLocaleString("en-IN")} (${rateType}).`,
        },
      });
    }

    return bill;
  });

  await notifyInvoiceEvent({
    billNumber: created.billNumber,
    caseId: created.caseId,
    propertyCode: created.propertyCode,
    clientName: created.clientName,
    vendorId: created.vendorId,
    negotiatorName: created.negotiatorName,
    totalBillAmount: created.totalBillAmount,
    vendorFeeAmount,
    status: created.status,
    eventType: "INVOICE_GENERATED",
  });

  if (primary.clientUserId) {
    await createInAppNotification({
      targetUserId: primary.clientUserId,
      targetRole: "CLIENT",
      caseId: primary.id,
      category: "BILLING",
      title: `Invoice Generated: ${created.billNumber}`,
      message: `Tax Invoice ₹${created.totalBillAmount.toLocaleString("en-IN")} issued for ${created.propertyCode}.`,
      linkTab: "billing",
    });
  }

  return NextResponse.json({ bill: mapBillRecord(created) }, { status: 201 });
}
