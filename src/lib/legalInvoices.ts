function generateNextSequentialNumber(
  prefix: string,
  existingNumbers: string[]
): string {
  const upperPrefix = prefix.toUpperCase();
  let maxSeq = 0;
  for (const raw of existingNumbers) {
    if (!raw || !raw.toUpperCase().startsWith(upperPrefix)) continue;
    const suffix = raw.slice(upperPrefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }
  return `${upperPrefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export function formatNormalInvoicePrefix(date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  return `SS${yy}IN`;
}

export function generateNextNormalInvoiceNumber(
  existingNumbers: string[],
  date = new Date()
): string {
  return generateNextSequentialNumber(
    formatNormalInvoicePrefix(date),
    existingNumbers
  );
}

export function formatLegalInvoicePrefix(date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  return `SS${yy}PI`;
}

export function generateNextLegalInvoiceNumber(
  existingNumbers: string[],
  date = new Date()
): string {
  return generateNextSequentialNumber(
    formatLegalInvoicePrefix(date),
    existingNumbers
  );
}

export function computeLegalInvoiceTotals(input: {
  stampDutyFee: number;
  registrationFee: number;
  redCrossFee: number;
  otherReceiptedFee?: number;
  legalFee: number;
  otherNonReceiptedFee?: number;
  gstPercent?: number;
}) {
  const receiptedTotal =
    Math.max(0, Math.round(input.stampDutyFee || 0)) +
    Math.max(0, Math.round(input.registrationFee || 0)) +
    Math.max(0, Math.round(input.redCrossFee || 0)) +
    Math.max(0, Math.round(input.otherReceiptedFee || 0));
  const nonReceiptedTotal =
    Math.max(0, Math.round(input.legalFee || 0)) +
    Math.max(0, Math.round(input.otherNonReceiptedFee || 0));
  const gstPct = Number.isFinite(input.gstPercent)
    ? Math.max(0, Number(input.gstPercent))
    : 0;
  const gstAmount = Math.round((nonReceiptedTotal * gstPct) / 100);
  const totalAmount = receiptedTotal + nonReceiptedTotal + gstAmount;
  return {
    receiptedTotal,
    nonReceiptedTotal,
    gstPercent: gstPct,
    gstAmount,
    totalAmount,
  };
}

export function mapLegalInvoiceRecord(row: {
  id: string;
  invoiceNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  clientUserId: string | null;
  stampDutyFee: number;
  registrationFee: number;
  redCrossFee: number;
  otherReceiptedFee: number;
  legalFee: number;
  otherNonReceiptedFee: number;
  receiptedTotal: number;
  nonReceiptedTotal: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  dueDate: Date | null;
  notes: string;
  status: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    caseId: row.caseId,
    propertyCode: row.propertyCode,
    clientName: row.clientName,
    clientUserId: row.clientUserId ?? undefined,
    stampDutyFee: row.stampDutyFee,
    registrationFee: row.registrationFee,
    redCrossFee: row.redCrossFee,
    otherReceiptedFee: row.otherReceiptedFee,
    legalFee: row.legalFee,
    otherNonReceiptedFee: row.otherNonReceiptedFee,
    receiptedTotal: row.receiptedTotal,
    nonReceiptedTotal: row.nonReceiptedTotal,
    gstPercent: row.gstPercent,
    gstAmount: row.gstAmount,
    totalAmount: row.totalAmount,
    paidAmount: row.paidAmount,
    dueDate: row.dueDate?.toISOString(),
    notes: row.notes,
    status: row.status as
      | "DRAFT"
      | "GENERATED"
      | "SENT"
      | "PAID"
      | "CANCELLED",
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
