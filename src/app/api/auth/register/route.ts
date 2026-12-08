import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  hashPassword,
  hashSecretValue,
  isSecureCookieEnabled,
  SESSION_COOKIE,
  toPublicUser,
  verifyCaptchaChallenge,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureInitialUsers } from "@/lib/store";
import { sendPortalEmail } from "@/lib/mailer";

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const PIN_REGEX = /^\d{6}$/;

const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Company legal name is required."),
  authorizedPerson: z
    .string()
    .trim()
    .min(2, "Authorized signatory name is required."),
  email: z.string().trim().email("Valid company email is required."),
  phone: z.string().trim().min(8, "Valid contact phone number is required."),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(GSTIN_REGEX, "GSTIN must be a valid 15-character GST number."),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(PAN_REGEX, "PAN must be a valid 10-character PAN (e.g. AABCM1234A)."),
  registeredAddress: z
    .string()
    .trim()
    .min(5, "Registered office address is required."),
  sameAsRegistered: z.boolean().optional(),
  correspondingAddress: z.string().trim().optional(),
  city: z.string().trim().min(2, "City is required."),
  state: z.string().trim().min(2, "State is required."),
  pincode: z
    .string()
    .trim()
    .regex(PIN_REGEX, "PIN code must be 6 digits."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .regex(/[A-Za-z]/, "Password must include at least one letter.")
    .regex(/\d/, "Password must include at least one number."),
  confirmPassword: z.string(),
  otp: z.string().trim().regex(/^\d{6}$/, "6-digit Email OTP is required."),
  captchaToken: z.string().min(1, "CAPTCHA verification is required."),
  captchaAnswer: z.string().trim().min(1, "Enter CAPTCHA text."),
});

export async function POST(req: NextRequest) {
  await ensureInitialUsers();

  const json = await req.json().catch(() => null);
  const parsed = RegisterSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid sign-up details." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const fullRegistered = `${d.registeredAddress}, ${d.city}, ${d.state} - ${d.pincode}`;
  const resolvedCorresponding = d.sameAsRegistered
    ? fullRegistered
    : (d.correspondingAddress || "").trim();

  if (!d.sameAsRegistered && resolvedCorresponding.length < 5) {
    return NextResponse.json(
      { error: "Corresponding address is required when different from registered address." },
      { status: 400 }
    );
  }

  if (d.password !== d.confirmPassword) {
    return NextResponse.json(
      { error: "Password and Retype Password do not match." },
      { status: 400 }
    );
  }

  if (!verifyCaptchaChallenge(d.captchaToken, d.captchaAnswer)) {
    return NextResponse.json(
      { error: "Invalid or expired CAPTCHA. Please refresh and try again." },
      { status: 400 }
    );
  }

  const email = d.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists. Please login instead." },
      { status: 409 }
    );
  }

  const otpRecord = await prisma.emailOtp.findUnique({ where: { email } });
  if (!otpRecord) {
    return NextResponse.json(
      { error: "Please request and verify your 6-digit Email OTP first." },
      { status: 400 }
    );
  }
  if (Date.now() > otpRecord.expiresAt.getTime()) {
    return NextResponse.json(
      { error: "Email OTP has expired. Request a new OTP." },
      { status: 400 }
    );
  }
  if (otpRecord.attempts >= 5) {
    return NextResponse.json(
      { error: "Too many failed OTP attempts. Request a fresh OTP." },
      { status: 429 }
    );
  }

  const incomingHash = Buffer.from(hashSecretValue(d.otp));
  const storedHash = Buffer.from(otpRecord.otpHash);
  const otpMatches =
    incomingHash.length === storedHash.length &&
    crypto.timingSafeEqual(incomingHash, storedHash);

  if (!otpMatches) {
    await prisma.emailOtp.update({
      where: { email },
      data: { attempts: { increment: 1 } },
    });
    return NextResponse.json(
      { error: "Incorrect Email OTP code." },
      { status: 400 }
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    await tx.emailOtp.delete({ where: { email } });
    return tx.user.create({
      data: {
        name: d.name,
        authorizedPerson: d.authorizedPerson,
        email,
        phone: d.phone,
        role: "CLIENT",
        gstin: d.gstin,
        pan: d.pan,
        registeredAddress: d.registeredAddress,
        correspondingAddress: resolvedCorresponding,
        city: d.city,
        state: d.state,
        pincode: d.pincode,
        passwordHash: hashPassword(d.password),
        emailVerified: true,
        active: true,
      },
    });
  });

  await sendPortalEmail({
    recipientEmail: created.email,
    subject: `Welcome to Rental Portal — ${created.name} Verified`,
    template: {
      badgeText: "Account Verified",
      badgeTone: "green",
      headline: "Your Corporate Client Account is Active",
      recipientName: created.authorizedPerson || created.name,
      intro:
        "Your company email, GSTIN, PAN, and office address details have been registered. You can now submit store/site rent reduction requests and receive automated email notifications.",
      rows: [
        { label: "Company Legal Name", value: created.name, highlight: true },
        { label: "Authorized Signatory", value: created.authorizedPerson },
        { label: "GSTIN / PAN", value: `${created.gstin} / ${created.pan}` },
        { label: "Registered Address", value: fullRegistered },
        { label: "Corresponding Address", value: resolvedCorresponding },
        { label: "Registered Email", value: created.email, highlight: true },
      ],
    },
  }).catch(() => null);

  const token = createSessionToken(created.id);
  const res = NextResponse.json(
    { user: toPublicUser(created) },
    { status: 201 }
  );
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieEnabled(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
