import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, docId } = await context.params;
  const doc = await prisma.siteDocument.findUnique({
    where: { id: docId },
    include: {
      case: {
        select: { clientUserId: true, assignedVendorId: true },
      },
    },
  });

  if (!doc || doc.caseId !== id) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  if (
    user.role === "CLIENT" &&
    (doc.case.clientUserId !== user.id || !doc.isClientVisible)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "VENDOR" && doc.case.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const buf = Buffer.from(doc.dataBase64, "base64");
  const download = req.nextUrl.searchParams.get("download") === "1";

  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": doc.mimeType || "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${doc.fileName.replace(/"/g, "")}"`,
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": "frame-ancestors 'self'",
    },
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Only Admin can delete documents." }, { status: 403 });
  }

  const { id, docId } = await context.params;
  const doc = await prisma.siteDocument.findUnique({ where: { id: docId } });
  if (!doc || doc.caseId !== id) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  await prisma.siteDocument.delete({ where: { id: docId } });
  return NextResponse.json({ deleted: true });
}
