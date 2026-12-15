import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findActiveUserByEmailOrAlias,
  hashSecretValue,
  verifyCaptchaChallenge,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureInitialUsers } from "@/lib/store";
import { isSmtpConfigured, sendPortalEmail } from "@/lib/mailer";

const SendOtpSchema = z.object({
  email: z.string().trim().email("Please enter a valid company email."),
  companyName: z.string().trim().optional(),
  captchaToken: z.string().min(1, "CAPTCHA challenge is required."),
  captchaAnswer: z.string().trim().min(1, "Enter the CAPTCHA characters."),
});

export async function POST(req: NextRequest) {
  await ensureInitialUsers();

  const json = await req.json().catch(() => null);
  const parsed = SendOtpSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid OTP request." },
      { status: 400 }
    );
  }

  if (!verifyCaptchaChallenge(parsed.data.captchaToken, parsed.data.captchaAnswer)) {
    return NextResponse.json(
      { error: "Invalid or expired CAPTCHA. Please refresh and try again." },
      { status: 400 }
    );
  }

  if (!isSmtpConfigured()) {
    return NextResponse.json(
      {
        error:
          "SMTP Email is not configured on the server. Set SMTP_USER and SMTP_PASS (Email App Password) in .env to send verification OTPs.",
      },
      { status: 503 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const existingUser = await findActiveUserByEmailOrAlias(email);
  if (existingUser) {
    return NextResponse.json(
      { error: "An account with this email already exists. Please login instead." },
      { status: 409 }
    );
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.emailOtp.upsert({
    where: { email },
    update: {
      otpHash: hashSecretValue(otpCode),
      attempts: 0,
      expiresAt,
    },
    create: {
      email,
      otpHash: hashSecretValue(otpCode),
      attempts: 0,
      expiresAt,
    },
  });

  try {
    await sendPortalEmail({
      recipientEmail: email,
      subject: `${otpCode} is your Rental Portal verification OTP`,
      strict: true,
      template: {
        badgeText: "Email Verification OTP",
        badgeTone: "orange",
        headline: "Verify Your Company Email Address",
        recipientName: parsed.data.companyName || "Client Partner",
        intro:
          "Enter the 6-digit One-Time Password below to complete your Client company registration on Rental Portal. This code expires in 10 minutes.",
        rows: [
          { label: "Verification OTP", value: otpCode, highlight: true },
          { label: "Company Email", value: email },
          { label: "Valid For", value: "10 Minutes" },
        ],
        footerText:
          "If you did not request company registration on Rental Portal, safely ignore this email.",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to send OTP via SMTP: ${err.message}`
            : "SMTP delivery failed. Verify SMTP_USER and App Password.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: `6-digit verification OTP sent to ${email}.`,
  });
}
