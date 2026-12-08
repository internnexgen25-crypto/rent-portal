import { AgreementType, CaseTrack, NegotiationCase } from "@/types/portal";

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
} {
  const isRenewalTrack = c.caseTrack === "LEASE_RENEWAL";
  const agreementType: AgreementType =
    opts.agreementType ||
    c.agreementType ||
    (isRenewalTrack ? "LEASE_RENEWAL_AGREEMENT" : "RENT_REDUCTION_ADDENDUM");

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

  const maxAllowedDeposit = agreedRent * 6;
  const currentDepositText = c.securityDeposit
    ? `Rs. ${c.securityDeposit.toLocaleString("en-IN")} (within 6-month commercial cap of Rs. ${maxAllowedDeposit.toLocaleString("en-IN")} under Model Tenancy Act, 2021 Sec. 11)`
    : `Interest-free refundable Security Deposit capped at max 6 months revised rent (Rs. ${maxAllowedDeposit.toLocaleString("en-IN")}), refundable within 30 days of peaceful handover under Model Tenancy Act, 2021 Sec. 11(2)`;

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

  const lines = [
    agreementTitle,
    `THIS DEED IS EXECUTED on this ____ day of __________, ______ at ${cityStateText}, to be effective from ${effectiveDate}.`,
    ``,
    `1. PARTIES & STATUTORY IDENTIFICATION`,
    `   (a) ${partyFirstLabel}: ${c.landlordName || "Property Owner"}${c.landlordPan ? ` | PAN: ${c.landlordPan}` : ""}${c.landlordGstin ? ` | GSTIN: ${c.landlordGstin}` : " | GST Status: Unregistered"}`,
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
  };
}
