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
  revisedRentEffectiveDate: z.string().optional(),
  description: z.string().optional(),
  declineReason: z.string().optional(),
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

  if (body.outcome === "ATTENDED" || body.stage) {
    submittedStage = body.stage ?? "IN_DISCUSSION";
    caseUpdate.stage = submittedStage;

    if (typeof body.agreedRent === "number") {
      caseUpdate.agreedRent = body.agreedRent;
      const metrics = computeApprovedMetrics(target.currentRent, body.agreedRent);
      caseUpdate.approvedPercent = metrics.approvedPercent;
    }
    if (body.description?.trim() || cleanNotes) {
      caseUpdate.description = body.description?.trim() || cleanNotes;
    }
    if (body.revisedRentEffectiveDate?.trim()) {
      caseUpdate.revisedRentEffectiveDate = body.revisedRentEffectiveDate.trim();
    }
    if (submittedStage === "REJECTED") {
      caseUpdate.declineReason =
        body.declineReason?.trim() || cleanNotes || "Rejected";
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
