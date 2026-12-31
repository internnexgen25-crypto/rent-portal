import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord, redactCaseForRole } from "@/lib/store";
import { generateLegalAgreementPdf } from "@/lib/pdf";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const found = await prisma.negotiationCase.findUnique({
    where: { id },
    include: CASE_INCLUDE,
  });

  if (!found) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  if (user.role === "VENDOR" && found.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "CLIENT" && found.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const internalDraftHeader =
    user.role !== "CLIENT" &&
    req.nextUrl.searchParams.get("header") === "portal";

  const mapped = mapCaseRecord(found);
  const redacted = redactCaseForRole(mapped, user.role);
  if (user.role === "CLIENT" && mapped.clientAccount) {
    // Client is downloading their own site's agreement PDF; preserve their own company GST & registered office.
    redacted.clientAccount = mapped.clientAccount;
  }
  const pdfBytes = await generateLegalAgreementPdf(redacted, {
    clientLetterheadSpace: !internalDraftHeader,
  });

  const download = req.nextUrl.searchParams.get("download") === "1";

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Legal-Instrument-${found.propertyCode}.pdf"`,
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}
