import {
  AgreementStructuredData,
  AgreementType,
  AgreementYearRentRow,
  CaseTrack,
  NegotiationCase,
} from "@/types/portal";

const RENEWAL_WINDOW_DAYS = 180; // 6 months notice/renewal horizon under Indian commercial leasing practice

function parseIsoDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function addMonths(date: Date, months: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCMonth(copy.getUTCMonth() + months);
  return copy;
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function extractLeaseDatesFromNotes(notes?: string | null): {
  start?: string;
  end?: string;
} {
  if (!notes) return {};
  const match = notes.match(
    /Lease:\s*(\d{4}-\d{2}-\d{2})\s*to\s*(\d{4}-\d{2}-\d{2})/i
  );
  if (!match) return {};
  return { start: match[1], end: match[2] };
}

export function classifySiteLease(input: {
  liveDate?: string | null;
  leaseTermMonths?: number | null;
  leaseEndDate?: string | null;
  notes?: string | null;
  now?: Date;
}): {
  track: CaseTrack;
  leaseEndDate: string;
  daysToExpiry: number | null;
  reason: string;
} {
  const today = input.now ?? new Date();
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate()
  );

  const noteDates = extractLeaseDatesFromNotes(input.notes);
  let endDateObj =
    parseIsoDate(input.leaseEndDate) || parseIsoDate(noteDates.end);

  if (!endDateObj) {
    const startObj =
      parseIsoDate(noteDates.start) || parseIsoDate(input.liveDate);
    const months =
      input.leaseTermMonths && input.leaseTermMonths > 0
        ? input.leaseTermMonths
        : 24;
    if (startObj) {
      endDateObj = addMonths(startObj, months);
    }
  }

  if (!endDateObj) {
    return {
      track: "RENT_NEGOTIATION",
      leaseEndDate: "",
      daysToExpiry: null,
      reason:
        "No expiry within 180 days — classified for Mid-Term Rent Negotiation (TPA Sec. 105 Addendum).",
    };
  }

  const endUtc = endDateObj.getTime();
  const daysToExpiry = Math.round((endUtc - todayUtc) / (1000 * 60 * 60 * 24));
  const resolvedEnd = toIsoDate(endDateObj);

  if (daysToExpiry <= 0) {
    return {
      track: "LEASE_RENEWAL",
      leaseEndDate: resolvedEnd,
      daysToExpiry,
      reason: `Lease expired ${Math.abs(daysToExpiry)} days ago (${resolvedEnd}) — holding over under TPA Sec. 116; requires Lease Renewal Agreement.`,
    };
  }

  if (daysToExpiry <= RENEWAL_WINDOW_DAYS) {
    return {
      track: "LEASE_RENEWAL",
      leaseEndDate: resolvedEnd,
      daysToExpiry,
      reason: `Expires in ${daysToExpiry} days (${resolvedEnd}) — within 180-day Model Tenancy / statutory renewal window.`,
    };
  }

  return {
    track: "RENT_NEGOTIATION",
    leaseEndDate: resolvedEnd,
    daysToExpiry,
    reason: `Active lease (${daysToExpiry} days remaining until ${resolvedEnd}) — eligible for Mid-Term Rent Reduction Addendum.`,
  };
}

