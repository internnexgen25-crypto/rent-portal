import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/store";

const SettingsSchema = z.object({
  defaultLegalCharges: z.number().int().nonnegative().optional(),
  defaultServiceMonths: z.number().int().min(1).max(36).optional(),
  defaultVendorFeeMonths: z.number().int().min(1).max(36).optional(),
  defaultLeaseDurationMonths: z.number().int().min(1).max(120).optional(),
  defaultGstPercent: z.number().min(0).max(50).optional(),
  optionalRenewalOneMonthFee: z.boolean().optional(),
  followUpReminderDays: z.number().int().min(1).max(60).optional(),
  slaDiscussionHours: z.number().int().min(1).max(240).optional(),
  slaCloseDays: z.number().int().min(1).max(90).optional(),
  companyName: z.string().trim().min(2).optional(),
  companyGstin: z.string().trim().optional(),
  companyAddress: z.string().trim().optional(),
  bankDetails: z.string().trim().optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = await getAppSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Admin can update portal configuration." },
      { status: 403 }
    );
  }

  const json = await req.json().catch(() => null);
  const parsed = SettingsSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid settings payload." },
      { status: 400 }
    );
  }

  await getAppSettings();
  const updated = await prisma.appSettings.update({
    where: { id: "default" },
    data: {
      ...parsed.data,
      updatedBy: user.name,
    },
  });

  return NextResponse.json({
    settings: {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}
