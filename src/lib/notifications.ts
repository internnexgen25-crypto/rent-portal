import { prisma } from "@/lib/prisma";
import {
  getActiveUsersByRole,
  isSmtpConfigured,
  sendPortalEmail,
} from "@/lib/mailer";
import { generateLegalAgreementPdf } from "@/lib/pdf";
import { evaluateCaseSla } from "@/lib/sla";
import { NegotiationCase } from "@/types/portal";

function inr(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

function withAliases(user: {
  email: string;
  secondaryEmails?: string | null;
}): string {
  const list = [
    user.email,
    ...((user.secondaryEmails || "")
      .split(/[,\s;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)),
  ];
  return Array.from(new Set(list)).join(", ");
}

function trackLabel(c: NegotiationCase): string {
  return c.caseTrack === "LEASE_RENEWAL"
    ? "Lease Renewal"
    : "Rent Negotiation";
}

function getAgreementDocLabel(c: NegotiationCase): string {
  if (c.agreementType === "LEASE_RENEWAL_AGREEMENT") {
    return "Commercial Lease Renewal Agreement";
  }
  if (c.agreementType === "LEAVE_AND_LICENSE_AGREEMENT") {
    return "Commercial Leave & License Agreement";
  }
  if (c.agreementType === "SUPPLEMENTAL_LEASE_AMENDMENT") {
    return "Supplemental Lease & Rent Amendment Deed";
  }
  return c.caseTrack === "LEASE_RENEWAL"
    ? "Commercial Lease Renewal Agreement"
    : "Commercial Rent Reduction Addendum";
}

export async function notifySiteSubmitted(
  c: NegotiationCase,
  submittedByRole: "CLIENT" | "ADMIN"
): Promise<void> {
  const admins = await getActiveUsersByRole("ADMIN");
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";
  const tLabel = trackLabel(c);

  if (submittedByRole === "CLIENT" && c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, email: true, secondaryEmails: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: withAliases(clientUser),
        subject: `${tLabel} Submitted — ${c.propertyCode} (${c.clientName})`,
        template: {
          badgeText: `${tLabel} Submitted`,
          badgeTone: isRenewal ? "blue" : "orange",
          headline: `${tLabel} Request Received for ${c.propertyCode}`,
          recipientName: clientUser.name,
          intro: `Your ${tLabel.toLowerCase()} request has been logged in Rental Portal. You will automatically receive email alerts on every stage progression.`,
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Case Track", value: tLabel, highlight: true },
            { label: "Premises Name", value: c.clientName },
            {
              label: "Address / City",
              value: `${c.area}${c.city ? `, ${c.city}` : ""}`,
            },
            { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
            {
              label: "Target Rent",
              value: `${inr(c.targetRent)} / mo`,
              highlight: true,
            },
            { label: "Current Stage", value: "Submitted / Pending Review" },
          ],
          noteTitle: "Submitted Remarks",
          noteBody: c.description || undefined,
        },
      }).catch(() => null);
    }
  }

  for (const admin of admins) {
    await sendPortalEmail({
      recipientEmail: admin.email,
      subject:
        submittedByRole === "CLIENT"
          ? `New Client Request — ${c.propertyCode} (${c.clientName})`
          : `New Site Loaded — ${c.propertyCode} (${c.clientName})`,
      template: {
        badgeText:
          submittedByRole === "CLIENT" ? "Client Request" : "Site Loaded",
        badgeTone: "dark",
        headline: `Action Needed: Review ${c.propertyCode}`,
        recipientName: admin.name,
        intro:
          submittedByRole === "CLIENT"
            ? "A corporate client submitted a new site for rent reduction. Assign and activate a negotiator from the Admin dashboard."
            : "A new site was added to Rental Portal.",
        rows: [
          { label: "Site ID", value: c.propertyCode, highlight: true },
          { label: "Premises", value: c.clientName },
          ...(c.clientAccount
            ? [{ label: "Client Company", value: c.clientAccount.name }]
            : []),
          { label: "Locality", value: c.area },
          { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
          { label: "Target Rent", value: `${inr(c.targetRent)} / mo` },
          { label: "Stage", value: c.stage.replace(/_/g, " ") },
        ],
        noteBody: c.description || undefined,
      },
    }).catch(() => null);
  }
}

