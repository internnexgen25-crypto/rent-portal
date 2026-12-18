import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, toPublicUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  BILL_INCLUDE,
  CASE_INCLUDE,
  createInAppNotification,
  ensureInitialUsers,
  getAppSettings,
  mapBillRecord,
  mapCaseRecord,
  redactBillForRole,
  redactCaseForRole,
} from "@/lib/store";
import { notifySiteSubmitted } from "@/lib/notifications";
import { classifySiteLease } from "@/lib/leaseClassifier";

const IncomingRowSchema = z.object({
  propertyCode: z.string().optional(),
  clientUserId: z.string().optional(),
  clientCompany: z.string().optional(),
  clientEmail: z.string().optional(),
  clientName: z.string().optional(),
  premisesType: z.string().optional(),
  carpetAreaSqFt: z.union([z.number(), z.string()]).optional(),
  landlordName: z.string().optional(),
  storePhone: z.string().optional(),
  landlordPhone: z.string().optional(),
  landlordPan: z.string().optional(),
  landlordGstin: z.string().optional(),
  agreementRegNo: z.string().optional(),
  area: z.string().optional(),
  propertyAddress: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  wardZone: z.string().optional(),
  liveDate: z.string().optional(),
  leaseEndDate: z.string().optional(),
  currentRent: z.union([z.number(), z.string()]).optional(),
  securityDeposit: z.union([z.number(), z.string()]).optional(),
  targetRent: z.union([z.number(), z.string()]).optional(),
  leaseTermMonths: z.union([z.number(), z.string()]).optional(),
  assignedVendorId: z.string().optional(),
  assignedNegotiator: z.string().optional(),
  vendorAccessStatus: z.enum(["LOCKED", "ACTIVE", "PAUSED"]).optional(),
  description: z.string().optional(),
  notes: z.string().optional(),
});

const ImportSchema = z.object({
  rows: z.array(IncomingRowSchema).min(1, "At least one site row is required."),
});

