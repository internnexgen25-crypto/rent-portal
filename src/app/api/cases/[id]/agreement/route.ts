import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord, redactCaseForRole } from "@/lib/store";
import { buildLegalAgreementDraft } from "@/lib/leaseClassifier";
import {
  notifyAgreementApprovedAndSent,
  notifyAgreementDrafted,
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
  agreementBody: z.string().trim().min(20, "Agreement text is required."),
  approveAndSend: z.boolean().optional(),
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
  if (user.role !== "VENDOR" && user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Vendors and Admin can draft or approve agreements." },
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
  if (found.stage !== "APPROVED") {
    return NextResponse.json(
      {
        error:
          "Agreements & Addendums can only be drafted once the site rent is Approved.",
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

  const json = await req.json().catch(() => null);
  const parsed = AgreementSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid agreement payload." },
      { status: 400 }
    );
  }

  const body = parsed.data;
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
  const maskedPlaceholders = [
    "Authorized Commercial Lessee / Licensee (Corporate Signatory Verified)",
    "Authorized Commercial Lessee (Identity Verified by Rental Portal Admin)",
    "Authorized Corporate Lessee",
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

  // Replace any vendor-masked lessee placeholder with real Lessee details when Admin finalizes & approves
  let finalizedBody = body.agreementBody;
  if (user.role === "ADMIN") {
    for (const ph of maskedPlaceholders) {
      if (finalizedBody.includes(ph)) {
        finalizedBody = finalizedBody.replaceAll(ph, realLessee);
      }
    }
  }

  const updated = await prisma.negotiationCase.update({
    where: { id },
    data: {
      agreementStatus: isApproveAndSend ? "APPROVED_SENT" : "PENDING_ADMIN",
      agreementType: body.agreementType ?? fallbackTemplate.agreementType,
      agreementTitle: body.agreementTitle || fallbackTemplate.agreementTitle,
      agreementEffectiveDate: fallbackTemplate.agreementEffectiveDate,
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
            : "AGREEMENT_DRAFTED",
          detail: isApproveAndSend
            ? `Admin approved and sent ${fallbackTemplate.agreementTitle} via email and portal.`
            : `Drafted ${fallbackTemplate.agreementTitle} and submitted for Admin approval.`,
        },
      },
    },
    include: CASE_INCLUDE,
  });

  const mappedUpdated = mapCaseRecord(updated);
  if (isApproveAndSend) {
    await notifyAgreementApprovedAndSent(mappedUpdated);
  } else if (user.role === "VENDOR") {
    await notifyAgreementDrafted(mappedUpdated);
  }

  return NextResponse.json({
    case: redactCaseForRole(mappedUpdated, user.role),
  });
}
