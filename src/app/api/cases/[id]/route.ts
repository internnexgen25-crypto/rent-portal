import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CASE_INCLUDE,
  computeApprovedMetrics,
  mapCaseRecord,
  redactCaseForRole,
} from "@/lib/store";
import {
  notifyStageOutcome,
  notifyVendorAssigned,
} from "@/lib/notifications";
import { classifySiteLease } from "@/lib/leaseClassifier";

const PatchCaseSchema = z.object({
  agreedRent: z.number().int().positive().optional(),
  targetRent: z.number().int().positive().optional(),
  approvedPercent: z.number().min(-100).max(100).optional(),
  revisedRentEffectiveDate: z.string().optional(),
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
  assignedVendorId: z.string().nullable().optional(),
  vendorAccessStatus: z.enum(["LOCKED", "ACTIVE", "PAUSED"]).optional(),
  scheduledWorkWindow: z.string().optional(),
});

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
    if (target.stage !== "NOT_ASSIGNED") {
      return NextResponse.json(
        { error: "Assigned sites cannot be modified directly after review begins." },
        { status: 403 }
      );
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
    if (typeof body.targetRent === "number") {
      updateData.targetRent = body.targetRent;
    }
    if (typeof body.description === "string") {
      updateData.description = body.description.trim();
    }

    if (typeof body.revisedRentEffectiveDate === "string") {
      const cleanEff = body.revisedRentEffectiveDate.trim();
      updateData.revisedRentEffectiveDate = cleanEff;
      if (cleanEff && !target.agreementEffectiveDate) {
        updateData.agreementEffectiveDate = cleanEff;
      }
    }
    if (Object.keys(updateData).length > 0) {
      auditItems.push({
        actor: user.name,
        actorRole: "CLIENT",
        action: "CLIENT_REQUEST_UPDATED",
        detail: `Updated target rent / notes${
          typeof body.targetRent === "number"
            ? ` to ₹${body.targetRent.toLocaleString("en-IN")}/mo`
            : ""
        }.`,
      });
    }
  } else {
    if (user.role === "ADMIN") {
      if (body.assignedVendorId === null || body.assignedVendorId === "") {
        updateData.assignedVendorId = null;
        updateData.assignedNegotiator = "Unassigned";
        updateData.vendorAccessStatus = "LOCKED";
        if (!body.stage) {
          updateData.stage = "NOT_ASSIGNED";
        }
        auditItems.push({
          actor: user.name,
          actorRole: "ADMIN",
          action: "VENDOR_UNASSIGNED",
          detail: "Site unassigned (moved to Not Assigned).",
        });
      } else if (typeof body.assignedVendorId === "string") {
        const vendor = await prisma.user.findFirst({
          where: { id: body.assignedVendorId, role: "VENDOR" },
        });
        if (vendor) {
          updateData.assignedVendorId = vendor.id;
          updateData.assignedNegotiator = vendor.name;
          if (target.stage === "NOT_ASSIGNED" && !body.stage) {
            updateData.stage = "ASSIGNED";
          }
          auditItems.push({
            actor: user.name,
            actorRole: "ADMIN",
            action: "VENDOR_ASSIGNED",
            detail: `Assigned site to vendor ${vendor.name}.`,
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
    }

    if (typeof body.agreedRent === "number") {
      updateData.agreedRent = body.agreedRent;
      const metrics = computeApprovedMetrics(target.currentRent, body.agreedRent);
      updateData.approvedPercent =
        typeof body.approvedPercent === "number"
          ? body.approvedPercent
          : metrics.approvedPercent;
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "RENT_UPDATED",
        detail: `Rent updated to ₹${body.agreedRent.toLocaleString("en-IN")}/mo (${updateData.approvedPercent}% saved).`,
      });
    } else if (typeof body.approvedPercent === "number") {
      updateData.approvedPercent = body.approvedPercent;
    }

    if (typeof body.description === "string") {
      updateData.description = body.description.trim();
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

    if (body.stage) {
      updateData.stage = body.stage;
      const agreedPart =
        typeof body.agreedRent === "number"
          ? ` • Rent: ₹${body.agreedRent.toLocaleString("en-IN")}/mo (${updateData.approvedPercent ?? 0}% saved)`
          : "";
      const descPart = body.description?.trim()
        ? ` — ${body.description.trim()}`
        : "";

      if (body.stage === "REJECTED") {
        const reason =
          body.declineReason?.trim() ||
          body.description?.trim() ||
          "Rejected by landlord/client";
        updateData.declineReason = reason;
        auditItems.push({
          actor: user.name,
          actorRole: user.role,
          action: "STATUS_REJECTED",
          detail: `Status added: Rejected — ${reason}`,
        });
      } else {
        auditItems.push({
          actor: user.name,
          actorRole: user.role,
          action: `STATUS_${body.stage}`,
          detail: `Status added: ${body.stage.replace("_", " ")}${agreedPart}${descPart}`,
        });
      }
    } else if (body.description?.trim()) {
      auditItems.push({
        actor: user.name,
        actorRole: user.role,
        action: "STATUS_NOTE_ADDED",
        detail: body.description.trim(),
      });
    }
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
  if (
    user.role === "ADMIN" &&
    (body.assignedVendorId !== undefined || body.vendorAccessStatus !== undefined)
  ) {
    await notifyVendorAssigned(mapped);
  }
  if (
    (body.stage && body.stage !== target.stage) ||
    typeof body.agreedRent === "number" ||
    typeof body.targetRent === "number" ||
    Boolean(body.description?.trim())
  ) {
    await notifyStageOutcome(mapped);
  }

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
