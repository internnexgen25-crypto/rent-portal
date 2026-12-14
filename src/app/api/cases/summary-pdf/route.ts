import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CASE_INCLUDE,
  mapBillRecord,
  mapCaseRecord,
  redactCaseForRole,
} from "@/lib/store";
import { generatePortfolioSummaryPdf } from "@/lib/pdf";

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

  const [rawCases, rawBills] = await Promise.all([
    prisma.negotiationCase.findMany({
      where,
      include: CASE_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.autoBill.findMany({
      orderBy: { submittedAt: "desc" },
    }),
  ]);

  const cases = rawCases.map((c) =>
    redactCaseForRole(mapCaseRecord(c), user.role)
  );
  const bills = rawBills.map(mapBillRecord);

  const pdfBytes = await generatePortfolioSummaryPdf({
    cases,
    role: user.role,
    ownerName: user.name,
    bills,
  });

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Rental-Portal-Portfolio-Summary-${user.role.toLowerCase()}.pdf"`,
    },
  });
}
