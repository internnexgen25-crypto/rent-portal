import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord } from "@/lib/store";
import { notifyLeaseRenewalApproaching } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "AUTO_CHECK" | "CLIENT_CONFIRM";
    caseId?: string;
  };

  if (body.action === "CLIENT_CONFIRM") {
    if (!body.caseId) {
      return NextResponse.json({ error: "caseId is required." }, { status: 400 });
    }
    const existing = await prisma.negotiationCase.findUnique({
      where: { id: body.caseId },
      include: CASE_INCLUDE,
    });
    if (!existing) {
      return NextResponse.json({ error: "Site not found." }, { status: 404 });
    }
    if (user.role === "CLIENT" && existing.clientUserId !== user.id) {
      return NextResponse.json(
        { error: "Access denied for this site." },
        { status: 403 }
      );
    }
    if (user.role !== "CLIENT" && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only Client or Admin can confirm lease renewal." },
        { status: 403 }
      );
    }

    const updated = await prisma.negotiationCase.update({
      where: { id: existing.id },
      data: {
        caseTrack: "LEASE_RENEWAL",
        leaseRenewalEnabled: true,
        stage:
          existing.stage === "NOT_ASSIGNED" && existing.assignedVendorId
            ? "ASSIGNED"
            : existing.stage,
      },
      include: CASE_INCLUDE,
    });

    await prisma.auditEntry.create({
      data: {
        caseId: existing.id,
        actor: user.name,
        actorRole: user.role,
        action:
          user.role === "CLIENT"
            ? "Client Confirmed 4-Month Lease Renewal"
            : "Admin Confirmed 4-Month Lease Renewal",
        detail: `${user.name} (${user.role}) confirmed Lease Renewal workflow before 4 months of lease expiry (${existing.leaseEndDate || "Approaching"}).`,
      },
    });

    if (updated.renewals.length === 0) {
      await prisma.leaseRenewalRecord.create({
        data: {
          caseId: updated.id,
          renewalCycle: 1,
          previousStartDate: updated.liveDate || "",
          previousEndDate: updated.leaseEndDate || "",
          termMonths: updated.leaseTermMonths || 36,
          previousRent: updated.currentRent,
          renewedRent: updated.agreedRent ?? updated.currentRent,
          status: "IN_PROGRESS",
          notes: `Confirmed by ${user.name} (${user.role}) under 4-month pre-expiry reminder.`,
        },
      });
    }

    const mapped = mapCaseRecord(updated);
    const report = await notifyLeaseRenewalApproaching([mapped], updated.id, {
      triggeredByRole: user.role === "CLIENT" ? "CLIENT" : "ADMIN",
      actorName: user.name,
      confirmed: true,
    });

    return NextResponse.json({
      ok: true,
      caseItem: mapped,
      emailReport: report,
    });
  }

  // AUTO_CHECK: regular 24h throttled email + in-app notification check for near-expiry leases
  if (user.role !== "CLIENT" && user.role !== "ADMIN") {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const alreadyCheckedRecently = await prisma.inAppNotification.findFirst({
    where: {
      category: "EXPIRY",
      ...(user.role === "CLIENT"
        ? { targetUserId: user.id }
        : { targetRole: "ADMIN" }),
      createdAt: { gte: since24h },
    },
  });

  if (alreadyCheckedRecently) {
    return NextResponse.json({
      ok: true,
      throttled24h: true,
      dispatched: 0,
    });
  }

  const rows = await prisma.negotiationCase.findMany({
    where: user.role === "CLIENT" ? { clientUserId: user.id } : {},
    include: CASE_INCLUDE,
  });
  const mapped = rows.map(mapCaseRecord);
  const nearExpiry = mapped.filter(
    (c) =>
      c.stage !== "REJECTED" &&
      typeof c.daysToExpiry === "number" &&
      c.daysToExpiry <= 125 &&
      !c.leaseRenewalEnabled
  );

  if (nearExpiry.length === 0) {
    return NextResponse.json({ ok: true, dispatched: 0 });
  }

  const report = await notifyLeaseRenewalApproaching(nearExpiry, undefined, {
    triggeredByRole: user.role === "CLIENT" ? "CLIENT" : "ADMIN",
    actorName: user.name,
    confirmed: false,
  });

  return NextResponse.json({
    ok: true,
    dispatched: nearExpiry.length,
    emailReport: report,
  });
}
