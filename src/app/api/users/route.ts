import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSessionUser,
  hashPassword,
  toPublicUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const CreateUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters."),
  email: z.string().trim().email("Valid email is required."),
  phone: z.string().trim().optional(),
  password: z.string().min(4, "Password must be at least 4 characters."),
  role: z.enum(["ADMIN", "CLIENT", "VENDOR", "ACCOUNTS"]).default("VENDOR"),
});

const PatchUserSchema = z.object({
  userId: z.string().min(1),
  active: z.boolean().optional(),
  name: z.string().trim().min(2).optional(),
  email: z.string().trim().email().optional(),
  secondaryEmails: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  role: z.enum(["ADMIN", "CLIENT", "VENDOR", "ACCOUNTS"]).optional(),
  authorizedPerson: z.string().trim().optional(),
  gstin: z.string().trim().optional(),
  pan: z.string().trim().optional(),
  registeredAddress: z.string().trim().optional(),
  correspondingAddress: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  pincode: z.string().trim().optional(),
  password: z.string().min(4).optional(),
});

export async function GET() {
  const current = await getSessionUser();
  if (!current) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (current.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ users: users.map(toPublicUser) });
}

export async function POST(req: NextRequest) {
  const current = await getSessionUser();
  if (!current || current.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = CreateUserSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid user payload." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists." },
      { status: 409 }
    );
  }

  const created = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      phone: parsed.data.phone || "+91 98000 00000",
      role: parsed.data.role,
      passwordHash: hashPassword(parsed.data.password),
      active: true,
    },
  });

  return NextResponse.json({ user: toPublicUser(created) }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const current = await getSessionUser();
  if (!current || current.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const json = await req.json().catch(() => null);
  const parsed = PatchUserSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid payload." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.userId === current.id && d.active === false) {
    return NextResponse.json(
      { error: "You cannot deactivate your own admin login." },
      { status: 400 }
    );
  }

  if (d.email) {
    const conflict = await prisma.user.findFirst({
      where: { email: d.email.toLowerCase(), NOT: { id: d.userId } },
    });
    if (conflict) {
      return NextResponse.json(
        { error: "Another user already uses that primary email." },
        { status: 409 }
      );
    }
  }

  const updateData: Record<string, unknown> = {};
  if (typeof d.active === "boolean") updateData.active = d.active;
  if (d.name !== undefined) updateData.name = d.name;
  if (d.email !== undefined) updateData.email = d.email.toLowerCase();
  if (d.secondaryEmails !== undefined) updateData.secondaryEmails = d.secondaryEmails;
  if (d.phone !== undefined) updateData.phone = d.phone;
  if (d.role !== undefined && d.userId !== current.id) updateData.role = d.role;
  if (d.authorizedPerson !== undefined) updateData.authorizedPerson = d.authorizedPerson;
  if (d.gstin !== undefined) updateData.gstin = d.gstin.toUpperCase();
  if (d.pan !== undefined) updateData.pan = d.pan.toUpperCase();
  if (d.registeredAddress !== undefined) updateData.registeredAddress = d.registeredAddress;
  if (d.correspondingAddress !== undefined) updateData.correspondingAddress = d.correspondingAddress;
  if (d.city !== undefined) updateData.city = d.city;
  if (d.state !== undefined) updateData.state = d.state;
  if (d.pincode !== undefined) updateData.pincode = d.pincode;
  if (d.password) updateData.passwordHash = hashPassword(d.password);

  const updated = await prisma.user
    .update({
      where: { id: d.userId },
      data: updateData,
    })
    .catch(() => null);

  if (!updated) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ user: toPublicUser(updated) });
}
