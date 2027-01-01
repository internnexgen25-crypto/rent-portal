import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  CASE_INCLUDE,
  getAppSettings,
  mapCaseRecord,
} from "@/lib/store";
import { mapLegalInvoiceRecord } from "@/lib/legalInvoices";
import { generateLegalInvoicePdf } from "@/lib/pdf";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "VENDOR") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const inv = await prisma.legalInvoice.findUnique({ where: { id } });
  if (!inv) {
    return NextResponse.json({ error: "Legal invoice not found." }, { status: 404 });
  }

  const relatedCase = await prisma.negotiationCase.findUnique({
    where: { id: inv.caseId },
    include: CASE_INCLUDE,
  });

  if (user.role === "CLIENT" && relatedCase?.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const appSettings = await getAppSettings();
  const pdfBytes = await generateLegalInvoicePdf(
    mapLegalInvoiceRecord(inv),
    relatedCase ? mapCaseRecord(relatedCase) : undefined,
    {
      companyName: appSettings.companyName,
      companyGstin: appSettings.companyGstin,
      companyAddress: appSettings.companyAddress,
      bankDetails: appSettings.bankDetails,
    }
  );

  const download = req.nextUrl.searchParams.get("download") === "1";

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${inv.invoiceNumber}.pdf"`,
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}
