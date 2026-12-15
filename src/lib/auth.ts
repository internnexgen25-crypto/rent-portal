import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { PublicUser, UserRole } from "@/types/portal";

export const SESSION_COOKIE = "rental_portal_session";
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const CAPTCHA_TTL_MS = 1000 * 60 * 5; // 5 minutes

export function isSecureCookieEnabled(): boolean {
  return process.env.COOKIE_SECURE === "true";
}

function getAuthSecret(): string {
  const secret =
    process.env.RENTAL_PORTAL_AUTH_SECRET || process.env.DROXCARE_AUTH_SECRET;
  if (!secret || secret.length < 16) {
    return "rental-portal-dev-fallback-secret-set-env-for-prod";
  }
  return secret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashSecretValue(value: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(value.trim().toUpperCase())
    .digest("hex");
}

export function createSessionToken(userId: string): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: now, exp: now + TOKEN_TTL_MS })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payload)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as { uid?: string; exp?: number };
    if (!parsed.uid) return null;
    if (typeof parsed.exp === "number" && Date.now() > parsed.exp) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

export function createCaptchaChallenge(): {
  svgDataUrl: string;
  captchaToken: string;
} {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }

  const lines = Array.from({ length: 4 }, () => {
    const x1 = crypto.randomInt(0, 30);
    const y1 = crypto.randomInt(5, 43);
    const x2 = crypto.randomInt(125, 160);
    const y2 = crypto.randomInt(5, 43);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#F15A24" stroke-opacity="0.32" stroke-width="1.3"/>`;
  }).join("");

  const letters = code
    .split("")
    .map((ch, idx) => {
      const x = 18 + idx * 27 + crypto.randomInt(-2, 3);
      const y = 32 + crypto.randomInt(-3, 4);
      const rot = crypto.randomInt(-14, 15);
      const color = idx % 2 === 0 ? "#18181B" : "#D94A1E";
      return `<text x="${x}" y="${y}" font-family="monospace" font-size="22" font-weight="800" fill="${color}" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="48" viewBox="0 0 160 48"><rect width="160" height="48" rx="10" fill="#F3F4F6"/>${lines}${letters}</svg>`;
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString(
    "base64"
  )}`;

  const payload = Buffer.from(
    JSON.stringify({
      h: hashSecretValue(code),
      exp: Date.now() + CAPTCHA_TTL_MS,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`cap:${payload}`)
    .digest("base64url");

  return { svgDataUrl, captchaToken: `${payload}.${sig}` };
}

export function verifyCaptchaChallenge(
  token: string | undefined,
  answer: string | undefined
): boolean {
  if (!token || !answer) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`cap:${payload}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as { h?: string; exp?: number };
    if (!parsed.h || typeof parsed.exp !== "number") return false;
    if (Date.now() > parsed.exp) return false;
    const ansHash = hashSecretValue(answer);
    const aBuf = Buffer.from(ansHash);
    const bBuf = Buffer.from(parsed.h);
    return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

export function toPublicUser(u: {
  id: string;
  name: string;
  authorizedPerson?: string | null;
  email: string;
  phone: string;
  role: string;
  cin?: string | null;
  cinVerified?: boolean;
  cinCompanyName?: string | null;
  gstin?: string | null;
  pan?: string | null;
  registeredAddress?: string | null;
  correspondingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  emailVerified?: boolean;
  active: boolean;
  createdAt: Date | string;
}): PublicUser {
  return {
    id: u.id,
    name: u.name,
    authorizedPerson: u.authorizedPerson || undefined,
    email: u.email,
    phone: u.phone,
    role: u.role as UserRole,
    cin: u.cin || undefined,
    cinVerified: Boolean(u.cinVerified),
    cinCompanyName: u.cinCompanyName || undefined,
    gstin: u.gstin || undefined,
    pan: u.pan || undefined,
    registeredAddress: u.registeredAddress || undefined,
    correspondingAddress: u.correspondingAddress || undefined,
    city: u.city || undefined,
    state: u.state || undefined,
    pincode: u.pincode || undefined,
    emailVerified: u.emailVerified ?? true,
    active: u.active,
    createdAt:
      u.createdAt instanceof Date ? u.createdAt.toISOString() : u.createdAt,
  };
}

export async function getSessionUser(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const uid = verifySessionToken(raw);
  if (!uid) return null;
  const found = await prisma.user.findUnique({ where: { id: uid } });
  if (!found || !found.active) return null;
  return toPublicUser(found);
}

export function parseEmailAliases(raw?: string | null): string[] {
  return (raw || "")
    .split(/[,\s;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export async function findActiveUserByEmailOrAlias(emailInput: string) {
  const email = emailInput.trim().toLowerCase();
  const direct = await prisma.user.findFirst({
    where: { email, active: true },
  });
  if (direct) return direct;
  const withAliases = await prisma.user.findMany({
    where: { active: true, NOT: { secondaryEmails: "" } },
  });
  return (
    withAliases.find((u) => parseEmailAliases(u.secondaryEmails).includes(email)) ||
    null
  );
}
