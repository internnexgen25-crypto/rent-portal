import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { NegotiationCase } from "@/types/portal";
import {
  buildDefaultAgreementMeta,
  formatLegalOrdinalDate,
} from "@/lib/leaseClassifier";

const INK = rgb(15 / 255, 15 / 255, 15 / 255);
const BORDER = rgb(60 / 255, 60 / 255, 60 / 255);
const MUTED = rgb(95 / 255, 95 / 255, 95 / 255);

function sanitize(text: string): string {
  return (text || "")
    .replace(/₹/g, "Rs. ")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function inrWords(num: number): string {
  const n = Math.round(Math.max(0, num));
  if (n === 0) return "Zero Only";
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number): string =>
    x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ""}`;
  const parts: string[] = [];
  const cr = Math.floor(n / 10000000);
  const lk = Math.floor((n % 10000000) / 100000);
  const th = Math.floor((n % 100000) / 1000);
  const hn = Math.floor((n % 1000) / 100);
  const rem = n % 100;
  if (cr) parts.push(`${two(cr)} Crore`);
  if (lk) parts.push(`${two(lk)} Lakh`);
  if (th) parts.push(`${two(th)} Thousand`);
  if (hn) parts.push(`${ones[hn]} Hundred`);
  if (rem) parts.push(two(rem));
  return `${parts.join(" ").trim()} Only`;
}

function numberWord(n: number): string {
  const map: Record<number, string> = {
    12: "Twelve", 24: "Twenty-Four", 36: "Thirty-Six", 48: "Forty-Eight",
    60: "Sixty", 72: "Seventy-Two", 84: "Eighty-Four", 96: "Ninety-Six",
    108: "One Hundred Eight", 120: "One Hundred Twenty",
  };
  return map[n] || String(n);
}

function wrapText(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const clean = sanitize(text);
  const out: string[] = [];
  for (const para of clean.split(/\r?\n/)) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) > maxW && line) {
        out.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

const INDEX_ITEMS: [string, string, string][] = [
  ["1", "Definitions", "1"],
  ["2", "Grant of Leave & License", "2"],
  ["3", "Consideration and Security Deposit", "3"],
  ["4", "Warranties", "4"],
  ["5", "Property Taxes", "5"],
  ["6", "Period and Renewal of Leave & License", "6"],
  ["7", "Repairs and Maintenance", "7"],
  ["8", "Usage of the Licensed Premises", "8"],
  ["9", "Force Majeure", "9"],
  ["10", "Improvements / Alterations", "10"],
  ["11", "Reasonable Restrictions", "11"],
  ["12", "Termination of Agreement", "12"],
  ["13", "Jurisdiction / Dispute Resolution", "13"],
  ["14", "The Licensor Covenants", "14"],
  ["15", "The Licensee Covenants", "15"],
  ["16", "Mutual Covenants", "16"],
  ["17", "Indemnity", "17"],
  ["18", "Limitation on Liability", "18"],
  ["19", "Complete Agreement", "19"],
  ["20", "Notice", "20"],
  ["21", "Waiver", "21"],
  ["22", "Severability", "22"],
  ["23", "Schedule I: Description of the Licensed Premises", "Schedule I"],
  ["24", "Continuity / Renewal Particulars", "Schedule I"],
  ["25", "Execution and Signatures", "—"],
];

export async function generateExactLeaveAndLicensePdf(
  c: NegotiationCase
): Promise<Uint8Array> {
  const m = buildDefaultAgreementMeta(c, { maskClientIdentity: false });

  const doc = await PDFDocument.create();
  const fontR = await doc.embedFont(StandardFonts.TimesRoman);
  const fontB = await doc.embedFont(StandardFonts.TimesRomanBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 62;
  const contentW = pageW - marginX * 2;
  const topY = pageH - 64;
  const bottomLimit = 62;

  const pages: PDFPage[] = [];
  let page = doc.addPage([pageW, pageH]);
  pages.push(page);
  let y = topY;

  const newPage = () => {
    page = doc.addPage([pageW, pageH]);
    pages.push(page);
    y = topY;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < bottomLimit) {
      newPage();
    }
  };

  const drawCentered = (
    text: string,
    yy: number,
    size: number,
    font: PDFFont,
    boxX = marginX,
    boxW = contentW
  ) => {
    const s = sanitize(text);
    const w = font.widthOfTextAtSize(s, size);
    page.drawText(s, {
      x: boxX + Math.max(0, (boxW - w) / 2),
      y: yy,
      size,
      font,
      color: INK,
    });
  };

  const drawPara = (
    text: string,
    opts: { bold?: boolean; size?: number; indent?: number; spaceAfter?: number } = {}
  ) => {
    const size = opts.size ?? 10.3;
    const font = opts.bold ? fontB : fontR;
    const indent = opts.indent ?? 0;
    const lines = wrapText(text, font, size, contentW - indent);
    const lh = size * 1.48;
    for (const line of lines) {
      ensureSpace(lh);
      if (line) {
        page.drawText(line, {
          x: marginX + indent,
          y,
          size,
          font,
          color: INK,
        });
      }
      y -= lh;
    }
    y -= opts.spaceAfter ?? 6;
  };

  const drawHeading = (text: string) => {
    ensureSpace(34);
    y -= 6;
    page.drawText(sanitize(text), {
      x: marginX,
      y,
      size: 11,
      font: fontB,
      color: INK,
    });
    y -= 17;
  };

  const drawCellBorder = (x: number, top: number, w: number, h: number) => {
    page.drawRectangle({
      x,
      y: top - h,
      width: w,
      height: h,
      borderColor: BORDER,
      borderWidth: 0.75,
    });
  };

  // Resolved Strings (auto-filled from site/client data; omit missing optional tokens instead of printing "___" blanks)
  const llNameUpper = sanitize(m.landlordName || c.landlordName || "LICENSOR").toUpperCase();
  const llNameTitle = sanitize(m.landlordName || c.landlordName || "Licensor");
  const llUid = sanitize(m.landlordAadhaar || "").trim();
  const llPan = sanitize(m.landlordPan || c.landlordPan || "").trim();
  const llAge = sanitize(m.landlordAge || "").trim();
  const llRelation = sanitize(m.landlordRelation || "").trim();
  const llAddr = sanitize(
    m.landlordAddress || [c.area, c.city, c.state, c.pincode].filter(Boolean).join(", ")
  ).trim();

  const compNameUpper = sanitize(
    m.companyName || c.clientAccount?.name || c.clientName || "DAVAINDIA HEALTH MART LIMITED"
  ).toUpperCase();
  const rawAct = sanitize(m.companyActYear || "Companies Act, 2013").trim();
  const compAct = /^\d{4}$/.test(rawAct) ? `Companies Act, ${rawAct}` : rawAct;
  const compRegAddr = sanitize(
    m.companyRegisteredAddress ||
      c.clientAccount?.registeredAddress ||
      c.clientAccount?.correspondingAddress ||
      ""
  ).trim();
  const compGstin = sanitize(m.companyGstin || c.clientAccount?.gstin || "").trim();
  const compPan = sanitize(m.companyPan || c.clientAccount?.pan || "").trim();

  const authName = sanitize(
    m.authorizedSignatoryName || c.clientAccount?.authorizedPerson || "Authorized Signatory"
  ).trim();
  const authUid = sanitize(m.authorizedSignatoryAadhaar || "").trim();
  const authPan = sanitize(m.authorizedSignatoryPan || "").trim();
  const authRel = sanitize(m.authorizedSignatoryRelation || "").trim();
  const authAddr = sanitize(m.authorizedSignatoryAddress || compRegAddr || "").trim();
  const boardDate = sanitize(
    m.boardResolutionDate ? formatLegalOrdinalDate(m.boardResolutionDate) : ""
  ).trim();

  const execDateStr = sanitize(
    m.executionDate ? formatLegalOrdinalDate(m.executionDate) : formatLegalOrdinalDate(new Date().toISOString().slice(0, 10))
  );
  const execPlaceStr = sanitize(m.executionPlace || c.city || "India");
  const effDateStr = sanitize(
    m.effectiveDate ? formatLegalOrdinalDate(m.effectiveDate) : execDateStr
  );
  const expDateStr = sanitize(
    m.expiryDate ? formatLegalOrdinalDate(m.expiryDate) : ""
  );
  const prevAgrDateStr = sanitize(
    m.previousAgreementDate
      ? formatLegalOrdinalDate(m.previousAgreementDate)
      : c.liveDate
      ? formatLegalOrdinalDate(c.liveDate)
      : ""
  );
  const prevStartStr = sanitize(
    m.previousTermStart
      ? formatLegalOrdinalDate(m.previousTermStart)
      : c.liveDate
      ? formatLegalOrdinalDate(c.liveDate)
      : ""
  );
  const prevEndStr = sanitize(
    m.previousTermEnd
      ? formatLegalOrdinalDate(m.previousTermEnd)
      : c.leaseEndDate
      ? formatLegalOrdinalDate(c.leaseEndDate)
      : ""
  );

  const totalMonths = c.agreementRenewalMonths ?? c.leaseTermMonths ?? 60;
  const totalYears = Math.max(1, Math.round(totalMonths / 12));
  const yearsLabel = `${String(totalYears).padStart(2, "0")} Years`;
  const rentSuffix = m.rentIncludesGst === false ? "+ GST" : "including GST";
  const yearlyRows = m.yearlyRents && m.yearlyRents.length > 0
    ? m.yearlyRents
    : [{
        yearIndex: 1,
        yearLabel: "1ST YEAR",
        period: `${effDateStr} to ${expDateStr}`,
        monthlyRent: m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent,
        maintenance: m.maintenancePerMonth || "-",
        escalationPct: m.escalationPercent ?? 5,
      }];
  const sdAmt = m.securityDeposit ?? c.securityDeposit ?? 0;
  const sdNoticeDays = m.sdRefundNoticeDays ?? 60;
  const termExitMonths = m.terminationNoticeMonths ?? 2;
  const premisesAddr = sanitize(
    m.premisesAddress ||
      [c.propertyAddress, c.city, c.state, c.pincode].filter(Boolean).join(", ")
  );
  const carpetArea = m.carpetAreaSqFt ?? c.carpetAreaSqFt;
  const bizPurpose = sanitize(
    m.businessPurpose ||
      "medical store for sale and distribution of pharmaceutical products, health supplements, medical devices, cosmetics"
  );
  const jurisCity = sanitize(m.jurisdictionCity || c.city || "Local Courts");

  // Helper to embed optional Base64 photograph/signature cleanly inside bordered cells
  const drawImageInBox = async (
    base64Str: string | undefined,
    boxX: number,
    boxTop: number,
    boxW: number,
    boxH: number,
    emptyLabel: string,
    subLabel?: string
  ) => {
    if (base64Str && base64Str.startsWith("data:image/")) {
      try {
        const isPng = base64Str.includes("image/png");
        const rawB64 = base64Str.split(",")[1];
        const bytes = Buffer.from(rawB64, "base64");
        const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        const padBottom = subLabel ? 16 : 6;
        const maxImgH = Math.max(18, boxH - padBottom - 8);
        const maxImgW = Math.max(24, boxW - 20);
        const scale = Math.min(maxImgW / img.width, maxImgH / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        page.drawImage(img, {
          x: boxX + (boxW - w) / 2,
          y: boxTop - 6 - h,
          width: w,
          height: h,
        });
        if (subLabel) {
          drawCentered(subLabel, boxTop - boxH + 5, 8.2, fontB, boxX, boxW);
        }
        return;
      } catch {
        // Fallback to clean framed label
      }
    }
    if (subLabel) {
      drawCentered(emptyLabel, boxTop - boxH / 2 + 2, 8.8, fontR, boxX, boxW);
      drawCentered(subLabel, boxTop - boxH + 6, 8.0, fontB, boxX, boxW);
    } else {
      drawCentered(emptyLabel, boxTop - boxH / 2 - 3, 9.2, fontR, boxX, boxW);
    }
  };

  // ==================== PAGE 1: PARTY IDENTIFICATION GRID + PHOTO/SIGN + SUMMARY BOX ====================
  const colW = contentW / 2;
  const leftX = marginX;
  const rightX = marginX + colW;

  const p1HeaderH = 52;
  drawCellBorder(leftX, y, colW, p1HeaderH);
  drawCellBorder(rightX, y, colW, p1HeaderH);
  drawCentered(llNameUpper, y - 22, 10.5, fontB, leftX, colW);
  drawCentered("LICENSOR", y - 38, 8.5, fontR, leftX, colW);
  const compHeaderLines = wrapText(compNameUpper, fontB, 10.2, colW - 16);
  drawCentered(compHeaderLines[0] || compNameUpper, y - 16, 10.2, fontB, rightX, colW);
  if (compHeaderLines[1]) {
    drawCentered(compHeaderLines[1], y - 29, 10.2, fontB, rightX, colW);
  }
  drawCentered("Through Authorized Signatory", y - 43, 9.5, fontB, rightX, colW);
  y -= p1HeaderH;

  const uidH = 22;
  drawCellBorder(leftX, y, colW, uidH);
  drawCellBorder(rightX, y, colW, uidH);
  page.drawText(llUid ? `UID No.- ${llUid}` : "UID / Aadhaar No.:", {
    x: leftX + 6,
    y: y - 14,
    size: 9.8,
    font: fontR,
    color: INK,
  });
  page.drawText(authUid ? `UID No.- ${authUid}` : "UID / Aadhaar No.:", {
    x: rightX + 6,
    y: y - 14,
    size: 9.8,
    font: fontR,
    color: INK,
  });
  y -= uidH;

  const panH = 22;
  drawCellBorder(leftX, y, colW, panH);
  drawCellBorder(rightX, y, colW, panH);
  page.drawText(llPan ? `PAN No.- ${llPan}` : "PAN No.:", {
    x: leftX + 6,
    y: y - 14,
    size: 9.8,
    font: fontR,
    color: INK,
  });
  page.drawText(
    authPan
      ? `PAN No.- ${authPan}`
      : compPan
      ? `Company PAN: ${compPan}`
      : "PAN No.:",
    { x: rightX + 6, y: y - 14, size: 9.8, font: fontR, color: INK }
  );
  y -= panH;

  const photoH = 122;
  drawCellBorder(leftX, y, colW, photoH);
  drawCellBorder(rightX, y, colW, photoH);
  await drawImageInBox(
    m.landlordPhotoBase64,
    leftX,
    y,
    colW,
    photoH,
    "[Affix Passport Size Photograph]",
    "Licensor Photograph"
  );
  await drawImageInBox(
    m.authorizedSignatoryPhotoBase64,
    rightX,
    y,
    colW,
    photoH,
    "[Affix Passport Size Photograph]",
    "Authorized Signatory Photograph"
  );
  y -= photoH;

  const p1SigH = 44;
  drawCellBorder(leftX, y, colW, p1SigH);
  drawCellBorder(rightX, y, colW, p1SigH);
  await drawImageInBox(
    m.landlordSignatureBase64,
    leftX,
    y,
    colW,
    p1SigH,
    " ",
    "Signature of Licensor"
  );
  await drawImageInBox(
    m.authorizedSignatorySignatureBase64,
    rightX,
    y,
    colW,
    p1SigH,
    " ",
    "Signature of Authorised Signatory & Seal"
  );
  y -= p1SigH + 18;

  // Summary Table
  const sumX = marginX + 10;
  const sumW = contentW - 20;
  const sCol1 = 222;
  const sCol2 = 16;
  const sCol3 = sumW - sCol1 - sCol2;

  const titleH = 22;
  drawCellBorder(sumX, y, sumW, titleH);
  const p1TableHeading =
    c.agreementType === "RENT_REDUCTION_ADDENDUM"
      ? "RENT REDUCTION ADDENDUM AGREEMENT"
      : "LEAVE & LICENSE RENEWAL AGREEMENT";
  drawCentered(p1TableHeading, y - 15, 10.5, fontB, sumX, sumW);
  y -= titleH;

  const summaryRows: [string, string][] = [
    ["TOTAL LEAVE & LICENSE RENEWAL PERIOD", yearsLabel],
    ...yearlyRows.map((yr): [string, string] => [
      `RENT PER MONTH FOR ${yr.yearLabel}`,
      `Rs. ${yr.monthlyRent.toLocaleString("en-IN")}/- ${rentSuffix}`,
    ]),
    ["SECURITY DEPOSIT", `Rs. ${sdAmt.toLocaleString("en-IN")}/-`],
    [
      m.stampDutyPercent ? `STAMP DUTY TO BE PAID @ ${m.stampDutyPercent}%` : "STAMP DUTY APPLICABLE",
      m.stampDutyPercent ? `${m.stampDutyPercent}%` : "As per State Stamp Act",
    ],
    [
      "STAMP DUTY ON SECURITY DEPOSIT",
      m.stampDutyOnDeposit || "As Applicable",
    ],
    [
      m.gstOnStampDutyPercent ? `${m.gstOnStampDutyPercent}% GST ON STAMP DUTY` : "GST ON STAMP DUTY",
      m.gstOnStampDutyPercent ? `${m.gstOnStampDutyPercent}%` : "Nil (0.00%)",
    ],
    [
      "STAMP DUTY PAID IN THE AGREEMENT",
      m.stampDutyPaidInAgreement || "As per e-Stamp",
    ],
    [
      "ACTUAL STAMP DUTY PAID IN THE DEED",
      m.actualStampDutyPaid || "As per e-Stamp Certificate",
    ],
  ];

  for (let i = 0; i < summaryRows.length; i++) {
    const [lbl, val] = summaryRows[i];
    const lblLines = wrapText(lbl, i === summaryRows.length - 1 ? fontB : fontR, 9.2, sCol1 - 10);
    const rh = Math.max(20, lblLines.length * 12 + 8);
    drawCellBorder(sumX, y, sCol1, rh);
    drawCellBorder(sumX + sCol1, y, sCol2, rh);
    drawCellBorder(sumX + sCol1 + sCol2, y, sCol3, rh);
    lblLines.forEach((ln, li) => {
      page.drawText(ln, {
        x: sumX + 6,
        y: y - 13 - li * 11,
        size: 9.2,
        font: i === summaryRows.length - 1 ? fontB : fontR,
        color: INK,
      });
    });
    drawCentered(":", y - rh / 2 - 3, 9.5, fontR, sumX + sCol1, sCol2);
    drawCentered(val, y - rh / 2 - 3, 9.5, fontR, sumX + sCol1 + sCol2, sCol3);
    y -= rh;
  }

  // ==================== PAGE 2: EXECUTION HEADER, BY AND BETWEEN, AND, INDEX TABLE ====================
  newPage();

  drawPara(
    `THIS LEAVE & LICENSE RENEWAL AGREEMENT (hereinafter referred to as the "Agreement") is made and executed on ${execDateStr} at ${execPlaceStr},`,
    { size: 10.5, spaceAfter: 10 }
  );

  ensureSpace(22);
  drawCentered("BY AND BETWEEN", y, 11, fontB);
  y -= 18;

  const llIdTokens = [
    llUid ? `Aadhar No. ${llUid}` : "",
    llPan ? `PAN No. ${llPan}` : "",
  ].filter(Boolean);
  const llDetailsParts = [
    llNameUpper,
    llIdTokens.length ? `(${llIdTokens.join(", ")})` : "",
    llAge ? `aged about ${llAge} years` : "",
    llRelation,
    llAddr ? `residing at ${llAddr}` : "",
  ].filter(Boolean);

  drawPara(
    `${llDetailsParts.join(", ")}, hereinafter referred to as the "LICENSOR" (which expression shall, unless repugnant to or inconsistent with the context, mean and include the legal heirs, legal representatives, permitted assigns and legal executors), of the ONE PART;`,
    { size: 10.3, spaceAfter: 8 }
  );

  ensureSpace(22);
  drawCentered("AND", y, 11, fontB);
  y -= 18;

  const gstPanSuffix =
    compGstin || compPan
      ? ` (${[compGstin ? `GSTIN: ${compGstin}` : "", compPan ? `PAN: ${compPan}` : ""].filter(Boolean).join(", ")})`
      : "";

  const authIdTokens = [
    authUid ? `Aadhar No. ${authUid}` : "",
    authPan ? `PAN No. ${authPan}` : "",
  ].filter(Boolean);
  const authClauseParts = [
    `represented by its Authorized Signatory ${authName}${authIdTokens.length ? ` (${authIdTokens.join(", ")})` : ""}`,
    authRel,
    authAddr ? `R/o ${authAddr}` : "",
    boardDate ? `vide Board Resolution Dated ${boardDate}` : "",
  ].filter(Boolean);

  drawPara(
    `${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix}${compRegAddr ? ` and having its Registered Office at ${compRegAddr}` : ""}, ${authClauseParts.join(", ")} (hereinafter referred to as the "LICENSEE", which expression shall unless repugnant to or inconsistent with the context shall mean and include, its affiliates, successors-in-interest and permitted assigns), of the OTHER PART;`,
    { size: 10.3, spaceAfter: 10 }
  );

  drawPara(
    `The Licensor and the Licensee are hereinafter individually referred to as a "Party" and collectively as the "Parties".`,
    { size: 10.3, spaceAfter: 12 }
  );

  // INDEX TABLE
  ensureSpace(64);
  drawCentered("INDEX", y, 12, fontB);
  y -= 16;

  const idxC1 = 62;
  const idxC2 = 302;
  const idxC3 = contentW - idxC1 - idxC2;
  const idxHeaderH = 22;

  const drawIndexHeader = () => {
    drawCellBorder(marginX, y, idxC1, idxHeaderH);
    drawCellBorder(marginX + idxC1, y, idxC2, idxHeaderH);
    drawCellBorder(marginX + idxC1 + idxC2, y, idxC3, idxHeaderH);
    drawCentered("Sr. No.", y - 14, 9.8, fontB, marginX, idxC1);
    drawCentered("Particulars", y - 14, 9.8, fontB, marginX + idxC1, idxC2);
    drawCentered("Clause No.", y - 14, 9.8, fontB, marginX + idxC1 + idxC2, idxC3);
    y -= idxHeaderH;
  };
  drawIndexHeader();

  for (const [sr, part, cl] of INDEX_ITEMS) {
    const rh = 19;
    if (y - rh < bottomLimit) {
      newPage();
      drawIndexHeader();
    }
    drawCellBorder(marginX, y, idxC1, rh);
    drawCellBorder(marginX + idxC1, y, idxC2, rh);
    drawCellBorder(marginX + idxC1 + idxC2, y, idxC3, rh);
    drawCentered(sr, y - 13, 9.5, fontR, marginX, idxC1);
    drawCentered(part, y - 13, 9.5, fontR, marginX + idxC1, idxC2);
    drawCentered(cl, y - 13, 9.5, fontR, marginX + idxC1 + idxC2, idxC3);
    y -= rh;
  }

  // ==================== RECITALS A TO G ====================
  y -= 14;
  drawHeading("RECITALS");
  const rawTitle = m.titleRecital?.trim();
  const titleRecitalText = rawTitle
    ? /^A\.\s*WHEREAS/i.test(rawTitle)
      ? rawTitle
      : `A. WHEREAS the Licensor ${rawTitle.replace(/^the Licensor\s+/i, "")}.`.replace(/\.\.+$/, ".")
    : `A. WHEREAS the Licensor has represented that the Licensor is the absolute owner of the property more particularly described in Schedule I hereto (the "Licensed Premises")${c.agreementRegNo ? ` vide registered instrument No. ${c.agreementRegNo}` : ""}.`;
  drawPara(titleRecitalText);

  drawPara(
    `B. WHEREAS, the Licensed Premises situated at ${premisesAddr}${m.premisesAreaSqYards ? `, admeasuring ${m.premisesAreaSqYards}` : ""}, is legally owned and possessed by the Licensor with full title, right, and authority to grant/renew this Leave & License.`
  );

  drawPara(
    `C. WHEREAS the Licensor represents and warrants having absolute right, competence, and statutory authority to grant and/or continue the Leave and Licence in respect of the Licensed Premises in favour of the Licensee.`
  );

  drawPara(
    `D. WHEREAS the Licensee is engaged in the business of ${bizPurpose} and is in need of suitable premises to operate ${compNameUpper} at ${premisesAddr}${m.premisesFloor ? ` (${m.premisesFloor})` : ""}${carpetArea ? ` having total carpet area measuring ${carpetArea} sq. ft.` : ""}, more particularly described in Schedule I hereto.`
  );

  drawPara(
    `E. WHEREAS, the Parties hereby acknowledge that this Agreement is executed in continuation and renewal of the Previous Leave and License arrangement${prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""}, executed between the Parties in respect of the Licensed Premises${prevStartStr && prevEndStr ? ` for a period commencing from ${prevStartStr} and ending on ${prevEndStr}` : ""} (hereinafter referred to as the "Previous Agreement").`
  );

  drawPara(
    `F. Upon commencement of this Agreement, the terms and conditions contained herein shall govern the Leave and License arrangement between the Parties for the renewed period. All rights, obligations, liabilities and dues accrued under the Previous Agreement prior to the commencement of this Agreement shall remain unaffected and shall be dealt with in accordance with the respective terms of the Previous Agreement.`
  );

  drawPara(
    `G. AND WHEREAS the Parties have agreed to the following terms and conditions, which are hereby reduced to writing.`
  );

  ensureSpace(34);
  y -= 4;
  drawPara("NOW THIS AGREEMENT OF LEAVE & LICENSE RENEWAL IS WITNESSED AS UNDER:", {
    bold: true,
    size: 10.6,
    spaceAfter: 8,
  });

  // ==================== CLAUSES 1 TO 22 ====================
  drawHeading("1. DEFINITIONS");
  drawPara(`1.1. Licensor: "Licensor" means ${llNameTitle}.`);
  drawPara(
    `1.2. Licensed Premises: "Licensed Premises" means and are deemed to include the area and premises ${premisesAddr}${m.premisesFloor ? `, ${m.premisesFloor}` : ""}, more particularly described in Schedule I hereto (hereinafter referred to as the "Licensed Premises" or "Demised Premises").`
  );
  drawPara(
    `1.3. Licensee: "Licensee" means ${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix} having its registered office/principal place of business at ${compRegAddr}.`
  );
  drawPara(
    `1.4. Authorised Persons: "Authorised Persons" means ${llNameTitle} on behalf of the Licensor and ${authName} on behalf of the Licensee.`
  );
  drawPara(
    `1.5. Leave & License Period: "Leave & License Period" means a period of ${totalMonths} (${numberWord(totalMonths)}) months commencing from ${effDateStr}.`
  );
  drawPara(
    `1.6. Effective Date: "Effective Date" means ${effDateStr}, from which the renewed Leave & License shall take effect.`
  );
  drawPara(
    `1.7. Business Purpose: "Business Purpose" means running a ${bizPurpose}, and such other products which may be conveniently combined with the existing business of the Licensee.`
  );
  drawPara(
    `1.8. Property Taxes: "Property Taxes" means all such taxes and levies which are payable by the Licensor to hold the property as owner.`
  );
  drawPara(
    `1.9. Alterations: "Alterations" means such necessary alterations as may be required to accommodate the business of the Licensee without affecting the main structure of the building.`
  );
  drawPara(
    `1.10. Force Majeure: "Force Majeure" means such events occurring by an Act of God or for such other reasons that are beyond the control of the Licensor or Licensee.`
  );

  drawHeading("2. GRANT OF LEAVE & LICENSE");
  drawPara(
    `The Licensor hereby renews/continues the Leave & License of the Licensed Premises in favour of the Licensee on the terms and conditions set forth hereinafter for a period of ${numberWord(totalMonths)} (${totalMonths}) months commencing from ${effDateStr} and expiring on ${expDateStr} (hereinafter referred to as the "Leave & License Period"), subject to the terms of this Agreement.`
  );

  drawHeading("3. CONSIDERATION AND SECURITY DEPOSIT");
  const yr1Rent = yearlyRows[0]?.monthlyRent ?? (m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent);
  drawPara(
    `3.1. In consideration of the Licensor renewing the Leave & License of the Licensed Premises in favor of the Licensee in terms of this Agreement, the Licensee shall pay the Licensor a sum of Rs. ${yr1Rent.toLocaleString("en-IN")}/- (${inrWords(yr1Rent)}) per month, ${rentSuffix} (hereinafter referred to as the "License Fee") during the first year of the Leave & License Period.`
  );
  drawPara(`3.2. The License Fee escalation shall be as follows:`);

  // Bordered Clause 3.2 Table
  const tC1 = 152;
  const tC2 = 128;
  const tC3 = 100;
  const tC4 = contentW - tC1 - tC2 - tC3;
  const drawRentTableHdr = () => {
    const hh = 22;
    ensureSpace(hh + 26);
    drawCellBorder(marginX, y, tC1, hh);
    drawCellBorder(marginX + tC1, y, tC2, hh);
    drawCellBorder(marginX + tC1 + tC2, y, tC3, hh);
    drawCellBorder(marginX + tC1 + tC2 + tC3, y, tC4, hh);
    page.drawText("Period", { x: marginX + 6, y: y - 14, size: 9.5, font: fontB, color: INK });
    page.drawText("License Fee per month", { x: marginX + tC1 + 6, y: y - 14, size: 9.5, font: fontB, color: INK });
    page.drawText("Maintenance", { x: marginX + tC1 + tC2 + 6, y: y - 14, size: 9.5, font: fontB, color: INK });
    page.drawText("Escalation", { x: marginX + tC1 + tC2 + tC3 + 6, y: y - 14, size: 9.5, font: fontB, color: INK });
    y -= hh;
  };
  drawRentTableHdr();

  const tableRowsToShow = yearlyRows.length > 1 ? yearlyRows.slice(0, yearlyRows.length - 1) : yearlyRows;
  const finalYearRow = yearlyRows.length > 1 ? yearlyRows[yearlyRows.length - 1] : null;

  for (const yr of tableRowsToShow) {
    const pLines = wrapText(yr.period, fontR, 9.2, tC1 - 12);
    const rh = Math.max(24, pLines.length * 12 + 10);
    if (y - rh < bottomLimit) {
      newPage();
      drawRentTableHdr();
    }
    drawCellBorder(marginX, y, tC1, rh);
    drawCellBorder(marginX + tC1, y, tC2, rh);
    drawCellBorder(marginX + tC1 + tC2, y, tC3, rh);
    drawCellBorder(marginX + tC1 + tC2 + tC3, y, tC4, rh);
    pLines.forEach((ln, li) => {
      page.drawText(ln, { x: marginX + 6, y: y - 13 - li * 11.5, size: 9.2, font: fontR, color: INK });
    });
    page.drawText(`Rs. ${yr.monthlyRent.toLocaleString("en-IN")}/-`, {
      x: marginX + tC1 + 6,
      y: y - 13,
      size: 9.2,
      font: fontR,
      color: INK,
    });
    page.drawText(sanitize(yr.maintenance || "-"), {
      x: marginX + tC1 + tC2 + 6,
      y: y - 13,
      size: 9.2,
      font: fontR,
      color: INK,
    });
    page.drawText(`${yr.escalationPct ?? 0}%`, {
      x: marginX + tC1 + tC2 + tC3 + 6,
      y: y - 13,
      size: 9.2,
      font: fontR,
      color: INK,
    });
    y -= rh;
  }

  if (finalYearRow) {
    const lastSentence = `It is hereby agreed between the Licensor and the Licensee that the monthly License Fee from ${finalYearRow.period} shall be Rs. ${finalYearRow.monthlyRent.toLocaleString("en-IN")}/- (Rupees ${inrWords(finalYearRow.monthlyRent)}) ${rentSuffix}. If the Parties mutually agree to continue the Leave & License beyond ${expDateStr}, the License Fee and other terms and conditions shall be as mutually agreed between the Parties.`;
    const bLines = wrapText(lastSentence, fontR, 9.3, contentW - 14);
    const bh = bLines.length * 13 + 12;
    ensureSpace(bh);
    drawCellBorder(marginX, y, contentW, bh);
    bLines.forEach((ln, li) => {
      page.drawText(ln, { x: marginX + 7, y: y - 14 - li * 13, size: 9.3, font: fontR, color: INK });
    });
    y -= bh;
  }
  y -= 10;

  drawPara(
    `3.3. The Licensee shall pay to the Licensor the License Fee for each month in advance on or before the 10th Day of every English calendar month, to the bank account of the Licensor, into the designated bank account intimated by it in writing.`
  );
  drawPara(
    `3.4. The License Fee shall be paid subject to TDS (Section 194-I of the Income Tax Act, 1961) and other statutory deductions as applicable.`
  );
  drawPara(
    `3.5. The Licensee shall pay the electricity and water consumption charges to the concerned authorities as per the separate meter(s) provided for the Demised Premises.`
  );
  drawPara(
    `3.6. In consideration of the Licensor agreeing to renew and continue the Leave & License in respect of the Licensed Premises and permitting the Licensee to continue in vacant, peaceful possession and enjoyment of the Licensed Premises, the Licensee shall continue to maintain with the Licensor an interest-free, refundable security deposit of Rs. ${sdAmt.toLocaleString("en-IN")}/- (Rupees ${inrWords(sdAmt)}) (hereinafter referred to as the "Security Deposit"), which has already been paid by the Licensee to the Licensor under the Previous Leave and License Agreement. The Licensor hereby acknowledges and confirms the receipt and continued retention of the aforesaid Security Deposit.`
  );
  drawPara(
    `3.7. The Licensor shall, on termination or expiry of the Leave & License of the Licensed Premises, refund to the Licensee the interest-free Security Deposit simultaneously against handing over peaceful, vacant and physical possession of the Licensed Premises. At the time of vacating, all dues such as pending rent, electricity and other charges payable by the Licensee shall be adjusted against the Security Deposit and the remaining balance shall be released to the Licensee.`
  );
  drawPara(
    `3.8. Subject to Clause 3.9, in the event the Licensor fails or neglects to refund the Security Deposit, the Licensee shall be entitled to interest at the rate of 15% per annum on the amount from the date of vacating the Licensed Premises.`
  );
  drawPara(
    `3.9. The notice for refund of the Security Deposit shall be issued by the Licensee at least ${sdNoticeDays} days in advance before vacating the Licensed Premises. The keys shall be handed over only after release/adjustment of the Security Deposit as aforesaid.`
  );
  drawPara(`3.10. The Licensor shall issue a Final Settlement Declaration Certificate after settlement of all dues.`);

  drawHeading("4. WARRANTIES");
  drawPara(`4.1. The Licensor is the absolute owner(s) of the Licensed Premises and is in possession thereof and well and sufficiently entitled to the Licensed Premises, and no other entity/person has any right, title or interest therein.`);
  drawPara(`4.2. The Demised Premises are free from any encumbrances, attachments, court or acquisition proceedings, or charges of any kind.`);
  drawPara(`4.3. The Licensor has not entered into any agreement or arrangement for letting out the Licensed Premises to anyone else.`);
  drawPara(`4.4. The Licensor confirms that the Licensed Premises are available for Leave & License in consonance with prevailing law.`);

  drawHeading("5. PROPERTY TAXES");
  drawPara(`5.1. It shall be the duty of the Licensor to pay the property taxes, municipal and State levies and other owner taxes so that the Licensed Premises remain unencumbered.`);
  drawPara(`5.2. In default of payment as aforesaid by the Licensor, the Licensee shall have the option to pay and adjust the same from the License Fee payable to the Licensor, carrying interest at 24% per annum till adjusted.`);

  drawHeading("6. PERIOD AND RENEWAL OF LEAVE & LICENSE");
  drawPara(`6.1. The Leave & License of the Licensed Premises shall be for a period of ${totalMonths} (${numberWord(totalMonths)}) months from the Effective Date.`);
  drawPara(`6.2. The Leave & License may be further renewed at the mutual option of the Parties on mutually agreed terms evidenced by a fresh written agreement.`);
  drawPara(`6.3. The cost of registration and stamp duty of this Agreement shall be borne equally by both Parties unless otherwise agreed.`);

  drawHeading("7. REPAIRS AND MAINTENANCE");
  drawPara(`7.1. The Licensee agrees to undertake day-to-day minor repairs. Major structural repairs (leakage/seepage/sanitary pipes/dampness) shall be rectified by the Licensor within seven (7) days of intimation at the Licensor's own cost.`);
  drawPara(`7.2. On failure by the Licensor within 7 days of written notice, the Licensee may execute such major repairs and adjust the expenditure against monthly License Fee.`);
  drawPara(`7.3. The Licensee shall intimate the cost involved in writing and recover the same from monthly License Fee till fully adjusted.`);

  drawHeading("8. USAGE OF THE LICENSED PREMISES");
  drawPara(`8.1. The Licensee is entitled to use the Demised Premises for the Business Purpose round the clock.`);
  drawPara(`8.2. The Licensee has the right to display its signage/glow sign board upon the Demised Premises and external facade as per local authority rules.`);
  drawPara(`8.3. The Licensee shall not cause any nuisance or obstruction to peaceful enjoyment of adjoining occupants.`);

  drawHeading("9. FORCE MAJEURE");
  drawPara(`9.1. If the Licensed Premises becomes unfit for use due to fire, riot, electrical short circuit, floods, or Acts of God, the Licensor shall restore the premises within thirty (30) days, during which period the Leave & License and License Fee obligations shall remain suspended; alternatively the Licensee may terminate this Agreement.`);

  drawHeading("10. IMPROVEMENTS / ALTERATIONS");
  drawPara(`10.1. The Licensee shall not make structural alterations endangering the building, and may install non-structural interiors, POP, furniture, shelves, air conditioners, fixtures and electrical wiring at its own cost.`);
  drawPara(`10.2. Maintenance of internal fitments installed by the Licensee shall remain the Licensee's responsibility.`);

  drawHeading("11. REASONABLE RESTRICTIONS");
  drawPara(`11.1. To maintain business exclusivity, the Licensor agrees not to lease/rent attached premises in the same building/property for any competing Pharmacy / Medical Store business during the subsistence of this Agreement.`);
  drawPara(`11.2. Such competing business restriction protects the goodwill and commercial investment of the Licensee.`);

  drawHeading("12. TERMINATION OF AGREEMENT");
  drawPara(`12.1. Unless renewed for a further period, this Agreement expires on ${expDateStr}.`);
  drawPara(`12.2. The Licensor may terminate on consecutive 3-month payment default after providing 15 days' written cure notice.`);
  drawPara(`12.3. The Licensee may terminate upon 15 days' prior notice for uncured Licensor default in taxes, repairs, or essential covenants.`);
  drawPara(`12.4. The Licensee shall have the right to terminate this Agreement without cause/for commercial non-viability by serving ${String(termExitMonths).padStart(2, "0")} months advance written notice.`);

  drawHeading("13. JURISDICTION / DISPUTE RESOLUTION");
  drawPara(`13.1. This Agreement has been negotiated, finalized and executed by the Parties.`);
  drawPara(`13.2. Either Party may seek urgent injunctive or equitable relief.`);
  drawPara(`13.3. Governed by the laws of India with exclusive jurisdiction vested in the competent courts at ${jurisCity}, India.`);

  drawHeading("14. THE LICENSOR COVENANTS");
  drawPara(`14.1. Upon timely payment of License Fee, the Licensee shall enjoy peaceful possession during the subsistence of this Agreement.`);
  drawPara(`14.2. The Licensor shall not let out adjoining portions of the property to any competing business without prior written consent.`);
  drawPara(`14.3. The Licensor holds clear title free from mortgages or encumbrances.`);
  drawPara(`14.4. The Demised Premises are zoned and permitted for commercial use.`);
  drawPara(`14.5. The Licensor indemnifies the Licensee against title defects, claims, or eviction.`);
  drawPara(`14.6. If premises remain damaged/sealed beyond 30 days without restoration, the Licensee may terminate on 15 days' notice.`);
  drawPara(`14.7. The Licensor unconditionally authorises the Licensee to affix brand signage at no extra charge.`);
  drawPara(`14.8. The Licensee may return the Demised Premises on an "as is where is" basis upon vacation.`);
  drawPara(`14.9. Under no circumstances shall the Licensee be liable for brokerage payable by the Licensor.`);

  drawHeading("15. THE LICENSEE COVENANTS");
  drawPara(`15.1. The Licensee undertakes to pay the License Fee and utility charges in accordance with this Agreement.`);
  drawPara(`15.2. The Licensee shall operate the premises prudently in compliance with Applicable Laws.`);

  drawHeading("16. MUTUAL COVENANTS");
  drawPara(`16.1. Unlimited 24×7×365 business access throughout the Leave & License Period.`);
  drawPara(`16.2. Upon expiry/termination, the Licensee shall remove its furniture, fixtures and stock and hand over vacant possession subject to normal wear and tear.`);

  drawHeading("17. INDEMNITY");
  drawPara(`17.1. The Licensor shall indemnify and hold harmless the Licensee against claims, losses or damages arising from: (a) breach of warranties or fraud by Licensor; (b) breach of Licensor obligations; (c) statutory non-compliance by Licensor; (d) wilful neglect; (e) structural injury/damage caused by Licensor acts or omissions.`);
  drawPara(`17.2. The Licensee shall indemnify the Licensor against claims arising from wilful misconduct, negligence, or breach of Licensee covenants.`);

  drawHeading("18. LIMITATION ON LIABILITY");
  drawPara(`The Licensee is an independent business entity; stock, goodwill, and trademarks of the Licensee shall never be subject to attachment for claims against the Licensor.`);

  drawHeading("19. COMPLETE AGREEMENT");
  drawPara(`19.1. This Agreement constitutes the complete renewal agreement between the Parties, superseding prior oral/written negotiations without prejudice to rights accrued under the Previous Agreement.`);

  drawHeading("20. NOTICE");
  drawPara(`20.1. Notices sent by registered post acknowledgment due / email at the addresses specified hereinabove shall be deemed delivered within seven (7) days of dispatch.`);

  drawHeading("21. WAIVER");
  drawPara(`21.1. No waiver of any breach shall be construed as a continuing waiver of any other right or provision.`);

  drawHeading("22. SEVERABILITY");
  drawPara(`22.1. Invalidity or unenforceability of any provision shall not affect the remaining enforceable terms hereof.`);

  if (c.agreementSpecialClauses?.trim()) {
    drawHeading("23. SPECIAL MUTUAL COVENANTS");
    drawPara(c.agreementSpecialClauses.trim());
  }

  // ==================== SCHEDULE I & CONTINUITY PARTICULARS ====================
  drawHeading("SCHEDULE I - DESCRIPTION OF THE LICENSED PREMISES");
  drawPara(
    `All that piece and parcel of the commercial premises being ${premisesAddr}${carpetArea ? ` admeasuring ${carpetArea} square feet Carpet` : ""}${m.premisesFloor ? ` on the ${m.premisesFloor}` : ""}${m.propertyBoundaries ? `, bounded as follows: ${m.propertyBoundaries}` : ""}.`
  );

  drawHeading("CONTINUITY / RENEWAL PARTICULARS");
  if (prevAgrDateStr) {
    drawPara(`Original Agreement dated: ${prevAgrDateStr}`);
  }
  if (prevStartStr && prevEndStr) {
    drawPara(`Previous Leave & License period: ${prevStartStr} to ${prevEndStr}`);
  }
  drawPara(
    `Existing Security Deposit carried forward: Rs. ${sdAmt.toLocaleString("en-IN")}/- (${inrWords(sdAmt)})`
  );

  // ==================== FINAL EXECUTION, PHOTOGRAPH & SIGNATURE GRID ====================
  ensureSpace(190);
  y -= 6;
  drawPara(
    "IN WITNESS WHEREOF, THE PARTIES HERETO HAVE EXECUTED THIS AGREEMENT ON THE DATE AND PLACE WRITTEN ABOVE:",
    { bold: true, size: 9.8, spaceAfter: 10 }
  );

  const execColW = contentW / 2;
  const execLeftX = marginX;
  const execRightX = marginX + execColW;

  const execHdrH = 44;
  drawCellBorder(execLeftX, y, execColW, execHdrH);
  drawCellBorder(execRightX, y, execColW, execHdrH);
  drawCentered("FOR LICENSOR (LANDLORD)", y - 14, 9.5, fontB, execLeftX, execColW);
  drawCentered(llNameUpper, y - 28, 9.2, fontB, execLeftX, execColW);
  drawCentered("FOR LICENSEE (COMPANY)", y - 14, 9.5, fontB, execRightX, execColW);
  drawCentered(compNameUpper.slice(0, 36), y - 27, 8.6, fontB, execRightX, execColW);
  drawCentered(
    authName ? `Through: ${authName}` : "Through Authorized Signatory",
    y - 38,
    8.2,
    fontR,
    execRightX,
    execColW
  );
  y -= execHdrH;

  const execPhotoW = 92;
  const execSigW = execColW - execPhotoW;
  const execBoxH = 98;

  // Left Party: Photo + Signature Boxes
  drawCellBorder(execLeftX, y, execPhotoW, execBoxH);
  drawCellBorder(execLeftX + execPhotoW, y, execSigW, execBoxH);
  await drawImageInBox(
    m.landlordPhotoBase64,
    execLeftX,
    y,
    execPhotoW,
    execBoxH,
    "[Photograph]",
    "Passport Photo"
  );
  await drawImageInBox(
    m.landlordSignatureBase64,
    execLeftX + execPhotoW,
    y,
    execSigW,
    execBoxH,
    " ",
    "Signature of Licensor"
  );

  // Right Party: Photo + Signature & Seal Boxes
  drawCellBorder(execRightX, y, execPhotoW, execBoxH);
  drawCellBorder(execRightX + execPhotoW, y, execSigW, execBoxH);
  await drawImageInBox(
    m.authorizedSignatoryPhotoBase64,
    execRightX,
    y,
    execPhotoW,
    execBoxH,
    "[Photograph]",
    "Passport Photo"
  );
  await drawImageInBox(
    m.authorizedSignatorySignatureBase64,
    execRightX + execPhotoW,
    y,
    execSigW,
    execBoxH,
    " ",
    "Authorised Signatory & Seal"
  );
  y -= execBoxH + 14;

  // Witnesses Grid
  ensureSpace(96);
  const wColW = contentW / 2;
  const wHdrH = 20;
  drawCellBorder(marginX, y, wColW, wHdrH);
  drawCellBorder(marginX + wColW, y, wColW, wHdrH);
  drawCentered("WITNESS 1", y - 13, 9.2, fontB, marginX, wColW);
  drawCentered("WITNESS 2", y - 13, 9.2, fontB, marginX + wColW, wColW);
  y -= wHdrH;

  const wBodyH = 68;
  drawCellBorder(marginX, y, wColW, wBodyH);
  drawCellBorder(marginX + wColW, y, wColW, wBodyH);
  page.drawText(`Name: ${sanitize(m.witness1Name || "")}`, {
    x: marginX + 6,
    y: y - 14,
    size: 9,
    font: fontR,
    color: INK,
  });
  if (m.witness1Parentage) {
    page.drawText(`S/o / D/o: ${sanitize(m.witness1Parentage)}`, {
      x: marginX + 6,
      y: y - 26,
      size: 8.5,
      font: fontR,
      color: INK,
    });
  }
  page.drawText(`Address: ${sanitize((m.witness1Address || "").slice(0, 38))}`, {
    x: marginX + 6,
    y: y - (m.witness1Parentage ? 38 : 28),
    size: 8.5,
    font: fontR,
    color: INK,
  });
  page.drawText("Signature:", {
    x: marginX + 6,
    y: y - wBodyH + 8,
    size: 8.8,
    font: fontB,
    color: INK,
  });

  page.drawText(`Name: ${sanitize(m.witness2Name || "")}`, {
    x: marginX + wColW + 6,
    y: y - 14,
    size: 9,
    font: fontR,
    color: INK,
  });
  if (m.witness2Parentage) {
    page.drawText(`S/o / D/o: ${sanitize(m.witness2Parentage)}`, {
      x: marginX + wColW + 6,
      y: y - 26,
      size: 8.5,
      font: fontR,
      color: INK,
    });
  }
  page.drawText(`Address: ${sanitize((m.witness2Address || "").slice(0, 38))}`, {
    x: marginX + wColW + 6,
    y: y - (m.witness2Parentage ? 38 : 28),
    size: 8.5,
    font: fontR,
    color: INK,
  });
  page.drawText("Signature:", {
    x: marginX + wColW + 6,
    y: y - wBodyH + 8,
    size: 8.8,
    font: fontB,
    color: INK,
  });
  y -= wBodyH;

  // Draw clean centered Page X footer on every page matching uploaded template
  pages.forEach((p, idx) => {
    const lbl = `Page ${idx + 1}`;
    const lw = fontR.widthOfTextAtSize(lbl, 10);
    p.drawText(lbl, {
      x: (pageW - lw) / 2,
      y: 30,
      size: 10,
      font: fontR,
      color: INK,
    });
  });

  return doc.save();
}
