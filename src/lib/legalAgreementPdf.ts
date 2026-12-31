import { PDFDocument, PDFPage, PDFFont, StandardFonts, rgb } from "pdf-lib";
import { CoLandlordEntry, NegotiationCase } from "@/types/portal";
import {
  buildDefaultAgreementMeta,
  calculateAutoStampDuty,
  formatLegalOrdinalDate,
} from "./leaseClassifier";

const INK = rgb(0.06, 0.06, 0.07);
const BORDER = rgb(0.2, 0.2, 0.22);
const SOFT_BG = rgb(0.965, 0.965, 0.975);

function sanitize(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, "x")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapText(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of String(text).split(/\r?\n/)) {
    const clean = sanitize(para);
    if (!clean) {
      out.push("");
      continue;
    }
    const words = clean.split(" ");
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxW) {
        line = test;
      } else {
        if (line) out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function numberWord(n: number): string {
  const map: Record<number, string> = {
    1: "One",
    2: "Two",
    3: "Three",
    4: "Four",
    5: "Five",
    6: "Six",
    11: "Eleven",
    12: "Twelve",
    24: "Twenty-Four",
    36: "Thirty-Six",
    48: "Forty-Eight",
    60: "Sixty",
    72: "Seventy-Two",
    84: "Eighty-Four",
    96: "Ninety-Six",
    108: "One Hundred Eight",
    120: "One Hundred Twenty",
  };
  return map[n] || String(n);
}

function inrWords(num: number): string {
  const n = Math.round(num);
  if (!n || n <= 0) return "Zero Only";
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];
  const twoDigits = (x: number): string =>
    x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`;
  const threeDigits = (x: number): string =>
    x >= 100
      ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? " " + twoDigits(x % 100) : ""}`
      : twoDigits(x);

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rem = n % 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));
  return `${parts.join(" ")} Only`.replace(/\s+/g, " ").trim();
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
  ["25", "Execution and Signatures", "-"],
];

/**
 * Generates the exact 16-page Times Roman Leave & License Renewal Agreement PDF
 * matching the client's corporate legal standard verbatim while auto-filling
 * site, party, address, GST, photo/signature, and commercial variables.
 */