export async function notifyVendorAssigned(c: NegotiationCase): Promise<void> {
  if (c.assignedVendorId) {
    const vendor = await prisma.user.findUnique({
      where: { id: c.assignedVendorId },
      select: { name: true, email: true },
    });
    if (vendor) {
      await sendPortalEmail({
        recipientEmail: vendor.email,
        subject: `Site Assigned (${c.vendorAccessStatus}) — ${c.propertyCode} (${c.clientName})`,
        template: {
          badgeText:
            c.vendorAccessStatus === "ACTIVE"
              ? "Active Assignment"
              : "Assigned (Locked)",
          badgeTone: c.vendorAccessStatus === "ACTIVE" ? "orange" : "dark",
          headline: `Site ${c.propertyCode} Assigned to You`,
          recipientName: vendor.name,
          intro:
            c.vendorAccessStatus === "ACTIVE"
              ? "Admin assigned and activated this site for your negotiation queue. Submit status updates personally after talking to the landlord."
              : "Admin assigned this site to you. Updates unlock once Admin activates it.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Site Name", value: c.clientName },
            { label: "Landlord Name", value: c.landlordName || "—" },
            { label: "Landlord Contact", value: c.landlordPhone || "—" },
            { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
            {
              label: "Target Rent",
              value: `${inr(c.targetRent)} / mo`,
              highlight: true,
            },
          ],
          footerText:
            "Blind confidentiality policy: Client account details are hidden. Communicate only with the landlord/site contacts listed.",
        },
      }).catch(() => null);
    }
  }

  // Notify Client WITHOUT exposing any Vendor identity
  if (c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, email: true, secondaryEmails: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: withAliases(clientUser),
        subject: `Request Under Review — ${c.propertyCode}`,
        template: {
          badgeText: "Under Review",
          badgeTone: "orange",
          headline: `Negotiation Desk Started Work on ${c.propertyCode}`,
          recipientName: clientUser.name,
          intro:
            "Your rent reduction request has been picked up by the Rental Portal negotiation desk.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Premises", value: c.clientName },
            { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
            { label: "Target Rent", value: `${inr(c.targetRent)} / mo` },
            { label: "Status", value: "Assigned to Negotiation Desk" },
          ],
        },
      }).catch(() => null);
    }
  }
}

export async function notifyStageOutcome(c: NegotiationCase): Promise<void> {
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";
  const tLabel = trackLabel(c);
  const badgeTone =
    c.stage === "APPROVED"
      ? "green"
      : c.stage === "REJECTED"
      ? "red"
      : isRenewal
      ? "blue"
      : c.stage === "NOT_ASSIGNED"
      ? "dark"
      : "orange";
  const stageLabel = c.stage.replace(/_/g, " ");
  const agreed = c.agreedRent ?? c.currentRent;
  const savedMo = Math.max(0, c.currentRent - agreed);
  const pct = c.approvedPercent ?? 0;

  // 1) Email Client on EVERY stage/status change (ZERO Vendor details)
  if (c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, email: true, secondaryEmails: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: withAliases(clientUser),
        subject:
          c.stage === "APPROVED"
            ? `${tLabel} Approved — ${c.propertyCode} (${pct}% Cut)`
            : `${tLabel} Update (${stageLabel}) — ${c.propertyCode}`,
        template: {
          badgeText: `${tLabel} • ${stageLabel}`,
          badgeTone,
          headline:
            c.stage === "APPROVED"
              ? `${tLabel} Approved for ${c.propertyCode}`
              : c.stage === "REJECTED"
              ? `${tLabel} Declined for ${c.propertyCode}`
              : c.stage === "IN_DISCUSSION"
              ? `Site ${c.propertyCode} is In Discussion`
              : `Status Updated to ${stageLabel} for ${c.propertyCode}`,
          recipientName: clientUser.name,
          intro:
            c.stage === "APPROVED"
              ? `Commercial terms have been finalized at ${inr(agreed)}/mo (${pct}% reduction). Legal instrument drafting is next.`
              : c.stage === "REJECTED"
              ? "The landlord declined the proposed commercial terms. Review the status remarks below."
              : c.stage === "IN_DISCUSSION"
              ? "Active discussions are underway with the landlord regarding revised lease terms."
              : `Your site status is now ${stageLabel}.`,
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Case Track", value: tLabel },
            { label: "Premises", value: c.clientName },
            { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
            {
              label: c.stage === "APPROVED" ? "Approved Rent" : "Target / Discussed Rent",
              value: `${inr(c.agreedRent ?? c.targetRent)} / mo`,
              highlight: true,
            },
            { label: "Monthly Savings", value: `${inr(savedMo)} / mo (${pct}%)` },
          ],
          noteTitle: "Status Remarks",
          noteBody: c.description || c.declineReason || undefined,
        },
      }).catch(() => null);
    }
  }

  // 2) Email Admin
  const admins = await getActiveUsersByRole("ADMIN");
  for (const admin of admins) {
    await sendPortalEmail({
      recipientEmail: admin.email,
      subject: `[Admin Alert] ${c.propertyCode} -> ${stageLabel}`,
      template: {
        badgeText: stageLabel,
        badgeTone,
        headline: `${c.propertyCode} Updated to ${stageLabel}`,
        recipientName: admin.name,
        intro: `Negotiator ${c.assignedNegotiator} logged a status update for ${c.clientName}.`,
        rows: [
          { label: "Site ID", value: c.propertyCode, highlight: true },
          ...(c.clientAccount
            ? [{ label: "Client Company", value: c.clientAccount.name }]
            : []),
          { label: "Vendor", value: c.assignedNegotiator },
          { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
          {
            label: "Updated Rent",
            value: `${inr(agreed)} / mo (${pct}% cut)`,
            highlight: true,
          },
        ],
        noteBody: c.description || c.declineReason || undefined,
      },
    }).catch(() => null);
  }

  // 3) If APPROVED, email Accounts team
  if (c.stage === "APPROVED") {
    const accountsUsers = await getActiveUsersByRole("ACCOUNTS");
    for (const acc of accountsUsers) {
      await sendPortalEmail({
        recipientEmail: acc.email,
        subject: `Ready to Invoice — ${c.propertyCode} (${pct}% Cut Approved)`,
        template: {
          badgeText: "Ready to Invoice",
          badgeTone: "green",
          headline: `Generate Rate Invoice for ${c.propertyCode}`,
          recipientName: acc.name,
          intro:
            "A site rent reduction has been approved. Open Accounts & Billing to configure commission rate, conveyance, and GST.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Premises", value: c.clientName },
            { label: "Vendor", value: c.assignedNegotiator },
            { label: "Monthly Savings", value: `${inr(savedMo)} / mo` },
            {
              label: "Annual Savings",
              value: `${inr(savedMo * 12)} / yr`,
              highlight: true,
            },
          ],
        },
      }).catch(() => null);
    }
  }
}

