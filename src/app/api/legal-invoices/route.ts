import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createInAppNotification } from "@/lib/store";
import {
  computeLegalInvoiceTotals,
  formatLegalInvoicePrefix,
  generateNextLegalInvoiceNumber,
  mapLegalInvoiceRecord,
} from "@/lib/legalInvoices";

const CreateLegalInvoiceSchema = z.object({
  caseId: z.string().min(1),
  invoiceNumber: z.string().trim().max(40).optional(),
  stampDutyFee: z.number().int().min(0).default(0),
  registrationFee: z.number().int().min(0).default(0),
  redCrossFee: z.number().int().min(0).default(0),
  otherReceiptedFee: z.number().int().min(0).default(0),
  legalFee: z.number().int().min(0).default(15000),
  otherNonReceiptedFee: z.number().int().min(0).default(0),
  gstPercent: z.number().min(0).max(50).default(0),
  dueDate: z.string().nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  status: z.enum(["DRAFT", "GENERATED", "SENT", "PAID", "CANCELLED"]).default("GENERATED"),
});

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "VENDOR") {
    return NextResponse.json({ legalInvoices: [] });
  }

  const statusFilter = req.nextUrl.searchParams.get("status");
  const where = {
    ...(user.role === "CLIENT" ? { clientUserId: user.id } : {}),
    ...(statusFilter && statusFilter !== "ALL" ? { status: statusFilter } : {}),
  };

  const rows = await prisma.legalInvoice.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    legalInvoices: rows.map(mapLegalInvoiceRecord),
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "ACCOUNTS")) {
    return NextResponse.json(
      { error: "Only Admin or Accounts can generate legal invoices." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = CreateLegalInvoiceSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid legal invoice payload." },
      { status: 400 }
    );
  }

  const body = parsed.data;
  const target = await prisma.negotiationCase.findUnique({
    where: { id: body.caseId },
  });
  if (!target) {
    return NextResponse.json({ error: "Selected store/site not found." }, { status: 404 });
  }

  const totals = computeLegalInvoiceTotals(body);
  if (totals.totalAmount <= 0) {
    return NextResponse.json(
      { error: "Enter at least one Receipted Govt Fee or Legal Fee above ₹0." },
      { status: 400 }
    );
  }

  const prefix = formatLegalInvoicePrefix(new Date());
  let invoiceNumber = (body.invoiceNumber || "").trim().toUpperCase();
  if (!invoiceNumber) {
    const existingRows = await prisma.legalInvoice.findMany({
      where: { invoiceNumber: { startsWith: prefix } },
      select: { invoiceNumber: true },
    });
    invoiceNumber = generateNextLegalInvoiceNumber(
      existingRows.map((r) => r.invoiceNumber),
      new Date()
    );
  } else {
    const dup = await prisma.legalInvoice.findUnique({
      where: { invoiceNumber },
    });
    if (dup) {
      return NextResponse.json(
        { error: `Invoice number ${invoiceNumber} already exists.` },
        { status: 409 }
      );
    }
  }
  const dueDate = body.dueDate
    ? new Date(body.dueDate)
    : new Date(Date.now() + 15 * 24 * 3600 * 1000);

  const created = await prisma.$transaction(async (tx) => {
    const inv = await tx.legalInvoice.create({
      data: {
        invoiceNumber,
        caseId: target.id,
        propertyCode: target.propertyCode,
        clientName: target.clientName,
        clientUserId: target.clientUserId,
        stampDutyFee: body.stampDutyFee,
        registrationFee: body.registrationFee,
        redCrossFee: body.redCrossFee,
        otherReceiptedFee: body.otherReceiptedFee,
        legalFee: body.legalFee,
        otherNonReceiptedFee: body.otherNonReceiptedFee,
        receiptedTotal: totals.receiptedTotal,
        nonReceiptedTotal: totals.nonReceiptedTotal,
        gstPercent: totals.gstPercent,
        gstAmount: totals.gstAmount,
        totalAmount: totals.totalAmount,
        paidAmount: body.status === "PAID" ? totals.totalAmount : 0,
        dueDate,
        notes: body.notes || "",
        status: body.status,
        createdBy: user.name,
      },
    });

    await tx.auditEntry.create({
      data: {
        caseId: target.id,
        actor: user.name,
        actorRole: user.role,
        action: "LEGAL_INVOICE_CREATED",
        detail: `Invoice ${invoiceNumber} issued (Receipted Govt: ₹${totals.receiptedTotal.toLocaleString(
          "en-IN"
        )}, Non-Receipted Legal: ₹${totals.nonReceiptedTotal.toLocaleString(
          "en-IN"
        )}, Total: ₹${totals.totalAmount.toLocaleString("en-IN")}).`,
      },
    });

    return inv;
  });

  if (target.clientUserId) {
    await createInAppNotification({
      targetUserId: target.clientUserId,
      targetRole: "CLIENT",
      caseId: target.id,
      category: "BILLING",
      title: `Invoice Generated: ${created.invoiceNumber}`,
      message: `Invoice ₹${created.totalAmount.toLocaleString(
        "en-IN"
      )} generated for ${created.propertyCode}.`,
      linkTab: "billing",
    });
  }

  return NextResponse.json(
    { legalInvoice: mapLegalInvoiceRecord(created) },
    { status: 201 }
  );
}
