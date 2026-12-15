import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createInAppNotification } from "@/lib/store";

const UploadDocSchema = z.object({
  docType: z.enum([
    "EXISTING_LEASE",
    "LEASE_RENEWAL",
    "DRAFT_AGREEMENT",
    "FINAL_AGREEMENT",
    "DRAFT_ADDENDUM",
    "FINAL_ADDENDUM",
    "EXECUTED_AGREEMENT",
    "EXECUTED_ADDENDUM",
    "SUPPORTING_DOC",
  ]),
  title: z.string().trim().min(2).max(160),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().default("application/pdf"),
  dataBase64: z.string().min(8).max(8_500_000, "File exceeds 6 MB upload limit."),
  isClientVisible: z.boolean().default(true),
  remarks: z.string().trim().max(500).optional(),
  markExecuted: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const target = await prisma.negotiationCase.findUnique({
    where: { id },
    select: { id: true, clientUserId: true, assignedVendorId: true },
  });
  if (!target) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }
  if (user.role === "CLIENT" && target.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "VENDOR" && target.assignedVendorId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const docs = await prisma.siteDocument.findMany({
    where: {
      caseId: id,
      ...(user.role === "CLIENT" ? { isClientVisible: true } : {}),
    },
    select: {
      id: true,
      caseId: true,
      docType: true,
      title: true,
      fileName: true,
      mimeType: true,
      fileSize: true,
      version: true,
      uploadedBy: true,
      uploadedByRole: true,
      status: true,
      isClientVisible: true,
      remarks: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    documents: docs.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role === "ACCOUNTS") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const target = await prisma.negotiationCase.findUnique({
    where: { id },
    select: {
      id: true,
      propertyCode: true,
      clientUserId: true,
      assignedVendorId: true,
      vendorAccessStatus: true,
    },
  });
  if (!target) {
    return NextResponse.json({ error: "Site not found." }, { status: 404 });
  }

  if (user.role === "CLIENT" && target.clientUserId !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (
    user.role === "VENDOR" &&
    (target.assignedVendorId !== user.id || target.vendorAccessStatus !== "ACTIVE")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = UploadDocSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid document payload." },
      { status: 400 }
    );
  }

  const body = parsed.data;
  const cleanB64 = body.dataBase64.includes(",")
    ? body.dataBase64.split(",")[1]
    : body.dataBase64;
  const byteLen = Buffer.from(cleanB64, "base64").byteLength;

  const prevCount = await prisma.siteDocument.count({
    where: { caseId: id, docType: body.docType },
  });
  const version = prevCount + 1;
  const isExecutedDoc =
    body.docType === "EXECUTED_AGREEMENT" ||
    body.docType === "EXECUTED_ADDENDUM" ||
    Boolean(body.markExecuted);

  const created = await prisma.$transaction(async (tx) => {
    const doc = await tx.siteDocument.create({
      data: {
        caseId: id,
        docType: body.docType,
        title: body.title,
        fileName: body.fileName,
        mimeType: body.mimeType,
        fileSize: byteLen,
        dataBase64: cleanB64,
        version,
        uploadedBy: user.name,
        uploadedByRole: user.role,
        status: isExecutedDoc ? "EXECUTED" : "UPLOADED",
        isClientVisible: user.role === "CLIENT" ? true : body.isClientVisible,
        remarks: body.remarks || "",
      },
      select: {
        id: true,
        caseId: true,
        docType: true,
        title: true,
        fileName: true,
        mimeType: true,
        fileSize: true,
        version: true,
        uploadedBy: true,
        uploadedByRole: true,
        status: true,
        isClientVisible: true,
        remarks: true,
        createdAt: true,
      },
    });

    if (isExecutedDoc && user.role === "ADMIN") {
      await tx.negotiationCase.update({
        where: { id },
        data: {
          agreementStatus: "EXECUTED",
          agreementExecutedAt: new Date(),
        },
      });
    }

    await tx.auditEntry.create({
      data: {
        caseId: id,
        actor: user.name,
        actorRole: user.role,
        action: isExecutedDoc ? "EXECUTED_DOCUMENT_UPLOADED" : "DOCUMENT_UPLOADED",
        detail: `Uploaded ${body.docType.replace(/_/g, " ")} v${version}: ${body.title} (${body.fileName}).`,
      },
    });

    return doc;
  });

  if (target.clientUserId && created.isClientVisible) {
    await createInAppNotification({
      targetUserId: target.clientUserId,
      targetRole: "CLIENT",
      caseId: id,
      category: "AGREEMENT",
      title: `Document Uploaded: ${target.propertyCode}`,
      message: `${body.title} (v${version}) has been uploaded to your document center.`,
      linkTab: "agreements",
    });
  }

  return NextResponse.json(
    { document: { ...created, createdAt: created.createdAt.toISOString() } },
    { status: 201 }
  );
}
