import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CASE_INCLUDE, mapCaseRecord, redactCaseForRole } from "@/lib/store";
import { generateExactLeaveAndLicenseDocx } from "@/lib/legalAgreementDocx";

export async function GET(
  _req: NextRequest,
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

  const mapped = mapCaseRecord(found);
  const redacted = redactCaseForRole(mapped, user.role);
  if (user.role === "CLIENT" && mapped.clientAccount) {
    redacted.clientAccount = mapped.clientAccount;
  }

  const docxBuffer = await generateExactLeaveAndLicenseDocx(redacted, {
    maskClientIdentity: user.role === "VENDOR",
  });

  return new NextResponse(new Uint8Array(docxBuffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="Leave-License-Agreement-${found.propertyCode}.docx"`,
    },
  });
}
