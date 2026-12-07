import { NextResponse } from "next/server";
import { createCaptchaChallenge } from "@/lib/auth";

export async function GET() {
  const challenge = createCaptchaChallenge();
  return NextResponse.json(challenge, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}
