import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateInvoiceTotals, mapBillRecord } from "@/lib/store";
import { notifyInvoiceEvent } from "@/lib/notifications";

const PatchBillSchema = z.object({
  status: z.enum(["AUTO_SUBMITTED", "APPROVED", "PAID"]).optional(),
  rateType: z
    .enum([
      "SIX_MONTH_SAVINGS_FEE",
      "ANNUAL_SAVINGS_PCT",
      "MONTHLY_SAVINGS_PCT",
      "FIXED_FEE",
    ])
    .optional(),
  rateValue: z.number().nonnegative().optional(),
  conveyanceFee: z.number().nonnegative().optional(),
  legalCharges: z.number().nonnegative().optional(),
  revisedRentFrom: z.string().optional(),
  gstPercent: z.number().min(0).max(50).optional(),
  invoiceNotes: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Admin or Accounts can modify or approve invoices." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const json = await req.json().catch(() => null);
  const parsed = PatchBillSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid invoice update." },
      { status: 400 }
    );
  }

  const bill = await prisma.autoBill.findUnique({ where: { id } });
  if (!bill) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const body = parsed.data;
  const rateType = (body.rateType ?? bill.rateType) as
    | "SIX_MONTH_SAVINGS_FEE"
    | "ANNUAL_SAVINGS_PCT"
    | "MONTHLY_SAVINGS_PCT"
    | "FIXED_FEE";
  const rateValue = body.rateValue ?? bill.rateValue;
  const legalCharges =
    body.legalCharges ?? body.conveyanceFee ?? bill.legalCharges ?? bill.conveyanceFee;
  const gstPercent = body.gstPercent ?? bill.gstPercent;
  const revisedRentFrom =
    typeof body.revisedRentFrom === "string"
      ? body.revisedRentFrom.trim()
      : bill.revisedRentFrom;

  const totals = calculateInvoiceTotals({
    monthlySavings: bill.monthlySavings,
    annualSavings: bill.annualSavings,
    sixMonthSavings: bill.sixMonthSavings || bill.monthlySavings * 6,
    rateType,
    rateValue,
    legalCharges,
    gstPercent,
  });

  const now = new Date();
  const nextStatus = body.status ?? bill.status;

  const updated = await prisma.$transaction(async (tx) => {
    const updatedBill = await tx.autoBill.update({
      where: { id },
      data: {
        rateType,
        rateValue,
        sixMonthSavings: totals.sixMonthSavings,
        commissionAmount: totals.commissionAmount,
        conveyanceFee: totals.legalCharges,
        legalCharges: totals.legalCharges,
        revisedRentFrom,
        gstPercent,
        gstAmount: totals.gstAmount,
        totalBillAmount: totals.totalBillAmount,
        ...(typeof body.invoiceNotes === "string"
          ? { invoiceNotes: body.invoiceNotes.trim() }
          : {}),
        status: nextStatus,
        ...(nextStatus === "APPROVED" ? { approvedAt: bill.approvedAt ?? now } : {}),
        ...(nextStatus === "PAID"
          ? { approvedAt: bill.approvedAt ?? now, paidAt: now }
          : {}),
      },
    });

    await tx.auditEntry.create({
      data: {
        caseId: bill.caseId,
        actor: user.name,
        actorRole: user.role,
        action: body.status ? `INVOICE_${nextStatus}` : "INVOICE_RATE_UPDATED",
        detail: `${bill.billNumber} updated: ₹${totals.totalBillAmount.toLocaleString("en-IN")} (${nextStatus}).`,
      },
    });

    return updatedBill;
  });

  if (body.status === "APPROVED" || body.status === "PAID") {
    await notifyInvoiceEvent({
      billNumber: updated.billNumber,
      caseId: updated.caseId,
      propertyCode: updated.propertyCode,
      clientName: updated.clientName,
      vendorId: updated.vendorId,
      negotiatorName: updated.negotiatorName,
      totalBillAmount: updated.totalBillAmount,
      status: updated.status,
      eventType: body.status === "PAID" ? "INVOICE_PAID" : "INVOICE_APPROVED",
    });
  }

  return NextResponse.json({ bill: mapBillRecord(updated) });
}
