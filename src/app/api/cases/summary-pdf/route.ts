import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  BILL_INCLUDE,
  CASE_INCLUDE,
  mapBillRecord,
  mapCaseRecord,
  redactBillForRole,
  redactCaseForRole,
} from "@/lib/store";
import { generatePortfolioSummaryPdf } from "@/lib/pdf";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const stageFilter = req.nextUrl.searchParams.get("stage") || "ALL";
  const trackFilter = req.nextUrl.searchParams.get("track") || "ALL";
  const clientFilter = req.nextUrl.searchParams.get("clientId") || "ALL";
  const reportTitle =
    req.nextUrl.searchParams.get("title") || "EXECUTIVE PORTFOLIO SUMMARY";

  const where =
    user.role === "CLIENT"
      ? { clientUserId: user.id }
      : user.role === "VENDOR"
      ? { assignedVendorId: user.id }
      : {};

  const [rawCases, rawBills] = await Promise.all([
    prisma.negotiationCase.findMany({
      where,
      include: CASE_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.autoBill.findMany({
      where:
        user.role === "CLIENT"
          ? {
              OR: [
                { clientUserId: user.id },
                { case: { clientUserId: user.id } },
              ],
            }
          : user.role === "VENDOR"
          ? { vendorId: user.id }
          : {},
      include: BILL_INCLUDE,
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  let cases = rawCases.map((c) => redactCaseForRole(mapCaseRecord(c), user.role));

  if (stageFilter !== "ALL") {
    cases = cases.filter((c) =>
      stageFilter === "UNDER_DISCUSSION"
        ? c.stage !== "APPROVED" && c.stage !== "REJECTED"
        : c.stage === stageFilter
    );
  }
  if (trackFilter !== "ALL") {
    cases = cases.filter((c) => c.caseTrack === trackFilter);
  }
  if (user.role === "ADMIN" && clientFilter !== "ALL") {
    cases = cases.filter((c) => c.clientUserId === clientFilter);
  }

  const bills = rawBills.map((b) =>
    redactBillForRole(mapBillRecord(b), user.role)
  );

  const pdfBytes = await generatePortfolioSummaryPdf({
    cases,
    role: user.role,
    ownerName: user.name,
    reportTitle,
    bills,
  });

  const download = req.nextUrl.searchParams.get("download") === "1";

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Rental-Portal-Executive-Summary.pdf"`,
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}
