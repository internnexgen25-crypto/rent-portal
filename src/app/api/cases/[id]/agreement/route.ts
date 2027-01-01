import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CASE_INCLUDE,
  computeApprovedMetrics,
  createInAppNotification,
  mapCaseRecord,
  redactCaseForRole,
} from "@/lib/store";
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
  escalationClause: z.string().trim().optional(),
  agreementBody: z.string().trim().min(20).optional(),
  agreementMeta: z.record(z.unknown()).optional(),
  nextStatus: z
    .enum([
      "DRAFT_PENDING",
      "DRAFT_CREATED",
      "PENDING_ADMIN",
      "SENT_TO_CLIENT",
      "UNDER_CLIENT_REVIEW",
      "REVISION_REQUESTED",
      "CLIENT_APPROVED",
      "FINAL_DOCUMENT_CREATED",
      "PENDING_EXECUTION",
      "APPROVED_SENT",
      "EXECUTED",
    ])
    .optional(),
  approveAndSend: z.boolean().optional(),
  sendToClient: z.boolean().optional(),
  clientApprove: z.boolean().optional(),
  clientRequestRevision: z.boolean().optional(),
  clientSaveCompanyDetails: z.boolean().optional(),
  revisionNotes: z.string().trim().optional(),
  markExecuted: z.boolean().optional(),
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
  const now = new Date();

  // CLIENT: Can edit own Company GST / Registered Office / Authorized Signatory / Witnesses
  // AND/OR Approve or Request Revisions
  if (user.role === "CLIENT") {
    if (found.clientUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const isDecision = Boolean(body.clientApprove || body.clientRequestRevision);
    if (!isDecision && !body.clientSaveCompanyDetails) {
      return NextResponse.json(
        { error: "Client can save company/signatory details, approve draft, or request revisions." },
        { status: 403 }
      );
    }

    const mappedBefore = mapCaseRecord(found);
    const incomingMeta =
      body.agreementMeta && typeof body.agreementMeta === "object"
        ? (body.agreementMeta as Record<string, unknown>)
        : undefined;

    // Allow Client to edit only Company, Authorized Signatory, and Witness fields
    const clientUpdatedMeta = incomingMeta
      ? {
          ...(mappedBefore.agreementMeta || {}),
          ...(typeof incomingMeta.companyName === "string" ? { companyName: incomingMeta.companyName } : {}),
          ...(typeof incomingMeta.companyActYear === "string" ? { companyActYear: incomingMeta.companyActYear } : {}),
          ...(typeof incomingMeta.companyGstin === "string" ? { companyGstin: incomingMeta.companyGstin } : {}),
          ...(typeof incomingMeta.companyPan === "string" ? { companyPan: incomingMeta.companyPan } : {}),
          ...(typeof incomingMeta.companyRegisteredAddress === "string"
            ? { companyRegisteredAddress: incomingMeta.companyRegisteredAddress }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryName === "string"
            ? { authorizedSignatoryName: incomingMeta.authorizedSignatoryName }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryAadhaar === "string"
            ? { authorizedSignatoryAadhaar: incomingMeta.authorizedSignatoryAadhaar }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryPan === "string"
            ? { authorizedSignatoryPan: incomingMeta.authorizedSignatoryPan }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryRelation === "string"
            ? { authorizedSignatoryRelation: incomingMeta.authorizedSignatoryRelation }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryAddress === "string"
            ? { authorizedSignatoryAddress: incomingMeta.authorizedSignatoryAddress }
            : {}),
          ...(typeof incomingMeta.authorizedSignatoryPhotoBase64 === "string"
            ? { authorizedSignatoryPhotoBase64: incomingMeta.authorizedSignatoryPhotoBase64 }
            : {}),
          ...(typeof incomingMeta.authorizedSignatorySignatureBase64 === "string"
            ? { authorizedSignatorySignatureBase64: incomingMeta.authorizedSignatorySignatureBase64 }
            : {}),
          ...(typeof incomingMeta.boardResolutionDate === "string"
            ? { boardResolutionDate: incomingMeta.boardResolutionDate }
            : {}),
          ...(typeof incomingMeta.witness1Name === "string" ? { witness1Name: incomingMeta.witness1Name } : {}),
          ...(typeof incomingMeta.witness1Parentage === "string"
            ? { witness1Parentage: incomingMeta.witness1Parentage }
            : {}),
          ...(typeof incomingMeta.witness1Address === "string"
            ? { witness1Address: incomingMeta.witness1Address }
            : {}),
          ...(typeof incomingMeta.witness2Name === "string" ? { witness2Name: incomingMeta.witness2Name } : {}),
          ...(typeof incomingMeta.witness2Parentage === "string"
            ? { witness2Parentage: incomingMeta.witness2Parentage }
            : {}),
          ...(typeof incomingMeta.witness2Address === "string"
            ? { witness2Address: incomingMeta.witness2Address }
            : {}),
        }
      : undefined;

    if (body.clientSaveCompanyDetails && !isDecision) {
      const updatedMetaJson = clientUpdatedMeta
        ? JSON.stringify(
            buildLegalAgreementDraft(mappedBefore, {
              agreementMeta: clientUpdatedMeta as unknown as import("@/types/portal").AgreementStructuredData,
              maskClientIdentity: false,
            }).agreementMeta
          )
        : found.agreementMetaJson;

      const updatedCompanyOnly = await prisma.$transaction(async (tx) => {
        if (found.agreementVersions.length > 0 && clientUpdatedMeta) {
          await tx.agreementVersion.update({
            where: { id: found.agreementVersions[0].id },
            data: { agreementMetaJson: updatedMetaJson },
          });
        }
        return tx.negotiationCase.update({
          where: { id },
          data: {
            agreementMetaJson: updatedMetaJson,
            auditTrail: {
              create: {
                actor: user.name,
                actorRole: "CLIENT",
                action: "CLIENT_UPDATED_SIGNATORY_DETAILS",
                detail: "Client updated Company GST, Registered Office, or Authorized Signatory details on Agreement.",
              },
            },
          },
          include: CASE_INCLUDE,
        });
      });

      const mappedRes = mapCaseRecord(updatedCompanyOnly);
      return NextResponse.json({
        case: redactCaseForRole(mappedRes, "CLIENT"),
      });
    }

    const reviewable = [
      "SENT_TO_CLIENT",
      "UNDER_CLIENT_REVIEW",
      "PENDING_ADMIN",
    ];
    if (!reviewable.includes(found.agreementStatus)) {
      return NextResponse.json(
        { error: "No draft is currently awaiting Client review." },
        { status: 400 }
      );
    }

    const isApprove = Boolean(body.clientApprove);
    const nextDocStatus = isApprove ? "CLIENT_APPROVED" : "REVISION_REQUESTED";

    const updatedMetaJson = clientUpdatedMeta
      ? JSON.stringify(
          buildLegalAgreementDraft(mappedBefore, {
            agreementMeta: clientUpdatedMeta as unknown as import("@/types/portal").AgreementStructuredData,
            maskClientIdentity: false,
          }).agreementMeta
        )
      : undefined;

    const updatedClientAction = await prisma.$transaction(async (tx) => {
      if (found.agreementVersions.length > 0) {
        const latestVer = found.agreementVersions[0];
        await tx.agreementVersion.update({
          where: { id: latestVer.id },
          data: {
            docStatus: nextDocStatus,
            clientRemarks: body.revisionNotes?.trim() || latestVer.clientRemarks,
            ...(updatedMetaJson ? { agreementMetaJson: updatedMetaJson } : {}),
            ...(isApprove ? { approvedBy: user.name, approvedAt: now } : {}),
          },
        });
      }

      if (found.caseTrack === "LEASE_RENEWAL") {
        await tx.leaseRenewalRecord.updateMany({
          where: { caseId: id, status: { not: "COMPLETED" } },
          data: { status: isApprove ? "CLIENT_APPROVED" : "IN_PROGRESS" },
        });
      }

      return tx.negotiationCase.update({
        where: { id },
        data: {
          agreementStatus: nextDocStatus,
          ...(updatedMetaJson ? { agreementMetaJson: updatedMetaJson } : {}),
          ...(isApprove
            ? {
                clientApprovedAt: now,
                agreementApprovedBy: user.name,
                agreementApprovedAt: now,
              }
            : {}),
          auditTrail: {
            create: {
              actor: user.name,
              actorRole: "CLIENT",
              action: isApprove
                ? "CLIENT_APPROVED_DOCUMENT"
                : "AGREEMENT_REVISION_REQUESTED",
              detail: isApprove
                ? `Client approved ${found.agreementTitle || "Draft"} (Awaiting Final Execution & Legal Signing).`
                : `Client requested draft changes: ${body.revisionNotes || "Needs review"}.`,
            },
          },
        },
        include: CASE_INCLUDE,
      });
    });

    const mappedClient = mapCaseRecord(updatedClientAction);
    await createInAppNotification({
      targetRole: "ADMIN",
      caseId: id,
      category: "AGREEMENT",
      title: isApprove
        ? `Client Approved Draft: ${mappedClient.propertyCode}`
        : `Revision Requested: ${mappedClient.propertyCode}`,
      message: isApprove
        ? `${user.name} approved the agreement draft — ready for Final Execution.`
        : `${user.name} requested changes: ${body.revisionNotes || "Check remarks"}.`,
      linkTab: "agreements",
    });

    return NextResponse.json({
      case: redactCaseForRole(mappedClient, "CLIENT"),
    });
  }

  // LEASE_RENEWAL allows agreement workflows even when rent negotiation was not required (0% cut)
  if (found.stage !== "APPROVED" && found.caseTrack !== "LEASE_RENEWAL") {
    return NextResponse.json(
      {
        error:
          "Rent Reduction Addendums require Approved rent stage (or Lease Renewal track).",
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
  const incomingMeta =
    body.agreementMeta && typeof body.agreementMeta === "object"
      ? (body.agreementMeta as Record<string, unknown>)
      : undefined;
  const mergedMetaInput = {
    ...(mappedExisting.agreementMeta || {}),
    ...(incomingMeta || {}),
  };
  // Preserve client KYC/Company fields when Vendor updates landlord/commercial fields
  if (user.role === "VENDOR" && mappedExisting.agreementMeta) {
    mergedMetaInput.companyName = mappedExisting.agreementMeta.companyName;
    mergedMetaInput.companyGstin = mappedExisting.agreementMeta.companyGstin;
    mergedMetaInput.companyPan = mappedExisting.agreementMeta.companyPan;
    mergedMetaInput.companyRegisteredAddress =
      mappedExisting.agreementMeta.companyRegisteredAddress;
    mergedMetaInput.authorizedSignatoryName =
      mappedExisting.agreementMeta.authorizedSignatoryName;
    mergedMetaInput.authorizedSignatoryAadhaar =
      mappedExisting.agreementMeta.authorizedSignatoryAadhaar;
    mergedMetaInput.authorizedSignatoryPan =
      mappedExisting.agreementMeta.authorizedSignatoryPan;
    mergedMetaInput.authorizedSignatoryRelation =
      mappedExisting.agreementMeta.authorizedSignatoryRelation;
    mergedMetaInput.authorizedSignatoryAddress =
      mappedExisting.agreementMeta.authorizedSignatoryAddress;
    mergedMetaInput.authorizedSignatoryPhotoBase64 =
      mappedExisting.agreementMeta.authorizedSignatoryPhotoBase64;
    mergedMetaInput.authorizedSignatorySignatureBase64 =
      mappedExisting.agreementMeta.authorizedSignatorySignatureBase64;
    mergedMetaInput.boardResolutionDate =
      mappedExisting.agreementMeta.boardResolutionDate;
  }

  const fallbackTemplate = buildLegalAgreementDraft(mappedExisting, {
    agreementType: body.agreementType,
    effectiveDate: body.agreementEffectiveDate,
    renewalMonths: body.agreementRenewalMonths,
    noticeDays: body.agreementNoticeDays,
    lockInMonths: body.agreementLockInMonths,
    securityDepositNote: body.agreementSecurityDepositNote,
    specialClauses: body.agreementSpecialClauses,
    agreementMeta: mergedMetaInput as unknown as import("@/types/portal").AgreementStructuredData,
    maskClientIdentity: false,
  });
  const finalMeta = fallbackTemplate.agreementMeta;
  if (
    found.caseTrack !== "LEASE_RENEWAL" &&
    typeof finalMeta.negotiatedMonthlyRent === "number" &&
    finalMeta.negotiatedMonthlyRent > found.currentRent
  ) {
    return NextResponse.json(
      {
        error: `On a Rent Reduction site, Year-1 monthly rent (₹${finalMeta.negotiatedMonthlyRent.toLocaleString(
          "en-IN"
        )}) cannot exceed Existing Rent (₹${found.currentRent.toLocaleString(
          "en-IN"
        )}).`,
      },
      { status: 400 }
    );
  }
  const finalMetaJson = JSON.stringify(finalMeta);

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

  // Rule: Editing text after Client Approved / Executed requires fresh version + client re-approval
  const wasAlreadyApprovedOrExecuted = [
    "CLIENT_APPROVED",
    "FINAL_DOCUMENT_CREATED",
    "PENDING_EXECUTION",
    "APPROVED_SENT",
    "EXECUTED",
  ].includes(found.agreementStatus);
  const bodyModified =
    Boolean(body.agreementBody) &&
    Boolean(found.agreementBody) &&
    body.agreementBody !== found.agreementBody;

  let nextAgreementStatus = body.nextStatus || "DRAFT_CREATED";
  if (body.markExecuted || body.approveAndSend) {
    nextAgreementStatus = "EXECUTED";
  } else if (body.sendToClient) {
    nextAgreementStatus = "SENT_TO_CLIENT";
  } else if (wasAlreadyApprovedOrExecuted && bodyModified && !body.nextStatus) {
    nextAgreementStatus = "SENT_TO_CLIENT";
  } else if (user.role === "VENDOR" && !body.nextStatus) {
    nextAgreementStatus = "DRAFT_CREATED";
  }

  const nextVersionNumber = (found.agreementVersions[0]?.versionNumber ?? 0) + 1;
  const revisedRent = found.agreedRent ?? found.proposedRent ?? found.currentRent;
  const effectiveDate = fallbackTemplate.agreementEffectiveDate;
  const renewalMonths = fallbackTemplate.agreementRenewalMonths;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.agreementVersion.create({
      data: {
        caseId: id,
        versionNumber: nextVersionNumber,
        agreementType: fallbackTemplate.agreementType,
        docStatus: nextAgreementStatus,
        title: body.agreementTitle || fallbackTemplate.agreementTitle,
        effectiveDate,
        expiryDate: finalMeta.expiryDate || found.leaseEndDate || "",
        currentRent: found.currentRent,
        proposedRent: found.proposedRent ?? null,
        revisedRent: finalMeta.negotiatedMonthlyRent ?? revisedRent,
        securityDepositNote: fallbackTemplate.agreementSecurityDepositNote,
        escalationClause:
          body.escalationClause ||
          (typeof finalMeta.escalationPercent === "number"
            ? `${finalMeta.escalationPercent}% annual escalation`
            : found.escalationRule || ""),
        specialClauses: body.agreementSpecialClauses || "",
        bodyText: finalizedBody,
        agreementMetaJson: finalMetaJson,
        createdBy: user.name,
        createdByRole: user.role,
        ...(nextAgreementStatus === "EXECUTED" ? { executedAt: now } : {}),
      },
    });

    if (
      found.caseTrack === "LEASE_RENEWAL" ||
      fallbackTemplate.agreementType === "LEASE_RENEWAL_AGREEMENT"
    ) {
      const existingOpenRenewal = found.renewals[0];
      const rentUnchanged = revisedRent === found.currentRent;
      if (existingOpenRenewal && existingOpenRenewal.status !== "COMPLETED") {
        await tx.leaseRenewalRecord.update({
          where: { id: existingOpenRenewal.id },
          data: {
            newStartDate: effectiveDate,
            termMonths: renewalMonths,
            renewedRent: revisedRent,
            rentUnchanged,
            status:
              nextAgreementStatus === "EXECUTED"
                ? "COMPLETED"
                : nextAgreementStatus === "SENT_TO_CLIENT"
                ? "AGREEMENT_SENT"
                : "IN_PROGRESS",
            ...(nextAgreementStatus === "EXECUTED" ? { completedAt: now } : {}),
          },
        });
      } else {
        await tx.leaseRenewalRecord.create({
          data: {
            caseId: id,
            renewalCycle: (found.renewals[0]?.renewalCycle ?? 0) + 1,
            previousStartDate: found.liveDate,
            previousEndDate: found.leaseEndDate,
            newStartDate: effectiveDate,
            termMonths: renewalMonths,
            previousRent: found.currentRent,
            renewedRent: revisedRent,
            rentUnchanged,
            status:
              nextAgreementStatus === "EXECUTED"
                ? "COMPLETED"
                : nextAgreementStatus === "SENT_TO_CLIENT"
                ? "AGREEMENT_SENT"
                : "IN_PROGRESS",
            billingApplicable: found.renewalChargeApplicable || !rentUnchanged,
            notes: rentUnchanged
              ? "Lease renewed at existing rent (0% false savings prevented)."
              : `Lease renewed with negotiated rent ₹${revisedRent.toLocaleString("en-IN")}/mo.`,
            ...(nextAgreementStatus === "EXECUTED" ? { completedAt: now } : {}),
          },
        });
      }
    }

    const actionCode =
      nextAgreementStatus === "EXECUTED"
        ? "AGREEMENT_EXECUTED"
        : nextAgreementStatus === "SENT_TO_CLIENT"
        ? "AGREEMENT_SENT_TO_CLIENT"
        : nextAgreementStatus === "FINAL_DOCUMENT_CREATED"
        ? "FINAL_DOCUMENT_CREATED"
        : "AGREEMENT_DRAFTED";

    return tx.negotiationCase.update({
      where: { id },
      data: {
        agreementStatus: nextAgreementStatus,
        agreementType: body.agreementType ?? fallbackTemplate.agreementType,
        agreementTitle: body.agreementTitle || fallbackTemplate.agreementTitle,
        agreementEffectiveDate: effectiveDate,
        revisedRentEffectiveDate: found.revisedRentEffectiveDate || effectiveDate,
        agreementRenewalMonths: renewalMonths,
        agreementNoticeDays: fallbackTemplate.agreementNoticeDays,
        agreementLockInMonths: fallbackTemplate.agreementLockInMonths,
        agreementSecurityDepositNote: fallbackTemplate.agreementSecurityDepositNote,
        agreementGstMode: fallbackTemplate.agreementGstMode,
        agreementSpecialClauses: body.agreementSpecialClauses ?? "",
        agreementBody: finalizedBody,
        agreementMetaJson: finalMetaJson,
        ...(finalMeta.landlords && finalMeta.landlords.length > 1
          ? {
              landlordName: finalMeta.landlords
                .map((l) => l.name.trim())
                .filter(Boolean)
                .join(" & "),
            }
          : finalMeta.landlordName
          ? { landlordName: finalMeta.landlordName }
          : {}),
        ...(finalMeta.landlordPan ? { landlordPan: finalMeta.landlordPan } : {}),
        ...(finalMeta.landlordGstin ? { landlordGstin: finalMeta.landlordGstin } : {}),
        ...(typeof finalMeta.securityDeposit === "number" && finalMeta.securityDeposit > 0
          ? { securityDeposit: finalMeta.securityDeposit }
          : {}),
        ...(typeof finalMeta.negotiatedMonthlyRent === "number" && finalMeta.negotiatedMonthlyRent > 0
          ? {
              agreedRent: finalMeta.negotiatedMonthlyRent,
              approvedPercent: computeApprovedMetrics(
                found.currentRent,
                finalMeta.negotiatedMonthlyRent,
                { proposedRent: found.proposedRent, caseTrack: found.caseTrack }
              ).approvedPercent,
            }
          : {}),
        ...(finalMeta.expiryDate ? { leaseEndDate: finalMeta.expiryDate } : {}),
        currentAgreementVersion: nextVersionNumber,
        ...(user.role === "VENDOR"
          ? { agreementDraftedBy: user.name, agreementDraftedAt: now }
          : {}),
        ...(nextAgreementStatus === "EXECUTED"
          ? {
              stage: "APPROVED",
              agreementExecutedAt: now,
              agreementApprovedBy: found.agreementApprovedBy || user.name,
              agreementApprovedAt: found.agreementApprovedAt || now,
            }
          : {}),
        auditTrail: {
          create: {
            actor: user.name,
            actorRole: user.role,
            action: actionCode,
            detail: `${actionCode.replace(/_/g, " ")} (v${nextVersionNumber}): ${
              body.agreementTitle || fallbackTemplate.agreementTitle
            }${wasAlreadyApprovedOrExecuted && bodyModified ? " — Modified after approval (re-approval triggered)" : ""}.`,
          },
        },
      },
      include: CASE_INCLUDE,
    });
  });

  const mappedUpdated = mapCaseRecord(updated);
  if (nextAgreementStatus === "EXECUTED" || nextAgreementStatus === "APPROVED_SENT") {
    await notifyAgreementApprovedAndSent(mappedUpdated);
  } else if (nextAgreementStatus === "SENT_TO_CLIENT") {
    await notifyAgreementSentToClient(mappedUpdated);
  } else if (user.role === "VENDOR") {
    await notifyAgreementDrafted(mappedUpdated);
  }

  if (mappedUpdated.clientUserId) {
    await createInAppNotification({
      targetUserId: mappedUpdated.clientUserId,
      targetRole: "CLIENT",
      caseId: id,
      category: "AGREEMENT",
      title: `${mappedUpdated.propertyCode}: ${
        nextAgreementStatus === "EXECUTED"
          ? "Agreement Executed"
          : nextAgreementStatus === "SENT_TO_CLIENT"
          ? "Agreement Draft Requires Approval"
          : `Document v${nextVersionNumber} Updated`
      }`,
      message: `${body.agreementTitle || fallbackTemplate.agreementTitle} (${nextAgreementStatus.replace(/_/g, " ")})`,
      linkTab: nextAgreementStatus === "SENT_TO_CLIENT" ? "approvals" : "agreements",
    });
  }

  return NextResponse.json({
    case: redactCaseForRole(mappedUpdated, user.role),
  });
}
