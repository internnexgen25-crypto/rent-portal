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

const UpdateCallSchema = z.object({
  outcome: z.enum(["ATTENDED", "NOT_ATTENDED"]).optional(),
  durationSeconds: z.number().nonnegative().optional(),
  notes: z.string().optional(),
  stage: z.enum(["IN_DISCUSSION", "REJECTED", "APPROVED"]).optional(),
  agreedRent: z.number().int().positive().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; callId: string }> }
) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "VENDOR")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id, callId } = await context.params;
  const json = await req.json().catch(() => null);
  const parsed = UpdateCallSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 }
    );
  }

  const targetCase = await prisma.negotiationCase.findUnique({ where: { id } });
  const existingCall = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!targetCase || !existingCall || existingCall.caseId !== id) {
    return NextResponse.json({ error: "Call record not found." }, { status: 404 });
  }

  if (user.role === "VENDOR" && targetCase.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = parsed.data;
  const cleanNotes = body.notes?.trim();

  const updated = await prisma.$transaction(async (tx) => {
    await tx.callLog.update({
      where: { id: callId },
      data: {
        ...(body.outcome ? { outcome: body.outcome } : {}),
        ...(typeof body.durationSeconds === "number"
          ? { durationSeconds: Math.round(body.durationSeconds) }
          : {}),
        ...(typeof cleanNotes === "string" ? { notes: cleanNotes } : {}),
        ...(body.stage ? { resultingStage: body.stage } : {}),
        ...(typeof body.agreedRent === "number"
          ? { discussedRent: body.agreedRent }
          : {}),
        endedAt: new Date(),
      },
    });

    const casePatch: Record<string, unknown> = {};
    if (body.stage) casePatch.stage = body.stage;
    if (typeof body.agreedRent === "number") {
      casePatch.agreedRent = body.agreedRent;
      casePatch.approvedPercent = computeApprovedMetrics(
        targetCase.currentRent,
        body.agreedRent
      ).approvedPercent;
    }
    if (cleanNotes) {
      casePatch.description = cleanNotes;
      casePatch.notes = cleanNotes;
    }

    return tx.negotiationCase.update({
      where: { id },
      data: {
        ...casePatch,
        auditTrail: {
          create: {
            actor: user.name,
            actorRole: user.role,
            action: "CALL_STATUS_UPDATED",
            detail: `Updated status on ${existingCall.phoneNumber}${
              cleanNotes ? ` — ${cleanNotes}` : ""
            }`,
          },
        },
      },
      include: CASE_INCLUDE,
    });
  });

  const mapped = mapCaseRecord(updated);
  if (body.stage) {
    await notifyStageOutcome(mapped);
  }

  return NextResponse.json({
    case: redactCaseForRole(mapped, user.role),
  });
}
