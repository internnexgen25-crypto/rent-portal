import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  isSecureCookieEnabled,
  SESSION_COOKIE,
  toPublicUser,
  verifyCaptchaChallenge,
  verifyPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureInitialUsers } from "@/lib/store";

const LoginSchema = z.object({
  email: z.string().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
  captchaToken: z.string().min(1, "CAPTCHA verification is required."),
  captchaAnswer: z.string().trim().min(1, "Please enter the CAPTCHA code."),
});

export async function POST(req: NextRequest) {
  await ensureInitialUsers();

  const json = await req.json().catch(() => null);
  const parsed = LoginSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid credentials payload." },
      { status: 400 }
    );
  }

  if (!verifyCaptchaChallenge(parsed.data.captchaToken, parsed.data.captchaAnswer)) {
    return NextResponse.json(
      { error: "Invalid or expired CAPTCHA. Please refresh and try again." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = await prisma.user.findFirst({
    where: { email, active: true },
  });

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  const token = createSessionToken(user.id);
  const res = NextResponse.json({ user: toPublicUser(user) });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookieEnabled(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
