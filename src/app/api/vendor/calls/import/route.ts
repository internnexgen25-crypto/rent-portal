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

const CallImportRowSchema = z.object({
  propertyCode: z.string().trim().min(1, "Site/Store ID is required."),
  phoneNumber: z.string().trim().optional(),
  direction: z.enum(["INCOMING", "OUTGOING"]).default("OUTGOING"),
  outcome: z.enum(["ATTENDED", "NOT_ATTENDED"]).default("ATTENDED"),
  durationSeconds: z.number().nonnegative().default(0),
  notes: z.string().trim().optional(),
  stage: z.enum(["IN_DISCUSSION", "REJECTED", "APPROVED"]).optional(),
  agreedRent: z.number().int().positive().optional(),
  startedAt: z.string().optional(),
});

const ImportCallsSchema = z.object({
  rows: z
    .array(CallImportRowSchema)
    .min(1, "At least one call row is required.")
    .max(500, "Maximum 500 call rows per sheet upload."),
});

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "VENDOR" && user.role !== "ADMIN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = ImportCallsSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid call sheet payload." },
      { status: 400 }
    );
  }

  const accessibleCases = await prisma.negotiationCase.findMany({
    where: user.role === "VENDOR" ? { assignedVendorId: user.id } : {},
  });

  const byCode = new Map(
    accessibleCases.map((c) => [c.propertyCode.trim().toLowerCase(), c])
  );

  const validEntries: {
    target: (typeof accessibleCases)[number];
    row: z.infer<typeof CallImportRowSchema>;
  }[] = [];
  const errors: string[] = [];

  parsed.data.rows.forEach((row, idx) => {
    const key = row.propertyCode.trim().toLowerCase();
    const target = byCode.get(key);
    if (!target) {
      errors.push(
        `Row ${idx + 1} (${row.propertyCode}): Site not found or not assigned to your login.`
      );
      return;
    }
    if (user.role === "VENDOR" && target.vendorAccessStatus !== "ACTIVE") {
      errors.push(
        `Row ${idx + 1} (${row.propertyCode}): Site is currently ${target.vendorAccessStatus} by Admin.`
      );
      return;
    }
    validEntries.push({ target, row });
  });

  if (validEntries.length === 0) {
    return NextResponse.json(
      {
        error:
          errors[0] ||
          "No valid rows matched active sites assigned to your account.",
        errors,
      },
      { status: 400 }
    );
  }

  const touchedCaseIds = new Set<string>();
  const stageChangedCaseIds = new Set<string>();

  await prisma.$transaction(async (tx) => {
    for (const { target, row } of validEntries) {
      const phone =
        row.phoneNumber?.trim() || target.landlordPhone || target.storePhone || "N/A";
      const durationSec =
        row.outcome === "ATTENDED"
          ? Math.max(0, Math.round(row.durationSeconds))
          : 0;
      const startTime =
        row.startedAt && !Number.isNaN(Date.parse(row.startedAt))
          ? new Date(row.startedAt)
          : new Date();
      const endTime = new Date(startTime.getTime() + durationSec * 1000);
      const cleanNotes = row.notes?.trim() || "";

      const submittedStage: NegotiationStage | undefined =
        row.outcome === "ATTENDED" ? row.stage : undefined;

      await tx.callLog.create({
        data: {
          caseId: target.id,
          vendorId: user.id,
          vendorName: user.name,
          phoneNumber: phone,
          direction: row.direction,
          startedAt: startTime,
          endedAt: endTime,
          durationSeconds: durationSec,
          outcome: row.outcome,
          resultingStage: submittedStage ?? null,
          discussedRent: row.agreedRent ?? null,
          notes: cleanNotes || "Imported via vendor call sheet",
        },
      });

      const caseUpdate: Record<string, unknown> = {};
      if (submittedStage) {
        caseUpdate.stage = submittedStage;
        if (submittedStage !== target.stage) {
          stageChangedCaseIds.add(target.id);
        }
        if (submittedStage === "REJECTED") {
          caseUpdate.declineReason = cleanNotes || "Rejected (from call sheet)";
        }
      }
      if (row.outcome === "ATTENDED" && typeof row.agreedRent === "number") {
        caseUpdate.agreedRent = row.agreedRent;
        caseUpdate.approvedPercent = computeApprovedMetrics(
          target.currentRent,
          row.agreedRent
        ).approvedPercent;
      }
      if (cleanNotes) {
        caseUpdate.description = cleanNotes;
        caseUpdate.notes = cleanNotes;
      }

      await tx.negotiationCase.update({
        where: { id: target.id },
        data: {
          ...caseUpdate,
          auditTrail: {
            create: {
              actor: user.name,
              actorRole: user.role,
              action:
                submittedStage
                  ? `STATUS_${submittedStage}`
                  : `CALL_${row.direction}_${row.outcome}`,
              detail:
                row.outcome === "ATTENDED"
                  ? `${row.direction} call ATTENDED (${durationSec}s)${
                      submittedStage
                        ? ` → Status: ${submittedStage.replace("_", " ")}`
                        : ""
                    }${
                      row.agreedRent
                        ? ` at ₹${row.agreedRent.toLocaleString("en-IN")}/mo`
                        : ""
                    }${cleanNotes ? ` — ${cleanNotes}` : ""}`
                  : `${row.direction} call NOT ATTENDED on ${phone}${
                      cleanNotes ? ` — ${cleanNotes}` : ""
                    }`,
            },
          },
        },
      });

      touchedCaseIds.add(target.id);
    }
  });

  const refreshed = await prisma.negotiationCase.findMany({
    where: { id: { in: Array.from(touchedCaseIds) } },
    include: CASE_INCLUDE,
  });

  for (const row of refreshed) {
    if (stageChangedCaseIds.has(row.id)) {
      await notifyStageOutcome(mapCaseRecord(row));
    }
  }

  return NextResponse.json(
    {
      importedCount: validEntries.length,
      skippedCount: errors.length,
      errors,
      cases: refreshed.map((r) =>
        redactCaseForRole(mapCaseRecord(r), user.role)
      ),
    },
    { status: 201 }
  );
}