export async function notifyInvoiceEvent(params: {
  billNumber: string;
  caseId: string;
  propertyCode: string;
  clientName: string;
  vendorId: string;
  negotiatorName: string;
  totalBillAmount: number;
  vendorFeeAmount?: number;
  status: string;
  eventType: "INVOICE_GENERATED" | "INVOICE_APPROVED" | "INVOICE_PAID";
}): Promise<void> {
  const vendor = await prisma.user.findUnique({
    where: { id: params.vendorId },
    select: { name: true, email: true },
  });
  const admins = await getActiveUsersByRole("ADMIN");

  const tone =
    params.eventType === "INVOICE_PAID"
      ? "green"
      : params.eventType === "INVOICE_APPROVED"
      ? "orange"
      : "dark";

  for (const r of admins) {
    await sendPortalEmail({
      recipientEmail: r.email,
      subject: `${params.billNumber} (${params.status.replace(/_/g, " ")}) — ${params.propertyCode}`,
      template: {
        badgeText: params.eventType.replace(/_/g, " "),
        badgeTone: tone,
        headline: `Client Invoice ${params.billNumber} — ${inr(params.totalBillAmount)}`,
        recipientName: r.name,
        intro: `Accounts updated client settlement invoice ${params.billNumber} for ${params.clientName}.`,
        rows: [
          { label: "Invoice No", value: params.billNumber, highlight: true },
          { label: "Site ID", value: params.propertyCode },
          { label: "Vendor", value: params.negotiatorName },
          {
            label: "Client Payable (Incl. GST)",
            value: inr(params.totalBillAmount),
            highlight: true,
          },
          ...(typeof params.vendorFeeAmount === "number"
            ? [{ label: "Vendor Payout (3 Mos)", value: inr(params.vendorFeeAmount) }]
            : []),
          { label: "Status", value: params.status.replace(/_/g, " ") },
        ],
      },
    }).catch(() => null);
  }

  // Vendor receives ONLY Vendor's 3-month saved-rent payout — never Client's 6-month charge
  if (vendor && typeof params.vendorFeeAmount === "number") {
    await sendPortalEmail({
      recipientEmail: vendor.email,
      subject: `Vendor Payout Update (${params.status.replace(/_/g, " ")}) — ${params.propertyCode}`,
      template: {
        badgeText: params.eventType.replace(/_/g, " "),
        badgeTone: tone,
        headline: `Vendor Settlement ${params.billNumber} — ${inr(params.vendorFeeAmount)}`,
        recipientName: vendor.name,
        intro: `Accounts updated your 3-month rent-saved vendor settlement for site ${params.propertyCode}.`,
        rows: [
          { label: "Reference No", value: params.billNumber, highlight: true },
          { label: "Site ID", value: params.propertyCode },
          { label: "Basis", value: "Monthly Saved Rent × 3 Months" },
          {
            label: "Vendor Payout Amount",
            value: inr(params.vendorFeeAmount),
            highlight: true,
          },
          { label: "Status", value: params.status.replace(/_/g, " ") },
        ],
      },
    }).catch(() => null);
  }
}

