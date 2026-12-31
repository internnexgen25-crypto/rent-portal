import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from "docx";
import { CoLandlordEntry, NegotiationCase } from "@/types/portal";
import {
  buildDefaultAgreementMeta,
  calculateAutoStampDuty,
  formatLegalOrdinalDate,
} from "./leaseClassifier";

const FONT_NAME = "Times New Roman";
const DARK = "111111";
const BORDER_COLOR = "333333";

function cleanText(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\u20B9/g, "Rs. ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, "x")
    .replace(/\u2192/g, "->")
    .replace(/\s+/g, " ")
    .trim();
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

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
  left: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
  right: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
  insideVertical: { style: BorderStyle.SINGLE, size: 6, color: BORDER_COLOR },
};

const CELL_MARGINS = {
  top: 90,
  bottom: 90,
  left: 110,
  right: 110,
};

function run(text: string, opts: { bold?: boolean; size?: number } = {}): TextRun {
  return new TextRun({
    text: cleanText(text),
    font: FONT_NAME,
    size: opts.size ?? 24, // 12pt
    bold: Boolean(opts.bold),
    color: DARK,
  });
}

function pJustified(
  text: string,
  opts: { bold?: boolean; size?: number; indentLeft?: number; after?: number } = {}
): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: {
      line: 360, // 1.5x line spacing matching 16-page deed
      after: opts.after ?? 140,
    },
    ...(opts.indentLeft ? { indent: { left: opts.indentLeft } } : {}),
    children: [run(text, { bold: opts.bold, size: opts.size ?? 24 })],
  });
}

function pCentered(
  text: string,
  opts: { bold?: boolean; size?: number; after?: number; before?: number } = {}
): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: {
      line: 300,
      before: opts.before ?? 0,
      after: opts.after ?? 120,
    },
    children: [run(text, { bold: opts.bold, size: opts.size ?? 24 })],
  });
}

function pHeading(text: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    keepNext: true,
    spacing: {
      line: 320,
      before: 200,
      after: 120,
    },
    children: [run(text, { bold: true, size: 24 })],
  });
}

function cellCentered(
  text: string,
  widthPct: number,
  opts: { bold?: boolean; size?: number; shading?: string; columnSpan?: number } = {}
): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    margins: CELL_MARGINS,
    ...(opts.columnSpan ? { columnSpan: opts.columnSpan } : {}),
    ...(opts.shading
      ? { shading: { fill: opts.shading, type: ShadingType.CLEAR, color: "auto" } }
      : {}),
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { line: 260, after: 0 },
        children: [run(text, { bold: opts.bold, size: opts.size ?? 20 })],
      }),
    ],
  });
}

function buildImageBoxCell(
  base64Str: string | undefined,
  widthPct: number,
  imgW: number,
  imgH: number,
  placeholderText: string,
  subLabel: string
): TableCell {
  const paragraphs: Paragraph[] = [];
  let addedImg = false;
  if (base64Str && base64Str.startsWith("data:image/")) {
    try {
      const isPng = base64Str.includes("image/png");
      const rawB64 = base64Str.split(",")[1];
      const bytes = Buffer.from(rawB64, "base64");
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 40 },
          children: [
            new ImageRun({
              type: isPng ? "png" : "jpg",
              data: bytes,
              transformation: { width: imgW, height: imgH },
            }),
          ],
        })
      );
      addedImg = true;
    } catch {
      // Fall back to clean framed text box
    }
  }
  if (!addedImg) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: Math.round(imgH * 3), after: Math.round(imgH * 3) },
        children: [run(placeholderText, { size: 18 })],
      })
    );
  }
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [run(subLabel, { bold: true, size: 16 })],
    })
  );

  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    margins: CELL_MARGINS,
    children: paragraphs,
  });
}

/**
 * Generates an editable Microsoft Word (.docx) file matching the exact
 * 16-page Times New Roman Leave & License Renewal Agreement format.
 */
