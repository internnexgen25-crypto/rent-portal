import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const FALLBACK_KEY_SEED = "rental-portal-dev-fallback-secret-set-env-for-prod";

function getChatAesKey(): Buffer {
  const seed =
    process.env.CHAT_ENCRYPTION_KEY ||
    process.env.RENTAL_PORTAL_AUTH_SECRET ||
    process.env.DROXCARE_AUTH_SECRET ||
    FALLBACK_KEY_SEED;
  return crypto.scryptSync(seed, "rental-portal-e2ee-chat-v1", 32);
}

export interface EncryptedPayload {
  cipherText: string;
  iv: string;
  authTag: string;
}

export function encryptChatMessage(plaintext: string): EncryptedPayload {
  const key = getChatAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return {
    cipherText: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

export function decryptChatMessage(payload: EncryptedPayload): string {
  try {
    const key = getChatAesKey();
    const iv = Buffer.from(payload.iv, "base64");
    const authTag = Buffer.from(payload.authTag, "base64");
    const encrypted = Buffer.from(payload.cipherText, "base64");
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "[Encrypted message could not be decrypted with current key]";
  }
}
