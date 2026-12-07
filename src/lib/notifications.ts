import { prisma } from "@/lib/prisma";
import { getActiveUsersByRole, sendPortalEmail } from "@/lib/mailer";
import { NegotiationCase } from "@/types/portal";

function inr(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export async function notifySiteSubmitted(
  c: NegotiationCase,
  submittedByRole: "CLIENT" | "ADMIN"
): Promise<void> {
  const admins = await getActiveUsersByRole("ADMIN");

  if (submittedByRole === "CLIENT" && c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, email: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: clientUser.email,
        subject: `Request Submitted — ${c.propertyCode} (${c.clientName})`,
        template: {
          badgeText: "Request Submitted",
          badgeTone: "orange",
          headline: `Rent Reduction Request Received for ${c.propertyCode}`,
          recipientName: clientUser.name,
          intro:
            "Your rent reduction request has been submitted to Rental Portal. You will receive email updates as negotiation progresses.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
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
            { label: "Current Stage", value: "Pending Review" },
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
      select: { name: true, email: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: clientUser.email,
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
  if (
    c.stage !== "IN_DISCUSSION" &&
    c.stage !== "APPROVED" &&
    c.stage !== "REJECTED"
  ) {
    return;
  }

  const badgeTone =
    c.stage === "APPROVED" ? "green" : c.stage === "REJECTED" ? "red" : "orange";
  const stageLabel = c.stage.replace(/_/g, " ");
  const agreed = c.agreedRent ?? c.currentRent;
  const savedMo = Math.max(0, c.currentRent - agreed);
  const pct = c.approvedPercent ?? 0;

  // 1) Email Client (ZERO Vendor details)
  if (c.clientUserId) {
    const clientUser = await prisma.user.findUnique({
      where: { id: c.clientUserId },
      select: { name: true, email: true },
    });
    if (clientUser) {
      await sendPortalEmail({
        recipientEmail: clientUser.email,
        subject:
          c.stage === "APPROVED"
            ? `Rent Reduction Approved! — ${c.propertyCode} (${pct}% Cut)`
            : `Rent Status Update: ${stageLabel} — ${c.propertyCode}`,
        template: {
          badgeText: stageLabel,
          badgeTone,
          headline:
            c.stage === "APPROVED"
              ? `Rent Reduction Approved for ${c.propertyCode}`
              : c.stage === "REJECTED"
              ? `Request Declined for ${c.propertyCode}`
              : `Site ${c.propertyCode} is In Discussion`,
          recipientName: clientUser.name,
          intro:
            c.stage === "APPROVED"
              ? `Good news! Landlord approval has been finalized at ${inr(agreed)}/mo (${pct}% reduction).`
              : c.stage === "REJECTED"
              ? "The landlord declined the proposed reduction terms. Review the remarks below."
              : "Negotiations are actively underway with the landlord desk.",
          rows: [
            { label: "Site ID", value: c.propertyCode, highlight: true },
            { label: "Premises", value: c.clientName },
            { label: "Existing Rent", value: `${inr(c.currentRent)} / mo` },
            {
              label: c.stage === "APPROVED" ? "Approved Rent" : "Proposed Rent",
              value: `${inr(agreed)} / mo`,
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
  status: string;
  eventType: "INVOICE_GENERATED" | "INVOICE_APPROVED" | "INVOICE_PAID";
}): Promise<void> {
  const vendor = await prisma.user.findUnique({
    where: { id: params.vendorId },
    select: { name: true, email: true },
  });
  const admins = await getActiveUsersByRole("ADMIN");
  const recipients = [...(vendor ? [vendor] : []), ...admins];

  const tone =
    params.eventType === "INVOICE_PAID"
      ? "green"
      : params.eventType === "INVOICE_APPROVED"
      ? "orange"
      : "dark";

  for (const r of recipients) {
    await sendPortalEmail({
      recipientEmail: r.email,
      subject: `${params.billNumber} (${params.status.replace(/_/g, " ")}) — ${params.propertyCode}`,
      template: {
        badgeText: params.eventType.replace(/_/g, " "),
        badgeTone: tone,
        headline: `Invoice ${params.billNumber} — ${inr(params.totalBillAmount)}`,
        recipientName: r.name,
        intro: `Accounts updated settlement invoice ${params.billNumber} for ${params.clientName}.`,
        rows: [
          { label: "Invoice No", value: params.billNumber, highlight: true },
          { label: "Site ID", value: params.propertyCode },
          { label: "Vendor", value: params.negotiatorName },
          {
            label: "Total Payable (Incl. GST)",
            value: inr(params.totalBillAmount),
            highlight: true,
          },
          { label: "Status", value: params.status.replace(/_/g, " ") },
        ],
      },
    }).catch(() => null);
  }
}