export async function GET() {
  await ensureInitialUsers();
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // CLIENT: Only their own submitted sites + their own sanitized invoices (ZERO vendor identity)
  if (user.role === "CLIENT") {
    const [myCases, myBills, settings] = await Promise.all([
      prisma.negotiationCase.findMany({
        where: { clientUserId: user.id },
        include: CASE_INCLUDE,
        orderBy: { createdAt: "desc" },
      }),
      prisma.autoBill.findMany({
        where: {
          OR: [
            { clientUserId: user.id },
            { case: { clientUserId: user.id } },
          ],
        },
        include: BILL_INCLUDE,
        orderBy: { submittedAt: "desc" },
      }),
      getAppSettings(),
    ]);

    return NextResponse.json({
      user,
      cases: myCases.map((c) => redactCaseForRole(mapCaseRecord(c), "CLIENT")),
      bills: myBills.map((b) => redactBillForRole(mapBillRecord(b), "CLIENT")),
      vendors: [],
      users: [],
      settings,
    });
  }

  // VENDOR: Only assigned sites; ZERO client login identity & ZERO client billing charges
  if (user.role === "VENDOR") {
    const [myCases, myBills, settings] = await Promise.all([
      prisma.negotiationCase.findMany({
        where: { assignedVendorId: user.id },
        include: CASE_INCLUDE,
        orderBy: { createdAt: "desc" },
      }),
      prisma.autoBill.findMany({
        where: { vendorId: user.id },
        include: BILL_INCLUDE,
        orderBy: { submittedAt: "desc" },
      }),
      getAppSettings(),
    ]);

    return NextResponse.json({
      user,
      cases: myCases.map((c) => redactCaseForRole(mapCaseRecord(c), "VENDOR")),
      bills: myBills.map((b) => redactBillForRole(mapBillRecord(b), "VENDOR")),
      vendors: [],
      users: [],
      settings: {
        ...settings,
        defaultServiceMonths: settings.defaultVendorFeeMonths ?? 3,
        defaultLegalCharges: 0,
        defaultGstPercent: 0,
      },
    });
  }

  const [vendorRows, allUsers, cases, bills, settings] = await Promise.all([
    prisma.user.findMany({
      where: { role: "VENDOR", active: true },
      orderBy: { createdAt: "asc" },
    }),
    user.role === "ADMIN"
      ? prisma.user.findMany({ orderBy: { createdAt: "asc" } })
      : Promise.resolve([]),
    prisma.negotiationCase.findMany({
      include: CASE_INCLUDE,
      orderBy: { createdAt: "desc" },
    }),
    prisma.autoBill.findMany({
      include: BILL_INCLUDE,
      orderBy: { submittedAt: "desc" },
    }),
    getAppSettings(),
  ]);

  return NextResponse.json({
    user,
    cases: cases.map(mapCaseRecord),
    bills: bills.map(mapBillRecord),
    vendors: vendorRows.map(toPublicUser),
    users: allUsers.map(toPublicUser),
    settings,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "CLIENT")) {
    return NextResponse.json(
      { error: "Only Admin or Client can submit rental sites." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = ImportSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid site payload." },
      { status: 400 }
    );
  }

  const activeVendors =
    user.role === "ADMIN"
      ? await prisma.user.findMany({
          where: { role: "VENDOR", active: true },
          orderBy: { createdAt: "asc" },
        })
      : [];
  const activeClients =
    user.role === "ADMIN"
      ? await prisma.user.findMany({
          where: { role: "CLIENT", active: true },
          orderBy: { createdAt: "asc" },
        })
      : [];
  const existingCount = await prisma.negotiationCase.count();

  const createdCases = await prisma.$transaction(async (tx) => {
    const results = [];
    for (let index = 0; index < parsed.data.rows.length; index++) {
      const row = parsed.data.rows[index];
      const currentRent =
        Number(String(row.currentRent ?? 0).replace(/[^\d.]/g, "")) || 50000;
      const targetRent =
        Number(String(row.targetRent ?? 0).replace(/[^\d.]/g, "")) ||
        Math.round(currentRent * 0.85);
      const carpetArea =
        Number(String(row.carpetAreaSqFt ?? "").replace(/[^\d]/g, "")) || null;
      const securityDep =
        Number(String(row.securityDeposit ?? "").replace(/[^\d]/g, "")) || null;

      let matchedVendor = undefined;
      if (user.role === "ADMIN") {
        const requestedName = (row.assignedNegotiator || "").trim().toLowerCase();
        matchedVendor =
          (row.assignedVendorId
            ? activeVendors.find((v) => v.id === row.assignedVendorId)
            : undefined) ||
          (requestedName
            ? activeVendors.find((v) => v.name.toLowerCase() === requestedName)
            : undefined);
      }

      const initialStage = matchedVendor ? "ASSIGNED" : "NOT_ASSIGNED";
      const accessStatus =
        user.role === "ADMIN" ? (row.vendorAccessStatus ?? "LOCKED") : "LOCKED";
      const shortAddr = row.area?.trim() || row.city?.trim() || "Locality";
      const fullAddr = row.propertyAddress?.trim() || shortAddr;
      const siteCode =
        row.propertyCode?.trim() ||
        `SITE-${String(101 + existingCount + index)}`;

      let resolvedClientId: string | null = null;
      if (user.role === "CLIENT") {
        resolvedClientId = user.id;
      } else {
        const byId = row.clientUserId?.trim()
          ? activeClients.find((c) => c.id === row.clientUserId?.trim())
          : undefined;
        const byEmail = row.clientEmail?.trim()
          ? activeClients.find(
              (c) => c.email.toLowerCase() === row.clientEmail!.trim().toLowerCase()
            )
          : undefined;
        const byCompany = row.clientCompany?.trim()
          ? activeClients.find(
              (c) =>
                c.name.toLowerCase() === row.clientCompany!.trim().toLowerCase()
            )
          : undefined;
        resolvedClientId = byId?.id || byEmail?.id || byCompany?.id || row.clientUserId?.trim() || null;
      }

      const leaseMonths = Number(row.leaseTermMonths) || 36;
      const leaseClassified = classifySiteLease({
        liveDate: row.liveDate?.trim() || "",
        leaseTermMonths: leaseMonths,
        leaseEndDate: row.leaseEndDate?.trim() || "",
        notes: row.notes?.trim() || "",
      });
      const nowTime = new Date();

      const created = await tx.negotiationCase.create({
        data: {
          propertyCode: siteCode,
          clientUserId: resolvedClientId,
          clientName: row.clientName?.trim() || `Site #${index + 1}`,
          premisesType: row.premisesType?.trim() || "Commercial Retail",
          carpetAreaSqFt: carpetArea,
          landlordName: row.landlordName?.trim() || "",
          storePhone: row.storePhone?.trim() || "",
          landlordPhone: row.landlordPhone?.trim() || "",
          landlordPan: (row.landlordPan?.trim() || "").toUpperCase(),
          landlordGstin: (row.landlordGstin?.trim() || "").toUpperCase(),
          agreementRegNo: row.agreementRegNo?.trim() || "",
          area: shortAddr,
          propertyAddress: fullAddr,
          city: row.city?.trim() || "",
          state: row.state?.trim() || "",
          pincode: row.pincode?.trim() || "",
          wardZone: row.wardZone?.trim() || "",
          liveDate: row.liveDate?.trim() || "",
          leaseEndDate: leaseClassified.leaseEndDate,
          caseTrack: leaseClassified.track,
          leaseRenewalEnabled: leaseClassified.track === "LEASE_RENEWAL",
          currentRent,
          securityDeposit: securityDep,
          targetRent,
          leaseTermMonths: leaseMonths,
          assignedVendorId: matchedVendor?.id || null,
          assignedNegotiator: matchedVendor?.name || "Unassigned",
          vendorAccessStatus: matchedVendor ? accessStatus : "LOCKED",
          stage: initialStage,
          portalAssignedAt: nowTime,
          ...(matchedVendor
            ? {
                originalVendorAssignedAt: nowTime,
                vendorAssignedAt: nowTime,
                vendorHistory: {
                  create: {
                    vendorId: matchedVendor.id,
                    vendorName: matchedVendor.name,
                    assignedBy: user.name,
                    assignedAt: nowTime,
                    reason: "Initial site load assignment",
                    isOriginal: true,
                  },
                },
              }
            : {}),
          description: row.description?.trim() || null,
          notes: row.notes?.trim() || null,
          auditTrail: {
            create: {
              actor: user.name,
              actorRole: user.role,
              action:
                user.role === "CLIENT" ? "CLIENT_REQUEST_SUBMITTED" : "STORE_UPLOADED",
              detail:
                user.role === "CLIENT"
                  ? `Site ${siteCode} assigned to Rental Portal (${shortAddr}) • Existing ₹${currentRent.toLocaleString("en-IN")}/mo → Target ₹${targetRent.toLocaleString("en-IN")}/mo.`
                  : `Loaded Site ${siteCode} into Rental Portal (${shortAddr}) • Existing ₹${currentRent.toLocaleString("en-IN")} • Stage: ${initialStage.replace("_", " ")}.`,
            },
          },
        },
        include: CASE_INCLUDE,
      });
      results.push(created);
    }
    return results;
  });

  // Fire automated lifecycle emails & in-app notifications
  for (const created of createdCases.slice(0, 10)) {
    await notifySiteSubmitted(
      mapCaseRecord(created),
      user.role === "CLIENT" ? "CLIENT" : "ADMIN"
    );
    await createInAppNotification({
      targetRole: "ADMIN",
      caseId: created.id,
      category: "SITE",
      title: `New Site Assigned to Portal: ${created.propertyCode}`,
      message: `${created.clientName} (${created.area}) submitted at ₹${created.currentRent.toLocaleString("en-IN")}/mo.`,
      linkTab: "cases",
    });
  }

  return NextResponse.json(
    {
      importedCount: createdCases.length,
      cases: createdCases.map((c) =>
        redactCaseForRole(mapCaseRecord(c), user.role)
      ),
    },
    { status: 201 }
  );
}