export async function notifyAgreementDrafted(c: NegotiationCase): Promise<void> {
  const admins = await getActiveUsersByRole("ADMIN");
  const agreed = c.agreedRent ?? c.targetRent;
  const docLabel = getAgreementDocLabel(c);
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";

  for (const admin of admins) {
    await sendPortalEmail({
      recipientEmail: admin.email,
      subject: `Admin Approval Needed: ${docLabel} Drafted — ${c.propertyCode}`,
      template: {
        badgeText: isRenewal ? "Lease Renewal Draft" : "Agreement Drafted",
        badgeTone: isRenewal ? "blue" : "orange",
        headline: `Vendor Submitted ${docLabel} for ${c.propertyCode}`,
        recipientName: admin.name,
        intro: `${c.agreementDraftedBy || c.assignedNegotiator} drafted the legal ${docLabel} for ${c.clientName}. Review, approve, and send it to the Client from the Admin Portal.`,
        rows: [
          { label: "Site ID", value: c.propertyCode, highlight: true },
          { label: "Premises", value: c.clientName },
          ...(c.clientAccount
            ? [{ label: "Client Company", value: c.clientAccount.name }]
            : []),
          {
            label: "Track",
            value:
              c.caseTrack === "LEASE_RENEWAL"
                ? "Lease Renewal"
                : "Rent Negotiation",
          },
          { label: "Approved Rent", value: `${inr(agreed)} / mo`, highlight: true },
          {
            label: "Effective Date",
            value: c.agreementEffectiveDate || "Immediate",
          },
          {
            label: "GST Mode",
            value: c.agreementGstMode || "FCM",
          },
        ],
        noteTitle: "Special Covenants / Summary",
        noteBody:
          c.agreementSpecialClauses ||
          `Prepared under Indian Contract Act, TPA Sec. 105/106/116, Registration Act Sec. 17 & Income Tax Sec. 194-I.`,
      },
    }).catch(() => null);
  }
}

