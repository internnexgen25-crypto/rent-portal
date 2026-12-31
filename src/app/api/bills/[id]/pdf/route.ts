import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CASE_INCLUDE,
  getAppSettings,
  mapBillRecord,
  mapCaseRecord,
  redactBillForRole,
  redactCaseForRole,
} from "@/lib/store";
import { generateBillPdf } from "@/lib/pdf";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const bill = await prisma.autoBill.findUnique({ where: { id } });

  if (!bill) {
    return NextResponse.json({ error: "Bill not found." }, { status: 404 });
  }

  if (user.role === "VENDOR" && bill.vendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const relatedCase = await prisma.negotiationCase.findUnique({
    where: { id: bill.caseId },
    include: CASE_INCLUDE,
  });

  if (user.role === "CLIENT" && relatedCase?.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const appSettings = await getAppSettings();
  const pdfBytes = await generateBillPdf(
    redactBillForRole(mapBillRecord(bill), user.role),
    relatedCase
      ? redactCaseForRole(mapCaseRecord(relatedCase), user.role)
      : undefined,
    {
      companyName: appSettings.companyName,
      companyGstin: appSettings.companyGstin,
      companyAddress: appSettings.companyAddress,
      bankDetails: appSettings.bankDetails,
    },
    user.role
  );

  const download = req.nextUrl.searchParams.get("download") === "1";

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${bill.billNumber}.pdf"`,
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}