export interface LegalTemplateOptions {
  agreementType?: AgreementType;
  effectiveDate?: string;
  renewalMonths?: number;
  noticeDays?: number;
  lockInMonths?: number;
  securityDepositNote?: string;
  specialClauses?: string;
  maskClientIdentity?: boolean;
  agreementMeta?: AgreementStructuredData;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function ordinalSuffix(n: number): string {
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}

export function formatLegalOrdinalDate(raw?: string | null): string {
  if (!raw || !raw.trim()) return "";
  const trimmed = raw.trim();
  const d = parseIsoDate(trimmed);
  if (!d) return trimmed;
  return `${ordinalSuffix(d.getUTCDate())} ${MONTH_NAMES[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
}

export function computeAgreementExpiryDate(
  startIso?: string | null,
  months = 60
): string {
  const start = parseIsoDate(startIso);
  if (!start) return "";
  const end = new Date(start.getTime());
  end.setUTCMonth(end.getUTCMonth() + Math.max(1, months));
  end.setUTCDate(end.getUTCDate() - 1);
  return toIsoDate(end);
}

export function parseEscalationPercent(rule?: string | null): number {
  if (!rule) return 5;
  if (/0%|flat|no\s*esc/i.test(rule)) return 0;
  const m = rule.match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : 5;
}

export function buildYearlyRentSchedule(params: {
  baseRent: number;
  months: number;
  escalationPct: number;
  effectiveDate: string;
  maintenance?: string;
}): AgreementYearRentRow[] {
  const years = Math.max(1, Math.ceil((params.months || 12) / 12));
  const startObj = parseIsoDate(params.effectiveDate);
  const rows: AgreementYearRentRow[] = [];
  let current = Math.max(0, Math.round(params.baseRent));

  for (let i = 1; i <= years; i++) {
    let period = `Year ${i}`;
    if (startObj) {
      const pStart = new Date(startObj.getTime());
      pStart.setUTCFullYear(pStart.getUTCFullYear() + (i - 1));
      const pEnd = new Date(pStart.getTime());
      pEnd.setUTCFullYear(pEnd.getUTCFullYear() + 1);
      pEnd.setUTCDate(pEnd.getUTCDate() - 1);
      period = `${formatLegalOrdinalDate(toIsoDate(pStart))} to ${formatLegalOrdinalDate(toIsoDate(pEnd))}`;
    }
    rows.push({
      yearIndex: i,
      yearLabel: `${ordinalSuffix(i).toUpperCase()} YEAR`,
      period,
      monthlyRent: current,
      maintenance: params.maintenance || "-",
      escalationPct: i === 1 ? params.escalationPct : params.escalationPct,
    });
    if (params.escalationPct > 0) {
      // Round cleanly to nearest 10 matching standard Indian corporate lease tables (e.g. 97,240)
      current = Math.round((current * (1 + params.escalationPct / 100)) / 10) * 10;
    }
  }
  return rows;
}

function deduplicateAddressParts(parts: (string | undefined | null)[]): string {
  const clean: string[] = [];
  for (const raw of parts) {
    const p = (raw || "").trim();
    if (!p) continue;
    const joinedLower = clean.join(", ").toLowerCase();
    if (joinedLower.includes(p.toLowerCase())) continue;
    clean.push(p);
  }
  return clean.join(", ");
}

function splitLandlordNames(raw?: string | null): string[] {
  const s = (raw || "").trim();
  if (!s) return [];
  // Only auto-split when explicit "&" or " and " separates multiple owners
  if (/\s+(?:&|and)\s+/i.test(s)) {
    return s
      .split(/\s+(?:&|and)\s+/i)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  return [s];
}

export interface AutoStampDutyResult {
  yearsCount: number;
  annualRows: { yearLabel: string; monthlyRent: number; annualRent: number }[];
  totalLeaseRent: number;
  avgAnnualRent: number;
  ratePercent: number;
  rawStampDuty: number;
  roundedStampDuty: number;
  roundingNote: string;
}

/**
 * Calculates Indian commercial Lease / Leave & License stamp duty:
 * - Each year's rent * 12 (Yr 1 .. Yr N, e.g. Yr 1..5) -> Total Lease Rent
 * - Average Annual Rent = Total Lease Rent / Years Count
 * - Raw Stamp Duty = Avg Annual Rent * ratePercent (default 1.5%)
 * - Round Figure: snaps to nearest Rs. 1,000 if within +/- Rs. 100, else nearest Rs. 100
 */
export function calculateAutoStampDuty(
  yearlyRents: AgreementYearRentRow[],
  ratePercent = 1.5
): AutoStampDutyResult {
  const targetRows = yearlyRents.slice(0, Math.max(1, yearlyRents.length));
  const annualRows = targetRows.map((r) => ({
    yearLabel: r.yearLabel,
    monthlyRent: r.monthlyRent,
    annualRent: Math.round(r.monthlyRent * 12),
  }));
  const yearsCount = Math.max(1, annualRows.length);
  const totalLeaseRent = annualRows.reduce((sum, r) => sum + r.annualRent, 0);
  const avgAnnualRent = totalLeaseRent / yearsCount;
  const effectiveRate = Number.isFinite(ratePercent) && ratePercent >= 0 ? ratePercent : 1.5;
  const rawStampDuty = (avgAnnualRent * effectiveRate) / 100;

  const nearestThousand = Math.round(rawStampDuty / 1000) * 1000;
  let roundedStampDuty = Math.round(rawStampDuty / 100) * 100;
  let roundingNote = "Rounded to nearest Rs. 100";
  if (Math.abs(rawStampDuty - nearestThousand) <= 100) {
    roundedStampDuty = nearestThousand;
    roundingNote = `Within +/- Rs. 100 of Rs. ${nearestThousand.toLocaleString("en-IN")} -> snapped to Rs. ${nearestThousand.toLocaleString("en-IN")}`;
  }

  return {
    yearsCount,
    annualRows,
    totalLeaseRent,
    avgAnnualRent,
    ratePercent: effectiveRate,
    rawStampDuty,
    roundedStampDuty,
    roundingNote,
  };
}

export function buildDefaultAgreementMeta(
  c: NegotiationCase,
  opts: LegalTemplateOptions = {}
): AgreementStructuredData {
  const saved = opts.agreementMeta || c.agreementMeta || {};
  const agreed = saved.negotiatedMonthlyRent ?? c.agreedRent ?? c.targetRent;
  const effDate =
    opts.effectiveDate?.trim() ||
    saved.effectiveDate?.trim() ||
    c.agreementEffectiveDate?.trim() ||
    c.revisedRentEffectiveDate?.trim() ||
    new Date().toISOString().slice(0, 10);
  const months =
    opts.renewalMonths ?? c.agreementRenewalMonths ?? c.leaseTermMonths ?? 60;
  const escPct =
    saved.escalationPercent ?? parseEscalationPercent(c.escalationRule);
  const expiryDate =
    saved.expiryDate?.trim() || computeAgreementExpiryDate(effDate, months);
  const yearlyRents =
    saved.yearlyRents && saved.yearlyRents.length > 0
      ? saved.yearlyRents
      : buildYearlyRentSchedule({
          baseRent: agreed,
          months,
          escalationPct: escPct,
          effectiveDate: effDate,
          maintenance: saved.maintenancePerMonth || "-",
        });

  const defaultPremisesAddr = deduplicateAddressParts([
    c.propertyAddress,
    c.area,
    c.city,
    c.state,
    c.pincode,
  ]);

  const mask = Boolean(opts.maskClientIdentity);
  const defaultCompanyName = mask
    ? "Verified Corporate Licensee"
    : c.clientAccount?.name || c.clientName || "DAVAINDIA HEALTH MART LIMITED";
  const defaultCompanyReg = mask
    ? "[Registered Office Protected]"
    : c.clientAccount?.registeredAddress || c.clientAccount?.correspondingAddress || "";

  const prevDateFallback = c.liveDate || "";

  const fetchedNames = splitLandlordNames(c.landlordName);
  const primaryLandlordName =
    (saved.landlordName && saved.landlordName.trim()) ||
    fetchedNames[0] ||
    c.landlordName ||
    "";
  const primaryLandlordPan =
    (saved.landlordPan && saved.landlordPan.trim()) || c.landlordPan || "";
  const primaryLandlordGstin =
    (saved.landlordGstin && saved.landlordGstin.trim()) || c.landlordGstin || "";

  const hasSavedNamedLandlords =
    Array.isArray(saved.landlords) &&
    saved.landlords.some((ll) => Boolean(ll.name && ll.name.trim()));

  const normalizedLandlords = hasSavedNamedLandlords
    ? saved.landlords!.map((ll, idx) => ({
        name:
          (ll.name && ll.name.trim()) ||
          fetchedNames[idx] ||
          (idx === 0 ? primaryLandlordName : ""),
        sharePercent:
          typeof ll.sharePercent === "number"
            ? ll.sharePercent
            : Number((100 / saved.landlords!.length).toFixed(2)),
        aadhaar: ll.aadhaar ?? (idx === 0 ? saved.landlordAadhaar ?? "" : ""),
        pan: ll.pan ?? (idx === 0 ? primaryLandlordPan : ""),
        gstin: ll.gstin ?? (idx === 0 ? primaryLandlordGstin : ""),
        age: ll.age ?? (idx === 0 ? saved.landlordAge ?? "" : ""),
        relation: ll.relation ?? (idx === 0 ? saved.landlordRelation ?? "" : ""),
        address: ll.address ?? (idx === 0 ? saved.landlordAddress ?? "" : ""),
        photoBase64:
          ll.photoBase64 ?? (idx === 0 ? saved.landlordPhotoBase64 ?? "" : ""),
        signatureBase64:
          ll.signatureBase64 ??
          (idx === 0 ? saved.landlordSignatureBase64 ?? "" : ""),
      }))
    : fetchedNames.length > 1
    ? fetchedNames.map((nm, idx) => {
        const even = Number((100 / fetchedNames.length).toFixed(2));
        const share =
          idx === fetchedNames.length - 1
            ? Number((100 - even * (fetchedNames.length - 1)).toFixed(2))
            : even;
        return {
          name: nm,
          sharePercent: share,
          aadhaar: idx === 0 ? saved.landlordAadhaar ?? "" : "",
          pan: idx === 0 ? primaryLandlordPan : "",
          gstin: idx === 0 ? primaryLandlordGstin : "",
          age: idx === 0 ? saved.landlordAge ?? "" : "",
          relation: idx === 0 ? saved.landlordRelation ?? "" : "",
          address: idx === 0 ? saved.landlordAddress ?? "" : "",
          photoBase64: idx === 0 ? saved.landlordPhotoBase64 ?? "" : "",
          signatureBase64: idx === 0 ? saved.landlordSignatureBase64 ?? "" : "",
        };
      })
    : [
        {
          name: primaryLandlordName,
          sharePercent: 100,
          aadhaar: saved.landlordAadhaar ?? "",
          pan: primaryLandlordPan,
          gstin: primaryLandlordGstin,
          age: saved.landlordAge ?? "",
          relation: saved.landlordRelation ?? "",
          address: saved.landlordAddress ?? "",
          photoBase64: saved.landlordPhotoBase64 ?? "",
          signatureBase64: saved.landlordSignatureBase64 ?? "",
        },
      ];

  const leadLL = normalizedLandlords[0];
  const parsedRate = Number.parseFloat(String(saved.stampDutyPercent || "1.50"));
  const effectiveStampRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 1.5;
  const autoStamp = calculateAutoStampDuty(yearlyRents, effectiveStampRate);
  const autoStampText = `Rs. ${autoStamp.roundedStampDuty.toLocaleString("en-IN")}/-`;

  return {
    // Leave signing/execution date empty by default so draft remains a clean unexecuted skeleton until filled
    executionDate: saved.executionDate?.trim() || "",
    executionPlace: saved.executionPlace || c.city || "",
    effectiveDate: effDate,
    expiryDate,
    previousAgreementDate: saved.previousAgreementDate || prevDateFallback,
    previousTermStart: saved.previousTermStart || prevDateFallback,
    previousTermEnd: saved.previousTermEnd || c.leaseEndDate || "",
    landlords: normalizedLandlords,
    landlordName: leadLL?.name ?? primaryLandlordName,
    landlordAadhaar: leadLL?.aadhaar ?? "",
    landlordPan: leadLL?.pan ?? primaryLandlordPan,
    landlordGstin: leadLL?.gstin ?? primaryLandlordGstin,
    landlordAge: leadLL?.age ?? "",
    landlordRelation: leadLL?.relation ?? "",
    landlordAddress: leadLL?.address ?? "",
    landlordPhotoBase64: leadLL?.photoBase64 ?? "",
    landlordSignatureBase64: leadLL?.signatureBase64 ?? "",
    titleRecital: saved.titleRecital ?? "",
    companyName: mask ? undefined : (saved.companyName || defaultCompanyName),
    companyActYear: saved.companyActYear || "Companies Act, 2013",
    companyGstin: mask ? undefined : (saved.companyGstin ?? c.clientAccount?.gstin ?? ""),
    companyPan: mask ? undefined : (saved.companyPan ?? c.clientAccount?.pan ?? ""),
    companyRegisteredAddress: mask
      ? undefined
      : (saved.companyRegisteredAddress || defaultCompanyReg),
    authorizedSignatoryName: mask
      ? undefined
      : (saved.authorizedSignatoryName ?? c.clientAccount?.authorizedPerson ?? ""),
    authorizedSignatoryAadhaar: mask ? undefined : (saved.authorizedSignatoryAadhaar ?? ""),
    authorizedSignatoryPan: mask ? undefined : (saved.authorizedSignatoryPan ?? ""),
    authorizedSignatoryRelation: mask ? undefined : (saved.authorizedSignatoryRelation ?? ""),
    authorizedSignatoryAddress: mask ? undefined : (saved.authorizedSignatoryAddress ?? ""),
    authorizedSignatoryPhotoBase64: mask ? undefined : (saved.authorizedSignatoryPhotoBase64 ?? ""),
    authorizedSignatorySignatureBase64: mask ? undefined : (saved.authorizedSignatorySignatureBase64 ?? ""),
    boardResolutionDate: mask ? undefined : (saved.boardResolutionDate ?? ""),
    premisesAddress: saved.premisesAddress || defaultPremisesAddr,
    premisesFloor: saved.premisesFloor || "Ground Floor",
    premisesAreaSqYards:
      saved.premisesAreaSqYards ||
      (c.carpetAreaSqFt ? `${c.carpetAreaSqFt} sq. ft. Carpet Area` : ""),
    carpetAreaSqFt: saved.carpetAreaSqFt ?? c.carpetAreaSqFt,
    businessPurpose:
      saved.businessPurpose ||
      "medical store for sale and distribution of pharmaceutical products, health supplements, medical devices, cosmetics",
    jurisdictionCity: saved.jurisdictionCity || c.city || "",
    propertyBoundaries: saved.propertyBoundaries || "",
    negotiatedMonthlyRent: agreed,
    rentIncludesGst: saved.rentIncludesGst ?? true,
    escalationPercent: escPct,
    maintenancePerMonth: saved.maintenancePerMonth || "-",
    yearlyRents,
    securityDeposit: saved.securityDeposit ?? c.securityDeposit ?? 0,
    sdRefundNoticeDays: saved.sdRefundNoticeDays ?? 60,
    terminationNoticeMonths: saved.terminationNoticeMonths ?? 2,
    stampDutyPercent: saved.stampDutyPercent || "1.50",
    stampDutyOnDeposit: saved.stampDutyOnDeposit || "",
    gstOnStampDutyPercent: saved.gstOnStampDutyPercent || "",
    stampDutyPaidInAgreement: saved.stampDutyPaidInAgreement || autoStampText,
    actualStampDutyPaid: saved.actualStampDutyPaid || autoStampText,
    stampDutyAutoCalculated: saved.stampDutyAutoCalculated ?? true,
    stampDutyCostSharing:
      saved.stampDutyCostSharing ||
      "Stamp Duty & Registration Costs to be borne equally by the Parties (Licensor and Licensee).",
    useCustomDraftBody: Boolean(saved.useCustomDraftBody),
    uploadedDraftFileName: saved.uploadedDraftFileName || "",
    referenceItems: saved.referenceItems || [],
    witness1Name: saved.witness1Name || "",
    witness1Parentage: saved.witness1Parentage || "",
    witness1Address: saved.witness1Address || "",
    witness2Name: saved.witness2Name || "",
    witness2Parentage: saved.witness2Parentage || "",
    witness2Address: saved.witness2Address || "",
  };
}

export function buildLegalAgreementDraft(
  c: NegotiationCase,
  opts: LegalTemplateOptions = {}
): {
  agreementType: AgreementType;
  agreementTitle: string;
  agreementEffectiveDate: string;
  agreementRenewalMonths: number;
  agreementNoticeDays: number;
  agreementLockInMonths: number;
  agreementSecurityDepositNote: string;
  agreementGstMode: "FCM" | "RCM";
  agreementBody: string;
  agreementMeta: AgreementStructuredData;
} {
  const isRenewalTrack = c.caseTrack === "LEASE_RENEWAL";
  const agreementType: AgreementType =
    opts.agreementType ||
    c.agreementType ||
    "LEAVE_AND_LICENSE_AGREEMENT";

  const isRenewal =
    agreementType === "LEASE_RENEWAL_AGREEMENT" ||
    agreementType === "SUPPLEMENTAL_LEASE_AMENDMENT" ||
    (agreementType !== "RENT_REDUCTION_ADDENDUM" &&
      agreementType !== "LEAVE_AND_LICENSE_AGREEMENT" &&
      isRenewalTrack);
  const isLeaveAndLicense = agreementType === "LEAVE_AND_LICENSE_AGREEMENT";
  const isSupplemental = agreementType === "SUPPLEMENTAL_LEASE_AMENDMENT";

  const agreedRent = c.agreedRent ?? c.targetRent;
  const monthlySavings = Math.max(0, c.currentRent - agreedRent);
  const annualSavings = monthlySavings * 12;
  const reductionPct =
    c.currentRent > 0
      ? Number(((monthlySavings / c.currentRent) * 100).toFixed(2))
      : 0;

  const effectiveDate =
    opts.effectiveDate?.trim() ||
    c.agreementEffectiveDate?.trim() ||
    new Date().toISOString().slice(0, 10);

  const renewalMonths =
    opts.renewalMonths ??
    c.agreementRenewalMonths ??
    (isRenewal ? Math.max(12, c.leaseTermMonths || 36) : c.leaseTermMonths || 24);

  const noticeDays =
    opts.noticeDays ?? c.agreementNoticeDays ?? (isRenewal ? 90 : 30);

  const lockInMonths =
    opts.lockInMonths ?? c.agreementLockInMonths ?? (isRenewal ? 12 : 6);

  const gstMode: "FCM" | "RCM" =
    c.landlordGstin && c.landlordGstin.trim().length > 5 ? "FCM" : "RCM";

  const resolvedMeta = buildDefaultAgreementMeta(c, opts);
  const principalRefDate = resolvedMeta.previousAgreementDate
    ? formatLegalOrdinalDate(resolvedMeta.previousAgreementDate)
    : "________________";
  const currentDepositText = `Interest-free refundable Security Deposit as per Principal Agreement dated ${principalRefDate} (carried forward)`;

  const securityDepositNote =
    opts.securityDepositNote?.trim() ||
    c.agreementSecurityDepositNote?.trim() ||
    currentDepositText;

  const lesseeDisplay = opts.maskClientIdentity
    ? "Authorized Commercial Lessee / Licensee (Corporate Signatory Verified)"
    : c.clientAccount
    ? `${c.clientAccount.name}${c.clientAccount.gstin ? ` (GSTIN: ${c.clientAccount.gstin}` : ""}${c.clientAccount.pan ? `, PAN: ${c.clientAccount.pan}` : ""}${c.clientAccount.gstin ? ")" : ""}${c.clientAccount.registeredAddress ? `, Regd. Office: ${c.clientAccount.registeredAddress}` : ""}`
    : `${c.clientName} (Corporate Signatory)`;

  const agreementTitle =
    agreementType === "LEASE_RENEWAL_AGREEMENT"
      ? `COMMERCIAL LEASE RENEWAL AGREEMENT — ${c.propertyCode}`
      : agreementType === "LEAVE_AND_LICENSE_AGREEMENT"
      ? `COMMERCIAL LEAVE AND LICENSE AGREEMENT — ${c.propertyCode}`
      : agreementType === "SUPPLEMENTAL_LEASE_AMENDMENT"
      ? `SUPPLEMENTAL LEASE & RENT AMENDMENT DEED — ${c.propertyCode}`
      : `ADDENDUM TO COMMERCIAL LEASE / RENT REDUCTION DEED — ${c.propertyCode}`;

  const partyFirstLabel = isLeaveAndLicense
    ? "LICENSOR (Landlord / Owner)"
    : "LESSOR (Landlord / Owner)";
  const partySecondLabel = isLeaveAndLicense
    ? "LICENSEE (Corporate Occupant)"
    : "LESSEE (Corporate Tenant)";

  const regClause = isLeaveAndLicense
    ? `Executed under Section 52 of the Indian Easements Act, 1882 as a revocable License strictly for commercial occupation without creating any tenancy or heritable right. Shall be executed on applicable ${c.state || "State"} e-Stamp Paper under the Indian Stamp Act, 1899 and registered with the Sub-Registrar / Rent Authority under the Registration Act, 1908 & State Rent Control / Model Tenancy rules.`
    : isRenewal && renewalMonths >= 12
    ? `Under Section 17(1)(d) & Section 49 of the Registration Act, 1908 and the applicable ${c.state || "State"} Stamp Act (Indian Stamp Act, 1899), since the renewed tenure is ${renewalMonths} months (exceeding 11 months), this Instrument shall be engrossed on proper non-judicial e-Stamp Paper and compulsorily presented for registration before the local Sub-Registrar / Rent Authority within the statutory time limit.`
    : `This Supplementary Addendum modifies solely the monthly rental consideration under Section 105 of the Transfer of Property Act, 1882 and Section 62 of the Indian Contract Act, 1872 without enlarging the demise or causing novation, stamped under Article 5/40 of the applicable ${c.state || "State"} Stamp Act (and endorsed against Master Deed Reg. No. ${c.agreementRegNo || "on record"} where registered).`;

  const tenureClause = isLeaveAndLicense
    ? `The License is granted for a fixed term of ${renewalMonths} months commencing w.e.f. ${effectiveDate} with a mutual lock-in of ${lockInMonths} months and ${noticeDays} days prior written notice under Section 60-63 of the Indian Easements Act, 1882.`
    : agreementType === "LEASE_RENEWAL_AGREEMENT" || isSupplemental
    ? `Upon expiry/completion of the prior term${c.leaseEndDate ? ` (${c.leaseEndDate})` : ""}, this Renewal Instrument supersedes any implied holding over under Section 116 of the Transfer of Property Act, 1882 and establishes a renewed term of ${renewalMonths} months effective ${effectiveDate}, subject to ${lockInMonths} months lock-in and ${noticeDays} days prior written termination/revision notice under Section 106 TPA & Model Tenancy Act.`
    : `All substantive covenants of the Master Lease Deed${c.agreementRegNo ? ` (Reg. No. ${c.agreementRegNo})` : ""}, including ${noticeDays} days notice under Section 106 TPA and ${lockInMonths} months lock-in, shall continue undisturbed and remain binding upon both Parties.`;

  const tdsYearlyThresholdCheck =
    agreedRent * 12 > 240000
      ? `Annualized rent (Rs. ${(agreedRent * 12).toLocaleString("en-IN")}) exceeds the statutory limit of Rs. 2,40,000 under Section 194-I of the Income Tax Act, 1961; ${partySecondLabel.split(" ")[0]} shall deduct TDS @ 10% on Rs. ${agreedRent.toLocaleString("en-IN")}/month and file Form 26Q / issue Form 16A timely.`
      : `TDS applicability under Section 194-I of the Income Tax Act, 1961 shall apply at statutory rates on the revised annual consideration of Rs. ${(agreedRent * 12).toLocaleString("en-IN")}.`;

  const gstClause =
    gstMode === "FCM"
      ? `Forward Charge Mechanism (FCM): ${partyFirstLabel.split(" ")[0]} holds valid GSTIN (${c.landlordGstin}) and shall raise compliant Tax Invoices charging 18% GST on Rs. ${agreedRent.toLocaleString("en-IN")}/month under the CGST Act, 2017.`
      : `Reverse Charge Mechanism (RCM): As Property Owner is unregistered under GST, pursuant to CGST Notification No. 09/2024 on commercial renting of immovable property to a registered person, Tenant/Occupant shall remit 18% GST under RCM via GSTR-3B on Rs. ${agreedRent.toLocaleString("en-IN")}/month.`;

  const cityStateText = `${c.city || "Local Municipal Jurisdiction"}${c.state ? `, ${c.state}` : ""}`;

  const execDateLabel = resolvedMeta.executionDate?.trim()
    ? formatLegalOrdinalDate(resolvedMeta.executionDate)
    : "__________________________";
  const effDateLabel = formatLegalOrdinalDate(effectiveDate);
  const execCityLabel = resolvedMeta.executionPlace || cityStateText;
  const llList =
    resolvedMeta.landlords && resolvedMeta.landlords.length > 0
      ? resolvedMeta.landlords
      : [
          {
            name: resolvedMeta.landlordName || c.landlordName || "Property Owner",
            sharePercent: 100,
            pan: resolvedMeta.landlordPan || c.landlordPan,
            aadhaar: resolvedMeta.landlordAadhaar,
            gstin: c.landlordGstin,
          },
        ];
  const landlordPartySummary =
    llList.length === 1
      ? `${llList[0].name || "Property Owner"}${llList[0].pan ? ` | PAN: ${llList[0].pan}` : ""}${llList[0].aadhaar ? ` | Aadhaar: ${llList[0].aadhaar}` : ""}${llList[0].gstin ? ` | GSTIN: ${llList[0].gstin}` : ""}`
      : llList
          .map(
            (ll, idx) =>
              `(${idx + 1}) ${ll.name || `Co-Owner ${idx + 1}`} (${ll.sharePercent}% Share = Rs. ${Math.round((agreedRent * ll.sharePercent) / 100).toLocaleString("en-IN")}/mo${ll.pan ? `, PAN: ${ll.pan}` : ""})`
          )
          .join("; ");

  const lines = [
    agreementTitle,
    `THIS LEAVE & LICENSE RENEWAL AGREEMENT is made and executed on ${execDateLabel} at ${execCityLabel}, effective from ${effDateLabel}.`,
    ``,
    `1. PARTIES & STATUTORY IDENTIFICATION`,
    `   (a) ${partyFirstLabel}: ${landlordPartySummary}`,
    `   (b) ${partySecondLabel}: ${lesseeDisplay}`,
    ``,
    `2. RECITALS & SCHEDULE OF DEMISED PREMISES`,
    `   - Site Code / Premises: ${c.propertyCode} — ${c.clientName} (${c.premisesType || "Commercial Retail"}${c.carpetAreaSqFt ? `, Carpet Area: ${c.carpetAreaSqFt} sq.ft.` : ""})`,
    `   - Full Premises Address: ${c.propertyAddress}${c.city ? `, ${c.city}` : ""}${c.state ? `, ${c.state}` : ""}${c.pincode ? ` - ${c.pincode}` : ""}${c.wardZone ? ` (Municipal Ward/Zone: ${c.wardZone})` : ""}`,
    `   - Prior Master Instrument Reference: ${c.agreementRegNo ? `Registered Deed / Agreement No. ${c.agreementRegNo}` : `Existing Lease Live Date ${c.liveDate || "on record"}`}${c.leaseEndDate ? ` (Term Ending: ${c.leaseEndDate})` : ""}`,
    ``,
    `3. REVISED COMMERCIAL CONSIDERATION (SECTION 105 TPA / CONTRACT ACT SEC. 62)`,
    `   - Prior Monthly Rent / License Fee: Rs. ${c.currentRent.toLocaleString("en-IN")} per month`,
    `   - Revised & Approved Monthly Consideration: Rs. ${agreedRent.toLocaleString("en-IN")} per month w.e.f. ${effectiveDate} (payable on or before the 7th day of each English calendar month)`,
    `   - Net Negotiated Variation: Rs. ${monthlySavings.toLocaleString("en-IN")}/month (${reductionPct}% reduction; Annual Savings: Rs. ${annualSavings.toLocaleString("en-IN")}/year)`,
    ``,
    `4. TERM, RENEWAL, LOCK-IN & NOTICE PERIOD`,
    `   - ${tenureClause}`,
    ``,
    `5. SECURITY DEPOSIT, STAMP DUTY & STATUTORY REGISTRATION`,
    `   - Security Deposit Covenant: ${securityDepositNote}.`,
    `   - Stamp Duty & Registration: ${regClause}`,
    `   - Execution Cost Sharing: Stamp duty and e-registration charges shall be borne as mutually agreed under Indian Stamp Act rules.`,
    ``,
    `6. TAXATION — INCOME TAX TDS (SEC. 194-I) & GST (CGST ACT 2017)`,
    `   - ${tdsYearlyThresholdCheck}`,
    `   - ${gstClause}`,
    ``,
    `7. STATUTORY JURISDICTION, ARBITRATION & ELECTRONIC VALIDITY`,
    `   - Dispute Resolution: Any dispute arising out of this Instrument shall first be resolved amicably within 30 days, failing which it shall be referred to sole arbitration under the Arbitration and Conciliation Act, 1996, seated at ${cityStateText}, subject to exclusive jurisdiction of the competent courts at ${cityStateText}.`,
    `   - Electronic Execution: Where executed digitally via Aadhaar e-Sign / DSC, this Instrument holds full legal validity under Sections 5 & 10A of the Information Technology Act, 2000.`,
    ...(opts.specialClauses?.trim()
      ? [``, `8. SPECIAL MUTUAL COVENANTS & ESCALATION TERMS`, `   - ${opts.specialClauses.trim()}`]
      : []),
  ];

  return {
    agreementType,
    agreementTitle,
    agreementEffectiveDate: effectiveDate,
    agreementRenewalMonths: renewalMonths,
    agreementNoticeDays: noticeDays,
    agreementLockInMonths: lockInMonths,
    agreementSecurityDepositNote: securityDepositNote,
    agreementGstMode: gstMode,
    agreementBody: lines.join("\n"),
    agreementMeta: resolvedMeta,
  };
}