export async function notifyAgreementSentToClient(
  c: NegotiationCase
): Promise<void> {
  if (!c.clientUserId) return;
  const clientUser = await prisma.user.findUnique({
    where: { id: c.clientUserId },
    select: { name: true, authorizedPerson: true, email: true, secondaryEmails: true },
  });
  if (!clientUser) return;

  const agreed = c.agreedRent ?? c.targetRent;
  const savedMo = Math.max(0, c.currentRent - agreed);
  const docLabel = getAgreementDocLabel(c);
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";

  await sendPortalEmail({
    recipientEmail: withAliases(clientUser),
    subject: `Client Approval Needed: ${docLabel} Draft Ready — ${c.propertyCode}`,
    template: {
      badgeText: isRenewal
        ? "Lease Renewal Draft For Client Approval"
        : "Rent Addendum Draft For Client Approval",
      badgeTone: isRenewal ? "blue" : "orange",
      headline: `Review & Approve ${docLabel} for ${c.propertyCode}`,
      recipientName: clientUser.authorizedPerson || clientUser.name,
      intro:
        "A legal instrument draft has been uploaded to your Client Portal for verification and final execution approval.",
      rows: [
        { label: "Site ID", value: c.propertyCode, highlight: true },
        { label: "Premises", value: c.clientName },
        { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
        { label: "Revised Rent", value: `${inr(agreed)} / mo`, highlight: true },
        {
          label: "Monthly / Lease-Left Saving",
          value: `${inr(savedMo)}/mo • ${inr(c.savings?.remainingLeaseSavings ?? savedMo * (c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36))} (${c.savings?.remainingLeaseMonths ?? c.leaseTermMonths ?? 36} mos left)`,
        },
        {
          label: "Revised Rent Effective From",
          value: c.revisedRentEffectiveDate || c.agreementEffectiveDate || "Immediate",
        },
      ],
      noteTitle: "Action Required in Client Portal",
      noteBody:
        "Sign into Rental Portal -> Agreements to review the full draft and click Approve & Execute.",
    },
  }).catch(() => null);
}

export async function notifyAgreementApprovedAndSent(
  c: NegotiationCase
): Promise<void> {
  const agreed = c.agreedRent ?? c.targetRent;
  const savedMo = Math.max(0, c.currentRent - agreed);
  const pct = c.approvedPercent ?? 0;
  const docLabel = getAgreementDocLabel(c);
  const isRenewal = c.caseTrack === "LEASE_RENEWAL";

  let attachedPdfBuffer: Buffer | null = null;
  try {
    const pdfBytes = await generateLegalAgreementPdf(c, {
      clientLetterheadSpace: true,
    });
    attachedPdfBuffer = Buffer.from(pdfBytes);
  } catch {
    attachedPdfBuffer = null;
  }

  const pdfAttachments = attachedPdfBuffer
    ? [
        {
          filename: `Legal-Instrument-${c.propertyCode}.pdf`,
          content: attachedPdfBuffer,
          contentType: "application/pdf",
        },
      ]
    : undefined;

  // 1) Email Client (if linked) with full approved legal agreement summary & Blank-Letterhead PDF
  if (c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, authorizedPerson: true, email: true, secondaryEmails: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: withAliases(clientUser),
        subject: `Executed & Approved: ${docLabel} — ${c.propertyCode}`,
        attachments: pdfAttachments,
        template: {
          badgeText: isRenewal
            ? "Lease Renewal Agreement Approved"
            : "Agreement Approved & Sent",
          badgeTone: isRenewal ? "blue" : "green",
          headline: `${docLabel} Ready for ${c.propertyCode}`,
          recipientName: clientUser.authorizedPerson || clientUser.name,
          intro:
            "Your approved commercial lease instrument has been reviewed by Admin and is attached as an official PDF formatted with blank top margin space for printing directly on your company letterhead.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Premises", value: c.clientName },
            { label: "Track", value: trackLabel(c) },
            { label: "Instrument Type", value: docLabel },
            { label: "Before Rent", value: `${inr(c.currentRent)} / mo` },
            {
              label: "Approved Rent",
              value: `${inr(agreed)} / mo (${pct}% saved)`,
              highlight: true,
            },
            { label: "Annual Savings", value: `${inr(savedMo * 12)} / yr` },
            {
              label: "Effective / Tenure",
              value: `${c.agreementEffectiveDate || "-"} • ${c.agreementRenewalMonths || c.leaseTermMonths} months`,
            },
            {
              label: "GST & TDS Rule",
              value: `18% GST (${c.agreementGstMode || "FCM"}) • TDS Sec. 194-I @ 10%`,
            },
          ],
          noteTitle: "Legal Instrument Clauses",
          noteBody: c.agreementBody || c.agreementSpecialClauses || undefined,
          footerText:
            "The attached PDF leaves top space blank intentionally for your Company Letterhead. You can also download it anytime from your Client Portal -> My Sites.",
        },
      }).catch(() => null);
    }
  }

  // 2) Email Admins for archive copy
  const admins = await getActiveUsersByRole("ADMIN");
  for (const admin of admins) {
    await sendPortalEmail({
      recipientEmail: admin.email,
      subject: `Sent to Client: ${docLabel} — ${c.propertyCode}`,
      attachments: pdfAttachments,
      template: {
        badgeText: "Sent to Client",
        badgeTone: "green",
        headline: `Dispatched ${docLabel} for ${c.propertyCode}`,
        recipientName: admin.name,
        intro: `Admin (${c.agreementApprovedBy || "Admin"}) approved and sent the blank-letterhead official instrument for ${c.clientName}.`,
        rows: [
          { label: "Site ID", value: c.propertyCode, highlight: true },
          ...(c.clientAccount
            ? [{ label: "Client Company", value: c.clientAccount.name }]
            : []),
          { label: "Approved Rent", value: `${inr(agreed)} / mo (${pct}% saved)` },
          { label: "Drafted By", value: c.agreementDraftedBy || c.assignedNegotiator },
        ],
      },
    }).catch(() => null);
  }

  // 3) Confirm to Vendor (without exposing Client PII)
  if (c.assignedVendorId) {
    const vendor = await prisma.user.findUnique({
      where: { id: c.assignedVendorId },
      select: { name: true, email: true },
    });
    if (vendor) {
      await sendPortalEmail({
        recipientEmail: vendor.email,
        subject: `Admin Approved Your Draft: ${docLabel} — ${c.propertyCode}`,
        template: {
          badgeText: "Draft Approved",
          badgeTone: "green",
          headline: `Your Agreement Draft Was Approved for ${c.propertyCode}`,
          recipientName: vendor.name,
          intro:
            "Admin verified your Agreement & Addendum draft and dispatched it to the site owner. You can view the executed copy status inside your Vendor Portal.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Premises", value: c.clientName },
            { label: "Approved Rent", value: `${inr(agreed)} / mo (${pct}% saved)` },
            {
              label: "Approved By",
              value: c.agreementApprovedBy || "Rental Portal Admin",
            },
          ],
        },
      }).catch(() => null);
    }
  }
}

export interface NotificationDeliveryReport {
  smtpConfigured: boolean;
  sent: number;
  failed: number;
  recipients: string[];
  errors: string[];
  criticalCount: number;
  hotCount: number;
  warmCount: number;
  pendingAgreementsCount: number;
}

