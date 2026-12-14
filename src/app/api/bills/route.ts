import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  calculateInvoiceTotals,
  computeApprovedMetrics,
  mapBillRecord,
} from "@/lib/store";
import { notifyInvoiceEvent } from "@/lib/notifications";

const CreateInvoiceSchema = z.object({
  caseId: z.string().min(1),
  rateType: z
    .enum([
      "SIX_MONTH_SAVINGS_FEE",
      "ANNUAL_SAVINGS_PCT",
      "MONTHLY_SAVINGS_PCT",
      "FIXED_FEE",
    ])
    .default("SIX_MONTH_SAVINGS_FEE"),
  rateValue: z.number().nonnegative().default(100),
  conveyanceFee: z.number().nonnegative().optional(),
  legalCharges: z.number().nonnegative().default(1800),
  revisedRentFrom: z.string().optional(),
  gstPercent: z.number().min(0).max(50).default(18),
  invoiceNotes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Accounts or Admin can generate rate invoices." },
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

  const target = await prisma.negotiationCase.findUnique({
    where: { id: parsed.data.caseId },
    include: { bill: true },
  });
  if (!target) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }
  if (target.stage !== "APPROVED") {
    return NextResponse.json(
      { error: "Invoices can only be generated once a store reaches Approved stage." },
      { status: 400 }
    );
  }
  if (target.bill) {
    return NextResponse.json(
      { error: "An invoice already exists for this store. Edit its rate instead." },
      { status: 409 }
    );
  }

  const metrics = computeApprovedMetrics(
    target.currentRent,
    target.agreedRent ?? target.targetRent
  );
  const effectiveLegal = parsed.data.legalCharges ?? parsed.data.conveyanceFee ?? 1800;
  const revisedFrom =
    parsed.data.revisedRentFrom?.trim() ||
    target.revisedRentEffectiveDate ||
    target.agreementEffectiveDate ||
    "";
  const totals = calculateInvoiceTotals({
    monthlySavings: metrics.monthlySavings,
    annualSavings: metrics.annualSavings,
    sixMonthSavings: metrics.sixMonthSavings,
    rateType: parsed.data.rateType,
    rateValue: parsed.data.rateValue,
    legalCharges: effectiveLegal,
    gstPercent: parsed.data.gstPercent,
  });

  const count = await prisma.autoBill.count();
  const billNumber = `INV-2026-${String(count + 1).padStart(4, "0")}`;

  const created = await prisma.$transaction(async (tx) => {
    const bill = await tx.autoBill.create({
      data: {
        billNumber,
        caseId: target.id,
        propertyCode: target.propertyCode,
        clientName: target.clientName,
        vendorId: target.assignedVendorId || user.id,
        negotiatorName: target.assignedNegotiator,
        monthlySavings: metrics.monthlySavings,
        annualSavings: metrics.annualSavings,
        sixMonthSavings: totals.sixMonthSavings,
        rateType: parsed.data.rateType,
        rateValue: parsed.data.rateValue,
        commissionAmount: totals.commissionAmount,
        conveyanceFee: totals.legalCharges,
        legalCharges: totals.legalCharges,
        revisedRentFrom: revisedFrom,
        gstPercent: parsed.data.gstPercent,
        gstAmount: totals.gstAmount,
        totalBillAmount: totals.totalBillAmount,
        invoiceNotes: parsed.data.invoiceNotes?.trim() || null,
        status: "AUTO_SUBMITTED",
      },
    });

    await tx.auditEntry.create({
      data: {
        caseId: target.id,
        actor: user.name,
        actorRole: user.role,
        action: "INVOICE_CREATED",
        detail: `Accounts created ${billNumber} for ₹${totals.totalBillAmount.toLocaleString("en-IN")} (${parsed.data.rateType} @ ${parsed.data.rateValue}).`,
      },
    });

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
    status: created.status,
    eventType: "INVOICE_GENERATED",
  });

  return NextResponse.json({ bill: mapBillRecord(created) }, { status: 201 });
}
