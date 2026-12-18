import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  BILL_INCLUDE,
  calculateInvoiceTotals,
  createInAppNotification,
  mapBillRecord,
} from "@/lib/store";
import { notifyInvoiceEvent } from "@/lib/notifications";

const PatchBillSchema = z.object({
  status: z
    .enum([
      "NOT_ELIGIBLE",
      "READY_FOR_BILLING",
      "DRAFT",
      "AUTO_SUBMITTED",
      "SENT",
      "PARTIALLY_PAID",
      "APPROVED",
      "PAID",
      "OVERDUE",
      "CANCELLED",
    ])
    .optional(),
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
  gstPercent: z.number().min(0).max(50).optional(),
  invoiceNotes: z.string().optional(),
  payment: z
    .object({
      amount: z.number().int().positive(),
      method: z.string().trim().default("NEFT/RTGS"),
      referenceNo: z.string().trim().default(""),
      notes: z.string().trim().default(""),
    })
    .optional(),
  adjustment: z
    .object({
      adjustmentType: z.enum(["CREDIT_NOTE", "ADJUSTMENT"]).default("CREDIT_NOTE"),
      amount: z.number().int().positive(),
      reason: z.string().trim().min(2),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Admin or Accounts can modify, pay, or adjust invoices." },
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

  const bill = await prisma.autoBill.findUnique({
    where: { id },
    include: BILL_INCLUDE,
  });
  if (!bill) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const body = parsed.data;
  const now = new Date();
  const rateType = (body.rateType ?? bill.rateType) as
    | "SIX_MONTH_SAVINGS_FEE"
    | "THREE_MONTH_SAVINGS_FEE"
    | "ONE_MONTH_RENEWAL_FEE"
    | "ANNUAL_SAVINGS_PCT"
    | "MONTHLY_SAVINGS_PCT"
    | "FIXED_FEE";
  const rateValue = body.rateValue ?? bill.rateValue;
  const legalCharges =
    body.legalCharges ?? body.conveyanceFee ?? bill.legalCharges ?? bill.conveyanceFee;
  const otherCharges = body.otherCharges ?? bill.otherCharges ?? 0;
  const nextDiscount =
    (body.discountAmount ?? bill.discountAmount ?? 0) +
    (body.adjustment ? body.adjustment.amount : 0);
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
    otherCharges,
    discountAmount: nextDiscount,
    gstPercent,
  });

  const nextPaidAmount =
    (bill.paidAmount ?? 0) + (body.payment ? body.payment.amount : 0);

  let nextStatus = body.status ?? bill.status;
  if (body.payment && !body.status) {
    nextStatus =
      nextPaidAmount >= totals.totalBillAmount ? "PAID" : "PARTIALLY_PAID";
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (body.payment) {
      await tx.paymentRecord.create({
        data: {
          billId: id,
          amount: body.payment.amount,
          paymentDate: now,
          method: body.payment.method,
          referenceNo: body.payment.referenceNo,
          notes: body.payment.notes,
          recordedBy: user.name,
        },
      });
    }

    if (body.adjustment) {
      await tx.billingAdjustment.create({
        data: {
          billId: id,
          adjustmentType: body.adjustment.adjustmentType,
          amount: body.adjustment.amount,
          reason: body.adjustment.reason,
          createdBy: user.name,
        },
      });
    }

    const updatedBill = await tx.autoBill.update({
      where: { id },
      data: {
        rateType,
        rateValue,
        sixMonthSavings: totals.sixMonthSavings,
        commissionAmount: totals.commissionAmount,
        conveyanceFee: totals.legalCharges,
        legalCharges: totals.legalCharges,
        otherCharges: totals.otherCharges,
        discountAmount: totals.discountAmount,
        revisedRentFrom,
        gstPercent,
        gstAmount: totals.gstAmount,
        totalBillAmount: totals.totalBillAmount,
        paidAmount:
          nextStatus === "PAID"
            ? Math.max(nextPaidAmount, totals.totalBillAmount)
            : nextPaidAmount,
        ...(body.dueDate ? { dueDate: new Date(body.dueDate) } : {}),
        ...(typeof body.invoiceNotes === "string"
          ? { invoiceNotes: body.invoiceNotes.trim() }
          : {}),
        status: nextStatus,
        ...(nextStatus === "SENT" ? { sentAt: bill.sentAt ?? now } : {}),
        ...(nextStatus === "APPROVED" ? { approvedAt: bill.approvedAt ?? now } : {}),
        ...(nextStatus === "PAID"
          ? { approvedAt: bill.approvedAt ?? now, paidAt: now }
          : {}),
      },
      include: BILL_INCLUDE,
    });

    await tx.auditEntry.create({
      data: {
        caseId: bill.caseId,
        actor: user.name,
        actorRole: user.role,
        action: body.payment
          ? "INVOICE_PAYMENT_RECORDED"
          : body.adjustment
          ? `INVOICE_${body.adjustment.adjustmentType}`
          : body.status
          ? `INVOICE_${nextStatus}`
          : "INVOICE_RATE_UPDATED",
        detail: body.payment
          ? `${bill.billNumber}: Recorded payment ₹${body.payment.amount.toLocaleString("en-IN")} via ${body.payment.method} (${nextStatus}).`
          : body.adjustment
          ? `${bill.billNumber}: Applied ${body.adjustment.adjustmentType} ₹${body.adjustment.amount.toLocaleString("en-IN")} (${body.adjustment.reason}).`
          : `${bill.billNumber} updated: ₹${totals.totalBillAmount.toLocaleString("en-IN")} (${nextStatus}).`,
      },
    });

    return updatedBill;
  });

  if (body.status === "APPROVED" || body.status === "PAID" || nextStatus === "PAID") {
    const vFee =
      updated.vendorFeeAmount && updated.vendorFeeAmount > 0
        ? updated.vendorFeeAmount
        : Math.round(updated.monthlySavings * (updated.vendorFeeMonths || 3));
    await notifyInvoiceEvent({
      billNumber: updated.billNumber,
      caseId: updated.caseId,
      propertyCode: updated.propertyCode,
      clientName: updated.clientName,
      vendorId: updated.vendorId,
      negotiatorName: updated.negotiatorName,
      totalBillAmount: updated.totalBillAmount,
      vendorFeeAmount: vFee,
      status: updated.status,
      eventType: nextStatus === "PAID" ? "INVOICE_PAID" : "INVOICE_APPROVED",
    });
  }

  if (updated.clientUserId) {
    await createInAppNotification({
      targetUserId: updated.clientUserId,
      targetRole: "CLIENT",
      caseId: updated.caseId,
      category: "BILLING",
      title: `Invoice ${updated.billNumber}: ${nextStatus.replace(/_/g, " ")}`,
      message: `Payable ₹${updated.totalBillAmount.toLocaleString("en-IN")} • Paid ₹${updated.paidAmount.toLocaleString("en-IN")}.`,
      linkTab: "billing",
    });
  }

  return NextResponse.json({ bill: mapBillRecord(updated) });
}
