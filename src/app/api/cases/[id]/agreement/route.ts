import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord, redactCaseForRole } from "@/lib/store";
import { buildLegalAgreementDraft } from "@/lib/leaseClassifier";
import {
  notifyAgreementApprovedAndSent,
  notifyAgreementDrafted,
  notifyAgreementSentToClient,
} from "@/lib/notifications";

const AgreementSchema = z.object({
  agreementType: z
    .enum([
      "RENT_REDUCTION_ADDENDUM",
      "LEASE_RENEWAL_AGREEMENT",
      "LEAVE_AND_LICENSE_AGREEMENT",
      "SUPPLEMENTAL_LEASE_AMENDMENT",
    ])
    .optional(),
  agreementTitle: z.string().trim().min(5).optional(),
  agreementEffectiveDate: z.string().trim().optional(),
  agreementRenewalMonths: z.number().int().min(1).max(360).optional(),
  agreementNoticeDays: z.number().int().min(7).max(365).optional(),
  agreementLockInMonths: z.number().int().min(0).max(120).optional(),
  agreementSecurityDepositNote: z.string().trim().optional(),
  agreementSpecialClauses: z.string().trim().optional(),
  agreementBody: z.string().trim().min(20).optional(),
  approveAndSend: z.boolean().optional(),
  sendToClient: z.boolean().optional(),
  clientApprove: z.boolean().optional(),
  clientRequestRevision: z.boolean().optional(),
  revisionNotes: z.string().trim().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const found = await prisma.negotiationCase.findUnique({
    where: { id },
    include: CASE_INCLUDE,
  });
  if (!found) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  if (user.role === "VENDOR" && found.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "CLIENT" && found.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const mapped = mapCaseRecord(found);
  const template = buildLegalAgreementDraft(mapped, {
    maskClientIdentity: user.role === "VENDOR",
  });

  return NextResponse.json({
    case: redactCaseForRole(mapped, user.role),
    template,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "ACCOUNTS") {
    return NextResponse.json(
      { error: "Accounts cannot draft or execute legal agreements." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const found = await prisma.negotiationCase.findUnique({
    where: { id },
    include: CASE_INCLUDE,
  });
  if (!found) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  const json = await req.json().catch(() => null);
  const parsed = AgreementSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid agreement payload." },
      { status: 400 }
    );
  }
  const body = parsed.data;

  // CLIENT: Can review drafts sent to them (SENT_TO_CLIENT) and Approve & Execute OR Request Revisions
  if (user.role === "CLIENT") {
    if (found.clientUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!body.clientApprove && !body.clientRequestRevision) {
      return NextResponse.json(
        { error: "Client can only approve executed draft or request revision." },
        { status: 403 }
      );
    }
    if (found.agreementStatus !== "SENT_TO_CLIENT") {
      return NextResponse.json(
        { error: "No pending draft is currently awaiting Client approval." },
        { status: 400 }
      );
    }

    const isApprove = Boolean(body.clientApprove);
    const updatedClientAction = await prisma.negotiationCase.update({
      where: { id },
      data: {
        agreementStatus: isApprove ? "APPROVED_SENT" : "PENDING_ADMIN",
        ...(isApprove
          ? {
              stage: "APPROVED",
              agreementApprovedBy: user.name,
              agreementApprovedAt: new Date(),
              ...(found.revisedRentEffectiveDate
                ? {}
                : { revisedRentEffectiveDate: found.agreementEffectiveDate }),
            }
          : {}),
        auditTrail: {
          create: {
            actor: user.name,
            actorRole: "CLIENT",
            action: isApprove
              ? "AGREEMENT_APPROVED_SENT"
              : "AGREEMENT_REVISION_REQUESTED",
            detail: isApprove
              ? `Client approved and executed ${found.agreementTitle || "Legal Instrument"} in portal.`
              : `Client requested draft changes: ${body.revisionNotes || "Needs review"}.`,
          },
        },
      },
      include: CASE_INCLUDE,
    });

    const mappedClient = mapCaseRecord(updatedClientAction);
    if (isApprove) {
      await notifyAgreementApprovedAndSent(mappedClient);
    }
    return NextResponse.json({
      case: redactCaseForRole(mappedClient, "CLIENT"),
    });
  }

  // LEASE_RENEWAL allows preparing agreement drafts even if rent was not negotiated down (0% cut renewal)
  if (found.stage !== "APPROVED" && found.caseTrack !== "LEASE_RENEWAL") {
    return NextResponse.json(
      {
        error:
          "Rent Reduction Addendums can be drafted once rent is Approved (or for Lease Renewal track).",
      },
      { status: 400 }
    );
  }

  if (user.role === "VENDOR") {
    if (found.assignedVendorId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (found.vendorAccessStatus !== "ACTIVE") {
      return NextResponse.json(
        { error: "Site access is locked/paused by Admin." },
        { status: 403 }
      );
    }
  }

  const mappedExisting = mapCaseRecord(found);
  const fallbackTemplate = buildLegalAgreementDraft(mappedExisting, {
    agreementType: body.agreementType,
    effectiveDate: body.agreementEffectiveDate,
    renewalMonths: body.agreementRenewalMonths,
    noticeDays: body.agreementNoticeDays,
    lockInMonths: body.agreementLockInMonths,
    securityDepositNote: body.agreementSecurityDepositNote,
    specialClauses: body.agreementSpecialClauses,
    maskClientIdentity: false,
  });

  const isApproveAndSend = user.role === "ADMIN" && Boolean(body.approveAndSend);
  const isSendToClient =
    user.role === "ADMIN" && Boolean(body.sendToClient) && !isApproveAndSend;

  const maskedPlaceholders = [
    "Authorized Commercial Lessee / Licensee (Corporate Signatory Verified)",
    "Authorized Commercial Lessee (Identity Verified by Rental Portal Admin)",
    "Authorized Corporate Lessee",
    "[Verified Corporate Signatory]",
  ];
  const realLessee = mappedExisting.clientAccount
    ? `${mappedExisting.clientAccount.name}${
        mappedExisting.clientAccount.gstin
          ? ` (GSTIN: ${mappedExisting.clientAccount.gstin}`
          : ""
      }${
        mappedExisting.clientAccount.pan
          ? `${mappedExisting.clientAccount.gstin ? ", " : " ("}PAN: ${mappedExisting.clientAccount.pan}`
          : ""
      }${
        mappedExisting.clientAccount.gstin || mappedExisting.clientAccount.pan
          ? ")"
          : ""
      }${
        mappedExisting.clientAccount.registeredAddress
          ? `, Regd. Office: ${mappedExisting.clientAccount.registeredAddress}`
          : ""
      }`
    : `${mappedExisting.clientName} (Corporate Signatory)`;

  let finalizedBody = body.agreementBody || fallbackTemplate.agreementBody;
  if (user.role === "ADMIN") {
    for (const ph of maskedPlaceholders) {
      if (finalizedBody.includes(ph)) {
        finalizedBody = finalizedBody.replaceAll(ph, realLessee);
      }
    }
  }

  const nextAgreementStatus = isApproveAndSend
    ? "APPROVED_SENT"
    : isSendToClient
    ? "SENT_TO_CLIENT"
    : "PENDING_ADMIN";

  const updated = await prisma.negotiationCase.update({
    where: { id },
    data: {
      agreementStatus: nextAgreementStatus,
      agreementType: body.agreementType ?? fallbackTemplate.agreementType,
      agreementTitle: body.agreementTitle || fallbackTemplate.agreementTitle,
      agreementEffectiveDate: fallbackTemplate.agreementEffectiveDate,
      revisedRentEffectiveDate:
        found.revisedRentEffectiveDate || fallbackTemplate.agreementEffectiveDate,
      agreementRenewalMonths: fallbackTemplate.agreementRenewalMonths,
      agreementNoticeDays: fallbackTemplate.agreementNoticeDays,
      agreementLockInMonths: fallbackTemplate.agreementLockInMonths,
      agreementSecurityDepositNote: fallbackTemplate.agreementSecurityDepositNote,
      agreementGstMode: fallbackTemplate.agreementGstMode,
      agreementSpecialClauses: body.agreementSpecialClauses ?? "",
      agreementBody: finalizedBody,
      ...(user.role === "VENDOR"
        ? {
            agreementDraftedBy: user.name,
            agreementDraftedAt: new Date(),
          }
        : {}),
      ...(isApproveAndSend
        ? {
            agreementApprovedBy: user.name,
            agreementApprovedAt: new Date(),
          }
        : {}),
      auditTrail: {
        create: {
          actor: user.name,
          actorRole: user.role,
          action: isApproveAndSend
            ? "AGREEMENT_APPROVED_SENT"
            : isSendToClient
            ? "AGREEMENT_SENT_TO_CLIENT"
            : "AGREEMENT_DRAFTED",
          detail: isApproveAndSend
            ? `Admin approved and executed ${fallbackTemplate.agreementTitle} via email and portal.`
            : isSendToClient
            ? `Draft ${fallbackTemplate.agreementTitle} sent to Client Portal for client approval.`
            : `Drafted ${fallbackTemplate.agreementTitle} and submitted for Admin approval.`,
        },
      },
    },
    include: CASE_INCLUDE,
  });

  const mappedUpdated = mapCaseRecord(updated);
  if (isApproveAndSend) {
    await notifyAgreementApprovedAndSent(mappedUpdated);
  } else if (isSendToClient) {
    await notifyAgreementSentToClient(mappedUpdated);
  } else if (user.role === "VENDOR") {
    await notifyAgreementDrafted(mappedUpdated);
  }

  return NextResponse.json({
    case: redactCaseForRole(mappedUpdated, user.role),
  });
}