export async function notifySlaHeatReport(
  cases: NegotiationCase[]
): Promise<NotificationDeliveryReport> {
  const nowMs = Date.now();
  const slaItems = cases.map((c) => evaluateCaseSla(c, nowMs));

  const critical = slaItems.filter((s) => s.heatTier === "CRITICAL");
  const hot = slaItems.filter((s) => s.heatTier === "HOT");
  const warm = slaItems.filter((s) => s.heatTier === "WARM");
  const pendingAgreements = cases.filter(
    (c) => c.agreementStatus === "PENDING_ADMIN"
  );

  const report: NotificationDeliveryReport = {
    smtpConfigured: isSmtpConfigured(),
    sent: 0,
    failed: 0,
    recipients: [],
    errors: [],
    criticalCount: critical.length,
    hotCount: hot.length,
    warmCount: warm.length,
    pendingAgreementsCount: pendingAgreements.length,
  };

  if (!report.smtpConfigured) {
    report.errors.push(
      "SMTP is not configured (set SMTP_USER and SMTP_PASS in environment variables)."
    );
    return report;
  }

  // 1) Email each Vendor who has Critical / Hot / Warm SLA action items
  const urgentByVendor = new Map<string, typeof slaItems>();
  for (const item of [...critical, ...hot, ...warm]) {
    if (!item.assignedVendorId) continue;
    const list = urgentByVendor.get(item.assignedVendorId) || [];
    list.push(item);
    urgentByVendor.set(item.assignedVendorId, list);
  }

  for (const [vendorId, items] of urgentByVendor.entries()) {
    const vendor = await prisma.user.findUnique({
      where: { id: vendorId },
      select: { id: true, name: true, email: true, active: true },
    });
    if (!vendor || !vendor.active) continue;

    const critCount = items.filter((i) => i.heatTier === "CRITICAL").length;
    const hotCount = items.filter((i) => i.heatTier === "HOT").length;

    try {
      await sendPortalEmail({
        recipientEmail: vendor.email,
        strict: true,
        subject:
          critCount > 0
            ? `[SLA Alert: ${critCount} Overdue] Action Needed on Assigned Sites`
            : `[SLA Reminder] ${items.length} Assigned Site(s) Approaching Deadline`,
        template: {
          badgeText: critCount > 0 ? "SLA Overdue Alert" : "SLA Due Reminder",
          badgeTone: critCount > 0 ? "red" : "orange",
          headline: `${items.length} Assigned Store(s) Require Negotiation Update`,
          recipientName: vendor.name,
          intro:
            "Per Rental Portal SLA rules, newly assigned stores must be updated to In Discussion within 48 hours, and closed (Approved / Rejected) within 7–8 days.",
          rows: items.slice(0, 8).map((i) => ({
            label: `${i.propertyCode} (${i.stage.replace(/_/g, " ")})`,
            value: `${i.remainingLabel}`,
            highlight: i.heatTier === "CRITICAL" || i.heatTier === "HOT",
          })),
          noteTitle: "Priority Summary",
          noteBody: `${critCount} Overdue (>48h / >8d), ${hotCount} Closing Window, ${
            items.length - critCount - hotCount
          } Warm. Log into Vendor Portal -> Stores to update call & rent status.`,
          footerText:
            "Blind confidentiality policy: Communicate strictly with landlord/store contacts listed.",
        },
      });
      report.sent += 1;
      report.recipients.push(`${vendor.name} (${vendor.email})`);
    } catch (err) {
      report.failed += 1;
      report.errors.push(
        `Vendor ${vendor.email}: ${
          err instanceof Error ? err.message : "SMTP error"
        }`
      );
    }
  }

  // 2) Email Admin Executive SLA Heatmap & Pending Agreements Digest
  const admins = await getActiveUsersByRole("ADMIN");
  const urgentTop = [...critical, ...hot, ...warm].slice(0, 8);
  for (const admin of admins) {
    try {
      await sendPortalEmail({
        recipientEmail: admin.email,
        strict: true,
        subject: `[Admin SLA Report] ${critical.length} Critical • ${hot.length} Due • ${pendingAgreements.length} Agreements Pending`,
        template: {
          badgeText: critical.length > 0 ? "SLA Heat Alert" : "Daily SLA Report",
          badgeTone: critical.length > 0 ? "red" : "dark",
          headline: `Portfolio SLA Heat & Notification Report`,
          recipientName: admin.name,
          intro:
            "Automated summary of store SLA deadlines (48h move to In Discussion, 7–8d final approval/rejection) and pending legal approvals.",
          rows: [
            {
              label: "Critical Breach (>48h or >8d)",
              value: `${critical.length} sites`,
              highlight: critical.length > 0,
            },
            {
              label: "Hot / Closing Window (36–48h / 7–8d)",
              value: `${hot.length} sites`,
              highlight: hot.length > 0,
            },
            { label: "Warm Watch", value: `${warm.length} sites` },
            {
              label: "Agreements Pending Approval",
              value: `${pendingAgreements.length} drafts`,
              highlight: pendingAgreements.length > 0,
            },
            ...urgentTop.map((u) => ({
              label: `${u.propertyCode} • ${u.assignedNegotiator}`,
              value: u.remainingLabel,
              highlight: u.heatTier === "CRITICAL",
            })),
          ],
          footerText:
            "Open Admin Portal -> Overview -> SLA Heatmap to inspect or nudge assigned vendors.",
        },
      });
      report.sent += 1;
      report.recipients.push(`Admin (${admin.email})`);
    } catch (err) {
      report.failed += 1;
      report.errors.push(
        `Admin ${admin.email}: ${
          err instanceof Error ? err.message : "SMTP error"
        }`
      );
    }
  }

  return report;
}

