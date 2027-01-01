import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { AutoBill, LegalInvoiceItem, NegotiationCase, UserRole } from "@/types/portal";
import { DOCUMENT_STATUS_LABELS } from "@/lib/constants";
import { generateExactLeaveAndLicensePdf } from "@/lib/legalAgreementPdf";

const ORANGE = rgb(241 / 255, 90 / 255, 36 / 255); // Matte Orange #F15A24
const INK = rgb(24 / 255, 24 / 255, 27 / 255); // #18181B
const GRAPHITE = rgb(82 / 255, 82 / 255, 91 / 255); // #52525B
const CLOUD = rgb(243 / 255, 244 / 255, 246 / 255); // #F3F4F6
const PEACH = rgb(255 / 255, 200 / 255, 178 / 255);
const BORDER = rgb(209 / 255, 213 / 255, 219 / 255);
const INVOICE_BLUE = rgb(37 / 255, 99 / 255, 235 / 255); // #2563EB
const ZEBRA_GREY = rgb(218 / 255, 220 / 255, 224 / 255); // #DADCE0
const ZEBRA_LIGHT = rgb(245 / 255, 246 / 255, 248 / 255); // #F5F6F8

function fmtShortDate(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function numberToIndianWords(num: number): string {
  const n = Math.round(Math.max(0, num));
  if (n === 0) return "Zero Only";
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const twoDigits = (x: number): string =>
    x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ""}`;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rem = n % 100;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ones[hundred]} Hundred`);
  if (rem) parts.push(twoDigits(rem));
  return `Indian Rupee ${parts.join(" ").trim()} Only`;
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/₹/g, "Rs. ")
    .replace(/[→➔➜]/g, "->")
    .replace(/[—–]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function formatINR(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN")}`;
}

export async function generateContractPdf(
  c: NegotiationCase
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  page.drawRectangle({
    x: 0,
    y: height - 92,
    width,
    height: 92,
    color: INK,
  });

  page.drawRectangle({
    x: 0,
    y: height - 98,
    width,
    height: 6,
    color: ORANGE,
  });

  page.drawText("RENTAL PORTAL", {
    x: 44,
    y: height - 46,
    size: 20,
    font: fontBold,
    color: ORANGE,
  });

  page.drawText("SITE RENT REDUCTION & LEASE SUMMARY", {
    x: 44,
    y: height - 68,
    size: 10.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText(sanitizePdfText(`Site ID: ${c.propertyCode}`), {
    x: width - 190,
    y: height - 46,
    size: 10,
    font: fontBold,
    color: PEACH,
  });

  let y = height - 128;

  const drawSectionTitle = (title: string) => {
    page.drawText(title, {
      x: 44,
      y,
      size: 10.5,
      font: fontBold,
      color: ORANGE,
    });
    y -= 6;
    page.drawLine({
      start: { x: 44, y },
      end: { x: width - 44, y },
      thickness: 1,
      color: CLOUD,
    });
    y -= 16;
  };

  const drawRow = (label: string, value: string) => {
    if (y < 60) return;
    page.drawText(sanitizePdfText(label), {
      x: 44,
      y,
      size: 9,
      font: fontBold,
      color: GRAPHITE,
    });
    page.drawText(sanitizePdfText(value).slice(0, 68), {
      x: 205,
      y,
      size: 9,
      font: fontRegular,
      color: INK,
    });
    y -= 17;
  };

  drawSectionTitle("1. PREMISES & GOVERNMENT LEASE DETAILS");
  drawRow("Site ID & Premises:", `${c.propertyCode} - ${c.clientName}`);
  drawRow(
    "Property Type / Area:",
    `${c.premisesType || "Commercial"} ${c.carpetAreaSqFt ? `(${c.carpetAreaSqFt} sq.ft.)` : ""}`
  );
  drawRow("Landlord / Lessor:", c.landlordName || "N/A");
  drawRow("Locality / Short Addr:", c.area || "N/A");
  drawRow("Registered Address:", c.propertyAddress || "N/A");
  drawRow(
    "City / State / PIN:",
    `${c.city || "-"}, ${c.state || "-"} ${c.pincode ? `- ${c.pincode}` : ""}`
  );
  if (c.wardZone) drawRow("Municipal Ward / Zone:", c.wardZone);
  if (c.agreementRegNo) drawRow("Agreement Reg. No.:", c.agreementRegNo);
  if (c.landlordPan || c.landlordGstin) {
    drawRow(
      "Lessor PAN / GSTIN:",
      `${c.landlordPan || "-"} / ${c.landlordGstin || "-"}`
    );
  }
  drawRow("Store / Landlord Ph:", `${c.storePhone || "-"} / ${c.landlordPhone || "-"}`);
  drawRow("Lease Live / End Date:", `${c.liveDate || "N/A"} -> ${c.leaseEndDate || "-"} (${c.leaseTermMonths} mos)`);
  drawRow("Assigned to Portal Date:", fmtShortDate(c.createdAt));
  drawRow(
    "Vendor / Desk Assigned:",
    `${c.assignedNegotiator} (Assigned: ${fmtShortDate(c.vendorAssignedAt)})`
  );
  drawRow("Current Stage:", c.stage.replace(/_/g, " "));
  if (c.stage === "APPROVED") {
    drawRow("Approved Date:", fmtShortDate(c.approvedAt));
    drawRow(
      "Revised Rent From:",
      c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Immediate"
    );
  }
  if (c.stage === "REJECTED") {
    drawRow("Rejected Date:", fmtShortDate(c.rejectedAt));
    drawRow(
      "Landlord Feedback:",
      c.declineReason || c.description || "Landlord not ready"
    );
  }

  y -= 8;
  drawSectionTitle("2. COMMERCIAL RENT TERMS & REMAINING LEASE IMPACT");
  const agreed = c.agreedRent ?? c.targetRent;
  const monthlySaving = Math.max(0, c.currentRent - agreed);
  const sixMonthSaving = monthlySaving * 6;
  const annualSaving = monthlySaving * 12;
  const remMonths = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
  const remainingLeaseSaving =
    c.savings?.remainingLeaseSavings ?? monthlySaving * remMonths;
  const pctApproved =
    c.approvedPercent ??
    (c.currentRent > 0
      ? Number((((c.currentRent - agreed) / c.currentRent) * 100).toFixed(2))
      : 0);

  drawRow("Existing Monthly Rent:", `${formatINR(c.currentRent)} / month`);
  if (c.securityDeposit) {
    drawRow("Security Deposit:", formatINR(c.securityDeposit));
  }
  drawRow("Client Target Rent:", `${formatINR(c.targetRent)} / month`);
  drawRow("Revised / Proposed Rent:", `${formatINR(agreed)} / month (${pctApproved}% cut)`);
  drawRow(
    "Monthly / Annual Saving:",
    `${formatINR(monthlySaving)}/mo | ${formatINR(annualSaving)}/yr`
  );
  drawRow(
    "Lease-Left Total Saving:",
    `${formatINR(remainingLeaseSaving)} (${remMonths} mos left x ${formatINR(monthlySaving)})`
  );
  drawRow(
    "Billing Formula Basis:",
    `Saving x 6 Mos (${formatINR(sixMonthSaving)}) + Rs. 1,800 Legal Charges`
  );
  drawRow(
    "Notes / Justification:",
    c.description || c.notes || "Standard lease rent review"
  );

  y -= 8;
  drawSectionTitle("3. STATUS HISTORY");
  c.auditTrail.slice(0, 6).forEach((a) => {
    drawRow(
      a.action.replace(/_/g, " "),
      `${a.detail} (${new Date(a.timestamp).toLocaleDateString("en-IN")})`
    );
  });

  page.drawText("Generated by Rental Portal.", {
    x: 44,
    y: 28,
    size: 8,
    font: fontRegular,
    color: GRAPHITE,
  });

  return doc.save();
}

export interface BillIssuerDetails {
  companyName?: string;
  companyGstin?: string;
  companyAddress?: string;
  bankDetails?: string;
}

export async function generateBillPdf(
  bill: AutoBill,
  c?: NegotiationCase,
  issuer?: BillIssuerDetails,
  role?: UserRole
): Promise<Uint8Array> {
  const isVendorView = role === "VENDOR";
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const margin = 36;
  const boxW = width - margin * 2;

  page.drawRectangle({
    x: margin,
    y: 44,
    width: boxW,
    height: height - 80,
    borderColor: INK,
    borderWidth: 1,
  });

  const compName = (issuer?.companyName || "S&S Enterprises").toUpperCase();
  const compGstin = issuer?.companyGstin || "27AFBFS3797J1ZE";
  const compAddr =
    issuer?.companyAddress ||
    "1st Floor, C-102, Shreeji Arcade, Samel Pada, Near Raj Resort, Nallasopara West, Vasai Virar, Palghar, Maharashtra, 401203";

  let y = height - 54;
  page.drawText(sanitizePdfText(compName), {
    x: margin + 12,
    y,
    size: 13.5,
    font: fontBold,
    color: INK,
  });
  page.drawText(isVendorView ? "VENDOR PAYOUT" : "TAX INVOICE", {
    x: width - margin - (isVendorView ? 168 : 130),
    y: y - 4,
    size: isVendorView ? 16 : 18,
    font: fontBold,
    color: ORANGE,
  });
  y -= 13;
  page.drawText(
    sanitizePdfText(`Partnership • Rental Portal Owner & Lease Desk | GSTIN: ${compGstin}`),
    {
      x: margin + 12,
      y,
      size: 8,
      font: fontBold,
      color: GRAPHITE,
    }
  );
  for (const addrLine of wrapTextLines(compAddr, 74).slice(0, 2)) {
    y -= 10.5;
    page.drawText(addrLine, {
      x: margin + 12,
      y,
      size: 7.7,
      font: fontRegular,
      color: GRAPHITE,
    });
  }

  y -= 12;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 0.9,
    color: INK,
  });

  const metaTop = y;
  const midX = margin + boxW * 0.52;
  const revFrom =
    bill.revisedRentFrom || c?.revisedRentEffectiveDate || c?.agreementEffectiveDate || "Immediate";

  const drawMeta = (x: number, yy: number, lbl: string, val: string) => {
    page.drawText(sanitizePdfText(lbl), { x, y: yy, size: 8, font: fontRegular, color: GRAPHITE });
    page.drawText(sanitizePdfText(val).slice(0, 34), {
      x: x + 98,
      y: yy,
      size: 8.2,
      font: fontBold,
      color: INK,
    });
  };

  let my = metaTop - 14;
  drawMeta(margin + 10, my, "Invoice No.", `: ${bill.billNumber}`);
  drawMeta(midX + 10, my, "Place Of Supply", `: ${c?.state || "Maharashtra"}`);
  my -= 14;
  drawMeta(margin + 10, my, "Invoice Date", `: ${fmtShortDate(bill.submittedAt)}`);
  drawMeta(midX + 10, my, "Revised Rent From", `: ${revFrom}`);
  my -= 14;
  drawMeta(margin + 10, my, "Terms", ": Due on Receipt");
  drawMeta(midX + 10, my, "Invoice Status", `: ${bill.status.replace(/_/g, " ")}`);
  my -= 14;
  drawMeta(margin + 10, my, "Site Code / Ref", `: ${bill.propertyCode}`);
  drawMeta(
    midX + 10,
    my,
    "Approved Cut",
    `: ${c?.approvedPercent ?? 0}% (${formatINR(bill.monthlySavings)}/mo)`
  );

  const metaBottom = my - 8;
  page.drawLine({ start: { x: midX, y: metaTop }, end: { x: midX, y: metaBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: metaBottom }, end: { x: width - margin, y: metaBottom }, thickness: 0.9, color: INK });

  const btTop = metaBottom;
  page.drawRectangle({ x: margin, y: btTop - 16, width: boxW, height: 16, color: CLOUD });
  page.drawText(isVendorView ? "Vendor / Payee" : "Bill To", { x: margin + 10, y: btTop - 11.5, size: 8.5, font: fontBold, color: INK });
  page.drawText(isVendorView ? "Site / Premises Ref" : "Ship To / Premises Location", { x: midX + 10, y: btTop - 11.5, size: 8.5, font: fontBold, color: INK });

  const billClientTitle = isVendorView
    ? bill.negotiatorName || "Field Negotiator"
    : c?.clientAccount?.name || bill.clientName;
  const billAddrLines = isVendorView
    ? wrapTextLines(`Assigned Site Ref: ${bill.propertyCode} | Basis: Monthly Saved Rent x 3 Mos`, 42).slice(0, 3)
    : wrapTextLines(
        c?.clientAccount?.registeredAddress ||
        `${c?.propertyAddress || "-"} ${c?.city || ""} ${c?.state || ""} ${c?.pincode || ""}`,
        42
      ).slice(0, 3);
  const shipAddrLines = isVendorView
    ? wrapTextLines(`${c?.area || "-"}, ${c?.city || ""} ${c?.state || ""}`, 42).slice(0, 3)
    : wrapTextLines(
        `${bill.clientName} | ${c?.propertyAddress || "-"}, ${c?.city || ""} ${c?.pincode || ""} ${c?.state || ""}`,
        42
      ).slice(0, 3);

  let by = btTop - 28;
  page.drawText(sanitizePdfText(billClientTitle).slice(0, 44), { x: margin + 10, y: by, size: 8.5, font: fontBold, color: INK });
  page.drawText(sanitizePdfText(isVendorView ? bill.propertyCode : `${bill.propertyCode} - ${bill.clientName}`).slice(0, 44), { x: midX + 10, y: by, size: 8.5, font: fontBold, color: INK });

  for (let i = 0; i < 3; i++) {
    by -= 11;
    if (billAddrLines[i]) {
      page.drawText(billAddrLines[i], { x: margin + 10, y: by, size: 7.8, font: fontRegular, color: GRAPHITE });
    }
    if (shipAddrLines[i]) {
      page.drawText(shipAddrLines[i], { x: midX + 10, y: by, size: 7.8, font: fontRegular, color: GRAPHITE });
    }
  }
  by -= 12;
  if (!isVendorView && c?.clientAccount?.gstin) {
    page.drawText(sanitizePdfText(`GSTIN: ${c.clientAccount.gstin}`), { x: margin + 10, y: by, size: 8, font: fontBold, color: INK });
  }
  const btBottom = by - 8;
  page.drawLine({ start: { x: midX, y: btTop }, end: { x: midX, y: btBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: btBottom }, end: { x: width - margin, y: btBottom }, thickness: 0.9, color: INK });

  let sy = btBottom - 13;
  page.drawText("Subject:", { x: margin + 10, y: sy, size: 8, font: fontBold, color: GRAPHITE });
  sy -= 12;
  page.drawText(
    sanitizePdfText(
      `Rent Reduction / Lease Renewal Settlement (${bill.propertyCode}) | Revised Rent Effective From: ${revFrom}`
    ).slice(0, 92),
    { x: margin + 10, y: sy, size: 8.2, font: fontBold, color: INK }
  );
  const subjBottom = sy - 8;
  page.drawLine({ start: { x: margin, y: subjBottom }, end: { x: width - margin, y: subjBottom }, thickness: 0.9, color: INK });

  const thY = subjBottom;
  page.drawRectangle({
    x: margin,
    y: thY - 26,
    width: boxW,
    height: 26,
    color: INVOICE_BLUE,
  });
  const colPos = {
    desc: margin + 12,
    qty: margin + 278,
    rate: margin + 356,
    total: margin + 446,
  };
  page.drawText("Service Description", {
    x: colPos.desc,
    y: thY - 16,
    size: 8.8,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Months/Qty", {
    x: colPos.qty,
    y: thY - 16,
    size: 8.8,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Rate", {
    x: colPos.rate,
    y: thY - 16,
    size: 8.8,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Total", {
    x: colPos.total,
    y: thY - 16,
    size: 8.8,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  const legalFee = bill.legalCharges ?? bill.conveyanceFee ?? 1800;
  const otherCharges = bill.otherCharges ?? 0;
  const discountAmt = bill.discountAmount ?? 0;
  const gstHalfPct = bill.gstPercent / 2;
  const remMonths = c?.savings?.remainingLeaseMonths ?? c?.leaseTermMonths ?? 36;
  const remSavingTotal =
    c?.savings?.remainingLeaseSavings ?? bill.monthlySavings * remMonths;
  const existingRentVal = c?.currentRent ?? 0;
  const revisedRentVal =
    c?.agreedRent ?? Math.max(0, existingRentVal - bill.monthlySavings);

  const feeTitle = isVendorView
    ? bill.serviceEventType === "LEASE_RENEWAL"
      ? `Vendor Lease Renewal Payout (${bill.propertyCode})`
      : `Vendor Rent Negotiation Payout (${bill.propertyCode})`
    : bill.serviceEventType === "LEASE_RENEWAL"
    ? `Lease Renewal Advisory Fee (${bill.propertyCode})`
    : `Rent Negotiation Advisory Fee (${bill.propertyCode})`;
  const feeBullet =
    existingRentVal > 0
      ? `Rent ${formatINR(existingRentVal)} -> ${formatINR(revisedRentVal)} (${remMonths}m save: ${formatINR(remSavingTotal)}) | Eff: ${revFrom}`
      : `Site ${bill.propertyCode} | Lease-Left Save: ${formatINR(remSavingTotal)} | Eff: ${revFrom}`;

  const tableItems: {
    title: string;
    bullet: string;
    qty: string;
    rate: string;
    total: string;
  }[] = isVendorView
    ? [
        {
          title: feeTitle,
          bullet: feeBullet,
          qty: `${bill.vendorFeeMonths ?? 3} months`,
          rate: `${formatINR(bill.monthlySavings)}/mo`,
          total: formatINR(bill.totalBillAmount),
        },
      ]
    : [
      {
        title: feeTitle,
        bullet: feeBullet,
        qty:
          bill.rateType === "SIX_MONTH_SAVINGS_FEE"
            ? "6 months"
            : bill.isConsolidated
              ? `${bill.consolidatedCaseIds?.length || 1} sites`
              : "1 site",
        rate:
          bill.rateType === "SIX_MONTH_SAVINGS_FEE"
            ? `${formatINR(bill.monthlySavings)}/mo`
            : bill.rateType === "ANNUAL_SAVINGS_PCT"
              ? `${bill.rateValue}%/yr`
              : `${formatINR(bill.commissionAmount)}`,
        total: formatINR(bill.commissionAmount),
      },
      {
        title: "Legal & Documentation Charges",
        bullet:
          "Lease addendum / renewal drafting, compliance & portal execution",
        qty: bill.isConsolidated
          ? `${bill.consolidatedCaseIds?.length || 1} sites`
          : "1 site",
        rate: `${formatINR(1800)}/site`,
        total: formatINR(legalFee),
      },
    ];

  if (!isVendorView && otherCharges > 0) {
    tableItems.push({
      title: "Other Approved Administrative Charges",
      bullet: "Additional approved stamp duty / coordination charges",
      qty: "1 unit",
      rate: formatINR(otherCharges),
      total: formatINR(otherCharges),
    });
  }
  if (!isVendorView && discountAmt > 0) {
    tableItems.push({
      title: "Commercial Discount / Adjustment",
      bullet: "Approved fee concession applied to taxable total",
      qty: "1",
      rate: `-${formatINR(discountAmt)}`,
      total: `-${formatINR(discountAmt)}`,
    });
  }
  const taxableSubtotal = isVendorView
    ? bill.totalBillAmount
    : Math.max(
        0,
        bill.commissionAmount + legalFee + otherCharges - discountAmt
      );
  if (!isVendorView) {
    tableItems.push({
      title: `Goods & Services Tax (GST @ ${bill.gstPercent}%)`,
      bullet: `CGST ${gstHalfPct}% + SGST ${gstHalfPct}% on taxable value ${formatINR(taxableSubtotal)}`,
      qty: `${bill.gstPercent}%`,
      rate: formatINR(taxableSubtotal),
      total: formatINR(bill.gstAmount),
    });
  }

  const rowH = 38;
  let ry = thY - 26;
  tableItems.forEach((item, idx) => {
    const rowTop = ry;
    const rowBottom = ry - rowH;
    page.drawRectangle({
      x: margin,
      y: rowBottom,
      width: boxW,
      height: rowH,
      color: idx % 2 === 0 ? ZEBRA_GREY : ZEBRA_LIGHT,
    });
    page.drawText(sanitizePdfText(item.title).slice(0, 48), {
      x: colPos.desc,
      y: rowTop - 14,
      size: 8.6,
      font: fontBold,
      color: INK,
    });
    page.drawCircle({
      x: colPos.desc + 10,
      y: rowTop - 25.5,
      size: 1.5,
      color: INK,
    });
    page.drawText(sanitizePdfText(item.bullet).slice(0, 52), {
      x: colPos.desc + 18,
      y: rowTop - 28,
      size: 7.4,
      font: fontRegular,
      color: GRAPHITE,
    });
    page.drawText(sanitizePdfText(item.qty), {
      x: colPos.qty,
      y: rowTop - 21,
      size: 8.4,
      font: fontRegular,
      color: INK,
    });
    page.drawText(sanitizePdfText(item.rate), {
      x: colPos.rate,
      y: rowTop - 21,
      size: 8.4,
      font: fontRegular,
      color: INK,
    });
    page.drawText(sanitizePdfText(item.total), {
      x: colPos.total,
      y: rowTop - 21,
      size: 8.6,
      font: fontBold,
      color: INK,
    });
    ry = rowBottom;
  });

  const totTop = ry;
  const rightBoxX = margin + boxW * 0.56;
  const subTotal = taxableSubtotal;
  const cgstTotal = Math.round(bill.gstAmount / 2);
  const sgstTotal = bill.gstAmount - cgstTotal;
  page.drawLine({
    start: { x: margin, y: totTop },
    end: { x: width - margin, y: totTop },
    thickness: 0.9,
    color: INK,
  });

  let tyLeft = totTop - 16;
  page.drawText("Verified Rent Savings Unlocked:", { x: margin + 10, y: tyLeft, size: 8.2, font: fontBold, color: ORANGE });
  tyLeft -= 11;
  if (existingRentVal > 0) {
    page.drawText(
      sanitizePdfText(
        `Before: ${formatINR(existingRentVal)}/mo -> Revised: ${formatINR(revisedRentVal)}/mo | Save: ${formatINR(bill.monthlySavings)}/mo`
      ).slice(0, 56),
      { x: margin + 10, y: tyLeft, size: 7.8, font: fontBold, color: INK }
    );
    tyLeft -= 11;
  }
  page.drawText(
    sanitizePdfText(
      `Lease Left: ${remMonths} mos | Total Lease Saving: ${formatINR(remSavingTotal)}`
    ).slice(0, 56),
    { x: margin + 10, y: tyLeft, size: 7.8, font: fontRegular, color: INK }
  );
  tyLeft -= 12;
  page.drawText("Total In Words:", { x: margin + 10, y: tyLeft, size: 8, font: fontRegular, color: GRAPHITE });
  tyLeft -= 11;
  for (const wLine of wrapTextLines(numberToIndianWords(bill.totalBillAmount), 42)) {
    page.drawText(wLine, { x: margin + 10, y: tyLeft, size: 8.2, font: fontBold, color: INK });
    tyLeft -= 11;
  }
  tyLeft -= 5;
  page.drawText("Settlement Notes & Revised Rent Trigger:", { x: margin + 10, y: tyLeft, size: 7.8, font: fontBold, color: GRAPHITE });
  tyLeft -= 11;
  page.drawText(
    sanitizePdfText(`Revised Rent Effective From: ${revFrom} | Portal Ref: ${bill.propertyCode}`).slice(0, 54),
    { x: margin + 10, y: tyLeft, size: 7.8, font: fontRegular, color: INK }
  );
  if (bill.invoiceNotes) {
    tyLeft -= 11;
    page.drawText(sanitizePdfText(bill.invoiceNotes).slice(0, 52), { x: margin + 10, y: tyLeft, size: 7.6, font: fontRegular, color: GRAPHITE });
  }
  if (!isVendorView && issuer?.bankDetails) {
    tyLeft -= 12;
    page.drawText("Bank Details (NEFT / RTGS / Cheque):", { x: margin + 10, y: tyLeft, size: 7.8, font: fontBold, color: GRAPHITE });
    tyLeft -= 10;
    for (const bLine of wrapTextLines(issuer.bankDetails, 52).slice(0, 4)) {
      page.drawText(bLine, { x: margin + 10, y: tyLeft, size: 7.4, font: fontRegular, color: INK });
      tyLeft -= 9.5;
    }
  }

  let tyRight = totTop - 16;
  const drawTotalRow = (lbl: string, val: string, emphasize = false) => {
    page.drawText(lbl, { x: rightBoxX + 10, y: tyRight, size: emphasize ? 9.5 : 8.2, font: emphasize ? fontBold : fontRegular, color: emphasize ? ORANGE : GRAPHITE });
    page.drawText(val, { x: width - margin - 88, y: tyRight, size: emphasize ? 10 : 8.5, font: fontBold, color: emphasize ? ORANGE : INK });
    tyRight -= emphasize ? 18 : 14;
  };
  drawTotalRow("Sub Total", formatINR(subTotal));
  if (!isVendorView) {
    drawTotalRow(`CGST (${gstHalfPct}%)`, formatINR(cgstTotal));
    drawTotalRow(`SGST (${gstHalfPct}%)`, formatINR(sgstTotal));
  }
  page.drawLine({ start: { x: rightBoxX + 8, y: tyRight + 4 }, end: { x: width - margin - 8, y: tyRight + 4 }, thickness: 0.7, color: INK });
  tyRight -= 4;
  drawTotalRow(isVendorView ? "Total Vendor Payout" : "Total Payable", formatINR(bill.totalBillAmount), true);
  drawTotalRow("Balance Due", bill.status === "PAID" ? "Rs. 0 (PAID)" : formatINR(bill.totalBillAmount));

  const totBottom = Math.min(tyLeft, tyRight) - 12;
  page.drawLine({ start: { x: rightBoxX, y: totTop }, end: { x: rightBoxX, y: totBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: totBottom }, end: { x: width - margin, y: totBottom }, thickness: 0.9, color: INK });

  page.drawText("Terms & Conditions:", { x: margin + 10, y: totBottom - 16, size: 8, font: fontBold, color: INK });
  page.drawText(
    isVendorView
      ? `1. Vendor negotiation payout calculated as Monthly Rent Saving x ${bill.vendorFeeMonths ?? 3} Months.`
      : "1. Settlement fee calculated as Total Monthly Rent Saving x 6 Months + Legal Charges Rs. 1,800 + GST.",
    { x: margin + 10, y: totBottom - 28, size: 7.5, font: fontRegular, color: GRAPHITE }
  );
  page.drawText(sanitizePdfText(`2. Revised rent applicability verified effective from: ${revFrom}.`), { x: margin + 10, y: totBottom - 39, size: 7.5, font: fontRegular, color: GRAPHITE });

  page.drawRectangle({ x: width - margin - 145, y: 66, width: 132, height: 46, borderColor: BORDER, borderWidth: 0.8 });
  page.drawText(sanitizePdfText(`For ${issuer?.companyName || "S&S Enterprises"}`).slice(0, 22), {
    x: width - margin - 136,
    y: 98,
    size: 7.6,
    font: fontBold,
    color: GRAPHITE,
  });
  page.drawText("Authorized Signature", { x: width - margin - 126, y: 74, size: 8, font: fontBold, color: INK });
  page.drawText(
    sanitizePdfText(`Generated electronically by ${issuer?.companyName || "S&S Enterprises"} (GSTIN: ${compGstin}).`),
    { x: margin, y: 28, size: 7.5, font: fontRegular, color: GRAPHITE }
  );

  return doc.save();
}

export async function generateLegalInvoicePdf(
  inv: LegalInvoiceItem,
  c?: NegotiationCase,
  issuer?: BillIssuerDetails
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const margin = 36;
  const boxW = width - margin * 2;

  page.drawRectangle({
    x: margin,
    y: 44,
    width: boxW,
    height: height - 80,
    borderColor: INK,
    borderWidth: 1,
  });

  const compName = (issuer?.companyName || "S&S Enterprises").toUpperCase();
  const compGstin = issuer?.companyGstin || "27AFBFS3797J1ZE";
  const compAddr =
    issuer?.companyAddress ||
    "1st Floor, C-102, Shreeji Arcade, Samel Pada, Near Raj Resort, Nallasopara West, Vasai Virar, Palghar, Maharashtra, 401203";

  let y = height - 54;
  page.drawText(sanitizePdfText(compName), {
    x: margin + 12,
    y,
    size: 13.5,
    font: fontBold,
    color: INK,
  });
  const invHeading = "INVOICE";
  const invHeadingW = fontBold.widthOfTextAtSize(invHeading, 20);
  page.drawText(invHeading, {
    x: width - margin - 14 - invHeadingW,
    y: y - 4,
    size: 20,
    font: fontBold,
    color: ORANGE,
  });
  y -= 13;
  page.drawText(
    sanitizePdfText(`Partnership | Rental Portal Owner & Lease Desk | GSTIN: ${compGstin}`),
    { x: margin + 12, y, size: 8, font: fontBold, color: GRAPHITE }
  );
  for (const addrLine of wrapTextLines(compAddr, 74).slice(0, 2)) {
    y -= 10.5;
    page.drawText(addrLine, { x: margin + 12, y, size: 7.7, font: fontRegular, color: GRAPHITE });
  }

  y -= 12;
  page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.9, color: INK });

  const metaTop = y;
  const midX = margin + boxW * 0.52;
  const drawMeta = (x: number, yy: number, lbl: string, val: string) => {
    page.drawText(sanitizePdfText(lbl), { x, y: yy, size: 8, font: fontRegular, color: GRAPHITE });
    page.drawText(sanitizePdfText(val).slice(0, 34), { x: x + 98, y: yy, size: 8.2, font: fontBold, color: INK });
  };

  let my = metaTop - 14;
  drawMeta(margin + 10, my, "Invoice No.", `: ${inv.invoiceNumber}`);
  drawMeta(midX + 10, my, "Place Of Supply", `: ${c?.state || "India"}`);
  my -= 14;
  drawMeta(margin + 10, my, "Invoice Date", `: ${fmtShortDate(inv.createdAt)}`);
  drawMeta(midX + 10, my, "Due Date", `: ${inv.dueDate ? fmtShortDate(inv.dueDate) : "Due on Receipt"}`);
  my -= 14;
  drawMeta(margin + 10, my, "Site Code / Ref", `: ${inv.propertyCode}`);
  drawMeta(midX + 10, my, "Status", `: ${inv.status.replace(/_/g, " ")}`);

  const metaBottom = my - 8;
  page.drawLine({ start: { x: midX, y: metaTop }, end: { x: midX, y: metaBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: metaBottom }, end: { x: width - margin, y: metaBottom }, thickness: 0.9, color: INK });

  const btTop = metaBottom;
  page.drawRectangle({ x: margin, y: btTop - 16, width: boxW, height: 16, color: CLOUD });
  page.drawText("Bill To (Client)", { x: margin + 10, y: btTop - 11.5, size: 8.5, font: fontBold, color: INK });
  page.drawText("Premises / Store Reference", { x: midX + 10, y: btTop - 11.5, size: 8.5, font: fontBold, color: INK });

  const billClientTitle = c?.clientAccount?.name || inv.clientName;
  const caseAddrParts = [c?.propertyAddress, c?.city, c?.state, c?.pincode]
    .map((v) => (v || "").trim())
    .filter(Boolean)
    .join(", ");
  const billAddrLines = wrapTextLines(
    c?.clientAccount?.registeredAddress || caseAddrParts || "Registered Client Account",
    42
  ).slice(0, 3);
  const shipAddrLines = wrapTextLines(
    caseAddrParts ? `${inv.clientName} | ${caseAddrParts}` : `${inv.clientName} | Site Ref: ${inv.propertyCode}`,
    42
  ).slice(0, 3);

  let by = btTop - 28;
  page.drawText(sanitizePdfText(billClientTitle).slice(0, 44), { x: margin + 10, y: by, size: 8.5, font: fontBold, color: INK });
  page.drawText(sanitizePdfText(`${inv.propertyCode} - ${inv.clientName}`).slice(0, 44), { x: midX + 10, y: by, size: 8.5, font: fontBold, color: INK });

  for (let i = 0; i < 3; i++) {
    by -= 11;
    if (billAddrLines[i]) page.drawText(billAddrLines[i], { x: margin + 10, y: by, size: 7.8, font: fontRegular, color: GRAPHITE });
    if (shipAddrLines[i]) page.drawText(shipAddrLines[i], { x: midX + 10, y: by, size: 7.8, font: fontRegular, color: GRAPHITE });
  }
  by -= 12;
  if (c?.clientAccount?.gstin) {
    page.drawText(sanitizePdfText(`GSTIN: ${c.clientAccount.gstin}`), { x: margin + 10, y: by, size: 8, font: fontBold, color: INK });
  }

  const btBottom = by - 8;
  page.drawLine({ start: { x: midX, y: btTop }, end: { x: midX, y: btBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: btBottom }, end: { x: width - margin, y: btBottom }, thickness: 0.9, color: INK });

  let sy = btBottom - 13;
  page.drawText("Subject:", { x: margin + 10, y: sy, size: 8, font: fontBold, color: GRAPHITE });
  sy -= 12;
  page.drawText(
    sanitizePdfText(`Invoice — Stamp Duty, Registration & Legal Fees (${inv.propertyCode})`).slice(0, 92),
    { x: margin + 10, y: sy, size: 8.4, font: fontBold, color: INK }
  );
  const subjBottom = sy - 8;
  page.drawLine({ start: { x: margin, y: subjBottom }, end: { x: width - margin, y: subjBottom }, thickness: 0.9, color: INK });

  // Table header
  const thY = subjBottom;
  page.drawRectangle({ x: margin, y: thY - 24, width: boxW, height: 24, color: INVOICE_BLUE });
  page.drawText("Particulars / Fee Head", { x: margin + 12, y: thY - 15.5, size: 8.8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("Category", { x: margin + 300, y: thY - 15.5, size: 8.8, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("Amount", { x: width - margin - 92, y: thY - 15.5, size: 8.8, font: fontBold, color: rgb(1, 1, 1) });

  let ry = thY - 24;
  const drawGroupHeader = (heading: string) => {
    const gh = 22;
    page.drawRectangle({ x: margin, y: ry - gh, width: boxW, height: gh, color: CLOUD });
    const clean = sanitizePdfText(heading);
    const hw = fontBold.widthOfTextAtSize(clean, 9);
    page.drawText(clean, { x: margin + 12, y: ry - 15, size: 9, font: fontBold, color: INK });
    page.drawLine({
      start: { x: margin + 12, y: ry - 17 },
      end: { x: margin + 12 + hw, y: ry - 17 },
      thickness: 0.7,
      color: INK,
    });
    ry -= gh;
  };

  const drawFeeRow = (label: string, cat: string, amount: number, idx: number, bold = false) => {
    const rh = 22;
    page.drawRectangle({
      x: margin,
      y: ry - rh,
      width: boxW,
      height: rh,
      color: bold ? ZEBRA_GREY : idx % 2 === 0 ? rgb(1, 1, 1) : ZEBRA_LIGHT,
    });
    page.drawText(sanitizePdfText(label), {
      x: margin + 16,
      y: ry - 14.5,
      size: 8.6,
      font: bold ? fontBold : fontRegular,
      color: INK,
    });
    page.drawText(sanitizePdfText(cat), {
      x: margin + 300,
      y: ry - 14.5,
      size: 8.1,
      font: bold ? fontBold : fontRegular,
      color: GRAPHITE,
    });
    page.drawText(sanitizePdfText(`Rs. ${amount.toLocaleString("en-IN")}/-`), {
      x: width - margin - 92,
      y: ry - 14.5,
      size: 8.6,
      font: bold ? fontBold : fontRegular,
      color: INK,
    });
    ry -= rh;
  };

  // Section 1: Receipted Fees (Govt Charges)
  drawGroupHeader("Receipted Fees (Govt Charges)");
  let rowIdx = 0;
  drawFeeRow("Stamp Duty", "Govt / e-Stamp Receipted", inv.stampDutyFee, rowIdx++);
  drawFeeRow("Registration fees", "Sub-Registrar Govt Fee", inv.registrationFee, rowIdx++);
  drawFeeRow("Red cross fees", "Red Cross Govt Fee", inv.redCrossFee, rowIdx++);
  if (inv.otherReceiptedFee > 0) {
    drawFeeRow("Other Receipted Govt Charges", "Govt Challan / Receipts", inv.otherReceiptedFee, rowIdx++);
  }
  drawFeeRow("Subtotal — Receipted Fees (Govt Charges)", "Reimbursement Total", inv.receiptedTotal, rowIdx++, true);

  // Section 2: Non-Receipted Fees
  drawGroupHeader("Non-Receipted Fees");
  drawFeeRow("Legal Fees", "Professional Legal Fee", inv.legalFee, rowIdx++);
  if (inv.otherNonReceiptedFee > 0) {
    drawFeeRow("Other Non-Receipted Charges", "Documentation / Misc.", inv.otherNonReceiptedFee, rowIdx++);
  }
  drawFeeRow("Subtotal — Non-Receipted Fees", "Professional Fee Total", inv.nonReceiptedTotal, rowIdx++, true);

  if (inv.gstPercent > 0 && inv.gstAmount > 0) {
    drawFeeRow(`GST @ ${inv.gstPercent}% (on Non-Receipted Fees)`, "Tax", inv.gstAmount, rowIdx++);
  }

  const totTop = ry;
  page.drawLine({ start: { x: margin, y: totTop }, end: { x: width - margin, y: totTop }, thickness: 0.9, color: INK });

  let tyLeft = totTop - 16;
  page.drawText("Total In Words:", { x: margin + 10, y: tyLeft, size: 8, font: fontBold, color: GRAPHITE });
  tyLeft -= 11;
  for (const wLine of wrapTextLines(numberToIndianWords(inv.totalAmount), 44)) {
    page.drawText(wLine, { x: margin + 10, y: tyLeft, size: 8.2, font: fontBold, color: INK });
    tyLeft -= 11;
  }
  if (inv.notes) {
    tyLeft -= 4;
    page.drawText("Notes:", { x: margin + 10, y: tyLeft, size: 7.8, font: fontBold, color: GRAPHITE });
    tyLeft -= 10;
    for (const nLine of wrapTextLines(inv.notes, 46).slice(0, 3)) {
      page.drawText(nLine, { x: margin + 10, y: tyLeft, size: 7.6, font: fontRegular, color: INK });
      tyLeft -= 10;
    }
  }
  if (issuer?.bankDetails) {
    tyLeft -= 5;
    page.drawText("Bank Details (NEFT / RTGS / Cheque):", { x: margin + 10, y: tyLeft, size: 7.8, font: fontBold, color: GRAPHITE });
    tyLeft -= 10;
    for (const bLine of wrapTextLines(issuer.bankDetails, 50).slice(0, 4)) {
      page.drawText(bLine, { x: margin + 10, y: tyLeft, size: 7.4, font: fontRegular, color: INK });
      tyLeft -= 9.5;
    }
  }

  let tyRight = totTop - 16;
  const drawRightTotal = (lbl: string, val: string, emphasize = false) => {
    page.drawText(lbl, { x: midX + 10, y: tyRight, size: emphasize ? 9.5 : 8.2, font: emphasize ? fontBold : fontRegular, color: emphasize ? ORANGE : GRAPHITE });
    page.drawText(val, { x: width - margin - 92, y: tyRight, size: emphasize ? 10 : 8.5, font: fontBold, color: emphasize ? ORANGE : INK });
    tyRight -= emphasize ? 18 : 14;
  };
  drawRightTotal("Receipted Fees (Govt)", formatINR(inv.receiptedTotal));
  drawRightTotal("Non-Receipted Fees", formatINR(inv.nonReceiptedTotal));
  if (inv.gstAmount > 0) {
    drawRightTotal(`GST (${inv.gstPercent}%)`, formatINR(inv.gstAmount));
  }
  page.drawLine({ start: { x: midX + 8, y: tyRight + 7 }, end: { x: width - margin - 8, y: tyRight + 7 }, thickness: 0.7, color: INK });
  tyRight -= 8;
  drawRightTotal("Total Payable", formatINR(inv.totalAmount), true);
  const balance = Math.max(0, inv.totalAmount - inv.paidAmount);
  drawRightTotal("Balance Due", inv.status === "PAID" || balance === 0 ? "Rs. 0 (PAID)" : formatINR(balance));

  const totBottom = Math.min(tyLeft, tyRight) - 10;
  page.drawLine({ start: { x: midX, y: totTop }, end: { x: midX, y: totBottom }, thickness: 0.7, color: BORDER });
  page.drawLine({ start: { x: margin, y: totBottom }, end: { x: width - margin, y: totBottom }, thickness: 0.9, color: INK });

  page.drawRectangle({ x: width - margin - 145, y: 66, width: 132, height: 46, borderColor: BORDER, borderWidth: 0.8 });
  page.drawText(sanitizePdfText(`For ${issuer?.companyName || "S&S Enterprises"}`).slice(0, 22), {
    x: width - margin - 136,
    y: 98,
    size: 7.6,
    font: fontBold,
    color: GRAPHITE,
  });
  page.drawText("Authorized Signature", { x: width - margin - 126, y: 74, size: 8, font: fontBold, color: INK });
  page.drawText(
    sanitizePdfText(`Generated electronically by ${issuer?.companyName || "S&S Enterprises"} (GSTIN: ${compGstin}).`),
    { x: margin, y: 28, size: 7.5, font: fontRegular, color: GRAPHITE }
  );

  return doc.save();
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const result: string[] = [];
  for (const rawParagraph of text.split(/\r?\n/)) {
    const trimmed = sanitizePdfText(rawParagraph);
    if (!trimmed.trim()) {
      result.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const w of words) {
      if ((current + " " + w).trim().length > maxChars) {
        if (current) result.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export async function generateLegalAgreementPdf(
  c: NegotiationCase,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _opts: { clientLetterheadSpace?: boolean } = {}
): Promise<Uint8Array> {
  // Unified 16-page Leave & License Renewal legal agreement template across all sites
  return generateExactLeaveAndLicensePdf(c);
}

/* Legacy fallback builder retained cleanly for reference if ever needed */
export async function generateLegacySummaryPdf(
  c: NegotiationCase,
  opts: { clientLetterheadSpace?: boolean } = {}
): Promise<Uint8Array> {
  const resolvedType =
    c.agreementType ||
    (c.caseTrack === "LEASE_RENEWAL"
      ? "LEASE_RENEWAL_AGREEMENT"
      : "RENT_REDUCTION_ADDENDUM");

  const clientLetterheadSpace = opts.clientLetterheadSpace !== false;
  const doc = await PDFDocument.create();
  let page = doc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const docHeading =
    resolvedType === "SUPPLEMENTAL_LEASE_AMENDMENT"
      ? "SUPPLEMENTAL LEASE & RENT AMENDMENT DEED"
      : "COMMERCIAL RENT REDUCTION ADDENDUM DEED";

  let y: number;

  if (clientLetterheadSpace) {
    // Reserve ~148pt (~52mm) clean blank top space for Client Physical / Digital Letterhead
    y = height - 152;
    page.drawText(docHeading, {
      x: 46,
      y,
      size: 12.5,
      font: fontBold,
      color: INK,
    });
    y -= 6;
    page.drawLine({
      start: { x: 46, y },
      end: { x: width - 46, y },
      thickness: 1,
      color: INK,
    });
    y -= 14;
    page.drawText(
      sanitizePdfText(
        `Ref: ${c.propertyCode} | Track: ${c.caseTrack === "LEASE_RENEWAL" ? "Lease Renewal" : "Rent Negotiation"
        } | Governing Law: Transfer of Property Act, 1882 / Registration Act, 1908`
      ),
      {
        x: 46,
        y,
        size: 8,
        font: fontRegular,
        color: GRAPHITE,
      }
    );
    y -= 20;
  } else {
    // Internal portal draft header
    page.drawRectangle({
      x: 0,
      y: height - 90,
      width,
      height: 90,
      color: INK,
    });
    page.drawRectangle({
      x: 0,
      y: height - 96,
      width,
      height: 6,
      color: ORANGE,
    });

    page.drawText("RENTAL PORTAL — INTERNAL LEGAL DRAFT", {
      x: 42,
      y: height - 38,
      size: 15,
      font: fontBold,
      color: ORANGE,
    });
    page.drawText(docHeading, {
      x: 42,
      y: height - 60,
      size: 10.5,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    page.drawText(
      sanitizePdfText(
        `Status: ${c.agreementStatus.replace(/_/g, " ")} | Site: ${c.propertyCode}`
      ),
      {
        x: 42,
        y: height - 76,
        size: 8.5,
        font: fontRegular,
        color: PEACH,
      }
    );

    y = height - 122;
  }

  const ensureSpace = (needed = 24) => {
    if (y < needed + 54) {
      page = doc.addPage([595.28, 841.89]);
      y = clientLetterheadSpace ? height - 72 : height - 56;
    }
  };

  // Formal Commercial Schedule Summary Box
  const agreed = c.agreedRent ?? c.targetRent;
  const savedMo = Math.max(0, c.currentRent - agreed);
  page.drawRectangle({
    x: 46,
    y: y - 54,
    width: width - 92,
    height: 62,
    color: CLOUD,
  });
  page.drawText(
    sanitizePdfText(
      `Premises: ${c.clientName} | Address: ${c.propertyAddress}${c.city ? `, ${c.city}` : ""}`
    ).slice(0, 84),
    { x: 54, y: y - 10, size: 9, font: fontBold, color: INK }
  );
  page.drawText(
    sanitizePdfText(
      `Prior Rent: ${formatINR(c.currentRent)}/mo -> Revised Rent: ${formatINR(agreed)}/mo (Reduction: ${formatINR(savedMo)}/mo | ${c.approvedPercent ?? 0}%)`
    ),
    { x: 54, y: y - 28, size: 9, font: fontBold, color: clientLetterheadSpace ? INK : ORANGE }
  );
  page.drawText(
    sanitizePdfText(
      `Effective: ${c.agreementEffectiveDate || "-"} | Tenure: ${c.agreementRenewalMonths || c.leaseTermMonths} mos | Notice: ${c.agreementNoticeDays ?? 30}d | GST: ${c.agreementGstMode || "FCM"} | TDS: Sec. 194-I`
    ),
    { x: 54, y: y - 44, size: 8, font: fontRegular, color: GRAPHITE }
  );
  y -= 78;

  const bodyText =
    c.agreementBody ||
    `Legal Instrument for ${c.propertyCode} (${c.clientName}) modifying monthly rent from ${formatINR(c.currentRent)} to ${formatINR(agreed)}.`;

  const lines = wrapTextLines(bodyText, 90);
  for (const line of lines) {
    ensureSpace(18);
    if (!line) {
      y -= 8;
      continue;
    }
    const isSectionHeading = /^\d+\.\s+[A-Z]/.test(line);
    page.drawText(line, {
      x: 46,
      y,
      size: isSectionHeading ? 10 : 8.9,
      font: isSectionHeading ? fontBold : fontRegular,
      color: isSectionHeading && !clientLetterheadSpace ? ORANGE : INK,
    });
    y -= isSectionHeading ? 16 : 13.5;
  }

  // Formal Indian Legal Execution & Two-Witness Block
  ensureSpace(165);
  y -= 14;
  page.drawLine({
    start: { x: 46, y },
    end: { x: width - 46, y },
    thickness: 1,
    color: INK,
  });
  y -= 16;
  page.drawText(
    "IN WITNESS WHEREOF, the Parties hereto have executed this Instrument on the date and place written above:",
    { x: 46, y, size: 8.5, font: fontBold, color: INK }
  );
  y -= 20;

  page.drawText("FOR LESSOR (LANDLORD):", {
    x: 46,
    y,
    size: 9,
    font: fontBold,
    color: GRAPHITE,
  });
  page.drawText("FOR LESSEE (AUTHORIZED SIGNATORY):", {
    x: 312,
    y,
    size: 9,
    font: fontBold,
    color: GRAPHITE,
  });
  y -= 32;
  page.drawLine({
    start: { x: 46, y: y + 10 },
    end: { x: 230, y: y + 10 },
    thickness: 0.7,
    color: GRAPHITE,
  });
  page.drawLine({
    start: { x: 312, y: y + 10 },
    end: { x: 525, y: y + 10 },
    thickness: 0.7,
    color: GRAPHITE,
  });

  page.drawText(sanitizePdfText(c.landlordName || "Owner / Authorized Signatory"), {
    x: 46,
    y,
    size: 9.2,
    font: fontBold,
    color: INK,
  });
  page.drawText(
    sanitizePdfText(
      c.clientAccount?.authorizedPerson ||
      c.clientAccount?.name ||
      "Authorized Corporate Signatory"
    ),
    { x: 312, y, size: 9.2, font: fontBold, color: INK }
  );
  y -= 26;

  page.drawText("WITNESS 1:", { x: 46, y, size: 8.5, font: fontBold, color: GRAPHITE });
  page.drawText("WITNESS 2:", { x: 312, y, size: 8.5, font: fontBold, color: GRAPHITE });
  y -= 16;
  page.drawText("Name & Sign: ________________________", {
    x: 46,
    y,
    size: 8.2,
    font: fontRegular,
    color: GRAPHITE,
  });
  page.drawText("Name & Sign: ________________________", {
    x: 312,
    y,
    size: 8.2,
    font: fontRegular,
    color: GRAPHITE,
  });
  y -= 14;
  page.drawText("Address: _____________________________", {
    x: 46,
    y,
    size: 8.2,
    font: fontRegular,
    color: GRAPHITE,
  });
  page.drawText("Address: _____________________________", {
    x: 312,
    y,
    size: 8.2,
    font: fontRegular,
    color: GRAPHITE,
  });

  return doc.save();
}

export async function generatePortfolioSummaryPdf(params: {
  cases: NegotiationCase[];
  role: UserRole;
  ownerName: string;
  reportTitle?: string;
  bills?: AutoBill[];
}): Promise<Uint8Array> {
  const {
    cases,
    role,
    ownerName,
    reportTitle = "EXECUTIVE PORTFOLIO SUMMARY",
    bills = [],
  } = params;
  const isClient = role === "CLIENT";
  const isVendor = role === "VENDOR";
  const doc = await PDFDocument.create();
  let page = doc.addPage([841.89, 595.28]);
  const { width, height } = page.getSize();

  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const GREEN = rgb(5 / 255, 150 / 255, 105 / 255);
  const AMBER = rgb(217 / 255, 119 / 255, 6 / 255);
  const RED = rgb(185 / 255, 28 / 255, 28 / 255);
  const BLUE = rgb(37 / 255, 99 / 255, 235 / 255);

  const pagesList = [page];
  const drawHeader = (p: typeof page) => {
    p.drawRectangle({ x: 0, y: height - 72, width, height: 72, color: INK });
    p.drawRectangle({ x: 0, y: height - 77, width, height: 5, color: ORANGE });
    p.drawText(sanitizePdfText(`RENTAL PORTAL — ${reportTitle}`), {
      x: 34,
      y: height - 32,
      size: 14.5,
      font: fontBold,
      color: ORANGE,
    });
    p.drawText(
      sanitizePdfText(
        `${isClient ? "Client Organization" : isVendor ? "Vendor Partner" : "Enterprise Admin Report"}: ${ownerName}  |  Generated: ${fmtShortDate(new Date().toISOString())}`
      ),
      { x: 34, y: height - 52, size: 8.8, font: fontRegular, color: rgb(1, 1, 1) }
    );
  };

  drawHeader(page);

  const approvedCases = cases.filter((c) => c.stage === "APPROVED");
  const rejectedCases = cases.filter((c) => c.stage === "REJECTED");
  const discussionCases = cases.filter(
    (c) => c.stage !== "APPROVED" && c.stage !== "REJECTED"
  );
  const renewalCases = cases.filter((c) => c.caseTrack === "LEASE_RENEWAL");
  const executedDocsCount = cases.filter(
    (c) => c.agreementStatus === "EXECUTED" || c.agreementStatus === "APPROVED_SENT"
  ).length;
  const actualMo = approvedCases.reduce(
    (s, c) => s + (c.savings?.monthlySavings ?? Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent))),
    0
  );
  const projectedMo = discussionCases.reduce(
    (s, c) =>
      s +
      (c.savings?.projectedMonthlySavings ??
        Math.max(0, c.currentRent - (c.proposedRent ?? c.targetRent))),
    0
  );
  const remainingLeaseTotal = approvedCases.reduce((s, c) => {
    const remM = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
    const mSave = c.savings?.monthlySavings ?? Math.max(0, c.currentRent - (c.agreedRent ?? c.currentRent));
    return s + (c.savings?.remainingLeaseSavings ?? mSave * remM);
  }, 0);
  const realizedToDate = approvedCases.reduce(
    (s, c) => s + (c.savings?.realizedSavingsToDate ?? 0),
    0
  );
  const totalBilled = bills.reduce((s, b) => s + b.totalBillAmount, 0);
  const totalPaid = bills.reduce((s, b) => s + (b.paidAmount ?? 0), 0);

  // Executive KPI Summary Cards
  let y = height - 96;
  const cardW = (width - 68 - 24) / 4;
  const kpiCards = [
    {
      lbl: "TOTAL SITES / STATUS",
      val: `${cases.length} Sites`,
      sub: `${discussionCases.length} Discuss | ${approvedCases.length} Appr | ${rejectedCases.length} Rej`,
      accent: INK,
    },
    {
      lbl: "ACTUAL & REALIZED SAVINGS",
      val: `${formatINR(actualMo)}/mo`,
      sub: `Annual: ${formatINR(actualMo * 12)} | Realized: ${formatINR(realizedToDate)}`,
      accent: GREEN,
    },
    {
      lbl: "LEASE-LEFT & PROJECTED",
      val: `${formatINR(remainingLeaseTotal)}`,
      sub: `Projected: ${formatINR(projectedMo)}/mo | Renewals: ${renewalCases.length}`,
      accent: ORANGE,
    },
    {
      lbl: "AGREEMENTS & BILLING",
      val: `${executedDocsCount} Executed`,
      sub: `Billed: ${formatINR(totalBilled)} | Paid: ${formatINR(totalPaid)}`,
      accent: BLUE,
    },
  ];
  kpiCards.forEach((kc, idx) => {
    const cx = 34 + idx * (cardW + 8);
    page.drawRectangle({
      x: cx,
      y: y - 48,
      width: cardW,
      height: 52,
      color: CLOUD,
      borderColor: BORDER,
      borderWidth: 0.7,
    });
    page.drawText(kc.lbl, { x: cx + 8, y: y - 10, size: 7, font: fontBold, color: GRAPHITE });
    page.drawText(sanitizePdfText(kc.val), { x: cx + 8, y: y - 26, size: 12, font: fontBold, color: kc.accent });
    page.drawText(sanitizePdfText(kc.sub).slice(0, 36), { x: cx + 8, y: y - 40, size: 7, font: fontRegular, color: INK });
  });

  // Graphical Vector Bar Charts Row
  y -= 66;
  const halfW = (width - 68 - 12) / 2;
  page.drawRectangle({ x: 34, y: y - 64, width: halfW, height: 68, borderColor: BORDER, borderWidth: 0.7 });
  page.drawText("PORTFOLIO STATUS DISTRIBUTION CHART", { x: 42, y: y - 10, size: 7.5, font: fontBold, color: INK });

  const totalSafe = Math.max(1, cases.length);
  const statusBars = [
    { label: "Under Discussion", count: discussionCases.length, color: AMBER },
    { label: "Approved", count: approvedCases.length, color: GREEN },
    { label: "Rejected", count: rejectedCases.length, color: RED },
  ];
  statusBars.forEach((sb, i) => {
    const by = y - 24 - i * 14;
    const barMax = halfW - 155;
    const barLen = Math.max(sb.count > 0 ? 6 : 0, Math.round((sb.count / totalSafe) * barMax));
    page.drawText(`${sb.label} (${sb.count})`, { x: 42, y: by, size: 7.2, font: fontBold, color: INK });
    page.drawRectangle({ x: 140, y: by - 2, width: barMax, height: 8, color: CLOUD });
    if (barLen > 0) {
      page.drawRectangle({ x: 140, y: by - 2, width: barLen, height: 8, color: sb.color });
    }
  });

  const rightChartX = 34 + halfW + 12;
  page.drawRectangle({ x: rightChartX, y: y - 64, width: halfW, height: 68, borderColor: BORDER, borderWidth: 0.7 });
  page.drawText("SAVINGS & BILLING COMPARISON (INR)", { x: rightChartX + 8, y: y - 10, size: 7.5, font: fontBold, color: INK });
  const maxFin = Math.max(1, actualMo, projectedMo, realizedToDate, isVendor ? actualMo * 3 : actualMo * 6);
  const finBars = [
    { label: "Monthly Actual", val: actualMo, color: GREEN },
    { label: "Monthly Projected", val: projectedMo, color: AMBER },
    isVendor
      ? { label: "Vendor Payout (3x)", val: actualMo * 3, color: ORANGE }
      : { label: "6-Mo Billing Basis", val: actualMo * 6, color: ORANGE },
  ];
  finBars.forEach((fb, i) => {
    const by = y - 24 - i * 14;
    const barMax = halfW - 175;
    const barLen = Math.max(fb.val > 0 ? 6 : 0, Math.round((fb.val / maxFin) * barMax));
    page.drawText(`${fb.label}: ${formatINR(fb.val)}`, { x: rightChartX + 8, y: by, size: 7, font: fontBold, color: INK });
    page.drawRectangle({ x: rightChartX + 145, y: by - 2, width: barMax, height: 8, color: CLOUD });
    if (barLen > 0) {
      page.drawRectangle({ x: rightChartX + 145, y: by - 2, width: barLen, height: 8, color: fb.color });
    }
  });

  y -= 84;
  const drawTableHeader = (p: typeof page, topY: number) => {
    p.drawRectangle({ x: 34, y: topY - 18, width: width - 68, height: 18, color: INK });
    const hCols = [
      { x: 40, t: "Store ID & Name" },
      { x: 182, t: "Status & Track" },
      { x: 288, t: "Portal / Desk Date" },
      { x: 400, t: "Before -> Revised" },
      { x: 518, t: "Eff. From / Lease-Left" },
      { x: 640, t: "Agreement / Feedback" },
    ];
    for (const col of hCols) {
      p.drawText(col.t, { x: col.x, y: topY - 12.5, size: 7.8, font: fontBold, color: rgb(1, 1, 1) });
    }
    return topY - 26;
  };

  y = drawTableHeader(page, y);

  for (const c of cases) {
    if (y < 54) {
      page = doc.addPage([841.89, 595.28]);
      pagesList.push(page);
      drawHeader(page);
      y = drawTableHeader(page, height - 96);
    }
    const isApp = c.stage === "APPROVED";
    const isRej = c.stage === "REJECTED";
    const stageStr = isClient
      ? isApp
        ? "Approved"
        : isRej
          ? "Rejected"
          : "Under Discussion"
      : c.stage.replace(/_/g, " ");
    const rev = isApp ? c.agreedRent ?? c.currentRent : c.proposedRent ?? c.targetRent;
    const saveMo = Math.max(0, c.currentRent - rev);
    const revFrom = c.revisedRentEffectiveDate || c.agreementEffectiveDate || (isApp ? "Immediate" : "-");
    const feedback = isRej
      ? c.declineReason || c.description || "Landlord Not Ready"
      : c.agreementStatus !== "NONE"
        ? `Doc: ${DOCUMENT_STATUS_LABELS[c.agreementStatus] || c.agreementStatus}`
        : c.description || "-";

    page.drawText(sanitizePdfText(`${c.propertyCode} - ${c.clientName}`).slice(0, 26), { x: 40, y, size: 7.8, font: fontBold, color: INK });
    page.drawText(
      sanitizePdfText(`${stageStr} (${c.caseTrack === "LEASE_RENEWAL" ? "Renewal" : "Neg."})`).slice(0, 22),
      { x: 182, y, size: 7.5, font: fontBold, color: isApp ? GREEN : isRej ? RED : AMBER }
    );
    page.drawText(
      sanitizePdfText(`P: ${fmtShortDate(c.portalAssignedAt || c.createdAt)} | D: ${fmtShortDate(c.vendorAssignedAt)}`).slice(0, 24),
      { x: 288, y, size: 7.3, font: fontRegular, color: GRAPHITE }
    );
    page.drawText(
      sanitizePdfText(`${formatINR(c.currentRent)} -> ${formatINR(rev)} (${formatINR(saveMo)}/m)`).slice(0, 24),
      { x: 400, y, size: 7.5, font: fontBold, color: INK }
    );
    const remMos = c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36;
    const leaseLeftSave = isApp
      ? c.savings?.remainingLeaseSavings ?? saveMo * remMos
      : c.savings?.projectedRemainingLeaseSavings ?? saveMo * remMos;
    page.drawText(
      sanitizePdfText(`${revFrom} | ${remMos}m: ${formatINR(leaseLeftSave)}`).slice(0, 24),
      { x: 518, y, size: 7.3, font: fontRegular, color: GRAPHITE }
    );
    page.drawText(sanitizePdfText(feedback).slice(0, 32), {
      x: 640,
      y,
      size: 7.3,
      font: fontRegular,
      color: isRej ? RED : GRAPHITE,
    });

    y -= 18;
    page.drawLine({ start: { x: 34, y: y + 6 }, end: { x: width - 34, y: y + 6 }, thickness: 0.4, color: BORDER });
  }

  // Standardized Footer Pagination on every page
  pagesList.forEach((p, idx) => {
    p.drawText(
      sanitizePdfText(`Rental Portal Enterprise ERP  |  Page ${idx + 1} of ${pagesList.length}  |  Confidential Management Report`),
      { x: 34, y: 22, size: 7.5, font: fontRegular, color: GRAPHITE }
    );
  });

  return doc.save();
}