export async function generateExactLeaveAndLicensePdf(
  c: NegotiationCase
): Promise<Uint8Array> {
  const m = buildDefaultAgreementMeta(c, { maskClientIdentity: false });

  const doc = await PDFDocument.create();
  const fontR = await doc.embedFont(StandardFonts.TimesRoman);
  const fontB = await doc.embedFont(StandardFonts.TimesRomanBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 72;
  const contentW = pageW - marginX * 2;
  const topY = pageH - 72;
  const bottomLimit = 72;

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

  const drawJustifiedLine = (
    line: string,
    yy: number,
    size: number,
    font: PDFFont,
    boxX: number,
    boxW: number,
    isLastLine: boolean
  ) => {
    const clean = sanitize(line);
    if (!clean) return;
    const words = clean.split(" ").filter(Boolean);
    if (isLastLine || words.length <= 1) {
      page.drawText(clean, { x: boxX, y: yy, size, font, color: INK });
      return;
    }
    const wordsW = words.reduce((sum, w) => sum + font.widthOfTextAtSize(w, size), 0);
    const spaceW = font.widthOfTextAtSize(" ", size);
    const gap = (boxW - wordsW) / (words.length - 1);
    if (gap > spaceW * 5 || gap < spaceW * 0.5) {
      page.drawText(clean, { x: boxX, y: yy, size, font, color: INK });
      return;
    }
    let cx = boxX;
    for (const w of words) {
      page.drawText(w, { x: cx, y: yy, size, font, color: INK });
      cx += font.widthOfTextAtSize(w, size) + gap;
    }
  };

  const drawPara = (
    text: string,
    opts: { bold?: boolean; size?: number; indent?: number; spaceAfter?: number } = {}
  ) => {
    const size = opts.size ?? 12;
    const font = opts.bold ? fontB : fontR;
    const indent = opts.indent ?? 0;
    const boxW = contentW - indent;
    const boxX = marginX + indent;
    const lines = wrapText(text, font, size, boxW);
    const lh = size * 1.66;
    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lh);
      const line = lines[i];
      if (line) {
        const isLast = i === lines.length - 1 || lines[i + 1] === "";
        drawJustifiedLine(line, y, size, font, boxX, boxW, isLast);
      }
      y -= lh;
    }
    y -= opts.spaceAfter ?? 10;
  };

  const drawBoldUnderlinePrefixPara = (
    prefix: string,
    body: string,
    opts: { size?: number; spaceAfter?: number } = {}
  ) => {
    const size = opts.size ?? 12;
    const lh = size * 1.66;
    const cleanPrefix = sanitize(prefix);
    const cleanBody = sanitize(body);
    const prefixW = fontB.widthOfTextAtSize(cleanPrefix, size);
    const gapAfterPrefix = 5;
    const availFirstW = Math.max(80, contentW - prefixW - gapAfterPrefix);

    // Greedily fit body words onto first line alongside bold-underlined heading
    const bodyWords = cleanBody.split(/\s+/).filter(Boolean);
    const firstLineWords: string[] = [];
    let restIdx = 0;
    for (let i = 0; i < bodyWords.length; i++) {
      const candidate = [...firstLineWords, bodyWords[i]].join(" ");
      if (fontR.widthOfTextAtSize(candidate, size) <= availFirstW) {
        firstLineWords.push(bodyWords[i]);
        restIdx = i + 1;
      } else {
        break;
      }
    }
    const restText = bodyWords.slice(restIdx).join(" ");
    const restLines = restText ? wrapText(restText, fontR, size, contentW) : [];

    ensureSpace(lh * (1 + restLines.length));
    page.drawText(cleanPrefix, { x: marginX, y, size, font: fontB, color: INK });
    page.drawLine({
      start: { x: marginX, y: y - 2 },
      end: { x: marginX + prefixW, y: y - 2 },
      thickness: 0.75,
      color: INK,
    });
    if (firstLineWords.length > 0) {
      drawJustifiedLine(
        firstLineWords.join(" "),
        y,
        size,
        fontR,
        marginX + prefixW + gapAfterPrefix,
        availFirstW,
        restLines.length === 0
      );
    }
    y -= lh;
    for (let i = 0; i < restLines.length; i++) {
      ensureSpace(lh);
      const ln = restLines[i];
      if (ln) {
        drawJustifiedLine(ln, y, size, fontR, marginX, contentW, i === restLines.length - 1);
      }
      y -= lh;
    }
    y -= opts.spaceAfter ?? 10;
  };

  const drawHeading = (text: string) => {
    ensureSpace(48);
    y -= 10;
    page.drawText(sanitize(text), {
      x: marginX,
      y,
      size: 12.2,
      font: fontB,
      color: INK,
    });
    y -= 21;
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

  // Normalized Licensor(s) list (1 or multiple co-owners with sharing %)
  const llList: CoLandlordEntry[] =
    m.landlords && m.landlords.length > 0
      ? m.landlords.map((ll, idx) => ({
          ...ll,
          name: sanitize(ll.name || (idx === 0 ? c.landlordName : "") || `Co-Licensor ${idx + 1}`),
          sharePercent: typeof ll.sharePercent === "number" ? ll.sharePercent : Number((100 / m.landlords!.length).toFixed(2)),
          aadhaar: sanitize(ll.aadhaar || "").trim(),
          pan: sanitize(ll.pan || (idx === 0 ? c.landlordPan : "") || "").trim(),
          gstin: sanitize(ll.gstin || (idx === 0 ? c.landlordGstin : "") || "").trim(),
          age: sanitize(ll.age || "").trim(),
          relation: sanitize(ll.relation || "").trim(),
          address: sanitize(ll.address || (idx === 0 ? [c.area, c.city, c.state, c.pincode].filter(Boolean).join(", ") : "")).trim(),
        }))
      : [
          {
            name: sanitize(m.landlordName || c.landlordName || "LICENSOR"),
            sharePercent: 100,
            aadhaar: sanitize(m.landlordAadhaar || "").trim(),
            pan: sanitize(m.landlordPan || c.landlordPan || "").trim(),
            gstin: sanitize(m.landlordGstin || c.landlordGstin || "").trim(),
            age: sanitize(m.landlordAge || "").trim(),
            relation: sanitize(m.landlordRelation || "").trim(),
            address: sanitize(
              m.landlordAddress || [c.area, c.city, c.state, c.pincode].filter(Boolean).join(", ")
            ).trim(),
            photoBase64: m.landlordPhotoBase64 || "",
            signatureBase64: m.landlordSignatureBase64 || "",
          },
        ];

  const isMultiLL = llList.length > 1;
  const primaryLL = llList[0];
  const llNameUpper = llList
    .map((l) => sanitize(l.name).toUpperCase())
    .filter(Boolean)
    .join(" & ");
  const llNameTitle = llList
    .map((l) => sanitize(l.name))
    .filter(Boolean)
    .join(" & ");
  const llUid = primaryLL.aadhaar || "";
  const llPan = primaryLL.pan || "";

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
    m.executionDate?.trim()
      ? formatLegalOrdinalDate(m.executionDate)
      : "____________________________"
  );
  const execPlaceStr = sanitize(m.executionPlace || c.city || "India");
  const effDateStr = sanitize(
    m.effectiveDate
      ? formatLegalOrdinalDate(m.effectiveDate)
      : formatLegalOrdinalDate(new Date().toISOString().slice(0, 10))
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
  const rentInclusiveClause =
    m.rentIncludesGst === false ? "plus applicable GST" : "inclusive of GST";
  const yearlyRows =
    m.yearlyRents && m.yearlyRents.length > 0
      ? m.yearlyRents
      : [
          {
            yearIndex: 1,
            yearLabel: "1ST YEAR",
            period: `${effDateStr} to ${expDateStr}`,
            monthlyRent: m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent,
            maintenance: m.maintenancePerMonth || "-",
            escalationPct: m.escalationPercent ?? 5,
          },
        ];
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
  const drawPartyCard = async (opts: {
    x: number;
    topY: number;
    w: number;
    title: string;
    subtitle: string;
    uid?: string;
    pan?: string;
    fallbackPan?: string;
    photo?: string;
    signature?: string;
    photoLabel: string;
    sigLabel: string;
    compact?: boolean;
  }): Promise<number> => {
    const hdrH = opts.compact ? 48 : 54;
    const uidH = 21;
    const panH = 21;
    const photoH = opts.compact ? 94 : 118;
    const sigH = opts.compact ? 48 : 56;
    let cy = opts.topY;

    drawCellBorder(opts.x, cy, opts.w, hdrH);
    const titleLines = wrapText(opts.title, fontB, opts.compact ? 8.8 : 10.2, opts.w - 10);
    drawCentered(titleLines[0] || opts.title, cy - 16, opts.compact ? 8.8 : 10.2, fontB, opts.x, opts.w);
    if (titleLines[1]) {
      drawCentered(titleLines[1], cy - 28, opts.compact ? 8.5 : 9.8, fontB, opts.x, opts.w);
    }
    drawCentered(opts.subtitle, cy - hdrH + 9, opts.compact ? 7.8 : 8.8, fontB, opts.x, opts.w);
    cy -= hdrH;

    drawCellBorder(opts.x, cy, opts.w, uidH);
    drawCentered(
      opts.uid ? `UID: ${opts.uid}` : "UID / Aadhaar: ________________",
      cy - 14,
      opts.compact ? 8.1 : 9.2,
      fontR,
      opts.x,
      opts.w
    );
    cy -= uidH;

    drawCellBorder(opts.x, cy, opts.w, panH);
    drawCentered(
      opts.pan
        ? `PAN: ${opts.pan}`
        : opts.fallbackPan
        ? `Co. PAN: ${opts.fallbackPan}`
        : "PAN No.: ________________",
      cy - 14,
      opts.compact ? 8.1 : 9.2,
      fontR,
      opts.x,
      opts.w
    );
    cy -= panH;

    drawCellBorder(opts.x, cy, opts.w, photoH);
    await drawImageInBox(
      opts.photo,
      opts.x,
      cy,
      opts.w,
      photoH,
      opts.compact ? "[Photograph]" : "[Affix Passport Size Photograph]",
      opts.photoLabel
    );
    cy -= photoH;

    drawCellBorder(opts.x, cy, opts.w, sigH);
    await drawImageInBox(
      opts.signature,
      opts.x,
      cy,
      opts.w,
      sigH,
      " ",
      opts.sigLabel
    );
    cy -= sigH;
    return opts.topY - cy;
  };

  if (llList.length === 1) {
    const colW = contentW / 2;
    const hL = await drawPartyCard({
      x: marginX,
      topY: y,
      w: colW,
      title: sanitize(primaryLL.name).toUpperCase(),
      subtitle: "LICENSOR",
      uid: llUid,
      pan: llPan,
      photo: primaryLL.photoBase64,
      signature: primaryLL.signatureBase64,
      photoLabel: "Licensor Photograph",
      sigLabel: "Signature of Licensor",
    });
    await drawPartyCard({
      x: marginX + colW,
      topY: y,
      w: colW,
      title: compNameUpper,
      subtitle: "Through Authorized Signatory",
      uid: authUid,
      pan: authPan,
      fallbackPan: compPan,
      photo: m.authorizedSignatoryPhotoBase64,
      signature: m.authorizedSignatorySignatureBase64,
      photoLabel: "Authorized Signatory Photograph",
      sigLabel: "Signature of Authorised Signatory & Seal",
    });
    y -= hL + 18;
  } else if (llList.length === 2) {
    // 3 crisp equal columns on Page 1 (Licensor 1 | Licensor 2 | Licensee)
    const colW3 = contentW / 3;
    let maxH = 0;
    for (let i = 0; i < 2; i++) {
      const ll = llList[i];
      const h = await drawPartyCard({
        x: marginX + i * colW3,
        topY: y,
        w: colW3,
        title: sanitize(ll.name).toUpperCase(),
        subtitle: `LICENSOR ${i + 1} (${ll.sharePercent}% Share)`,
        uid: ll.aadhaar,
        pan: ll.pan,
        photo: ll.photoBase64,
        signature: ll.signatureBase64,
        photoLabel: `Licensor ${i + 1} Photo`,
        sigLabel: `Sign (Licensor ${i + 1})`,
        compact: true,
      });
      maxH = Math.max(maxH, h);
    }
    const hComp = await drawPartyCard({
      x: marginX + 2 * colW3,
      topY: y,
      w: colW3,
      title: compNameUpper,
      subtitle: "LICENSEE (Auth. Signatory)",
      uid: authUid,
      pan: authPan,
      fallbackPan: compPan,
      photo: m.authorizedSignatoryPhotoBase64,
      signature: m.authorizedSignatorySignatureBase64,
      photoLabel: "Signatory Photo",
      sigLabel: "Authorised Sign & Seal",
      compact: true,
    });
    maxH = Math.max(maxH, hComp);
    y -= maxH + 16;
  } else {
    // 3+ Joint Landlords: render 2 cards per row cleanly, followed by Licensee
    const colW2 = contentW / 2;
    const allCards = [
      ...llList.map((ll, i) => ({
        title: sanitize(ll.name).toUpperCase(),
        subtitle: `LICENSOR ${i + 1} (${ll.sharePercent}% Share)`,
        uid: ll.aadhaar,
        pan: ll.pan,
        fallbackPan: "",
        photo: ll.photoBase64,
        signature: ll.signatureBase64,
        photoLabel: `Licensor ${i + 1} Photo`,
        sigLabel: `Signature of Licensor ${i + 1}`,
      })),
      {
        title: compNameUpper,
        subtitle: "LICENSEE (Through Authorized Signatory)",
        uid: authUid,
        pan: authPan,
        fallbackPan: compPan,
        photo: m.authorizedSignatoryPhotoBase64,
        signature: m.authorizedSignatorySignatureBase64,
        photoLabel: "Signatory Photo",
        sigLabel: "Authorised Signatory & Seal",
      },
    ];
    for (let i = 0; i < allCards.length; i += 2) {
      ensureSpace(240);
      const rowSlice = allCards.slice(i, i + 2);
      const cardW = rowSlice.length === 1 ? contentW : colW2;
      let rowH = 0;
      for (let j = 0; j < rowSlice.length; j++) {
        const card = rowSlice[j];
        const h = await drawPartyCard({
          x: marginX + j * colW2,
          topY: y,
          w: cardW,
          ...card,
          compact: true,
        });
        rowH = Math.max(rowH, h);
      }
      y -= rowH + 10;
    }
    y -= 6;
  }

  // Summary Table
  const sumX = marginX + 6;
  const sumW = contentW - 12;
  const sCol1 = 205;
  const sCol2 = 16;
  const sCol3 = sumW - sCol1 - sCol2;

  const titleH = 23;
  ensureSpace(180);
  drawCellBorder(sumX, y, sumW, titleH);
  const p1TableHeading =
    c.agreementType === "RENT_REDUCTION_ADDENDUM"
      ? "RENT REDUCTION ADDENDUM AGREEMENT"
      : "LEAVE & LICENSE RENEWAL AGREEMENT";
  drawCentered(p1TableHeading, y - 16, 10.5, fontB, sumX, sumW);
  y -= titleH;

  const yr1Base =
    yearlyRows[0]?.monthlyRent ?? (m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent);

  const stampPctNum = Number.parseFloat(String(m.stampDutyPercent || "1.50"));
  const autoStampFallback = calculateAutoStampDuty(
    yearlyRows,
    Number.isFinite(stampPctNum) && stampPctNum >= 0 ? stampPctNum : 1.5
  );
  const stampAmountDisplay =
    sanitize(m.stampDutyPaidInAgreement || m.actualStampDutyPaid || "").trim() ||
    `Rs. ${autoStampFallback.roundedStampDuty.toLocaleString("en-IN")}/-`;
  const stampCostSharingText =
    sanitize(
      m.stampDutyCostSharing ||
        "Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee)."
    ).trim();

  const summaryRows: [string, string][] = [
    ["TOTAL LEAVE & LICENSE RENEWAL PERIOD", yearsLabel],
    ...(isMultiLL
      ? ([["NUMBER OF JOINT LICENSORS", `${String(llList.length).padStart(2, "0")} Co-Owners`]] as [string, string][])
      : []),
    ...yearlyRows.map((yr): [string, string] => [
      `RENT PER MONTH FOR ${yr.yearLabel}`,
      `Rs. ${yr.monthlyRent.toLocaleString("en-IN")}/- ${rentSuffix}`,
    ]),
    ...(isMultiLL
      ? llList.map((ll, i): [string, string] => [
          `YR-1 SHARE (${(ll.name || `LL ${i + 1}`).toUpperCase().slice(0, 20)} - ${ll.sharePercent}%)`,
          `Rs. ${Math.round((yr1Base * ll.sharePercent) / 100).toLocaleString("en-IN")}/- (${ll.sharePercent}%)`,
        ])
      : []),
    [
      "SECURITY DEPOSIT",
      prevAgrDateStr
        ? `As per Principal Agreement dated ${prevAgrDateStr}`
        : "As per Principal Agreement",
    ],
    [
      m.stampDutyPercent
        ? `STAMP DUTY TO BE PAID @ ${m.stampDutyPercent}%`
        : "STAMP DUTY TO BE PAID @ 1.50%",
      stampAmountDisplay,
    ],
    [
      "STAMP DUTY ON SECURITY DEPOSIT",
      m.stampDutyOnDeposit || "As Applicable",
    ],
    [
      m.gstOnStampDutyPercent
        ? `${m.gstOnStampDutyPercent}% GST ON STAMP DUTY`
        : "GST ON STAMP DUTY",
      m.gstOnStampDutyPercent ? `${m.gstOnStampDutyPercent}%` : "Nil (0.00%)",
    ],
    [
      "STAMP DUTY PAID IN THE AGREEMENT",
      stampAmountDisplay,
    ],
    [
      "ACTUAL STAMP DUTY PAID IN THE DEED",
      sanitize(m.actualStampDutyPaid || "").trim() || stampAmountDisplay,
    ],
  ];

  for (let i = 0; i < summaryRows.length; i++) {
    const [lbl, val] = summaryRows[i];
    const lblLines = wrapText(
      lbl,
      i === summaryRows.length - 1 ? fontB : fontR,
      9.2,
      sCol1 - 10
    );
    const valLines = wrapText(val, fontR, 9.1, sCol3 - 12);
    const lineCount = Math.max(lblLines.length, valLines.length);
    const rh = Math.max(20, lineCount * 11.5 + 8);
    if (y - rh < bottomLimit) {
      newPage();
    }
    drawCellBorder(sumX, y, sCol1, rh);
    drawCellBorder(sumX + sCol1, y, sCol2, rh);
    drawCellBorder(sumX + sCol1 + sCol2, y, sCol3, rh);
    const lblStartY = y - (rh - lblLines.length * 11) / 2 - 8.5;
    lblLines.forEach((ln, li) => {
      drawCentered(
        ln,
        lblStartY - li * 11,
        9.2,
        i === summaryRows.length - 1 ? fontB : fontR,
        sumX,
        sCol1
      );
    });
    drawCentered(":", y - rh / 2 - 3, 9.5, fontR, sumX + sCol1, sCol2);
    const valStartY = y - (rh - valLines.length * 11) / 2 - 8.5;
    valLines.forEach((ln, vi) => {
      drawCentered(
        ln,
        valStartY - vi * 11,
        9.1,
        fontR,
        sumX + sCol1 + sCol2,
        sCol3
      );
    });
    y -= rh;
  }

  // ==================== PAGE 2: CUSTOM UPLOADED/EDITED DRAFT OR FULL 16-PAGE BODY ====================
  newPage();

  const useCustomDraft = Boolean(m.useCustomDraftBody && c.agreementBody?.trim());
  if (useCustomDraft && c.agreementBody) {
    const customParas = c.agreementBody
      .split(/\r?\n\s*\r?\n|\r?\n/)
      .map((p) => sanitize(p).trim())
      .filter(Boolean);
    for (const para of customParas) {
      const isHeadingLine =
        para.length <= 95 &&
        (/^\d+\.\s+[A-Z0-9\s,&/()-]+$/.test(para) ||
          /^(RECITALS|SCHEDULE\s+[IVX0-9]+|ANNEXURE|BY AND BETWEEN|AND|WITNESSETH|NOW THIS)/i.test(
            para
          ) ||
          (para === para.toUpperCase() && /[A-Z]{3,}/.test(para)));
      if (isHeadingLine) {
        drawHeading(para);
      } else {
        drawPara(para);
      }
    }
  } else {

  drawPara(
    `THIS LEAVE & LICENSE RENEWAL AGREEMENT (hereinafter referred to as the "Agreement") is made and executed on ${execDateStr} at ${execPlaceStr},`,
    { size: 11.4, spaceAfter: 12 }
  );

  ensureSpace(24);
  drawCentered("BY AND BETWEEN", y, 11.8, fontB);
  y -= 20;

  if (!isMultiLL) {
    const llDetailsParts = [
      sanitize(primaryLL.name).toUpperCase(),
      `(Aadhar No. ${llUid || "________________"}, PAN No. ${llPan || "________________"})`,
      `aged about ${primaryLL.age || "____"} years`,
      primaryLL.relation || "S/o / D/o / W/o ________________",
      `residing at ${primaryLL.address || "________________________________________"}`,
    ];

    drawPara(
      `${llDetailsParts.join(", ")}, hereinafter referred to as the "LICENSOR" (which expression shall, unless repugnant to or inconsistent with the context, mean and include the legal heirs, legal representatives, permitted assigns and legal executors), of the ONE PART;`,
      { size: 11.3, spaceAfter: 10 }
    );
  } else {
    llList.forEach((ll, idx) => {
      const parts = [
        `(${idx + 1}) ${sanitize(ll.name).toUpperCase()} (holding ${ll.sharePercent}% undivided rent/ownership share)`,
        `(Aadhar No. ${ll.aadhaar || "________________"}, PAN No. ${ll.pan || "________________"})`,
        `aged about ${ll.age || "____"} years`,
        ll.relation || "S/o / D/o / W/o ________________",
        `residing at ${ll.address || "________________________________________"}`,
      ];
      drawPara(`${parts.join(", ")}${idx < llList.length - 1 ? ";" : ","}`, {
        size: 11.2,
        spaceAfter: 6,
      });
    });
    drawPara(
      `hereinafter jointly and severally referred to as the "LICENSOR" / "LICENSORS" (which expression shall, unless repugnant to or inconsistent with the context, mean and include each of their respective legal heirs, legal representatives, permitted assigns and legal executors), of the ONE PART;`,
      { size: 11.3, spaceAfter: 10 }
    );
  }

  ensureSpace(24);
  drawCentered("AND", y, 11.8, fontB);
  y -= 20;

  const gstPanSuffix =
    compGstin || compPan
      ? ` (${[
          compGstin ? `GSTIN: ${compGstin}` : "",
          compPan ? `PAN: ${compPan}` : "",
        ]
          .filter(Boolean)
          .join(", ")})`
      : "";

  const authClauseParts = [
    `represented by its Authorized Signatory ${authName} (Aadhar No. ${
      authUid || "________________"
    }, PAN No. ${authPan || "________________"})`,
    authRel,
    `R/o ${authAddr || "____________________________________"}`,
    boardDate ? `vide Board Resolution Dated ${boardDate}` : "",
  ].filter(Boolean);

  drawPara(
    `${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix}${
      compRegAddr ? ` and having its Registered Office at ${compRegAddr}` : ""
    }, ${authClauseParts.join(
      ", "
    )} (hereinafter referred to as the "LICENSEE", which expression shall unless repugnant to or inconsistent with the context shall mean and include, its affiliates, successors-in-interest and permitted assigns), of the OTHER PART;`,
    { size: 11.3, spaceAfter: 11 }
  );

  drawPara(
    `The Licensor and the Licensee are hereinafter individually referred to as a "Party" and collectively as the "Parties".`,
    { size: 11.3, spaceAfter: 14 }
  );

  // INDEX TABLE
  ensureSpace(72);
  drawCentered("INDEX", y, 12.2, fontB);
  y -= 18;

  const idxC1 = 58;
  const idxC2 = 296;
  const idxC3 = contentW - idxC1 - idxC2;
  const idxHeaderH = 24;

  const drawIndexHeader = () => {
    drawCellBorder(marginX, y, idxC1, idxHeaderH);
    drawCellBorder(marginX + idxC1, y, idxC2, idxHeaderH);
    drawCellBorder(marginX + idxC1 + idxC2, y, idxC3, idxHeaderH);
    drawCentered("Sr. No.", y - 16, 10.2, fontB, marginX, idxC1);
    drawCentered("Particulars", y - 16, 10.2, fontB, marginX + idxC1, idxC2);
    drawCentered("Clause No.", y - 16, 10.2, fontB, marginX + idxC1 + idxC2, idxC3);
    y -= idxHeaderH;
  };
  drawIndexHeader();

  for (const [sr, part, cl] of INDEX_ITEMS) {
    const rh = 24;
    if (y - rh < bottomLimit) {
      newPage();
      drawIndexHeader();
    }
    drawCellBorder(marginX, y, idxC1, rh);
    drawCellBorder(marginX + idxC1, y, idxC2, rh);
    drawCellBorder(marginX + idxC1 + idxC2, y, idxC3, rh);
    drawCentered(sr, y - 16, 10.5, fontR, marginX, idxC1);
    drawCentered(part, y - 16, 10.5, fontR, marginX + idxC1, idxC2);
    drawCentered(cl, y - 16, 10.5, fontR, marginX + idxC1 + idxC2, idxC3);
    y -= rh;
  }

  // ==================== RECITALS A TO G ====================
  y -= 14;
  drawHeading("RECITALS");
  const rawTitle = m.titleRecital?.trim();
  const titleRecitalText = rawTitle
    ? /^A\.\s*WHEREAS/i.test(rawTitle)
      ? rawTitle
      : `A. WHEREAS the Licensor ${rawTitle.replace(/^the Licensor\s+/i, "")}.`.replace(
          /\.\.+$/,
          "."
        )
    : `A. WHEREAS the Licensor has represented that the Licensor is the absolute owner of the property more particularly described in Schedule I hereto (the "Licensed Premises")${
        c.agreementRegNo ? ` vide registered instrument No. ${c.agreementRegNo}` : ""
      }.`;
  drawPara(titleRecitalText);

  drawPara(
    `B. WHEREAS, the Licensed Premises situated at ${premisesAddr}${
      m.premisesAreaSqYards ? `, admeasuring ${m.premisesAreaSqYards}` : ""
    }, is legally owned and possessed by the Licensor with full title, right, and authority to grant/renew this Leave & License.`
  );

  drawPara(
    `C. WHEREAS the Licensor represents and warrants that the Licensor is legally entitled and competent to grant and/or continue the Leave and Licence in respect of the Licensed Premises in favour of the Licensee without any let, hindrance, or adverse claim from any third party.`
  );

  drawPara(
    `D. WHEREAS the Licensee is engaged in the business of ${bizPurpose} and is in need of suitable premises to operate its commercial store under ${compNameUpper} at ${premisesAddr}${
      m.premisesFloor ? ` (${m.premisesFloor})` : ""
    }${
      carpetArea ? ` having total carpet area measuring ${carpetArea} sq. ft.` : ""
    }, more particularly described in Schedule I hereto.`
  );

  const renewedPeriodPhrase = expDateStr
    ? `for a fresh renewed tenure of ${totalMonths} (${numberWord(
        totalMonths
      )}) months commencing from ${effDateStr} and ending on ${expDateStr}`
    : `for a fresh renewed tenure of ${totalMonths} (${numberWord(
        totalMonths
      )}) months commencing from ${effDateStr}`;

  drawPara(
    `E. WHEREAS, the Parties hereby acknowledge that this Agreement is executed in continuation and renewal of the Leave and License Agreement${
      prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
    }, executed between the Parties in respect of the Licensed Premises${
      prevStartStr && prevEndStr
        ? ` for the earlier period commencing from ${prevStartStr} and ending on ${prevEndStr}`
        : ""
    } (hereinafter referred to as the "Previous Agreement"), and the Parties have now mutually agreed to renew and continue the Leave & License ${renewedPeriodPhrase} (hereinafter referred to as the "Renewed Tenure").`
  );

  drawPara(
    `F. Upon commencement of this Agreement from ${effDateStr}${
      expDateStr ? ` up to ${expDateStr}` : ""
    }, the terms and conditions contained herein shall govern the Leave and License arrangement between the Parties for the Renewed Tenure of ${totalMonths} (${numberWord(
      totalMonths
    )}) months. All rights, obligations, liabilities and dues accrued under the Previous Agreement prior to the commencement of this Agreement shall remain unaffected and shall be dealt with in accordance with the respective terms of the Previous Agreement.`
  );

  drawPara(
    `G. AND WHEREAS the Parties have agreed to the following terms and conditions, which are hereby reduced to writing.`
  );

  ensureSpace(36);
  y -= 4;
  drawPara("NOW THIS AGREEMENT OF LEAVE & LICENSE RENEWAL IS WITNESSED AS UNDER:", {
    bold: true,
    size: 11.4,
    spaceAfter: 10,
  });

  // ==================== FULL VERBATIM CLAUSES 1 TO 22 ====================
  drawHeading("1. DEFINITIONS");
  if (!isMultiLL) {
    drawPara(`1.1. Licensor: "Licensor" means ${llNameTitle}.`);
  } else {
    drawPara(
      `1.1. Licensor(s): "Licensor" / "Licensors" means jointly and severally ${llList
        .map((l) => `${sanitize(l.name)} (${l.sharePercent}% share)`)
        .join(", ")}.`
    );
  }
  drawPara(
    `1.2. Licensed Premises: "Licensed Premises" means and are deemed to include the area and premises ${premisesAddr}${
      m.premisesFloor ? `, ${m.premisesFloor}` : ""
    }, more particularly described in Schedule I hereto (hereinafter referred to as the "Licensed Premises" or "Demised Premises").`
  );
  drawPara(
    `1.3. Licensee: "Licensee" means ${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix}${
      compRegAddr
        ? ` having its registered office/principal place of business at ${compRegAddr}`
        : ""
    }.`
  );
  drawPara(
    `1.4. Authorised Persons: "Authorised Persons" means ${llNameTitle} on behalf of the Licensor and ${authName} on behalf of the Licensee.`
  );
  drawPara(
    `1.5. Leave & License Period: "Leave & License Period" means the renewed period of ${totalMonths} (${numberWord(
      totalMonths
    )}) months commencing from ${effDateStr}${
      expDateStr ? ` and ending on ${expDateStr}` : ""
    }.`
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
    `The Licensor hereby renews/continues the Leave & License of the Licensed Premises in favour of the Licensee on the terms and conditions set forth hereinafter for a period of ${numberWord(
      totalMonths
    )} (${totalMonths}) months commencing from ${effDateStr}${
      expDateStr ? ` and expiring on ${expDateStr}` : ""
    } (hereinafter referred to as the "Leave & License Period"), subject to the terms of this Agreement.`
  );

  drawHeading("3. CONSIDERATION AND SECURITY DEPOSIT");
  const yr1Rent =
    yearlyRows[0]?.monthlyRent ?? (m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent);
  drawPara(
    `3.1. In consideration of the Licensor renewing the Leave & License of the Licensed Premises in favor of the Licensee in terms of this Agreement, the Licensee shall pay the Licensor a sum of Rs. ${yr1Rent.toLocaleString(
      "en-IN"
    )}/- (${inrWords(yr1Rent)}) per month, ${rentInclusiveClause} (hereinafter referred to as the "License Fee") during the first year of the Leave & License Period.`
  );
  drawPara(`3.2. The License Fee escalation shall be as follows:`);

  // Bordered Clause 3.2 Escalation Table (shows Years 1..4 in bordered table + Final Year highlight paragraph matching Page 6)
  const tC1 = 148;
  const tC2 = 122;
  const tC3 = 96;
  const tC4 = contentW - tC1 - tC2 - tC3;
  const drawRentTableHdr = () => {
    const hh = 24;
    drawCellBorder(marginX, y, tC1, hh);
    drawCellBorder(marginX + tC1, y, tC2, hh);
    drawCellBorder(marginX + tC1 + tC2, y, tC3, hh);
    drawCellBorder(marginX + tC1 + tC2 + tC3, y, tC4, hh);
    drawCentered("Period", y - 16, 9.8, fontB, marginX, tC1);
    drawCentered("License Fee per month", y - 16, 9.8, fontB, marginX + tC1, tC2);
    drawCentered("Maintenance", y - 16, 9.8, fontB, marginX + tC1 + tC2, tC3);
    drawCentered("Escalation", y - 16, 9.8, fontB, marginX + tC1 + tC2 + tC3, tC4);
    y -= hh;
  };

  ensureSpace(78);
  drawRentTableHdr();

  const tableRows = yearlyRows;
  for (let rowIdx = 0; rowIdx < tableRows.length; rowIdx++) {
    const row = tableRows[rowIdx];
    const isLastEscBlank = tableRows.length > 1 && rowIdx === tableRows.length - 1;
    const periodLines = wrapText(row.period, fontR, 9.5, tC1 - 12);
    const rh = Math.max(24, periodLines.length * 13 + 10);
    if (y - rh < bottomLimit) {
      newPage();
      drawRentTableHdr();
    }
    drawCellBorder(marginX, y, tC1, rh);
    drawCellBorder(marginX + tC1, y, tC2, rh);
    drawCellBorder(marginX + tC1 + tC2, y, tC3, rh);
    drawCellBorder(marginX + tC1 + tC2 + tC3, y, tC4, rh);
    const pStartY = y - (rh - periodLines.length * 12.5) / 2 - 9;
    periodLines.forEach((ln, idx) => {
      drawCentered(ln, pStartY - idx * 12.5, 9.5, fontR, marginX, tC1);
    });
    drawCentered(
      `Rs. ${row.monthlyRent.toLocaleString("en-IN")}/-`,
      y - rh / 2 - 3,
      9.5,
      fontR,
      marginX + tC1,
      tC2
    );
    drawCentered(
      sanitize(row.maintenance || "-"),
      y - rh / 2 - 3,
      9.5,
      fontR,
      marginX + tC1 + tC2,
      tC3
    );
    drawCentered(
      isLastEscBlank ? "" : `${row.escalationPct}%`,
      y - rh / 2 - 3,
      9.5,
      fontR,
      marginX + tC1 + tC2 + tC3,
      tC4
    );
    y -= rh;
  }

  y -= 8;
  if (yearlyRows.length > 1) {
    const lastNote = `If the Parties mutually agree to continue the Leave & License beyond ${
      expDateStr || "expiry"
    }, the License Fee and other terms and conditions shall be as mutually agreed between the Parties.`;
    const noteLines = wrapText(lastNote, fontR, 10.2, contentW - 16);
    const boxH = noteLines.length * 14.5 + 14;
    ensureSpace(boxH + 6);
    page.drawRectangle({
      x: marginX,
      y: y - boxH,
      width: contentW,
      height: boxH,
      color: SOFT_BG,
      borderColor: BORDER,
      borderWidth: 0.6,
    });
    noteLines.forEach((ln, idx) => {
      drawJustifiedLine(
        ln,
        y - 15 - idx * 14.5,
        10.2,
        fontR,
        marginX + 8,
        contentW - 16,
        idx === noteLines.length - 1
      );
    });
    y -= boxH + 10;
  }

  drawPara(
    `3.3. The Licensee shall pay to the Licensor the License Fee for each month in advance on or before the 10th Day of every English calendar month, to the bank account of the Licensor, into the designated bank account(s) of the Licensor(s) intimated in writing.${
      isMultiLL
        ? " Where multiple Co-Licensors hold joint ownership, monthly License Fee and applicable TDS under Section 194-I shall be remitted strictly in proportion to their sharing percentages below:"
        : ""
    }`
  );
  if (isMultiLL) {
    const sC1 = 175;
    const sC2 = 95;
    const sC3 = 68;
    const sC4 = contentW - sC1 - sC2 - sC3;
    ensureSpace(26 + llList.length * 22);
    const hdrH = 22;
    drawCellBorder(marginX, y, sC1, hdrH);
    drawCellBorder(marginX + sC1, y, sC2, hdrH);
    drawCellBorder(marginX + sC1 + sC2, y, sC3, hdrH);
    drawCellBorder(marginX + sC1 + sC2 + sC3, y, sC4, hdrH);
    drawCentered("Co-Licensor Name", y - 15, 9.2, fontB, marginX, sC1);
    drawCentered("PAN Number", y - 15, 9.2, fontB, marginX + sC1, sC2);
    drawCentered("Share %", y - 15, 9.2, fontB, marginX + sC1 + sC2, sC3);
    drawCentered("Yr-1 Monthly Fee", y - 15, 9.2, fontB, marginX + sC1 + sC2 + sC3, sC4);
    y -= hdrH;
    for (const ll of llList) {
      const rh = 21;
      if (y - rh < bottomLimit) newPage();
      const shareAmt = Math.round((yr1Rent * ll.sharePercent) / 100);
      drawCellBorder(marginX, y, sC1, rh);
      drawCellBorder(marginX + sC1, y, sC2, rh);
      drawCellBorder(marginX + sC1 + sC2, y, sC3, rh);
      drawCellBorder(marginX + sC1 + sC2 + sC3, y, sC4, rh);
      drawCentered(sanitize(ll.name).slice(0, 28), y - 14, 9.2, fontR, marginX, sC1);
      drawCentered(ll.pan || "As per KYC", y - 14, 9.2, fontR, marginX + sC1, sC2);
      drawCentered(`${ll.sharePercent}%`, y - 14, 9.2, fontR, marginX + sC1 + sC2, sC3);
      drawCentered(`Rs. ${shareAmt.toLocaleString("en-IN")}/-`, y - 14, 9.2, fontB, marginX + sC1 + sC2 + sC3, sC4);
      y -= rh;
    }
    y -= 10;
  }
  drawPara(
    `3.4. The License Fee shall be paid subject to TDS (Section 194-I of the Income Tax Act, 1961) and other statutory deductions as applicable.`
  );
  drawPara(
    `3.5. The Licensee shall pay the electricity and water consumption charges to the concerned authorities as per the separate meter(s) provided for the Demised Premises.`
  );
  drawPara(
    `3.6. In consideration of the Licensor agreeing to renew and continue the Leave & License in respect of the Licensed Premises and permitting the Licensee to continue in vacant, peaceful possession and enjoyment of the Licensed Premises, the Licensee shall continue to maintain with the Licensor the interest-free, refundable security deposit (hereinafter referred to as the "Security Deposit") as per the Principal Agreement${
      prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
    }, which has already been paid by the Licensee to the Licensor. The Licensor hereby acknowledges and confirms the receipt and continued retention of the aforesaid Security Deposit.`
  );
  drawPara(
    `3.7. The Licensor shall, on termination or expiry of the Leave & License of the Licensed Premises, refund to the Licensee the interest-free Security Deposit simultaneously against handing over peaceful, vacant and physical possession of the Licensed Premises. At the time of vacating the Licensed Premises, all dues such as pending rent, if any, electricity and other charges payable by the Licensee shall be informed to the Licensor and such dues shall be paid directly or, with the consent of the Licensee, adjusted against the Security Deposit. The remaining balance shall be released to the Licensee.`
  );
  drawPara(
    `3.8. Subject to the terms of Clause 3.9, in the event the Licensor fails or neglects to refund the Security Deposit, the Licensee shall be entitled to interest at the rate of 15% per annum on the amount from the date of vacating the Licensed Premises.`
  );
  drawPara(
    `3.9. The notice for refund of the Security Deposit shall be issued by the Licensee at least ${sdNoticeDays} (${numberWord(
      sdNoticeDays
    )}) days in advance before vacating the Licensed Premises. The keys of the Licensed Premises shall be given to the Licensor in token of handing over possession only after release of the Security Deposit or adjustment as aforesaid.`
  );
  drawPara(
    `3.10. The Licensor shall issue a Final Settlement Declaration Certificate after settlement of all dues.`
  );

  drawHeading("4. WARRANTIES");
  drawPara(
    `4.1. The Licensor is the absolute owner(s) of the Licensed Premises and is in possession thereof and otherwise well and sufficiently entitled to the Licensed Premises, and no other entity/person has any right, title or interest or share therein.`
  );
  drawPara(
    `4.2. The Demised Premises are free from any encumbrances, attachments, court or acquisition proceedings, or charges of any kind. No adverse claim has been made against the Licensor in respect of the Licensed Premises or any part thereof.`
  );
  drawPara(
    `4.3. The Licensor has not entered into any agreement or arrangement for letting out the Licensed Premises to anyone else.`
  );
  drawPara(
    `4.4. The Licensor confirms that the Licensed Premises are available for Leave & License, which shall be in consonance with the prevailing law, and that the Leave & License is not prohibited under any Act, order of the Court, etc.`
  );

  drawHeading("5. PROPERTY TAXES");
  drawPara(
    `5.1. It shall be the duty of the Licensor to pay the property taxes, municipal and State levies and other taxes as may be applicable as per the law enforced so that the Licensed Premises given on Leave & License are not encumbered. In case of applicability of additional taxes, charges, levies, cess tax, etc., on the Licensed Premises concerning ownership of the Licensed Premises, the same shall be paid by the Licensor.`
  );
  drawPara(
    `5.2. In default of payment as aforesaid by the Licensor, the Licensee shall have the option to pay it and adjust the same from the current License Fee payable to the Licensor, and in such a situation the Licensor shall not raise any objection. Any additional amount, over and above monthly License Fee, shall carry interest at 24% per annum till such amount is adjusted against the monthly License Fee payable by the Licensee.`
  );
  drawBoldUnderlinePrefixPara(
    "5.3. Stamp Duty, Registration Costs:",
    stampCostSharingText
  );

  drawHeading("6. PERIOD AND RENEWAL OF LEAVE & LICENSE");
  drawPara(
    `6.1. Subject to the terms and conditions set out hereunder and in consideration of the License Fee (as defined hereunder), the Leave & License of the Licensed Premises shall be for a renewed period of ${totalMonths} (${numberWord(
      totalMonths
    )}) months from the Effective Date, commencing from ${effDateStr}${
      expDateStr ? ` and ending on ${expDateStr}` : ""
    }.`
  );
  drawPara(
    `6.2. The Leave & License can be further renewed at the option of the Licensee/Licensor, for such periods, for which the terms and conditions shall be mutually agreed upon by both Parties. The renewal of the Leave & License shall be evidenced by a fresh Leave & License Agreement to be executed between the Parties.`
  );
  drawPara(
    `6.3. Stamp Duty & Registration Expenses: ${stampCostSharingText}`
  );

  drawHeading("7. REPAIRS AND MAINTENANCE");
  drawPara(
    `7.1. The Licensee agrees to undertake all day-to-day minor repairs within the Demised Premises. In case of any major repairs such as leakage/seepage or bursting of sanitary pipes or dampness to the structure, the Licensor shall repair the same within a period of seven (7) days from the date of intimation by the Licensee, at the Licensor's own cost.`
  );
  drawPara(
    `7.2. The Licensee shall intimate the Licensor in writing of all major repairs as mentioned in this Agreement, to be carried out by the Licensor. In the event of failure of the Licensor to undertake the said repairs within seven (7) days from the date of intimation thereof by the Licensee, the Licensee shall undertake the repairs at its own cost and expense after giving notice to the Licensor and shall adjust the amount spent on such repairs from the License Fee(s) payable to the Licensor.`
  );
  drawPara(
    `7.3. In the event of the Licensor's failure to set right the required repairs and maintenance within seven days of the written notice, the Licensee shall be entitled to set right the faults with an intimation of the cost involved to the Licensor and shall be entitled to recover the expenses from the License Fee payable till it is adjusted.`
  );

  drawHeading("8. USAGE OF THE LICENSED PREMISES");
  drawPara(
    `8.1. The Licensee is entitled to use the Demised Premises for the Business Purpose as defined under this Agreement round the clock.`
  );
  drawPara(
    `8.2. The Licensee has the right to display its signage/glow sign board in respect of the trade or profession in or upon the Demised Premises and/or the external facade of the Licensed Premises as per the rules of the concerned authority.`
  );
  drawPara(
    `8.3. The Licensee shall not cause any disturbance, hindrance, obstruction, nuisance, or in any way affect the peaceful possession and enjoyment of the occupants in respect of other portions of the Licensed Premises and neighbors.`
  );

  drawHeading("9. FORCE MAJEURE");
  drawPara(
    `9.1. In the event the Licensed Premises or any portion thereof becomes unfit for use and occupation or uninhabitable or unusable by the Licensee due to destruction on account of any reasons whatsoever including fire, riot, electrical short circuit, civil commotion, floods or Acts of God or other like causes, the Leave & License may be terminated at the option of the Licensee. If the Licensee desires to continue the Leave & License, the Licensee shall immediately inform the Licensor by notice in writing that the Licensed Premises has become unfit for its occupation and use and call upon the Licensor to attend to its restoration. The Licensor, upon receipt of such notice, shall restore the Licensed Premises to its original position within thirty (30) days. The Leave & License between the Parties shall remain suspended during the period in which the Licensed Premises has become unfit for the Licensee's use till the same is restored, and the Licensee shall not be required to pay any License Fee to the Licensor during such suspension.`
  );

  drawHeading("10. IMPROVEMENTS / ALTERATIONS");
  drawPara(
    `10.1. The Licensee shall not make any structural alterations or additions to the Licensed Premises which will endanger the building and the structural fitments. The Licensee shall inform the Licensor of any alteration that is required in the Licensed Premises which does not affect the structure of the building. All necessary internal modifications, POP structure, furniture, shelves, etc., essentially needed for running the typical nature of business and other interior changes including installing air conditioners, fixtures, fittings, cable, electric wiring, etc., will be carried out by the Licensee at its own cost.`
  );
  drawPara(
    `10.2. Any changes that have been introduced by the Licensee as stated above will be out of the scope of repair and maintenance by the Licensor and it shall be the duty of the Licensee to upkeep and maintain the same.`
  );

  drawHeading("11. REASONABLE RESTRICTIONS");
  drawPara(
    `11.1. In view of the investment by the Licensee in the Licensed Premises for running its business, to maintain exclusivity the Licensor has agreed that the Licensor will not lease/rent the attached premises for the same business to any other person/entity that will have an impact of creating competition.`
  );
  drawPara(
    `11.2. It is agreed that during the term of this Agreement, the Licensor will not lease/rent out any remaining property of the Licensor in the said premises to any other person/company for running a Pharmacy Business which will be deemed to be a competing business and taking undue advantage of the goodwill and reputation of the Licensee till the expiry/termination of this Agreement.`
  );
  drawPara(
    `11.3. It is agreed that the above restriction is reasonable in nature for the sake of healthy business and to protect the interest as to goodwill and reputation of the Licensee.`
  );

  drawHeading("12. TERMINATION OF AGREEMENT");
  drawPara(
    `12.1. Unless renewed for a further period, this Agreement will come to an end on the expiry of ${
      expDateStr || "the Leave & License Period"
    } from the Effective Date.`
  );
  drawPara(
    `12.2. The Agreement may be terminated by the Licensor if the Licensee has defaulted in payment of monthly License Fee for a consecutive period of 3 months. Before termination, the Licensor shall give notice of termination providing 15 days' time to make good the default and failing which, the Agreement will be deemed to have been terminated by the Licensor at the end of such notice period.`
  );
  drawPara(
    `12.3. The Licensee may terminate this Agreement by giving notice of 15 days prior, showing the grounds on which the termination is sought, inter alia, for failure to pay taxes, levies, cess, etc., to the Government departments/authorities by the Licensor, to carry out necessary repair and maintenance in terms of this Agreement or failure to comply with any essential terms of this Agreement. The termination will not be in effect till the expiry of such notice period after the notice is issued requiring the Licensor to make good the default. Till such default is remedied/cured, the Leave & License will be in suspension till such repair or default is cured and after the notice period, no rent shall be payable till the defect is cured or default is nullified.`
  );
  drawPara(
    `12.4. The Licensee will have the right to terminate the Agreement if for any reason the business is not viable, provided advance notice of ${String(
      termExitMonths
    ).padStart(2, "0")} months is given to the Licensor for vacating the Licensed Premises.`
  );

  drawHeading("13. JURISDICTION / DISPUTE RESOLUTION");
  drawPara(
    `13.1. It is agreed that the Agreement has been negotiated, finalized and executed by the Parties.`
  );
  drawPara(
    `13.2. Notwithstanding anything to the contrary in this Agreement, either Party may at any time seek injunctive or interlocutory relief (including any interim injunction, permanent injunction, restraining order, or other equitable relief) in order to protect any urgent interest of such Party.`
  );
  drawPara(
    `13.3. This Agreement shall be governed and construed in accordance with the laws of India, and any disputes therein shall fall within the exclusive jurisdiction of the courts in ${jurisCity}, India.`
  );

  drawHeading("14. THE LICENSOR COVENANTS");
  drawPara(
    `14.1. The Licensor hereby covenants that the Licensee paying the License Fee herein hereby reserved regularly and observing the terms and conditions of this Agreement scrupulously shall be entitled to the peaceful possession and enjoyment of the Demised Premises during the subsistence of these presents.`
  );
  drawPara(
    `14.2. The Licensor also hereby covenants that the Licensor will not let out any other portion of the Licensed Premises/building to any competing business without written consent from the Licensee. The Licensor shall not do, omit or suffer to be done anything whereby the Licensor's rights, as well as the rights of the Licensee to enjoy the Demised Premises, are avoided, forfeited, extinguished or prejudicially affected.`
  );
  drawPara(
    `14.3. The Licensor has good and valid power, right and authority to grant the Leave & License hereby created in favour of the Licensee and the Demised Premises are free and clear of any mortgages, encumbrances, liens or charges.`
  );
  drawPara(
    `14.4. Under the municipal zoning/user rules, the Demised Premises are capable of being used for commercial purposes and the Licensor has obtained all consents, permissions and approvals necessary in law or otherwise for such purpose.`
  );
  drawPara(
    `14.5. The Licensor does hereby indemnify and agree to keep the Licensee indemnified, saved, defended and harmless from and against all and any costs, expenses, charges, outgoings, damages and risks at all times arising out of any suit, eviction, action, claim or demand whatsoever in relation to the title of the Demised Premises and all covenants, representations and warranties made by the Licensor in this Agreement.`
  );
  drawPara(
    `14.6. In the event the Licensed Premises are not brought back to their original condition by the Licensor and/or de-sealed by the concerned authorities within thirty (30) days from the date of such damage/destruction/sealing, then the Licensee shall, notwithstanding anything, at its sole option, be entitled to terminate the Leave & License with prior notice of fifteen (15) days to the Licensor.`
  );
  drawPara(
    `14.7. The Licensor hereby irrevocably and unconditionally authorises the Licensee to affix/display its name boards, signage, advertisement material, banners, etc. of appropriate size as deemed fit by the Licensee in the Licensed Premises/building at no additional cost.`
  );
  drawPara(
    `14.8. The Licensor shall have no objection to and the Licensee shall be entitled to return the Demised Premises to the Licensor in the condition in which it is at the time of vacation of the Demised Premises i.e., the Demised Premises may, at the option of the Licensee, be returned in an "as is where is" condition.`
  );
  drawPara(
    `14.9. The Licensor agrees and confirms that, under no circumstances, shall the Licensee be responsible for any brokerage charges paid by the Licensor to the broker in connection with the Licensed Premises.`
  );

  drawHeading("15. THE LICENSEE COVENANTS");
  drawPara(
    `15.1. The Licensee agrees and undertakes to pay to the Licensor the License Fee, and electricity and water charges, as agreed herein to the Licensor under this Agreement in accordance with the terms hereof.`
  );
  drawPara(
    `15.2. The Licensee agrees that it shall use the Licensed Premises in an ordinary prudent manner and only for purposes of operating its business as mentioned in this Agreement, in compliance with the Applicable Laws.`
  );
  drawPara(`15.3. The Licensee undertakes that it will comply with the terms of this Agreement.`);

  drawHeading("16. MUTUAL COVENANTS");
  drawPara(`The Licensor and the Licensee specifically agree on the following:`);
  drawPara(
    `16.1. The Licensee shall have unlimited access to the Demised Premises - 24 hours a day, 7 days a week and 365 days a year, for the conduct of its business till the expiry of the Leave & License Period.`
  );
  drawPara(
    `16.2. The Licensor and the Licensee agree that on the expiry of the Leave & License and at the time of vacating the Licensed Premises, the Licensee will be entitled to remove and take away all its furniture, fixtures, fittings, etc., as may have been installed or brought in the Licensed Premises by the Licensee from time to time. It is hereby clarified that the Licensee shall hand over/return the peaceful, vacant and physical possession of the Licensed Premises along with the fitments to the Licensor in reasonably the same condition as on the Effective Date, but subject to reasonable wear and tear.`
  );

  drawHeading("17. INDEMNITY");
  drawPara(
    `17.1. The Licensor shall indemnify, defend and hold the Licensee harmless from and against all actions, liabilities, claims, legal proceedings instituted by a third party or the Licensor, losses, expenses including attorney expenses incurred by the Licensee arising due to or in relation to the following:`
  );
  drawPara(
    `(a) Breach of the representations and warranties provided by the Licensor or fraud committed by the Licensor.`,
    { indent: 16, spaceAfter: 5 }
  );
  drawPara(
    `(b) Breach of the obligations of the Licensor mentioned herein.`,
    { indent: 16, spaceAfter: 5 }
  );
  drawPara(
    `(c) Breach or non-compliance of applicable laws and regulations by the Licensor.`,
    { indent: 16, spaceAfter: 5 }
  );
  drawPara(`(d) Wilful neglect or misconduct by the Licensor.`, { indent: 16, spaceAfter: 5 });
  drawPara(
    `(e) Any accident, injury or damage to any person or property of the Licensee, occurring in or about the Scheduled Property including the Licensed Premises, which is a result of the Licensor's acts or omissions in the Scheduled Property or breach of obligations in this Agreement.`,
    { indent: 16, spaceAfter: 8 }
  );
  drawPara(
    `17.2. The Licensee shall indemnify and hold harmless the Licensor from and against any and all liabilities, judgments, demands, causes of action, claims, losses, damages, costs and expenses, including reasonable attorneys' fees and costs, arising out of (i) any wilful misconduct or negligence of the Licensee, its officers, contractors, licensees, agents, servants or employees in the Licensed Premises, or (ii) any breach or default of any of the covenants and other obligations of the Licensee under this Agreement.`
  );

  drawHeading("18. LIMITATION ON LIABILITY");
  drawPara(
    `That the Licensee is an independent business entity that has taken the Licensed Premises on Leave & License for the purpose of the business defined in this Agreement. The Licensee is not the agent or principal of the Licensor or vice versa. No property like the stock of goods, goodwill and reputation, name/trademark of the Licensee shall be subjected to any attachment for whatsoever reason either in the course of any proceeding arising against the Licensed Premises or in the name of the Licensor.`
  );

  drawHeading("19. COMPLETE AGREEMENT");
  drawPara(
    `19.1. The Parties acknowledge that this Agreement is the complete Agreement and supersedes prior agreements and representations between the Parties, whether written or oral, to the extent of the subject matter of this renewal. Any such prior arrangements are cancelled/superseded on the date of execution of this Agreement, without prejudice to any rights which have already accrued to either of the Parties.`
  );

  drawHeading("20. NOTICE");
  drawPara(
    `20.1. Any notice required to be given hereunder shall be deemed to have been given if sent by registered post acknowledgment due at the addresses mentioned above and shall be deemed to have been received by the other Party on the expiry of seven (7) days from the date on which it was delivered at the post office.`
  );

  drawHeading("21. WAIVER");
  drawPara(
    `21.1. No waiver or acquiescence of any breach or any continuing or subsequent breach of any provision of this Agreement shall be construed as a waiver of any right under or arising out of this Agreement or acquiescence to or recognition of any right and/or any position other than that expressly stipulated in the Agreement.`
  );

  drawHeading("22. SEVERABILITY");
  drawPara(
    `22.1. It is intended that each section of this Agreement shall be viewed as separate and divisible and in the event that any section shall be held to be invalid or unenforceable, the remaining sections shall continue to be in full force and effect.`
  );

  if (c.agreementSpecialClauses?.trim()) {
    drawHeading("23. SPECIAL MUTUAL COVENANTS");
    drawPara(c.agreementSpecialClauses.trim());
  }

  // ==================== SCHEDULE I & CONTINUITY PARTICULARS ====================
  drawHeading("SCHEDULE I - DESCRIPTION OF THE LICENSED PREMISES");
  drawPara(
    `All that piece and parcel of the commercial premises being ${premisesAddr}${
      carpetArea ? ` admeasuring ${carpetArea} square feet Carpet` : ""
    }${m.premisesFloor ? ` on the ${m.premisesFloor}` : ""}${
      m.premisesAreaSqYards ? `, built upon property admeasuring ${m.premisesAreaSqYards}` : ""
    }${
      m.propertyBoundaries ? `, and bounded as follows: ${m.propertyBoundaries}` : ""
    }.`
  );

  drawHeading("CONTINUITY / RENEWAL PARTICULARS");
  drawPara(
    `Principal Agreement dated: ${
      prevAgrDateStr || "As per Principal Agreement on record"
    }`
  );
  if (prevStartStr && prevEndStr) {
    drawPara(`Previous Leave & License period: ${prevStartStr} to ${prevEndStr}`);
  }
  drawPara(
    `Renewed Leave & License Tenure: ${totalMonths} (${numberWord(
      totalMonths
    )}) Months — commencing from ${effDateStr}${
      expDateStr ? ` and ending on ${expDateStr}` : ""
    }`
  );
  drawPara(
    `Security Deposit Note: As per Principal Agreement${
      prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
    } (carried forward, interest-free & refundable).`
  );
  if (c.agreementSecurityDepositNote?.trim()) {
    drawPara(`Additional Deposit Remark: ${sanitize(c.agreementSecurityDepositNote)}`);
  }
  }

  // ==================== EXECUTION, PHOTOGRAPH & SIGNATURE GRID (ALWAYS NEAR PARA END) ====================
  const execColW = contentW / 2;
  const execPhotoW = 82;
  const execSigW = execColW - execPhotoW;
  const execHdrH = 38;
  const execBoxH = 80;

  ensureSpace(42 + execHdrH + execBoxH + 12);
  y -= 6;

  drawPara(
    "IN WITNESS WHEREOF, THE PARTIES HERETO HAVE CAUSED THIS AGREEMENT TO BE EXECUTED AS OF THE DATE MENTIONED ABOVE BY THEIR DULY AUTHORISED REPRESENTATIVES.",
    { bold: true, size: 10.6, spaceAfter: 10 }
  );

  const execEntities = [
    ...llList.map((ll, i) => ({
      roleHeading: isMultiLL
        ? `FOR LICENSOR ${i + 1} (${ll.sharePercent}% SHARE)`
        : "FOR LICENSOR (LANDLORD)",
      partyName: sanitize(ll.name).toUpperCase(),
      subText: isMultiLL ? `Rent Share: ${ll.sharePercent}%` : "",
      photo: ll.photoBase64,
      sig: ll.signatureBase64,
      sigLabel: isMultiLL ? `Signature of Licensor ${i + 1}` : "Signature of Licensor",
      extraInfo: ll.address ? `R/o ${ll.address}` : "",
    })),
    {
      roleHeading: "FOR LICENSEE (COMPANY)",
      partyName: compNameUpper.slice(0, 38),
      subText: authName ? `Through: ${authName}` : "Through Authorized Signatory",
      photo: m.authorizedSignatoryPhotoBase64,
      sig: m.authorizedSignatorySignatureBase64,
      sigLabel: "Authorised Signatory & Seal",
      extraInfo: [
        compGstin ? `GSTIN: ${compGstin}` : "",
        compRegAddr ? `Regd. Office: ${compRegAddr}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    },
  ];

  for (let i = 0; i < execEntities.length; i += 2) {
    ensureSpace(execHdrH + execBoxH + 12);
    const pair = execEntities.slice(i, i + 2);
    if (pair.length === 1) {
      // Full-width balanced executive card when an odd party sits alone on the final row
      const ex = pair[0];
      const infoW = contentW - execPhotoW - execSigW;
      drawCellBorder(marginX, y, contentW, execHdrH);
      drawCentered(ex.roleHeading, y - 14, 9.4, fontB, marginX, contentW);
      drawCentered(
        `${ex.partyName}${ex.subText ? ` — ${ex.subText}` : ""}`,
        y - 29,
        8.8,
        fontB,
        marginX,
        contentW
      );
      y -= execHdrH;

      drawCellBorder(marginX, y, infoW, execBoxH);
      drawCellBorder(marginX + infoW, y, execPhotoW, execBoxH);
      drawCellBorder(marginX + infoW + execPhotoW, y, execSigW, execBoxH);
      const infoLines = wrapText(
        ex.extraInfo || `${ex.partyName} (${ex.subText || "Authorized"})`,
        fontR,
        8.6,
        infoW - 14
      ).slice(0, 6);
      const infoStartY = y - (execBoxH - infoLines.length * 12) / 2 - 8;
      infoLines.forEach((ln, li) => {
        drawCentered(ln, infoStartY - li * 12, 8.6, fontR, marginX + 7, infoW - 14);
      });
      await drawImageInBox(
        ex.photo,
        marginX + infoW,
        y,
        execPhotoW,
        execBoxH,
        "[Photograph]",
        "Passport Photo"
      );
      await drawImageInBox(
        ex.sig,
        marginX + infoW + execPhotoW,
        y,
        execSigW,
        execBoxH,
        " ",
        ex.sigLabel
      );
      y -= execBoxH + 12;
      continue;
    }

    for (let j = 0; j < pair.length; j++) {
      const ex = pair[j];
      const cellX = marginX + j * execColW;
      drawCellBorder(cellX, y, execColW, execHdrH);
      drawCentered(ex.roleHeading, y - 13, 9.0, fontB, cellX, execColW);
      drawCentered(ex.partyName, y - 25, 8.6, fontB, cellX, execColW);
      if (ex.subText) {
        drawCentered(ex.subText, y - 35, 8.0, fontR, cellX, execColW);
      }
    }
    y -= execHdrH;

    for (let j = 0; j < pair.length; j++) {
      const ex = pair[j];
      const cellX = marginX + j * execColW;
      drawCellBorder(cellX, y, execPhotoW, execBoxH);
      drawCellBorder(cellX + execPhotoW, y, execSigW, execBoxH);
      await drawImageInBox(
        ex.photo,
        cellX,
        y,
        execPhotoW,
        execBoxH,
        "[Photograph]",
        "Passport Photo"
      );
      await drawImageInBox(
        ex.sig,
        cellX + execPhotoW,
        y,
        execSigW,
        execBoxH,
        " ",
        ex.sigLabel
      );
    }
    y -= execBoxH + 12;
  }

  const wColW = contentW / 2;
  const w1AddrLines = wrapText(
    m.witness1Address?.trim()
      ? `Address: ${sanitize(m.witness1Address)}`
      : "Address: _______________________________\n_______________________________________",
    fontR,
    8.6,
    wColW - 14
  );
  const w2AddrLines = wrapText(
    m.witness2Address?.trim()
      ? `Address: ${sanitize(m.witness2Address)}`
      : "Address: _______________________________\n_______________________________________",
    fontR,
    8.6,
    wColW - 14
  );
  const maxWLines = Math.max(w1AddrLines.length, w2AddrLines.length, 2);
  const wHdrH = 22;
  const wBodyH = Math.max(108, 72 + maxWLines * 12);
  ensureSpace(wHdrH + wBodyH + 8);

  drawCellBorder(marginX, y, wColW, wHdrH);
  drawCellBorder(marginX + wColW, y, wColW, wHdrH);
  drawCentered("WITNESS 1", y - 15, 9.4, fontB, marginX, wColW);
  drawCentered("WITNESS 2", y - 15, 9.4, fontB, marginX + wColW, wColW);
  y -= wHdrH;

  drawCellBorder(marginX, y, wColW, wBodyH);
  drawCellBorder(marginX + wColW, y, wColW, wBodyH);

  const drawWitnessCell = (
    cx: number,
    name?: string,
    parentage?: string,
    addrLines: string[] = []
  ) => {
    let wy = y - 16;
    drawCentered(
      `Name: ${name?.trim() ? sanitize(name) : "____________________________"}`,
      wy,
      9.0,
      fontR,
      cx,
      wColW
    );
    wy -= 14;
    drawCentered(
      `S/o / D/o / W/o: ${
        parentage?.trim() ? sanitize(parentage) : "________________________"
      }`,
      wy,
      8.6,
      fontR,
      cx,
      wColW
    );
    wy -= 13;
    addrLines.forEach((ln) => {
      drawCentered(ln, wy, 8.6, fontR, cx, wColW);
      wy -= 12;
    });
    drawCentered("Signature: ________________________", y - wBodyH + 10, 9.0, fontB, cx, wColW);
  };

  drawWitnessCell(marginX, m.witness1Name, m.witness1Parentage, w1AddrLines);
  drawWitnessCell(marginX + wColW, m.witness2Name, m.witness2Parentage, w2AddrLines);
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
