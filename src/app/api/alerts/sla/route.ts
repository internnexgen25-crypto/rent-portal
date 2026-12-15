import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord, redactCaseForRole } from "@/lib/store";
import { evaluateCaseSla } from "@/lib/sla";
import { isSmtpConfigured } from "@/lib/mailer";
import {
  notifyLeaseRenewalApproaching,
  notifySlaHeatReport,
} from "@/lib/notifications";

export interface PortalAlertItem {
  id: string;
  severity: "CRITICAL" | "WARNING" | "INFO" | "SUCCESS";
  category: "SLA_BREACH" | "SLA_DUE" | "AGREEMENT" | "UPDATE";
  title: string;
  detail: string;
  propertyCode?: string;
  caseId?: string;
  timestamp: string;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const where =
    user.role === "CLIENT"
      ? { clientUserId: user.id }
      : user.role === "VENDOR"
      ? { assignedVendorId: user.id }
      : {};

  const rows = await prisma.negotiationCase.findMany({
    where,
    include: CASE_INCLUDE,
    orderBy: { updatedAt: "desc" },
  });

  const cases = rows.map((r) => redactCaseForRole(mapCaseRecord(r), user.role));
  const nowMs = Date.now();
  const slaItems = cases.map((c) => evaluateCaseSla(c, nowMs));

  const alerts: PortalAlertItem[] = [];

  for (const s of slaItems) {
    if (s.heatTier === "CRITICAL") {
      alerts.push({
        id: `sla-crit-${s.caseId}`,
        severity: "CRITICAL",
        category: "SLA_BREACH",
        title: `${s.propertyCode} — SLA Breach (${s.slaWindowLabel})`,
        detail: `${s.clientName} (${
          user.role === "CLIENT" ? "Under Negotiation" : s.assignedNegotiator
        }) • ${s.remainingLabel}`,
        propertyCode: s.propertyCode,
        caseId: s.caseId,
        timestamp: new Date().toISOString(),
      });
    } else if (s.heatTier === "HOT" || s.heatTier === "WARM") {
      alerts.push({
        id: `sla-due-${s.caseId}`,
        severity: "WARNING",
        category: "SLA_DUE",
        title: `${s.propertyCode} — ${s.heatLabel}`,
        detail: `${s.clientName} • ${s.remainingLabel}`,
        propertyCode: s.propertyCode,
        caseId: s.caseId,
        timestamp: new Date().toISOString(),
      });
    }
  }

  for (const c of cases) {
    if (
      (user.role === "ADMIN" || user.role === "CLIENT") &&
      c.stage !== "REJECTED" &&
      typeof c.daysToExpiry === "number" &&
      c.daysToExpiry <= 125 &&
      !c.leaseRenewalEnabled
    ) {
      alerts.push({
        id: `lease-near-${c.id}`,
        severity: "CRITICAL",
        category: "SLA_DUE",
        title: `${c.propertyCode} — Lease Renewal Near (${c.daysToExpiry}d left, < 4 mos)`,
        detail:
          user.role === "CLIENT"
            ? `${c.clientName} lease ends ${c.leaseEndDate || "soon"}. Click Confirm Renewal with Admin now.`
            : `${c.clientName} lease ends ${c.leaseEndDate || "soon"}. Confirm Lease Renewal initiation now.`,
        propertyCode: c.propertyCode,
        caseId: c.id,
        timestamp: c.updatedAt,
      });
    }
    if (user.role === "ADMIN" && c.agreementStatus === "PENDING_ADMIN") {
      alerts.push({
        id: `ag-pend-${c.id}`,
        severity: "WARNING",
        category: "AGREEMENT",
        title: `${c.propertyCode} — Agreement Awaiting Admin Approval`,
        detail: `${c.clientName} draft ready for Admin approval & client email dispatch.`,
        propertyCode: c.propertyCode,
        caseId: c.id,
        timestamp: c.agreementDraftedAt || c.updatedAt,
      });
    }
    if (user.role === "CLIENT" && c.agreementStatus === "APPROVED_SENT") {
      alerts.push({
        id: `ag-sent-${c.id}`,
        severity: "SUCCESS",
        category: "AGREEMENT",
        title: `${c.propertyCode} — Legal Agreement Ready`,
        detail: `${c.agreementTitle || "Approved Instrument"} is ready to download (blank letterhead format).`,
        propertyCode: c.propertyCode,
        caseId: c.id,
        timestamp: c.agreementApprovedAt || c.updatedAt,
      });
    }
  }

  const criticalCount = slaItems.filter((s) => s.heatTier === "CRITICAL").length;
  const hotCount = slaItems.filter((s) => s.heatTier === "HOT").length;
  const warmCount = slaItems.filter((s) => s.heatTier === "WARM").length;

  return NextResponse.json({
    smtpConfigured: isSmtpConfigured(),
    summary: {
      totalAlerts: alerts.length,
      criticalCount,
      hotCount,
      warmCount,
    },
    alerts: alerts.slice(0, 25),
  });
}

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization");
  const isCronAuthorized =
    Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

  if (!isCronAuthorized) {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only Admin can dispatch SLA alert emails." },
        { status: 403 }
      );
    }
  }

  const body = await req.json().catch(() => null);
  const rows = await prisma.negotiationCase.findMany({
    include: CASE_INCLUDE,
    orderBy: { updatedAt: "desc" },
  });
  const cases = rows.map(mapCaseRecord);

  const report =
    body?.mode === "LEASE_RENEWAL_CONFIRM"
      ? await notifyLeaseRenewalApproaching(cases, body?.caseId)
      : await notifySlaHeatReport(cases);

  if (body?.mode !== "LEASE_RENEWAL_CONFIRM") {
    await notifyLeaseRenewalApproaching(cases).catch(() => null);
  }

  if (!report.smtpConfigured) {
    return NextResponse.json(
      {
        error:
          report.errors[0] ||
          "Email SMTP is not configured. Check SMTP_USER and SMTP_PASS.",
        report,
      },
      { status: 503 }
    );
  }

  if (report.sent === 0 && report.failed > 0) {
    return NextResponse.json(
      {
        error: report.errors[0] || "Failed to send SLA alert emails.",
        report,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    report,
  });
}