export async function generateExactLeaveAndLicenseDocx(
  c: NegotiationCase,
  opts: { maskClientIdentity?: boolean } = {}
): Promise<Buffer> {
  const mask = Boolean(opts.maskClientIdentity);
  const m = buildDefaultAgreementMeta(c, { maskClientIdentity: mask });

  const llList: CoLandlordEntry[] =
    m.landlords && m.landlords.length > 0
      ? m.landlords.map((ll, idx) => ({
          ...ll,
          name: cleanText(
            ll.name || (idx === 0 ? c.landlordName : "") || `Co-Licensor ${idx + 1}`
          ),
          sharePercent:
            typeof ll.sharePercent === "number"
              ? ll.sharePercent
              : Number((100 / m.landlords!.length).toFixed(2)),
          aadhaar: cleanText(ll.aadhaar || ""),
          pan: cleanText(ll.pan || (idx === 0 ? c.landlordPan : "") || ""),
          gstin: cleanText(ll.gstin || (idx === 0 ? c.landlordGstin : "") || ""),
          age: cleanText(ll.age || ""),
          relation: cleanText(ll.relation || ""),
          address: cleanText(
            ll.address ||
              (idx === 0
                ? [c.area, c.city, c.state, c.pincode].filter(Boolean).join(", ")
                : "")
          ),
        }))
      : [
          {
            name: cleanText(m.landlordName || c.landlordName || "LICENSOR"),
            sharePercent: 100,
            aadhaar: cleanText(m.landlordAadhaar || ""),
            pan: cleanText(m.landlordPan || c.landlordPan || ""),
            gstin: cleanText(m.landlordGstin || c.landlordGstin || ""),
            age: cleanText(m.landlordAge || ""),
            relation: cleanText(m.landlordRelation || ""),
            address: cleanText(
              m.landlordAddress ||
                [c.area, c.city, c.state, c.pincode].filter(Boolean).join(", ")
            ),
            photoBase64: m.landlordPhotoBase64 || "",
            signatureBase64: m.landlordSignatureBase64 || "",
          },
        ];

  const isMultiLL = llList.length > 1;
  const primaryLL = llList[0];
  const llNameTitle = llList.map((l) => l.name).filter(Boolean).join(" & ");

  const compNameUpper = mask
    ? "AUTHORIZED CORPORATE LICENSEE"
    : cleanText(
        m.companyName || c.clientAccount?.name || c.clientName || "CORPORATE LICENSEE"
      ).toUpperCase();
  const rawAct = cleanText(m.companyActYear || "Companies Act, 2013");
  const compAct = /^\d{4}$/.test(rawAct) ? `Companies Act, ${rawAct}` : rawAct;
  const compRegAddr = mask
    ? "[Registered Office Redacted for Vendor View]"
    : cleanText(
        m.companyRegisteredAddress ||
          c.clientAccount?.registeredAddress ||
          c.clientAccount?.correspondingAddress ||
          ""
      );
  const compGstin = mask ? "[REDACTED]" : cleanText(m.companyGstin || c.clientAccount?.gstin || "");
  const compPan = mask ? "[REDACTED]" : cleanText(m.companyPan || c.clientAccount?.pan || "");

  const authName = mask
    ? "Authorized Corporate Signatory"
    : cleanText(
        m.authorizedSignatoryName || c.clientAccount?.authorizedPerson || "Authorized Signatory"
      );
  const authUid = mask ? "" : cleanText(m.authorizedSignatoryAadhaar || "");
  const authPan = mask ? "" : cleanText(m.authorizedSignatoryPan || "");
  const authRel = mask ? "" : cleanText(m.authorizedSignatoryRelation || "");
  const authAddr = mask ? "" : cleanText(m.authorizedSignatoryAddress || compRegAddr || "");
  const boardDate = mask
    ? ""
    : cleanText(
        m.boardResolutionDate ? formatLegalOrdinalDate(m.boardResolutionDate) : ""
      );

  const execDateStr = cleanText(
    m.executionDate?.trim()
      ? formatLegalOrdinalDate(m.executionDate)
      : "____________________________"
  );
  const execPlaceStr = cleanText(m.executionPlace || c.city || "India");
  const effDateStr = cleanText(
    m.effectiveDate
      ? formatLegalOrdinalDate(m.effectiveDate)
      : formatLegalOrdinalDate(new Date().toISOString().slice(0, 10))
  );
  const expDateStr = cleanText(m.expiryDate ? formatLegalOrdinalDate(m.expiryDate) : "");
  const prevAgrDateStr = cleanText(
    m.previousAgreementDate
      ? formatLegalOrdinalDate(m.previousAgreementDate)
      : c.liveDate
      ? formatLegalOrdinalDate(c.liveDate)
      : ""
  );
  const prevStartStr = cleanText(
    m.previousTermStart
      ? formatLegalOrdinalDate(m.previousTermStart)
      : c.liveDate
      ? formatLegalOrdinalDate(c.liveDate)
      : ""
  );
  const prevEndStr = cleanText(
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
  const yr1Rent =
    yearlyRows[0]?.monthlyRent ?? (m.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent);
  const sdNoticeDays = m.sdRefundNoticeDays ?? 60;
  const termExitMonths = m.terminationNoticeMonths ?? 2;
  const premisesAddr = cleanText(
    m.premisesAddress ||
      [c.propertyAddress, c.city, c.state, c.pincode].filter(Boolean).join(", ")
  );
  const carpetArea = m.carpetAreaSqFt ?? c.carpetAreaSqFt;
  const bizPurpose = mask
    ? "retail commercial store (Client Brand Redacted for Vendor View)"
    : cleanText(
        m.businessPurpose ||
          "medical store for sale and distribution of pharmaceutical products, health supplements, medical devices, cosmetics"
      );
  const jurisCity = cleanText(m.jurisdictionCity || c.city || "Local Courts");

  const children: (Paragraph | Table)[] = [];

  // ==================== PAGE 1: PARTY GRID + PHOTOS/SIGS + SUMMARY TABLE ====================
  const partyCols = [
    ...llList.map((ll, i) => ({
      title: cleanText(ll.name).toUpperCase(),
      subtitle: isMultiLL ? `LICENSOR ${i + 1} (${ll.sharePercent}% Share)` : "LICENSOR",
      uid: ll.aadhaar ? `UID No.- ${ll.aadhaar}` : "UID / Aadhaar No.: ________________",
      pan: ll.pan ? `PAN No.- ${ll.pan}` : "PAN No.: ________________",
      photo: ll.photoBase64,
      sig: ll.signatureBase64,
      photoLabel: isMultiLL ? `Licensor ${i + 1} Photo` : "Licensor Photograph",
      sigLabel: isMultiLL ? `Signature (Licensor ${i + 1})` : "Signature of Licensor",
    })),
    {
      title: compNameUpper,
      subtitle: "Through Authorized Signatory",
      uid: authUid ? `UID No.- ${authUid}` : "UID / Aadhaar No.: ________________",
      pan: authPan
        ? `PAN No.- ${authPan}`
        : compPan
        ? `Company PAN: ${compPan}`
        : "PAN No.: ________________",
      photo: m.authorizedSignatoryPhotoBase64,
      sig: m.authorizedSignatorySignatureBase64,
      photoLabel: "Authorized Signatory Photograph",
      sigLabel: "Signature of Authorised Signatory & Seal",
    },
  ];

  // 1-LL = 2 cols, 2-LL = 3 cols, 3+ LL = chunked 2 cols per row
  const rowChunks =
    partyCols.length <= 3
      ? [partyCols]
      : Array.from({ length: Math.ceil(partyCols.length / 2) }, (_, idx) =>
          partyCols.slice(idx * 2, idx * 2 + 2)
        );

  for (const chunk of rowChunks) {
    const colPct = Math.floor(100 / chunk.length);
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            children: chunk.map(
              (col) =>
                new TableCell({
                  width: { size: colPct, type: WidthType.PERCENTAGE },
                  margins: CELL_MARGINS,
                  children: [
                    pCentered(col.title, { bold: true, size: 20, after: 40 }),
                    pCentered(col.subtitle, { bold: true, size: 18, after: 0 }),
                  ],
                })
            ),
          }),
          new TableRow({
            children: chunk.map((col) => cellCentered(col.uid, colPct, { size: 19 })),
          }),
          new TableRow({
            children: chunk.map((col) => cellCentered(col.pan, colPct, { size: 19 })),
          }),
          new TableRow({
            children: chunk.map((col) =>
              buildImageBoxCell(
                col.photo,
                colPct,
                84,
                96,
                "[Affix Passport Size Photograph]",
                col.photoLabel
              )
            ),
          }),
          new TableRow({
            children: chunk.map((col) =>
              buildImageBoxCell(col.sig, colPct, 110, 62, " ", col.sigLabel)
            ),
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { after: 180 }, children: [] }));
  }

  const p1Heading =
    c.agreementType === "RENT_REDUCTION_ADDENDUM"
      ? "RENT REDUCTION ADDENDUM AGREEMENT"
      : "LEAVE & LICENSE RENEWAL AGREEMENT";

  const stampPctNum = Number.parseFloat(String(m.stampDutyPercent || "1.50"));
  const autoStampFallback = calculateAutoStampDuty(
    yearlyRows,
    Number.isFinite(stampPctNum) && stampPctNum >= 0 ? stampPctNum : 1.5
  );
  const stampAmountDisplay =
    cleanText(m.stampDutyPaidInAgreement || m.actualStampDutyPaid || "") ||
    `Rs. ${autoStampFallback.roundedStampDuty.toLocaleString("en-IN")}/-`;
  const stampCostSharingText = cleanText(
    m.stampDutyCostSharing ||
      "Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee)."
  );

  const summaryRowsData: [string, string][] = [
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
          `YR-1 SHARE (${(ll.name || `LL ${i + 1}`).toUpperCase().slice(0, 22)} - ${ll.sharePercent}%)`,
          `Rs. ${Math.round((yr1Rent * ll.sharePercent) / 100).toLocaleString("en-IN")}/- (${ll.sharePercent}%)`,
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
    ["STAMP DUTY ON SECURITY DEPOSIT", m.stampDutyOnDeposit || "As Applicable"],
    [
      m.gstOnStampDutyPercent
        ? `${m.gstOnStampDutyPercent}% GST ON STAMP DUTY`
        : "GST ON STAMP DUTY",
      m.gstOnStampDutyPercent ? `${m.gstOnStampDutyPercent}%` : "Nil (0.00%)",
    ],
    ["STAMP DUTY PAID IN THE AGREEMENT", stampAmountDisplay],
    [
      "ACTUAL STAMP DUTY PAID IN THE DEED",
      cleanText(m.actualStampDutyPaid || "") || stampAmountDisplay,
    ],
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            cellCentered(p1Heading, 100, { bold: true, size: 22, columnSpan: 3 }),
          ],
        }),
        ...summaryRowsData.map(
          ([lbl, val], idx) =>
            new TableRow({
              children: [
                cellCentered(lbl, 46, {
                  bold: idx === summaryRowsData.length - 1,
                  size: 19,
                }),
                cellCentered(":", 4, { size: 19 }),
                cellCentered(val, 50, {
                  bold: idx === summaryRowsData.length - 1,
                  size: 19,
                }),
              ],
            })
        ),
      ],
    })
  );

  // ==================== PAGE 2: CUSTOM UPLOADED/EDITED DRAFT OR FULL 16-PAGE BODY ====================
  children.push(new Paragraph({ children: [new PageBreak()] }));

  const useCustomDraft = Boolean(m.useCustomDraftBody && c.agreementBody?.trim());
  if (useCustomDraft && c.agreementBody) {
    let customText = c.agreementBody;
    if (mask && c.clientAccount) {
      for (const s of [
        c.clientAccount.name,
        c.clientAccount.gstin,
        c.clientAccount.pan,
        c.clientAccount.registeredAddress,
      ].filter((v): v is string => Boolean(v && v.trim().length > 2))) {
        customText = customText.split(s).join("[Verified Corporate Licensee]");
      }
    }
    const customParas = customText
      .split(/\r?\n\s*\r?\n|\r?\n/)
      .map((p) => cleanText(p))
      .filter(Boolean);
    for (const para of customParas) {
      const isHeadingLine =
        para.length <= 95 &&
        (/^\d+\.\s+[A-Z0-9\s,&/()-]+$/.test(para) ||
          /^(RECITALS|SCHEDULE\s+[IVX0-9]+|ANNEXURE|BY AND BETWEEN|AND|WITNESSETH|NOW THIS)/i.test(
            para
          ) ||
          (para === para.toUpperCase() && /[A-Z]{3,}/.test(para)));
      children.push(isHeadingLine ? pHeading(para) : pJustified(para));
    }
  } else {

  children.push(
    pJustified(
      `THIS LEAVE & LICENSE RENEWAL AGREEMENT (hereinafter referred to as the "Agreement") is made and executed on ${execDateStr} at ${execPlaceStr},`
    )
  );
  children.push(pCentered("BY AND BETWEEN", { bold: true, size: 24, before: 80, after: 100 }));

  if (!isMultiLL) {
    const llParts = [
      cleanText(primaryLL.name).toUpperCase(),
      `(Aadhar No. ${primaryLL.aadhaar || "________________"}, PAN No. ${
        primaryLL.pan || "________________"
      })`,
      `aged about ${primaryLL.age || "____"} years`,
      primaryLL.relation || "S/o / D/o / W/o ________________",
      `residing at ${primaryLL.address || "________________________________________"}`,
    ];
    children.push(
      pJustified(
        `${llParts.join(", ")}, hereinafter referred to as the "LICENSOR" (which expression shall, unless repugnant to or inconsistent with the context, mean and include the legal heirs, legal representatives, permitted assigns and legal executors), of the ONE PART;`
      )
    );
  } else {
    llList.forEach((ll, idx) => {
      const parts = [
        `(${idx + 1}) ${cleanText(ll.name).toUpperCase()} (holding ${ll.sharePercent}% undivided rent/ownership share)`,
        `(Aadhar No. ${ll.aadhaar || "________________"}, PAN No. ${
          ll.pan || "________________"
        })`,
        `aged about ${ll.age || "____"} years`,
        ll.relation || "S/o / D/o / W/o ________________",
        `residing at ${ll.address || "________________________________________"}`,
      ];
      children.push(
        pJustified(`${parts.join(", ")}${idx < llList.length - 1 ? ";" : ","}`, {
          after: 90,
        })
      );
    });
    children.push(
      pJustified(
        `hereinafter jointly and severally referred to as the "LICENSOR" / "LICENSORS" (which expression shall, unless repugnant to or inconsistent with the context, mean and include each of their respective legal heirs, legal representatives, permitted assigns and legal executors), of the ONE PART;`
      )
    );
  }

  children.push(pCentered("AND", { bold: true, size: 24, before: 60, after: 100 }));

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
    `represented by its Authorized Signatory ${authName}${
      mask
        ? ""
        : ` (Aadhar No. ${authUid || "________________"}, PAN No. ${
            authPan || "________________"
          })`
    }`,
    authRel,
    mask ? "" : `R/o ${authAddr || "____________________________________"}`,
    boardDate ? `vide Board Resolution Dated ${boardDate}` : "",
  ].filter(Boolean);

  children.push(
    pJustified(
      `${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix}${
        compRegAddr ? ` and having its Registered Office at ${compRegAddr}` : ""
      }, ${authClauseParts.join(
        ", "
      )} (hereinafter referred to as the "LICENSEE", which expression shall unless repugnant to or inconsistent with the context shall mean and include, its affiliates, successors-in-interest and permitted assigns), of the OTHER PART;`
    )
  );
  children.push(
    pJustified(
      `The Licensor and the Licensee are hereinafter individually referred to as a "Party" and collectively as the "Parties".`
    )
  );

  // INDEX TABLE
  children.push(pCentered("INDEX", { bold: true, size: 25, before: 100, after: 100 }));
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cellCentered("Sr. No.", 14, { bold: true, size: 20 }),
            cellCentered("Particulars", 64, { bold: true, size: 20 }),
            cellCentered("Clause No.", 22, { bold: true, size: 20 }),
          ],
        }),
        ...INDEX_ITEMS.map(
          ([sr, part, cl]) =>
            new TableRow({
              children: [
                cellCentered(sr, 14, { size: 20 }),
                cellCentered(part, 64, { size: 20 }),
                cellCentered(cl, 22, { size: 20 }),
              ],
            })
        ),
      ],
    })
  );

  // ==================== RECITALS A TO G ====================
  children.push(pHeading("RECITALS"));
  const rawTitle = m.titleRecital?.trim();
  const titleRecitalText = rawTitle
    ? /^A\.\s*WHEREAS/i.test(rawTitle)
      ? rawTitle
      : `A. WHEREAS the Licensor ${rawTitle.replace(/^the Licensor\s+/i, "")}.`.replace(/\.\.+$/, ".")
    : `A. WHEREAS the Licensor has represented that the Licensor is the absolute owner of the property more particularly described in Schedule I hereto (the "Licensed Premises")${
        c.agreementRegNo ? ` vide registered instrument No. ${c.agreementRegNo}` : ""
      }.`;
  children.push(pJustified(titleRecitalText));
  children.push(
    pJustified(
      `B. WHEREAS, the Licensed Premises situated at ${premisesAddr}${
        m.premisesAreaSqYards ? `, admeasuring ${m.premisesAreaSqYards}` : ""
      }, is legally owned and possessed by the Licensor with full title, right, and authority to grant/renew this Leave & License.`
    )
  );
  children.push(
    pJustified(
      `C. WHEREAS the Licensor represents and warrants that the Licensor is legally entitled and competent to grant and/or continue the Leave and Licence in respect of the Licensed Premises in favour of the Licensee without any let, hindrance, or adverse claim from any third party.`
    )
  );
  children.push(
    pJustified(
      `D. WHEREAS the Licensee is engaged in the business of ${bizPurpose} and is in need of suitable premises to operate its commercial store under ${compNameUpper} at ${premisesAddr}${
        m.premisesFloor ? ` (${m.premisesFloor})` : ""
      }${carpetArea ? ` having total carpet area measuring ${carpetArea} sq. ft.` : ""}, more particularly described in Schedule I hereto.`
    )
  );
  const renewedPeriodPhrase = expDateStr
    ? `for a fresh renewed tenure of ${totalMonths} (${numberWord(
        totalMonths
      )}) months commencing from ${effDateStr} and ending on ${expDateStr}`
    : `for a fresh renewed tenure of ${totalMonths} (${numberWord(
        totalMonths
      )}) months commencing from ${effDateStr}`;

  children.push(
    pJustified(
      `E. WHEREAS, the Parties hereby acknowledge that this Agreement is executed in continuation and renewal of the Leave and License Agreement${
        prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
      }, executed between the Parties in respect of the Licensed Premises${
        prevStartStr && prevEndStr
          ? ` for the earlier period commencing from ${prevStartStr} and ending on ${prevEndStr}`
          : ""
      } (hereinafter referred to as the "Previous Agreement"), and the Parties have now mutually agreed to renew and continue the Leave & License ${renewedPeriodPhrase} (hereinafter referred to as the "Renewed Tenure").`
    )
  );
  children.push(
    pJustified(
      `F. Upon commencement of this Agreement from ${effDateStr}${
        expDateStr ? ` up to ${expDateStr}` : ""
      }, the terms and conditions contained herein shall govern the Leave and License arrangement between the Parties for the Renewed Tenure of ${totalMonths} (${numberWord(
        totalMonths
      )}) months. All rights, obligations, liabilities and dues accrued under the Previous Agreement prior to the commencement of this Agreement shall remain unaffected and shall be dealt with in accordance with the respective terms of the Previous Agreement.`
    )
  );
  children.push(
    pJustified(
      `G. AND WHEREAS the Parties have agreed to the following terms and conditions, which are hereby reduced to writing.`
    )
  );
  children.push(
    pJustified("NOW THIS AGREEMENT OF LEAVE & LICENSE RENEWAL IS WITNESSED AS UNDER:", {
      bold: true,
    })
  );

  // ==================== FULL CLAUSES 1 TO 22 ====================
  children.push(pHeading("1. DEFINITIONS"));
  children.push(
    pJustified(
      !isMultiLL
        ? `1.1. Licensor: "Licensor" means ${llNameTitle}.`
        : `1.1. Licensor(s): "Licensor" / "Licensors" means jointly and severally ${llList
            .map((l) => `${l.name} (${l.sharePercent}% share)`)
            .join(", ")}.`
    )
  );
  children.push(
    pJustified(
      `1.2. Licensed Premises: "Licensed Premises" means and are deemed to include the area and premises ${premisesAddr}${
        m.premisesFloor ? `, ${m.premisesFloor}` : ""
      }, more particularly described in Schedule I hereto (hereinafter referred to as the "Licensed Premises" or "Demised Premises").`
    )
  );
  children.push(
    pJustified(
      `1.3. Licensee: "Licensee" means ${compNameUpper}, a Company registered under the ${compAct}${gstPanSuffix}${
        compRegAddr ? ` having its registered office/principal place of business at ${compRegAddr}` : ""
      }.`
    )
  );
  children.push(
    pJustified(
      `1.4. Authorised Persons: "Authorised Persons" means ${llNameTitle} on behalf of the Licensor and ${authName} on behalf of the Licensee.`
    )
  );
  children.push(
    pJustified(
      `1.5. Leave & License Period: "Leave & License Period" means the renewed period of ${totalMonths} (${numberWord(
        totalMonths
      )}) months commencing from ${effDateStr}${
        expDateStr ? ` and ending on ${expDateStr}` : ""
      }.`
    )
  );
  children.push(
    pJustified(
      `1.6. Effective Date: "Effective Date" means ${effDateStr}, from which the renewed Leave & License shall take effect.`
    )
  );
  children.push(
    pJustified(
      `1.7. Business Purpose: "Business Purpose" means running a ${bizPurpose}, and such other products which may be conveniently combined with the existing business of the Licensee.`
    )
  );
  children.push(
    pJustified(
      `1.8. Property Taxes: "Property Taxes" means all such taxes and levies which are payable by the Licensor to hold the property as owner.`
    )
  );
  children.push(
    pJustified(
      `1.9. Alterations: "Alterations" means such necessary alterations as may be required to accommodate the business of the Licensee without affecting the main structure of the building.`
    )
  );
  children.push(
    pJustified(
      `1.10. Force Majeure: "Force Majeure" means such events occurring by an Act of God or for such other reasons that are beyond the control of the Licensor or Licensee.`
    )
  );

  children.push(pHeading("2. GRANT OF LEAVE & LICENSE"));
  children.push(
    pJustified(
      `The Licensor hereby renews/continues the Leave & License of the Licensed Premises in favour of the Licensee on the terms and conditions set forth hereinafter for a period of ${numberWord(
        totalMonths
      )} (${totalMonths}) months commencing from ${effDateStr}${
        expDateStr ? ` and expiring on ${expDateStr}` : ""
      } (hereinafter referred to as the "Leave & License Period"), subject to the terms of this Agreement.`
    )
  );

  children.push(pHeading("3. CONSIDERATION AND SECURITY DEPOSIT"));
  children.push(
    pJustified(
      `3.1. In consideration of the Licensor renewing the Leave & License of the Licensed Premises in favor of the Licensee in terms of this Agreement, the Licensee shall pay the Licensor a sum of Rs. ${yr1Rent.toLocaleString(
        "en-IN"
      )}/- (${inrWords(yr1Rent)}) per month, ${rentInclusiveClause} (hereinafter referred to as the "License Fee") during the first year of the Leave & License Period.`
    )
  );
  children.push(pJustified(`3.2. The License Fee escalation shall be as follows:`));

  const tableRows = yearlyRows;
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            cellCentered("Period", 36, { bold: true, size: 20 }),
            cellCentered("License Fee per month", 26, { bold: true, size: 20 }),
            cellCentered("Maintenance", 20, { bold: true, size: 20 }),
            cellCentered("Escalation", 18, { bold: true, size: 20 }),
          ],
        }),
        ...tableRows.map(
          (row, rowIdx) =>
            new TableRow({
              children: [
                cellCentered(row.period, 36, { size: 19 }),
                cellCentered(`Rs. ${row.monthlyRent.toLocaleString("en-IN")}/-`, 26, { size: 19 }),
                cellCentered(row.maintenance || "-", 20, { size: 19 }),
                cellCentered(
                  tableRows.length > 1 && rowIdx === tableRows.length - 1
                    ? ""
                    : `${row.escalationPct}%`,
                  18,
                  { size: 19 }
                ),
              ],
            })
        ),
      ],
    })
  );

  if (yearlyRows.length > 1) {
    children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 100, type: WidthType.PERCENTAGE },
                shading: { fill: "F5F5F7", type: ShadingType.CLEAR, color: "auto" },
                margins: CELL_MARGINS,
                children: [
                  pJustified(
                    `If the Parties mutually agree to continue the Leave & License beyond ${
                      expDateStr || "expiry"
                    }, the License Fee and other terms and conditions shall be as mutually agreed between the Parties.`,
                    { size: 21, after: 0 }
                  ),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  children.push(
    pJustified(
      `3.3. The Licensee shall pay to the Licensor the License Fee for each month in advance on or before the 10th Day of every English calendar month, to the bank account of the Licensor, into the designated bank account(s) of the Licensor(s) intimated in writing.${
        isMultiLL
          ? " Where multiple Co-Licensors hold joint ownership, monthly License Fee and applicable TDS under Section 194-I shall be remitted strictly in proportion to their sharing percentages below:"
          : ""
      }`,
      { after: 120 }
    )
  );

  if (isMultiLL) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              cellCentered("Co-Licensor Name", 40, { bold: true, size: 19 }),
              cellCentered("PAN Number", 22, { bold: true, size: 19 }),
              cellCentered("Share %", 14, { bold: true, size: 19 }),
              cellCentered("Yr-1 Monthly Fee", 24, { bold: true, size: 19 }),
            ],
          }),
          ...llList.map(
            (ll) =>
              new TableRow({
                children: [
                  cellCentered(ll.name, 40, { size: 19 }),
                  cellCentered(ll.pan || "As per KYC", 22, { size: 19 }),
                  cellCentered(`${ll.sharePercent}%`, 14, { size: 19 }),
                  cellCentered(
                    `Rs. ${Math.round((yr1Rent * ll.sharePercent) / 100).toLocaleString("en-IN")}/-`,
                    24,
                    { bold: true, size: 19 }
                  ),
                ],
              })
          ),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
  }

  children.push(
    pJustified(
      `3.4. The License Fee shall be paid subject to TDS (Section 194-I of the Income Tax Act, 1961) and other statutory deductions as applicable.`
    )
  );
  children.push(
    pJustified(
      `3.5. The Licensee shall pay the electricity and water consumption charges to the concerned authorities as per the separate meter(s) provided for the Demised Premises.`
    )
  );
  children.push(
    pJustified(
      `3.6. In consideration of the Licensor agreeing to renew and continue the Leave & License in respect of the Licensed Premises and permitting the Licensee to continue in vacant, peaceful possession and enjoyment of the Licensed Premises, the Licensee shall continue to maintain with the Licensor the interest-free, refundable security deposit (hereinafter referred to as the "Security Deposit") as per the Principal Agreement${
        prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
      }, which has already been paid by the Licensee to the Licensor. The Licensor hereby acknowledges and confirms the receipt and continued retention of the aforesaid Security Deposit.`
    )
  );
  children.push(
    pJustified(
      `3.7. The Licensor shall, on termination or expiry of the Leave & License of the Licensed Premises, refund to the Licensee the interest-free Security Deposit simultaneously against handing over peaceful, vacant and physical possession of the Licensed Premises. At the time of vacating the Licensed Premises, all dues such as pending rent, if any, electricity and other charges payable by the Licensee shall be informed to the Licensor and such dues shall be paid directly or, with the consent of the Licensee, adjusted against the Security Deposit. The remaining balance shall be released to the Licensee.`
    )
  );
  children.push(
    pJustified(
      `3.8. Subject to the terms of Clause 3.9, in the event the Licensor fails or neglects to refund the Security Deposit, the Licensee shall be entitled to interest at the rate of 15% per annum on the amount from the date of vacating the Licensed Premises.`
    )
  );
  children.push(
    pJustified(
      `3.9. The notice for refund of the Security Deposit shall be issued by the Licensee at least ${sdNoticeDays} (${numberWord(
        sdNoticeDays
      )}) days in advance before vacating the Licensed Premises. The keys of the Licensed Premises shall be given to the Licensor in token of handing over possession only after release of the Security Deposit or adjustment as aforesaid.`
    )
  );
  children.push(
    pJustified(
      `3.10. The Licensor shall issue a Final Settlement Declaration Certificate after settlement of all dues.`
    )
  );

  children.push(pHeading("4. WARRANTIES"));
  children.push(
    pJustified(
      `4.1. The Licensor is the absolute owner(s) of the Licensed Premises and is in possession thereof and otherwise well and sufficiently entitled to the Licensed Premises, and no other entity/person has any right, title or interest or share therein.`
    )
  );
  children.push(
    pJustified(
      `4.2. The Demised Premises are free from any encumbrances, attachments, court or acquisition proceedings, or charges of any kind. No adverse claim has been made against the Licensor in respect of the Licensed Premises or any part thereof.`
    )
  );
  children.push(
    pJustified(
      `4.3. The Licensor has not entered into any agreement or arrangement for letting out the Licensed Premises to anyone else.`
    )
  );
  children.push(
    pJustified(
      `4.4. The Licensor confirms that the Licensed Premises are available for Leave & License, which shall be in consonance with the prevailing law, and that the Leave & License is not prohibited under any Act, order of the Court, etc.`
    )
  );

  children.push(pHeading("5. PROPERTY TAXES"));
  children.push(
    pJustified(
      `5.1. It shall be the duty of the Licensor to pay the property taxes, municipal and State levies and other taxes as may be applicable as per the law enforced so that the Licensed Premises given on Leave & License are not encumbered. In case of applicability of additional taxes, charges, levies, cess tax, etc., on the Licensed Premises concerning ownership of the Licensed Premises, the same shall be paid by the Licensor.`
    )
  );
  children.push(
    pJustified(
      `5.2. In default of payment as aforesaid by the Licensor, the Licensee shall have the option to pay it and adjust the same from the current License Fee payable to the Licensor, and in such a situation the Licensor shall not raise any objection. Any additional amount, over and above monthly License Fee, shall carry interest at 24% per annum till such amount is adjusted against the monthly License Fee payable by the Licensee.`
    )
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 140, line: 340 },
      children: [
        new TextRun({
          text: "5.3. Stamp Duty, Registration Costs:",
          font: FONT_NAME,
          size: 24,
          bold: true,
          underline: { type: UnderlineType.SINGLE, color: DARK },
          color: DARK,
        }),
        run(` ${stampCostSharingText}`),
      ],
    })
  );

  children.push(pHeading("6. PERIOD AND RENEWAL OF LEAVE & LICENSE"));
  children.push(
    pJustified(
      `6.1. Subject to the terms and conditions set out hereunder and in consideration of the License Fee (as defined hereunder), the Leave & License of the Licensed Premises shall be for a renewed period of ${totalMonths} (${numberWord(
        totalMonths
      )}) months from the Effective Date, commencing from ${effDateStr}${
        expDateStr ? ` and ending on ${expDateStr}` : ""
      }.`
    )
  );
  children.push(
    pJustified(
      `6.2. The Leave & License can be further renewed at the option of the Licensee/Licensor, for such periods, for which the terms and conditions shall be mutually agreed upon by both Parties. The renewal of the Leave & License shall be evidenced by a fresh Leave & License Agreement to be executed between the Parties.`
    )
  );
  children.push(
    pJustified(
      `6.3. Stamp Duty & Registration Expenses: ${stampCostSharingText}`
    )
  );

  children.push(pHeading("7. REPAIRS AND MAINTENANCE"));
  children.push(
    pJustified(
      `7.1. The Licensee agrees to undertake all day-to-day minor repairs within the Demised Premises. In case of any major repairs such as leakage/seepage or bursting of sanitary pipes or dampness to the structure, the Licensor shall repair the same within a period of seven (7) days from the date of intimation by the Licensee, at the Licensor's own cost.`
    )
  );
  children.push(
    pJustified(
      `7.2. The Licensee shall intimate the Licensor in writing of all major repairs as mentioned in this Agreement, to be carried out by the Licensor. In the event of failure of the Licensor to undertake the said repairs within seven (7) days from the date of intimation thereof by the Licensee, the Licensee shall undertake the repairs at its own cost and expense after giving notice to the Licensor and shall adjust the amount spent on such repairs from the License Fee(s) payable to the Licensor.`
    )
  );
  children.push(
    pJustified(
      `7.3. In the event of the Licensor's failure to set right the required repairs and maintenance within seven days of the written notice, the Licensee shall be entitled to set right the faults with an intimation of the cost involved to the Licensor and shall be entitled to recover the expenses from the License Fee payable till it is adjusted.`
    )
  );

  children.push(pHeading("8. USAGE OF THE LICENSED PREMISES"));
  children.push(
    pJustified(
      `8.1. The Licensee is entitled to use the Demised Premises for the Business Purpose as defined under this Agreement round the clock.`
    )
  );
  children.push(
    pJustified(
      `8.2. The Licensee has the right to display its signage/glow sign board in respect of the trade or profession in or upon the Demised Premises and/or the external facade of the Licensed Premises as per the rules of the concerned authority.`
    )
  );
  children.push(
    pJustified(
      `8.3. The Licensee shall not cause any disturbance, hindrance, obstruction, nuisance, or in any way affect the peaceful possession and enjoyment of the occupants in respect of other portions of the Licensed Premises and neighbors.`
    )
  );

  children.push(pHeading("9. FORCE MAJEURE"));
  children.push(
    pJustified(
      `9.1. In the event the Licensed Premises or any portion thereof becomes unfit for use and occupation or uninhabitable or unusable by the Licensee due to destruction on account of any reasons whatsoever including fire, riot, electrical short circuit, civil commotion, floods or Acts of God or other like causes, the Leave & License may be terminated at the option of the Licensee. If the Licensee desires to continue the Leave & License, the Licensee shall immediately inform the Licensor by notice in writing that the Licensed Premises has become unfit for its occupation and use and call upon the Licensor to attend to its restoration. The Licensor, upon receipt of such notice, shall restore the Licensed Premises to its original position within thirty (30) days. The Leave & License between the Parties shall remain suspended during the period in which the Licensed Premises has become unfit for the Licensee's use till the same is restored, and the Licensee shall not be required to pay any License Fee to the Licensor during such suspension.`
    )
  );

  children.push(pHeading("10. IMPROVEMENTS / ALTERATIONS"));
  children.push(
    pJustified(
      `10.1. The Licensee shall not make any structural alterations or additions to the Licensed Premises which will endanger the building and the structural fitments. The Licensee shall inform the Licensor of any alteration that is required in the Licensed Premises which does not affect the structure of the building. All necessary internal modifications, POP structure, furniture, shelves, etc., essentially needed for running the typical nature of business and other interior changes including installing air conditioners, fixtures, fittings, cable, electric wiring, etc., will be carried out by the Licensee at its own cost.`
    )
  );
  children.push(
    pJustified(
      `10.2. Any changes that have been introduced by the Licensee as stated above will be out of the scope of repair and maintenance by the Licensor and it shall be the duty of the Licensee to upkeep and maintain the same.`
    )
  );

  children.push(pHeading("11. REASONABLE RESTRICTIONS"));
  children.push(
    pJustified(
      `11.1. In view of the investment by the Licensee in the Licensed Premises for running its business, to maintain exclusivity the Licensor has agreed that the Licensor will not lease/rent the attached premises for the same business to any other person/entity that will have an impact of creating competition.`
    )
  );
  children.push(
    pJustified(
      `11.2. It is agreed that during the term of this Agreement, the Licensor will not lease/rent out any remaining property of the Licensor in the said premises to any other person/company for running a Pharmacy Business which will be deemed to be a competing business and taking undue advantage of the goodwill and reputation of the Licensee till the expiry/termination of this Agreement.`
    )
  );
  children.push(
    pJustified(
      `11.3. It is agreed that the above restriction is reasonable in nature for the sake of healthy business and to protect the interest as to goodwill and reputation of the Licensee.`
    )
  );

  children.push(pHeading("12. TERMINATION OF AGREEMENT"));
  children.push(
    pJustified(
      `12.1. Unless renewed for a further period, this Agreement will come to an end on the expiry of ${
        expDateStr || "the Leave & License Period"
      } from the Effective Date.`
    )
  );
  children.push(
    pJustified(
      `12.2. The Agreement may be terminated by the Licensor if the Licensee has defaulted in payment of monthly License Fee for a consecutive period of 3 months. Before termination, the Licensor shall give notice of termination providing 15 days' time to make good the default and failing which, the Agreement will be deemed to have been terminated by the Licensor at the end of such notice period.`
    )
  );
  children.push(
    pJustified(
      `12.3. The Licensee may terminate this Agreement by giving notice of 15 days prior, showing the grounds on which the termination is sought, inter alia, for failure to pay taxes, levies, cess, etc., to the Government departments/authorities by the Licensor, to carry out necessary repair and maintenance in terms of this Agreement or failure to comply with any essential terms of this Agreement. The termination will not be in effect till the expiry of such notice period after the notice is issued requiring the Licensor to make good the default. Till such default is remedied/cured, the Leave & License will be in suspension till such repair or default is cured and after the notice period, no rent shall be payable till the defect is cured or default is nullified.`
    )
  );
  children.push(
    pJustified(
      `12.4. The Licensee will have the right to terminate the Agreement if for any reason the business is not viable, provided advance notice of ${String(
        termExitMonths
      ).padStart(2, "0")} months is given to the Licensor for vacating the Licensed Premises.`
    )
  );

  children.push(pHeading("13. JURISDICTION / DISPUTE RESOLUTION"));
  children.push(
    pJustified(`13.1. It is agreed that the Agreement has been negotiated, finalized and executed by the Parties.`)
  );
  children.push(
    pJustified(
      `13.2. Notwithstanding anything to the contrary in this Agreement, either Party may at any time seek injunctive or interlocutory relief (including any interim injunction, permanent injunction, restraining order, or other equitable relief) in order to protect any urgent interest of such Party.`
    )
  );
  children.push(
    pJustified(
      `13.3. This Agreement shall be governed and construed in accordance with the laws of India, and any disputes therein shall fall within the exclusive jurisdiction of the courts in ${jurisCity}, India.`
    )
  );

  children.push(pHeading("14. THE LICENSOR COVENANTS"));
  children.push(
    pJustified(
      `14.1. The Licensor hereby covenants that the Licensee paying the License Fee herein hereby reserved regularly and observing the terms and conditions of this Agreement scrupulously shall be entitled to the peaceful possession and enjoyment of the Demised Premises during the subsistence of these presents.`
    )
  );
  children.push(
    pJustified(
      `14.2. The Licensor also hereby covenants that the Licensor will not let out any other portion of the Licensed Premises/building to any competing business without written consent from the Licensee. The Licensor shall not do, omit or suffer to be done anything whereby the Licensor's rights, as well as the rights of the Licensee to enjoy the Demised Premises, are avoided, forfeited, extinguished or prejudicially affected.`
    )
  );
  children.push(
    pJustified(
      `14.3. The Licensor has good and valid power, right and authority to grant the Leave & License hereby created in favour of the Licensee and the Demised Premises are free and clear of any mortgages, encumbrances, liens or charges.`
    )
  );
  children.push(
    pJustified(
      `14.4. Under the municipal zoning/user rules, the Demised Premises are capable of being used for commercial purposes and the Licensor has obtained all consents, permissions and approvals necessary in law or otherwise for such purpose.`
    )
  );
  children.push(
    pJustified(
      `14.5. The Licensor does hereby indemnify and agree to keep the Licensee indemnified, saved, defended and harmless from and against all and any costs, expenses, charges, outgoings, damages and risks at all times arising out of any suit, eviction, action, claim or demand whatsoever in relation to the title of the Demised Premises and all covenants, representations and warranties made by the Licensor in this Agreement.`
    )
  );
  children.push(
    pJustified(
      `14.6. In the event the Licensed Premises are not brought back to their original condition by the Licensor and/or de-sealed by the concerned authorities within thirty (30) days from the date of such damage/destruction/sealing, then the Licensee shall, notwithstanding anything, at its sole option, be entitled to terminate the Leave & License with prior notice of fifteen (15) days to the Licensor.`
    )
  );
  children.push(
    pJustified(
      `14.7. The Licensor hereby irrevocably and unconditionally authorises the Licensee to affix/display its name boards, signage, advertisement material, banners, etc. of appropriate size as deemed fit by the Licensee in the Licensed Premises/building at no additional cost.`
    )
  );
  children.push(
    pJustified(
      `14.8. The Licensor shall have no objection to and the Licensee shall be entitled to return the Demised Premises to the Licensor in the condition in which it is at the time of vacation of the Demised Premises i.e., the Demised Premises may, at the option of the Licensee, be returned in an "as is where is" condition.`
    )
  );
  children.push(
    pJustified(
      `14.9. The Licensor agrees and confirms that, under no circumstances, shall the Licensee be responsible for any brokerage charges paid by the Licensor to the broker in connection with the Licensed Premises.`
    )
  );

  children.push(pHeading("15. THE LICENSEE COVENANTS"));
  children.push(
    pJustified(
      `15.1. The Licensee agrees and undertakes to pay to the Licensor the License Fee, and electricity and water charges, as agreed herein to the Licensor under this Agreement in accordance with the terms hereof.`
    )
  );
  children.push(
    pJustified(
      `15.2. The Licensee agrees that it shall use the Licensed Premises in an ordinary prudent manner and only for purposes of operating its business as mentioned in this Agreement, in compliance with the Applicable Laws.`
    )
  );
  children.push(pJustified(`15.3. The Licensee undertakes that it will comply with the terms of this Agreement.`));

  children.push(pHeading("16. MUTUAL COVENANTS"));
  children.push(pJustified(`The Licensor and the Licensee specifically agree on the following:`));
  children.push(
    pJustified(
      `16.1. The Licensee shall have unlimited access to the Demised Premises - 24 hours a day, 7 days a week and 365 days a year, for the conduct of its business till the expiry of the Leave & License Period.`
    )
  );
  children.push(
    pJustified(
      `16.2. The Licensor and the Licensee agree that on the expiry of the Leave & License and at the time of vacating the Licensed Premises, the Licensee will be entitled to remove and take away all its furniture, fixtures, fittings, etc., as may have been installed or brought in the Licensed Premises by the Licensee from time to time. It is hereby clarified that the Licensee shall hand over/return the peaceful, vacant and physical possession of the Licensed Premises along with the fitments to the Licensor in reasonably the same condition as on the Effective Date, but subject to reasonable wear and tear.`
    )
  );

  children.push(pHeading("17. INDEMNITY"));
  children.push(
    pJustified(
      `17.1. The Licensor shall indemnify, defend and hold the Licensee harmless from and against all actions, liabilities, claims, legal proceedings instituted by a third party or the Licensor, losses, expenses including attorney expenses incurred by the Licensee arising due to or in relation to the following:`
    )
  );
  children.push(
    pJustified(`(a) Breach of the representations and warranties provided by the Licensor or fraud committed by the Licensor.`, {
      indentLeft: 360,
      after: 80,
    })
  );
  children.push(
    pJustified(`(b) Breach of the obligations of the Licensor mentioned herein.`, {
      indentLeft: 360,
      after: 80,
    })
  );
  children.push(
    pJustified(`(c) Breach or non-compliance of applicable laws and regulations by the Licensor.`, {
      indentLeft: 360,
      after: 80,
    })
  );
  children.push(
    pJustified(`(d) Wilful neglect or misconduct by the Licensor.`, {
      indentLeft: 360,
      after: 80,
    })
  );
  children.push(
    pJustified(
      `(e) Any accident, injury or damage to any person or property of the Licensee, occurring in or about the Scheduled Property including the Licensed Premises, which is a result of the Licensor's acts or omissions in the Scheduled Property or breach of obligations in this Agreement.`,
      { indentLeft: 360, after: 120 }
    )
  );
  children.push(
    pJustified(
      `17.2. The Licensee shall indemnify and hold harmless the Licensor from and against any and all liabilities, judgments, demands, causes of action, claims, losses, damages, costs and expenses, including reasonable attorneys' fees and costs, arising out of (i) any wilful misconduct or negligence of the Licensee, its officers, contractors, licensees, agents, servants or employees in the Licensed Premises, or (ii) any breach or default of any of the covenants and other obligations of the Licensee under this Agreement.`
    )
  );

  children.push(pHeading("18. LIMITATION ON LIABILITY"));
  children.push(
    pJustified(
      `That the Licensee is an independent business entity that has taken the Licensed Premises on Leave & License for the purpose of the business defined in this Agreement. The Licensee is not the agent or principal of the Licensor or vice versa. No property like the stock of goods, goodwill and reputation, name/trademark of the Licensee shall be subjected to any attachment for whatsoever reason either in the course of any proceeding arising against the Licensed Premises or in the name of the Licensor.`
    )
  );

  children.push(pHeading("19. COMPLETE AGREEMENT"));
  children.push(
    pJustified(
      `19.1. The Parties acknowledge that this Agreement is the complete Agreement and supersedes prior agreements and representations between the Parties, whether written or oral, to the extent of the subject matter of this renewal. Any such prior arrangements are cancelled/superseded on the date of execution of this Agreement, without prejudice to any rights which have already accrued to either of the Parties.`
    )
  );

  children.push(pHeading("20. NOTICE"));
  children.push(
    pJustified(
      `20.1. Any notice required to be given hereunder shall be deemed to have been given if sent by registered post acknowledgment due at the addresses mentioned above and shall be deemed to have been received by the other Party on the expiry of seven (7) days from the date on which it was delivered at the post office.`
    )
  );

  children.push(pHeading("21. WAIVER"));
  children.push(
    pJustified(
      `21.1. No waiver or acquiescence of any breach or any continuing or subsequent breach of any provision of this Agreement shall be construed as a waiver of any right under or arising out of this Agreement or acquiescence to or recognition of any right and/or any position other than that expressly stipulated in the Agreement.`
    )
  );

  children.push(pHeading("22. SEVERABILITY"));
  children.push(
    pJustified(
      `22.1. It is intended that each section of this Agreement shall be viewed as separate and divisible and in the event that any section shall be held to be invalid or unenforceable, the remaining sections shall continue to be in full force and effect.`
    )
  );

  if (c.agreementSpecialClauses?.trim()) {
    children.push(pHeading("23. SPECIAL MUTUAL COVENANTS"));
    children.push(pJustified(c.agreementSpecialClauses.trim()));
  }

  // ==================== SCHEDULE I & CONTINUITY ====================
  children.push(pHeading("SCHEDULE I - DESCRIPTION OF THE LICENSED PREMISES"));
  children.push(
    pJustified(
      `All that piece and parcel of the commercial premises being ${premisesAddr}${
        carpetArea ? ` admeasuring ${carpetArea} square feet Carpet` : ""
      }${m.premisesFloor ? ` on the ${m.premisesFloor}` : ""}${
        m.premisesAreaSqYards ? `, built upon property admeasuring ${m.premisesAreaSqYards}` : ""
      }${m.propertyBoundaries ? `, and bounded as follows: ${m.propertyBoundaries}` : ""}.`
    )
  );

  children.push(pHeading("CONTINUITY / RENEWAL PARTICULARS"));
  children.push(
    pJustified(
      `Principal Agreement dated: ${prevAgrDateStr || "As per Principal Agreement on record"}`
    )
  );
  if (prevStartStr && prevEndStr) {
    children.push(pJustified(`Previous Leave & License period: ${prevStartStr} to ${prevEndStr}`));
  }
  children.push(
    pJustified(
      `Renewed Leave & License Tenure: ${totalMonths} (${numberWord(
        totalMonths
      )}) Months - commencing from ${effDateStr}${
        expDateStr ? ` and ending on ${expDateStr}` : ""
      }`
    )
  );
  children.push(
    pJustified(
      `Security Deposit Note: As per Principal Agreement${
        prevAgrDateStr ? ` dated ${prevAgrDateStr}` : ""
      } (carried forward, interest-free & refundable).`
    )
  );
  if (c.agreementSecurityDepositNote?.trim()) {
    children.push(pJustified(`Additional Deposit Remark: ${c.agreementSecurityDepositNote.trim()}`));
  }
  }

  // ==================== EXECUTION & WITNESSES BLOCK (FLOWING IMMEDIATELY) ====================
  children.push(
    pJustified(
      "IN WITNESS WHEREOF, THE PARTIES HERETO HAVE CAUSED THIS AGREEMENT TO BE EXECUTED AS OF THE DATE MENTIONED ABOVE BY THEIR DULY AUTHORISED REPRESENTATIVES.",
      { bold: true, size: 22, after: 140 }
    )
  );

  const execEntities = [
    ...llList.map((ll, i) => ({
      roleHeading: isMultiLL
        ? `FOR LICENSOR ${i + 1} (${ll.sharePercent}% SHARE)`
        : "FOR LICENSOR (LANDLORD)",
      partyName: cleanText(ll.name).toUpperCase(),
      subText: isMultiLL ? `Rent Share: ${ll.sharePercent}%` : "",
      photo: ll.photoBase64,
      sig: ll.signatureBase64,
      sigLabel: isMultiLL ? `Signature of Licensor ${i + 1}` : "Signature of Licensor",
      extraInfo: ll.address ? `R/o ${ll.address}` : "",
    })),
    {
      roleHeading: "FOR LICENSEE (COMPANY)",
      partyName: compNameUpper,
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
    const pair = execEntities.slice(i, i + 2);
    if (pair.length === 1) {
      const ex = pair[0];
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: TABLE_BORDERS,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  columnSpan: 3,
                  margins: CELL_MARGINS,
                  children: [
                    pCentered(ex.roleHeading, { bold: true, size: 19, after: 20 }),
                    pCentered(`${ex.partyName}${ex.subText ? ` — ${ex.subText}` : ""}`, {
                      bold: true,
                      size: 18,
                      after: 0,
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                cellCentered(ex.extraInfo || ex.partyName, 44, { size: 17 }),
                buildImageBoxCell(ex.photo, 22, 68, 78, "[Photograph]", "Passport Photo"),
                buildImageBoxCell(ex.sig, 34, 96, 62, " ", ex.sigLabel),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
      continue;
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            children: pair.map((ex) => {
              const headerParagraphs = [
                pCentered(ex.roleHeading, { bold: true, size: 19, after: 20 }),
                pCentered(ex.partyName, { bold: true, size: 18, after: 20 }),
              ];
              if (ex.subText) {
                headerParagraphs.push(pCentered(ex.subText, { size: 17, after: 0 }));
              }
              return new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                columnSpan: 2,
                margins: CELL_MARGINS,
                children: headerParagraphs,
              });
            }),
          }),
          new TableRow({
            children: pair.flatMap((ex) => [
              buildImageBoxCell(ex.photo, 20, 68, 78, "[Photograph]", "Passport Photo"),
              buildImageBoxCell(ex.sig, 30, 96, 62, " ", ex.sigLabel),
            ]),
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
  }

  const makeWitnessBody = (name?: string, parentage?: string, addr?: string): TableCell => {
    const cleanName = cleanText(name || "");
    const cleanParent = cleanText(parentage || "");
    const cleanAddr = cleanText(addr || "");
    const wParas: Paragraph[] = [
      pCentered(`Name: ${cleanName || "____________________________"}`, {
        size: 18,
        after: 60,
      }),
      pCentered(`S/o / D/o / W/o: ${cleanParent || "________________________"}`, {
        size: 17,
        after: 60,
      }),
      pCentered(
        `Address: ${cleanAddr || "____________________________________"}`,
        { size: 17, after: cleanAddr ? 360 : 50 }
      ),
    ];
    if (!cleanAddr) {
      wParas.push(
        pCentered("________________________________________", {
          size: 17,
          after: 360,
        })
      );
    }
    wParas.push(pCentered("Signature: ________________________", { bold: true, size: 18, after: 20 }));
    return new TableCell({
      width: { size: 50, type: WidthType.PERCENTAGE },
      margins: CELL_MARGINS,
      children: wParas,
    });
  };

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          children: [
            cellCentered("WITNESS 1", 50, { bold: true, size: 19 }),
            cellCentered("WITNESS 2", 50, { bold: true, size: 19 }),
          ],
        }),
        new TableRow({
          children: [
            makeWitnessBody(m.witness1Name, m.witness1Parentage, m.witness1Address),
            makeWitnessBody(m.witness2Name, m.witness2Parentage, m.witness2Address),
          ],
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }, // 1 inch margins
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: "Page ", font: FONT_NAME, size: 20, color: DARK }),
                  new TextRun({ children: [PageNumber.CURRENT], font: FONT_NAME, size: 20, color: DARK }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
