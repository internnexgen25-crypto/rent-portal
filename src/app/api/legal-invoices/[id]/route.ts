import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  computeLegalInvoiceTotals,
  mapLegalInvoiceRecord,
} from "@/lib/legalInvoices";

const PatchLegalInvoiceSchema = z.object({
  invoiceNumber: z.string().trim().min(1).max(40).optional(),
  stampDutyFee: z.number().int().min(0).optional(),
  registrationFee: z.number().int().min(0).optional(),
  redCrossFee: z.number().int().min(0).optional(),
  otherReceiptedFee: z.number().int().min(0).optional(),
  legalFee: z.number().int().min(0).optional(),
  otherNonReceiptedFee: z.number().int().min(0).optional(),
  gstPercent: z.number().min(0).max(50).optional(),
  paidAmount: z.number().int().min(0).optional(),
  dueDate: z.string().nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  status: z.enum(["DRAFT", "GENERATED", "SENT", "PAID", "CANCELLED"]).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Admin or Accounts can modify legal invoices." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const json = await req.json().catch(() => null);
  const parsed = PatchLegalInvoiceSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 }
    );
  }

  const existing = await prisma.legalInvoice.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Legal invoice not found." }, { status: 404 });
  }

  const body = parsed.data;
  let nextInvoiceNumber = existing.invoiceNumber;
  if (typeof body.invoiceNumber === "string" && body.invoiceNumber.trim()) {
    const candidate = body.invoiceNumber.trim().toUpperCase();
    if (candidate !== existing.invoiceNumber) {
      const dup = await prisma.legalInvoice.findUnique({
        where: { invoiceNumber: candidate },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Invoice number ${candidate} already exists.` },
          { status: 409 }
        );
      }
      nextInvoiceNumber = candidate;
    }
  }
  const nextFields = {
    stampDutyFee: body.stampDutyFee ?? existing.stampDutyFee,
    registrationFee: body.registrationFee ?? existing.registrationFee,
    redCrossFee: body.redCrossFee ?? existing.redCrossFee,
    otherReceiptedFee: body.otherReceiptedFee ?? existing.otherReceiptedFee,
    legalFee: body.legalFee ?? existing.legalFee,
    otherNonReceiptedFee: body.otherNonReceiptedFee ?? existing.otherNonReceiptedFee,
    gstPercent: body.gstPercent ?? existing.gstPercent,
  };
  const totals = computeLegalInvoiceTotals(nextFields);
  const nextStatus = body.status ?? existing.status;
  const nextPaid =
    nextStatus === "PAID"
      ? totals.totalAmount
      : body.paidAmount ?? existing.paidAmount;

  const updated = await prisma.legalInvoice.update({
    where: { id },
    data: {
      invoiceNumber: nextInvoiceNumber,
      ...nextFields,
      receiptedTotal: totals.receiptedTotal,
      nonReceiptedTotal: totals.nonReceiptedTotal,
      gstAmount: totals.gstAmount,
      totalAmount: totals.totalAmount,
      paidAmount: nextPaid,
      dueDate:
        body.dueDate === null
          ? null
          : body.dueDate
            ? new Date(body.dueDate)
            : existing.dueDate,
      notes: typeof body.notes === "string" ? body.notes : existing.notes,
      status: nextStatus,
    },
  });

  return NextResponse.json({ legalInvoice: mapLegalInvoiceRecord(updated) });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Admin can delete legal invoices." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await prisma.legalInvoice.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Legal invoice not found." }, { status: 404 });
  }

  await prisma.legalInvoice.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
