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
import { notifyStageOutcome } from "@/lib/notifications";
import { NegotiationStage } from "@/types/portal";

const CallLogSchema = z.object({
  direction: z.enum(["INCOMING", "OUTGOING"]).default("OUTGOING"),
  outcome: z.enum(["ATTENDED", "NOT_ATTENDED"]),
  phoneNumber: z.string().optional(),
  startedAt: z.string().optional(),
  endedAt: z.string().optional(),
  durationSeconds: z.number().nonnegative().optional(),
  notes: z.string().optional(),
  stage: z.enum(["IN_DISCUSSION", "REJECTED", "APPROVED"]).optional(),
  agreedRent: z.number().int().positive().optional(),
  proposedRent: z.number().int().positive().optional(),
  revisedRentEffectiveDate: z.string().optional(),
  nextFollowUpAt: z.string().optional(),
  description: z.string().optional(),
  declineReason: z.string().optional(),
  rejectionFeedbackPending: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "VENDOR")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const json = await req.json().catch(() => null);
  const parsed = CallLogSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid call payload." },
      { status: 400 }
    );
  }

  const target = await prisma.negotiationCase.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: "Store not found." }, { status: 404 });
  }

  if (user.role === "VENDOR") {
    if (target.assignedVendorId !== user.id) {
      return NextResponse.json(
        { error: "Store is not assigned to you." },
        { status: 403 }
      );
    }
    if (target.vendorAccessStatus !== "ACTIVE") {
      return NextResponse.json(
        { error: "Admin has not activated this store for vendor work yet." },
        { status: 403 }
      );
    }
  }

  const body = parsed.data;
  const phoneDialed =
    body.phoneNumber?.trim() || target.landlordPhone || target.storePhone;
  const durationSeconds =
    body.outcome === "ATTENDED"
      ? Math.max(0, Math.round(body.durationSeconds ?? 0))
      : 0;
  const cleanNotes = body.notes?.trim() || body.description?.trim() || "";

  let submittedStage: NegotiationStage | undefined = undefined;
  const caseUpdate: Record<string, unknown> = {};
  const now = new Date();
  if (!target.firstLandlordContactAt) {
    caseUpdate.firstLandlordContactAt = now;
  }
  caseUpdate.lastFollowUpAt = now;
  if (body.nextFollowUpAt) {
    caseUpdate.nextFollowUpAt = new Date(body.nextFollowUpAt);
  }

  if (body.outcome === "ATTENDED" || body.stage) {
    const reqStage = body.stage ?? "IN_DISCUSSION";
    const pendingFeedback =
      Boolean(body.rejectionFeedbackPending) ||
      body.declineReason === "Landlord Feedback Pending";
    submittedStage =
      reqStage === "REJECTED" && pendingFeedback ? "IN_DISCUSSION" : reqStage;
    caseUpdate.stage = submittedStage;
    caseUpdate.rejectionFeedbackPending = pendingFeedback;
    caseUpdate.landlordResponseAt = now;

    const effProposed =
      typeof body.proposedRent === "number"
        ? body.proposedRent
        : target.proposedRent;

    if (typeof body.proposedRent === "number") {
      caseUpdate.proposedRent = body.proposedRent;
    } else if (
      typeof body.agreedRent === "number" &&
      submittedStage === "IN_DISCUSSION" &&
      target.caseTrack !== "LEASE_RENEWAL"
    ) {
      caseUpdate.proposedRent = body.agreedRent;
    }

    if (typeof body.agreedRent === "number") {
      caseUpdate.agreedRent = body.agreedRent;
      const metrics = computeApprovedMetrics(target.currentRent, body.agreedRent, {
        proposedRent: effProposed,
        caseTrack: target.caseTrack,
      });
      caseUpdate.approvedPercent = metrics.approvedPercent;
    }
    if (body.description?.trim() || cleanNotes) {
      caseUpdate.description = body.description?.trim() || cleanNotes;
    }
    if (body.revisedRentEffectiveDate?.trim()) {
      caseUpdate.revisedRentEffectiveDate = body.revisedRentEffectiveDate.trim();
    }
    if (submittedStage === "APPROVED") {
      caseUpdate.negotiationCompletedAt = target.negotiationCompletedAt ?? now;
      caseUpdate.landlordAcceptedAt = target.landlordAcceptedAt ?? now;
      caseUpdate.negotiationProgress = 100;
    } else if (submittedStage === "IN_DISCUSSION") {
      caseUpdate.negotiationProgress = Math.max(target.negotiationProgress ?? 45, 50);
    } else if (submittedStage === "REJECTED") {
      caseUpdate.declineReason =
        body.declineReason?.trim() || cleanNotes || "Landlord Not Ready";
      caseUpdate.rejectedAt = now;
    }
    if (cleanNotes) {
      caseUpdate.notes = cleanNotes;
    }
  }

  const { callLog, updatedCase } = await prisma.$transaction(async (tx) => {
    const callLog = await tx.callLog.create({
      data: {
        caseId: target.id,
        vendorId: user.id,
        vendorName: user.name,
        phoneNumber: phoneDialed,
        direction: body.direction,
        startedAt: body.startedAt ? new Date(body.startedAt) : new Date(),
        endedAt: body.endedAt ? new Date(body.endedAt) : new Date(),
        durationSeconds,
        outcome: body.outcome,
        resultingStage: submittedStage ?? null,
        discussedRent: body.agreedRent ?? null,
        notes: cleanNotes,
      },
    });

    const updatedCase = await tx.negotiationCase.update({
      where: { id: target.id },
      data: {
        ...caseUpdate,
        auditTrail: {
          create: {
            actor: user.name,
            actorRole: user.role,
            action:
              body.outcome === "ATTENDED" && submittedStage
                ? `STATUS_${submittedStage}`
                : `CALL_${body.direction}_NOT_ATTENDED`,
            detail:
              body.outcome === "ATTENDED"
                ? `${body.direction} call ATTENDED (${durationSeconds}s) → Status: ${submittedStage?.replace("_", " ")}${
                    body.agreedRent
                      ? ` at ₹${body.agreedRent.toLocaleString("en-IN")}/mo`
                      : ""
                  }${cleanNotes ? ` — ${cleanNotes}` : ""}`
                : `${body.direction} call NOT ATTENDED on ${phoneDialed}${
                    cleanNotes ? ` — ${cleanNotes}` : ""
                  }`,
          },
        },
      },
      include: CASE_INCLUDE,
    });

    return { callLog, updatedCase };
  });

  const mapped = mapCaseRecord(updatedCase);
  if (body.outcome === "ATTENDED" && submittedStage) {
    await notifyStageOutcome(mapped);
  }

  return NextResponse.json(
    {
      callLog: {
        ...callLog,
        startedAt: callLog.startedAt.toISOString(),
        endedAt: callLog.endedAt.toISOString(),
      },
      case: redactCaseForRole(mapped, user.role),
    },
    { status: 201 }
  );
}
