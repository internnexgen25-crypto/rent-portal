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
import {
  notifyStageOutcome,
  notifyVendorAssigned,
} from "@/lib/notifications";
import { classifySiteLease } from "@/lib/leaseClassifier";

const PatchCaseSchema = z.object({
  proposedRent: z.number().int().positive().optional(),
  agreedRent: z.number().int().positive().optional(),
  targetRent: z.number().int().positive().optional(),
  approvedPercent: z.number().min(-100).max(100).optional(),
  revisedRentEffectiveDate: z.string().optional(),
  expectedCompletionDate: z.string().optional(),
  escalationRule: z.string().optional(),
  partialMonthProration: z.boolean().optional(),
  leaseRenewalEnabled: z.boolean().optional(),
  billingEligible: z.boolean().optional(),
  renewalChargeApplicable: z.boolean().optional(),
  negotiationProgress: z.number().int().min(0).max(100).optional(),
  firstLandlordContactAt: z.string().optional(),
  lastFollowUpAt: z.string().optional(),
  nextFollowUpAt: z.string().optional(),
  landlordAcceptedAt: z.string().optional(),
  negotiationCompletedAt: z.string().optional(),
  description: z.string().optional(),
  leaseTermMonths: z.number().int().positive().optional(),
  notes: z.string().optional(),
  stage: z
    .enum([
      "NOT_ASSIGNED",
      "ASSIGNED",
      "IN_DISCUSSION",
      "REJECTED",
      "APPROVED",
    ])
    .optional(),
  declineReason: z.string().optional(),
  rejectionFeedbackPending: z.boolean().optional(),
  reopenReason: z.string().optional(),
  assignedVendorId: z.string().nullable().optional(),
  assignmentReason: z.string().optional(),
  vendorAccessStatus: z.enum(["LOCKED", "ACTIVE", "PAUSED"]).optional(),
  scheduledWorkWindow: z.string().optional(),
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
  if (user.role === "CLIENT" && found.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "VENDOR" && found.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({
    case: redactCaseForRole(mapCaseRecord(found), user.role),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const json = await req.json().catch(() => null);
  const parsed = PatchCaseSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 }
    );
  }

  const target = await prisma.negotiationCase.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  if (user.role === "CLIENT") {
    if (target.clientUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  if (user.role === "VENDOR") {
    if (target.assignedVendorId !== user.id) {
      return NextResponse.json(
        { error: "This site is not assigned to your login." },
        { status: 403 }
      );
    }
    if (target.vendorAccessStatus !== "ACTIVE") {
      return NextResponse.json(
        {
          error: `Admin has ${target.vendorAccessStatus.toLowerCase()} this site. Wait for Admin activation.`,
        },
        { status: 403 }
      );
    }
  }

  if (user.role === "ACCOUNTS") {
    return NextResponse.json(
      { error: "Accounts cannot edit site negotiation stages." },
      { status: 403 }
    );
  }

  const body = parsed.data;
  const updateData: Record<string, unknown> = {};
  const auditItems: {
    actor: string;
    actorRole: string;
    action: string;
    detail: string;
  }[] = [];

  if (user.role === "CLIENT") {
    if (target.stage === "NOT_ASSIGNED" && typeof body.targetRent === "number") {
      updateData.targetRent = body.targetRent;
    }
    if (typeof body.description === "string") {
      updateData.description = body.description.trim();
    }
    if (Object.keys(updateData).length > 0) {
      auditItems.push({
        actor: user.name,
        actorRole: "CLIENT",
        action: "CLIENT_REMARK_ADDED",
        detail: `Client remark: ${
          typeof body.description === "string" && body.description.trim()
            ? body.description.trim()
            : `Target ₹${body.targetRent?.toLocaleString("en-IN")}/mo`
        }.`,
      });
    }
  } else {
    const now = new Date();
    let newVendorHistoryCreate:
      | {
          vendorId: string;
          vendorName: string;
          assignedBy: string;
          assignedAt: Date;
          reason: string;
          isOriginal: boolean;
        }
      | undefined;
    let closeOpenVendorHistory = false;

    if (user.role === "ADMIN") {
      if (body.assignedVendorId === null || body.assignedVendorId === "") {
        updateData.assignedVendorId = null;
        updateData.assignedNegotiator = "Unassigned";
        updateData.vendorAccessStatus = "LOCKED";
        closeOpenVendorHistory = true;
        if (!body.stage) {
          updateData.stage = "NOT_ASSIGNED";
        }
        auditItems.push({
          actor: user.name,
          actorRole: "ADMIN",
          action: "VENDOR_UNASSIGNED",
          detail: "Site unassigned (previous assignment preserved in history).",
        });
      } else if (
        typeof body.assignedVendorId === "string" &&
        body.assignedVendorId !== target.assignedVendorId
      ) {
        const vendor = await prisma.user.findFirst({
          where: { id: body.assignedVendorId, role: "VENDOR" },
        });
        if (vendor) {
          closeOpenVendorHistory = true;
          updateData.assignedVendorId = vendor.id;
          updateData.assignedNegotiator = vendor.name;
          updateData.vendorAssignedAt = now;
          if (!target.originalVendorAssignedAt) {
            updateData.originalVendorAssignedAt = now;
          }
          if (target.stage === "NOT_ASSIGNED" && !body.stage) {
            updateData.stage = "ASSIGNED";
            updateData.negotiationProgress = Math.max(target.negotiationProgress, 20);
          }
          newVendorHistoryCreate = {
            vendorId: vendor.id,
            vendorName: vendor.name,
            assignedBy: user.name,
            assignedAt: now,
            reason:
              body.assignmentReason?.trim() ||
              (target.assignedVendorId ? "Reassigned by Admin" : "Initial Vendor Assignment"),
            isOriginal: !target.originalVendorAssignedAt,
          };
          auditItems.push({
            actor: user.name,
            actorRole: "ADMIN",
            action: "VENDOR_ASSIGNED",
            detail: `${
              target.assignedVendorId ? "Reassigned" : "Assigned"
            } site to vendor ${vendor.name}.`,
          });
        }
      }

      if (body.vendorAccessStatus) {
        updateData.vendorAccessStatus = body.vendorAccessStatus;
        auditItems.push({
          actor: user.name,
          actorRole: "ADMIN",
          action: `VENDOR_ACCESS_${body.vendorAccessStatus}`,
          detail: `Admin set vendor access to ${body.vendorAccessStatus}.`,
        });
      }

      if (typeof body.scheduledWorkWindow === "string") {
        updateData.scheduledWorkWindow = body.scheduledWorkWindow.trim();
      }
      if (typeof body.billingEligible === "boolean") {
        updateData.billingEligible = body.billingEligible;
      }
      if (typeof body.renewalChargeApplicable === "boolean") {
        updateData.renewalChargeApplicable = body.renewalChargeApplicable;
      }
      if (typeof body.partialMonthProration === "boolean") {
        updateData.partialMonthProration = body.partialMonthProration;
      }
      if (typeof body.leaseRenewalEnabled === "boolean") {
        updateData.leaseRenewalEnabled = body.leaseRenewalEnabled;
      }
    }

    if (body.reopenReason && target.stage === "REJECTED") {
      updateData.stage = "IN_DISCUSSION";
      updateData.reopenReason = body.reopenReason.trim();
      updateData.reopenCount = (target.reopenCount ?? 0) + 1;
      updateData.rejectionFeedbackPending = false;
      updateData.negotiationProgress = 35;
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "SITE_REOPENED",
        detail: `Reopened rejected site (#${(target.reopenCount ?? 0) + 1}) — ${body.reopenReason.trim()}`,
      });
    }

    const effectiveProposedRent =
      typeof body.proposedRent === "number"
        ? body.proposedRent
        : target.proposedRent;

    if (typeof body.proposedRent === "number") {
      updateData.proposedRent = body.proposedRent;
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "LANDLORD_PROPOSED_RENT_UPDATED",
        detail: `Landlord Proposed Rent set to ₹${body.proposedRent.toLocaleString(
          "en-IN"
        )}/mo (baseline for savings calculation).`,
      });
      if (typeof body.agreedRent !== "number" && target.agreedRent) {
        updateData.approvedPercent = computeApprovedMetrics(
          target.currentRent,
          target.agreedRent,
          { proposedRent: body.proposedRent, caseTrack: target.caseTrack }
        ).approvedPercent;
      }
    }
    if (typeof body.agreedRent === "number") {
      if (target.caseTrack !== "LEASE_RENEWAL" && body.agreedRent > target.currentRent) {
        return NextResponse.json(
          {
            error: `Revised rent (₹${body.agreedRent.toLocaleString(
              "en-IN"
            )}) cannot exceed existing rent (₹${target.currentRent.toLocaleString(
              "en-IN"
            )}) on a Rent Reduction site.`,
          },
          { status: 400 }
        );
      }
      updateData.agreedRent = body.agreedRent;
      const metrics = computeApprovedMetrics(target.currentRent, body.agreedRent, {
        proposedRent: effectiveProposedRent,
        caseTrack: target.caseTrack,
      });
      const computedPercent =
        typeof body.approvedPercent === "number"
          ? body.approvedPercent
          : metrics.approvedPercent;
      updateData.approvedPercent = computedPercent;
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "RENT_UPDATED",
        detail:
          metrics.monthlySavings > 0
            ? `Negotiated rent updated to ₹${body.agreedRent.toLocaleString("en-IN")}/mo (Saving ₹${metrics.monthlySavings.toLocaleString("en-IN")}/mo | ${computedPercent}%).`
            : body.agreedRent > target.currentRent
            ? `Renewed rent updated to ₹${body.agreedRent.toLocaleString("en-IN")}/mo (+${Math.abs(
                computedPercent
              )}% renewal adjustment).`
            : `Revised rent updated to ₹${body.agreedRent.toLocaleString("en-IN")}/mo (${computedPercent}% saved).`,
      });
    } else if (typeof body.approvedPercent === "number") {
      updateData.approvedPercent = body.approvedPercent;
    }

    if (typeof body.description === "string") {
      updateData.description = body.description.trim();
    }
    if (typeof body.escalationRule === "string") {
      updateData.escalationRule = body.escalationRule.trim();
    }
    if (typeof body.expectedCompletionDate === "string") {
      updateData.expectedCompletionDate = body.expectedCompletionDate.trim();
    }
    if (typeof body.negotiationProgress === "number") {
      updateData.negotiationProgress = body.negotiationProgress;
    }
    if (body.firstLandlordContactAt) {
      updateData.firstLandlordContactAt = new Date(body.firstLandlordContactAt);
    }
    if (body.lastFollowUpAt) {
      updateData.lastFollowUpAt = new Date(body.lastFollowUpAt);
    }
    if (body.nextFollowUpAt) {
      updateData.nextFollowUpAt = new Date(body.nextFollowUpAt);
    }
    if (body.landlordAcceptedAt) {
      updateData.landlordAcceptedAt = new Date(body.landlordAcceptedAt);
    }
    if (body.negotiationCompletedAt) {
      updateData.negotiationCompletedAt = new Date(body.negotiationCompletedAt);
    }

    if (typeof body.revisedRentEffectiveDate === "string") {
      const cleanEff = body.revisedRentEffectiveDate.trim();
      updateData.revisedRentEffectiveDate = cleanEff;
      if (cleanEff && !target.agreementEffectiveDate) {
        updateData.agreementEffectiveDate = cleanEff;
      }
    }

    if (typeof body.leaseTermMonths === "number") {
      updateData.leaseTermMonths = body.leaseTermMonths;
      const reclassified = classifySiteLease({
        liveDate: target.liveDate,
        leaseTermMonths: body.leaseTermMonths,
        leaseEndDate: target.leaseEndDate,
        notes: typeof body.notes === "string" ? body.notes : target.notes,
      });
      updateData.caseTrack = reclassified.track;
      updateData.leaseEndDate = reclassified.leaseEndDate;
    }

    if (typeof body.notes === "string") {
      updateData.notes = body.notes;
    }

    const isPendingFeedbackOnly =
      Boolean(body.rejectionFeedbackPending) ||
      body.declineReason === "Landlord Feedback Pending";

    if (body.stage && !body.reopenReason) {
      const finalStage =
        body.stage === "REJECTED" && isPendingFeedbackOnly
          ? "IN_DISCUSSION"
          : body.stage;
      updateData.stage = finalStage;
      updateData.rejectionFeedbackPending = isPendingFeedbackOnly;

      const agreedPart =
        typeof body.agreedRent === "number"
          ? ` • Rent: ₹${body.agreedRent.toLocaleString("en-IN")}/mo (${updateData.approvedPercent ?? 0}% saved)`
          : "";
      const descPart = body.description?.trim()
        ? ` — ${body.description.trim()}`
        : "";

      if (finalStage === "IN_DISCUSSION") {
        if (!target.firstLandlordContactAt && !body.firstLandlordContactAt) {
          updateData.firstLandlordContactAt = now;
        }
        updateData.lastFollowUpAt = now;
        updateData.negotiationProgress = Math.max(
          body.negotiationProgress ?? target.negotiationProgress ?? 45,
          45
        );
      }

      if (finalStage === "APPROVED") {
        updateData.negotiationCompletedAt = target.negotiationCompletedAt ?? now;
        updateData.landlordAcceptedAt = target.landlordAcceptedAt ?? now;
        updateData.landlordResponseAt = target.landlordResponseAt ?? now;
        updateData.negotiationProgress = 100;
      }

      if (finalStage === "REJECTED") {
        const reason =
          body.declineReason?.trim() ||
          body.description?.trim() ||
          "Landlord Not Ready";
        updateData.declineReason = reason;
        updateData.rejectedAt = now;
        updateData.landlordResponseAt = target.landlordResponseAt ?? now;
        auditItems.push({
          actor: user.name,
          actorRole: user.role,
          action: "STATUS_REJECTED",
          detail: `Site Rejected — ${reason}${descPart}`,
        });
      } else {
        auditItems.push({
          actor: user.name,
          actorRole: user.role,
          action: `STATUS_${finalStage}`,
          detail: `${
            isPendingFeedbackOnly ? "Pending landlord feedback" : `Stage updated to ${finalStage.replace("_", " ")}`
          }${agreedPart}${descPart}`,
        });
      }
    } else if (body.description?.trim() && !body.reopenReason) {
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "STATUS_NOTE_ADDED",
        detail: body.description.trim(),
      });
    }

    const updatedTx = await prisma.$transaction(async (tx) => {
      if (closeOpenVendorHistory) {
        await tx.vendorAssignmentHistory.updateMany({
          where: { caseId: id, unassignedAt: null },
          data: { unassignedAt: now },
        });
      }
      if (newVendorHistoryCreate) {
        await tx.vendorAssignmentHistory.create({
          data: { caseId: id, ...newVendorHistoryCreate },
        });
      }
      return tx.negotiationCase.update({
        where: { id },
        data: {
          ...updateData,
          ...(auditItems.length > 0
            ? { auditTrail: { create: auditItems } }
            : {}),
        },
        include: CASE_INCLUDE,
      });
    });

    const mapped = mapCaseRecord(updatedTx);
    if (
      user.role === "ADMIN" &&
      (body.assignedVendorId !== undefined || body.vendorAccessStatus !== undefined)
    ) {
      await notifyVendorAssigned(mapped);
      if (updatedTx.assignedVendorId) {
        await createInAppNotification({
          targetUserId: updatedTx.assignedVendorId,
          targetRole: "VENDOR",
          caseId: id,
          category: "VENDOR",
          title: `Site Assigned: ${mapped.propertyCode}`,
          message: `${mapped.clientName} (${mapped.area}) — Access: ${mapped.vendorAccessStatus}.`,
          linkTab: "stores",
        });
      }
    }
    if (
      (body.stage && body.stage !== target.stage) ||
      typeof body.agreedRent === "number" ||
      typeof body.targetRent === "number" ||
      Boolean(body.reopenReason) ||
      Boolean(body.description?.trim())
    ) {
      await notifyStageOutcome(mapped);
      if (mapped.clientUserId) {
        await createInAppNotification({
          targetUserId: mapped.clientUserId,
          targetRole: "CLIENT",
          caseId: id,
          category: "SITE",
          title: `${mapped.propertyCode}: ${mapped.stage === "APPROVED" ? "Approved" : mapped.stage === "REJECTED" ? "Rejected" : "Under Discussion"}`,
          message: auditItems[0]?.detail || `Status updated for ${mapped.clientName}.`,
          linkTab: "sites",
        });
      }
    }

    return NextResponse.json({
      case: redactCaseForRole(mapped, user.role),
    });
  }

  const updated = await prisma.negotiationCase.update({
    where: { id },
    data: {
      ...updateData,
      ...(auditItems.length > 0
        ? { auditTrail: { create: auditItems } }
        : {}),
    },
    include: CASE_INCLUDE,
  });

  const mapped = mapCaseRecord(updated);
  return NextResponse.json({
    case: redactCaseForRole(mapped, user.role),
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Admin can delete sites from the portal." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const target = await prisma.negotiationCase.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  await prisma.negotiationCase.delete({ where: { id } });

  return NextResponse.json({
    deleted: true,
    id: target.id,
    propertyCode: target.propertyCode,
  });
}