export async function notifyLeaseRenewalApproaching(
  cases: NegotiationCase[],
  specificCaseId?: string,
  options?: {
    triggeredByRole?: "CLIENT" | "ADMIN";
    actorName?: string;
    confirmed?: boolean;
  }
): Promise<NotificationDeliveryReport> {
  const nearExpiry = cases.filter((c) => {
    if (specificCaseId && c.id !== specificCaseId) return false;
    if (c.stage === "REJECTED") return false;
    return typeof c.daysToExpiry === "number" && c.daysToExpiry <= 125;
  });

  const report: NotificationDeliveryReport = {
    smtpConfigured: isSmtpConfigured(),
    criticalCount: nearExpiry.length,
    hotCount: 0,
    warmCount: 0,
    pendingAgreementsCount: 0,
    sent: 0,
    failed: 0,
    recipients: [],
    errors: [],
  };

  if (nearExpiry.length === 0) return report;

  const isConfirmed = Boolean(options?.confirmed);
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // 1) Notify owning Client users (In-App + Email)
  const clientUserIds = Array.from(
    new Set(nearExpiry.map((c) => c.clientUserId).filter((id): id is string => Boolean(id)))
  );
  const clientUsers =
    clientUserIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: clientUserIds }, active: true },
          select: { id: true, name: true, email: true, secondaryEmails: true },
        })
      : [];

  for (const cu of clientUsers) {
    const ownedNear = nearExpiry.filter((c) => c.clientUserId === cu.id);
    if (ownedNear.length === 0) continue;

    // Create in-app notification for client (deduped in 24h window unless explicit confirm)
    const existingNotif = !isConfirmed
      ? await prisma.inAppNotification.findFirst({
          where: {
            targetUserId: cu.id,
            category: "EXPIRY",
            createdAt: { gte: since24h },
          },
        })
      : null;

    if (!existingNotif) {
      await prisma.inAppNotification
        .create({
          data: {
            targetRole: "CLIENT",
            targetUserId: cu.id,
            caseId: ownedNear[0].id,
            title: isConfirmed
              ? `Lease Renewal Confirmed with Admin (${ownedNear[0].propertyCode})`
              : `${ownedNear.length} Store(s) Lease Renewal Near (< 4 Months)`,
            message: isConfirmed
              ? `Your lease renewal confirmation for ${ownedNear[0].propertyCode} (${ownedNear[0].clientName}) has been sent to Admin.`
              : `${ownedNear.map((x) => `${x.propertyCode} (${x.daysToExpiry ?? 0}d left)`).join(", ")} — please confirm renewal with Admin.`,
            category: "EXPIRY",
            linkTab: "sites",
          },
        })
        .catch(() => null);
    }

    if (report.smtpConfigured) {
      const targetEmails = Array.from(
        new Set([
          cu.email,
          ...((cu.secondaryEmails || "")
            .split(/[,\s;]+/)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)),
        ])
      );
      for (const recipientEmail of targetEmails) {
        try {
          await sendPortalEmail({
            recipientEmail,
            strict: true,
            subject: isConfirmed
              ? `[Renewal Confirmed] ${ownedNear[0].propertyCode} — Lease Renewal Initiated with Admin`
              : `[Lease Renewal Near — Confirm With Admin] ${ownedNear.length} Store(s) Expiring Within 4 Months`,
            template: {
              badgeText: isConfirmed
                ? "Lease Renewal Confirmed"
                : "4-Month Lease Expiry Alert",
              badgeTone: isConfirmed ? "green" : "orange",
              headline: isConfirmed
                ? "Lease Renewal Confirmed & Admin Notified"
                : "Lease Renewal Approaching — Confirm With Admin",
              recipientName: cu.name,
              intro: isConfirmed
                ? "Your lease renewal confirmation has been recorded and forwarded to the Rental Portal Admin & Legal Desk to begin landlord discussions and agreement drafting."
                : "Your commercial lease agreement(s) below have less than 4 months (125 days) remaining before expiry. Please log in to your Client Portal and confirm lease renewal with Admin.",
              rows: ownedNear.slice(0, 10).map((c) => ({
                label: `${c.propertyCode} • ${c.clientName}`,
                value: `Ends ${c.leaseEndDate || "Soon"} (${c.daysToExpiry ?? 0}d left) • Rent ${inr(c.currentRent)}/mo`,
                highlight: true,
              })),
              footerText:
                "Open Client Portal -> My Sites (or click Confirm Renewal in the popup) to lock in timely lease renewal.",
            },
          });
          report.sent += 1;
          report.recipients.push(`Client (${recipientEmail})`);
        } catch (err) {
          report.failed += 1;
          report.errors.push(
            `Client ${recipientEmail}: ${err instanceof Error ? err.message : "SMTP error"}`
          );
        }
      }
    }
  }

  // 2) Notify Admin users (In-App + Email)
  const admins = await getActiveUsersByRole("ADMIN");
  if (admins.length > 0) {
    const existingAdminNotif = !isConfirmed
      ? await prisma.inAppNotification.findFirst({
          where: {
            targetRole: "ADMIN",
            category: "EXPIRY",
            createdAt: { gte: since24h },
          },
        })
      : null;

    if (!existingAdminNotif) {
      await prisma.inAppNotification
        .create({
          data: {
            targetRole: "ADMIN",
            caseId: nearExpiry[0].id,
            title:
              isConfirmed && options?.triggeredByRole === "CLIENT"
                ? `Client Confirmed Lease Renewal — ${nearExpiry[0].propertyCode}`
                : `${nearExpiry.length} Site(s) Within 4 Months of Lease End`,
            message:
              isConfirmed && options?.triggeredByRole === "CLIENT"
                ? `${options.actorName || "Client"} confirmed 4-month lease renewal for ${nearExpiry[0].propertyCode} (${nearExpiry[0].clientName}).`
                : `Stores nearing lease expiry (<= 125 days): ${nearExpiry.map((x) => `${x.propertyCode} (${x.daysToExpiry ?? 0}d)`).join(", ")}.`,
            category: "EXPIRY",
          },
        })
        .catch(() => null);
    }
  }

  if (!report.smtpConfigured) {
    report.errors.push("SMTP not configured.");
    return report;
  }

  for (const admin of admins) {
    try {
      await sendPortalEmail({
        recipientEmail: admin.email,
        strict: true,
        subject:
          isConfirmed && options?.triggeredByRole === "CLIENT"
            ? `[Client Confirmed Renewal] ${nearExpiry[0].propertyCode} (${nearExpiry[0].clientName})`
            : `[Lease Renewal Near — Confirm Action] ${nearExpiry.length} Site(s) Within 4 Months of Lease End`,
        template: {
          badgeText:
            isConfirmed && options?.triggeredByRole === "CLIENT"
              ? "Client Renewal Confirmation"
              : "4-Month Pre-Expiry Alert",
          badgeTone:
            isConfirmed && options?.triggeredByRole === "CLIENT" ? "green" : "orange",
          headline:
            isConfirmed && options?.triggeredByRole === "CLIENT"
              ? `Client Confirmed Lease Renewal for ${nearExpiry[0].propertyCode}`
              : "Lease Renewal Approaching — Admin Confirmation Needed",
          recipientName: admin.name,
          intro:
            isConfirmed && options?.triggeredByRole === "CLIENT"
              ? `${options.actorName || "The Client"} clicked Confirm Lease Renewal in the Client Portal for the site below. Please initiate lease renewal negotiation & agreement drafting.`
              : "The following commercial site(s) have less than 4 months (125 days) remaining before Lease End Date. Please confirm Lease Renewal workflow in the Admin Portal.",
          rows: nearExpiry.slice(0, 10).map((c) => ({
            label: `${c.propertyCode} • ${c.clientName}`,
            value: `Ends ${c.leaseEndDate || "Soon"} (${c.daysToExpiry ?? 0}d left) • Rent ${inr(c.currentRent)}/mo`,
            highlight: true,
          })),
          footerText:
            "Open Admin Portal -> Lease Renewal Desk to progress this renewal cleanly.",
        },
      });
      report.sent += 1;
      report.recipients.push(`Admin (${admin.email})`);
    } catch (err) {
      report.failed += 1;
      report.errors.push(
        `Admin ${admin.email}: ${err instanceof Error ? err.message : "SMTP error"}`
      );
    }
  }

  return report;
}
