import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  findActiveUserByEmailOrAlias,
  hashPassword,
  hashSecretValue,
  verifyCaptchaChallenge,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureInitialUsers } from "@/lib/store";
import { isSmtpConfigured, sendPortalEmail } from "@/lib/mailer";

const RequestOtpSchema = z.object({
  action: z.literal("SEND_OTP"),
  email: z.string().trim().email("Please enter your registered email address."),
  captchaToken: z.string().min(1, "CAPTCHA challenge is required."),
  captchaAnswer: z.string().trim().min(1, "Enter the CAPTCHA characters."),
});

const ResetPasswordSchema = z.object({
  action: z.literal("RESET_PASSWORD"),
  email: z.string().trim().email("Please enter your registered email address."),
  otp: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit OTP sent to your email."),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters.")
    .max(128),
});

function otpResetKey(email: string): string {
  return `reset:${email.trim().toLowerCase()}`;
}

export async function POST(req: NextRequest) {
  await ensureInitialUsers();
  const json = await req.json().catch(() => null);

  if (json?.action === "SEND_OTP") {
    const parsed = RequestOtpSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    if (
      !verifyCaptchaChallenge(
        parsed.data.captchaToken,
        parsed.data.captchaAnswer
      )
    ) {
      return NextResponse.json(
        { error: "Invalid or expired CAPTCHA. Please refresh and try again." },
        { status: 400 }
      );
    }

    if (!isSmtpConfigured()) {
      return NextResponse.json(
        {
          error:
            "SMTP Email is not configured on the server. Set SMTP_USER and SMTP_PASS in .env to send password reset OTPs.",
        },
        { status: 503 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await findActiveUserByEmailOrAlias(email);
    if (!user || !user.active) {
      return NextResponse.json(
        {
          error:
            "No active account found for this email address. Contact Admin if needed.",
        },
        { status: 404 }
      );
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const key = otpResetKey(email);

    await prisma.emailOtp.upsert({
      where: { email: key },
      update: {
        otpHash: hashSecretValue(otpCode),
        attempts: 0,
        expiresAt,
      },
      create: {
        email: key,
        otpHash: hashSecretValue(otpCode),
        attempts: 0,
        expiresAt,
      },
    });

    try {
      await sendPortalEmail({
        recipientEmail: email,
        subject: `${otpCode} is your Rental Portal Password Reset OTP`,
        strict: true,
        template: {
          badgeText: "Password Reset OTP",
          badgeTone: "orange",
          headline: "Reset Your Rental Portal Password",
          recipientName: user.name,
          intro:
            "Use the 6-digit One-Time Password below to verify your identity and set a new password. This OTP is valid for 10 minutes.",
          rows: [
            { label: "Password Reset OTP", value: otpCode, highlight: true },
            { label: "Account Email", value: email },
            { label: "Role", value: user.role },
            { label: "Valid For", value: "10 Minutes" },
          ],
          footerText:
            "If you did not initiate a password reset on Rental Portal, please ignore this email or contact Admin immediately.",
        },
      });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `Failed to send OTP via SMTP: ${err.message}`
              : "SMTP email delivery failed.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `6-digit password reset OTP sent to ${email}.`,
    });
  }

  if (json?.action === "RESET_PASSWORD") {
    const parsed = ResetPasswordSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid reset request." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const key = otpResetKey(email);

    const otpRow = await prisma.emailOtp.findUnique({ where: { email: key } });
    if (!otpRow) {
      return NextResponse.json(
        { error: "No active reset OTP found. Please request a new OTP." },
        { status: 400 }
      );
    }
    if (otpRow.expiresAt.getTime() < Date.now()) {
      await prisma.emailOtp.delete({ where: { email: key } }).catch(() => null);
      return NextResponse.json(
        { error: "OTP has expired (10 min limit). Please request a fresh OTP." },
        { status: 400 }
      );
    }
    if (otpRow.attempts >= 5) {
      return NextResponse.json(
        { error: "Too many incorrect OTP attempts. Please request a new OTP." },
        { status: 429 }
      );
    }

    const submittedHash = hashSecretValue(parsed.data.otp);
    if (submittedHash !== otpRow.otpHash) {
      await prisma.emailOtp.update({
        where: { email: key },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json(
        { error: "Incorrect OTP. Please check your email and try again." },
        { status: 400 }
      );
    }

    const user = await findActiveUserByEmailOrAlias(email);
    if (!user || !user.active) {
      return NextResponse.json(
        { error: "User account not found or deactivated." },
        { status: 404 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(parsed.data.newPassword) },
    });

    await prisma.emailOtp.delete({ where: { email: key } }).catch(() => null);

    await sendPortalEmail({
      recipientEmail: email,
      subject: "Password Updated — Rental Portal Security Confirmation",
      template: {
        badgeText: "Security Update",
        badgeTone: "green",
        headline: "Your Password Was Reset Successfully",
        recipientName: user.name,
        intro:
          "Your Rental Portal account password was updated via verified Email OTP. You can now sign in with your new password.",
        rows: [
          { label: "Account Email", value: email, highlight: true },
          { label: "Updated At", value: new Date().toLocaleString("en-IN") },
        ],
        footerText:
          "If this was not performed by you, contact Rental Portal Admin immediately.",
      },
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      message: "Password reset cleanly! Sign in with your new password.",
    });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
